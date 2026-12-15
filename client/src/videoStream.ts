import { useLayoutEffect, useMemo, useState } from "react";
import { createFile, MP4BoxBuffer } from "mp4box";
import type { Chunks, StreamConsumer } from "./mediaTransfer";

// MediaSource accepts segmented MP4, not ordinary camera MP4. Remux the
// received samples without transcoding or ever handing the URL to <video>.
function player(Source: typeof MediaSource, failed: () => void) {
  const media = new Source();
  const url = URL.createObjectURL(media);
  const tracks = new Map<number, { mime: string; queue: ArrayBuffer[]; buffer?: SourceBuffer }>();
  let disposed = false, complete = false;
  function pump() {
    if (disposed || media.readyState !== "open") return;
    try {
      let idle = true;
      for (const track of tracks.values()) {
        if (!track.mime) return;
        if (!track.buffer) {
          track.buffer = media.addSourceBuffer(track.mime);
          track.buffer.addEventListener("updateend", pump);
          track.buffer.addEventListener("error", failed);
        }
        if (track.buffer.updating) idle = false;
        else if (track.queue.length) {
          idle = false;
          track.buffer.appendBuffer(track.queue.shift()!);
        }
      }
      if (complete && idle) {
        if ([...tracks.values()].some(track => !track.buffer?.buffered.length)) failed();
        else media.endOfStream();
      }
    } catch { failed(); }
  }
  media.addEventListener("sourceopen", pump);
  const file = createFile(true);
  file.onError = failed;
  file.onReady = info => {
    const video = info.videoTracks[0];
    if (!video) throw new Error("no video track");
    for (const track of [video, info.audioTracks[0]]) {
      if (!track) continue;
      const mime = `${track.video ? "video" : "audio"}/mp4; codecs="${track.codec}"`;
      if (!Source.isTypeSupported(mime)) throw new Error("unsupported codec");
      tracks.set(track.id, { mime, queue: [] });
      file.setSegmentOptions(track.id, null, { nbSamples: 8, rapAlignement: false });
    }
    for (const init of file.initializeSegmentation("per-track")) tracks.get(init.id)!.queue.push(init.buffer);
    file.start();
  };
  file.onSegment = (id, _, buffer, next) => {
    tracks.get(id)!.queue.push(buffer);
    file.releaseUsedSamples(id, next);
  };
  // MSE requires exactly the tracks present in WebM. Read CodecIDs
  // from the initialization bytes before the first Cluster, even if the
  // transport splits the header over multiple reads.
  let webmHeader = "";
  const decoder = new TextDecoder("latin1");
  let cursor = 0;
  return {
    url,
    append(chunks: Chunks, done: boolean) {
      let seek: number | undefined;
      while (cursor < chunks.length && !disposed) {
        const { data, offset } = chunks[cursor++]!;
        if (!offset && data[0] === 0x1a) {
          tracks.set(0, { mime: "", queue: [] });
        }
        const webm = tracks.get(0);
        if (webm) {
          webm.queue.push(data.slice().buffer as ArrayBuffer);
          if (webm.mime) continue;
          webmHeader += decoder.decode(data.subarray(0, 65536 - webmHeader.length));
          const cluster = webmHeader.indexOf("\x1fC\xb6u");
          if (cluster < 0 && webmHeader.length < 65536) continue;
          const header = webmHeader.slice(0, cluster < 0 ? undefined : cluster);
          const codecs = [header.includes("V_VP9") ? "vp9" : "vp8"];
          if (header.includes("A_OPUS")) codecs.push("opus");
          else if (header.includes("A_VORBIS")) codecs.push("vorbis");
          webm.mime = `video/webm; codecs="${codecs.join(",")}"`;
          webmHeader = "";
        } else {
          const next = file.appendBuffer(MP4BoxBuffer.fromArrayBuffer(data.slice().buffer, offset));
          if (!file.moovStartFound && next > offset + data.byteLength) seek = next;
        }
      }
      if (done) {
        if (!tracks.has(0)) file.flush();
        if (!tracks.size || tracks.get(0)?.mime === "") throw new Error("missing initialization segment");
        complete = true;
      }
      pump();
      return seek;
    },
    dispose() {
      disposed = true;
      media.removeEventListener("sourceopen", pump);
      for (const { buffer } of tracks.values()) {
        buffer?.removeEventListener("updateend", pump);
        buffer?.removeEventListener("error", failed);
      }
      URL.revokeObjectURL(url);
    },
  };
}

const Source = typeof window === "undefined" ? undefined : window.MediaSource ??
  (window as Window & { ManagedMediaSource?: typeof MediaSource }).ManagedMediaSource;
export const canStream = !!Source;

// Keep the decoder attached across priority, retry and signature changes.
// On unsupported media, preserve the poster and let the same job finish so
// native playback can use its verified Blob without a second request.
export function useVideoStream(key: string | null) {
  const [playing, setPlaying] = useState<{ key: string; url: string }>();
  const session = useMemo(() => {
    if (!Source || !key) return null;
    let current: ReturnType<typeof player> | undefined;
    let data: Chunks | undefined;
    function clear() {
      current?.dispose();
      current = undefined;
      setPlaying(undefined);
    }
    const consume: StreamConsumer = (chunks, done) => {
      try {
        if (data !== chunks) {
          clear();
          data = chunks;
          if (chunks.length) {
            current = player(Source, clear);
            setPlaying({ key, url: current.url });
          } else data = undefined;
        }
        const next = current?.append(chunks, done);
        if (done) data = undefined;
        return next;
      } catch {
        clear();
        return undefined;
      }
    };
    return { consume, clear };
  }, [key]);
  useLayoutEffect(() => () => session?.clear(), [session]);
  return { src: playing && playing.key === key ? playing.url : null, consume: session?.consume, fail: session?.clear };
}
