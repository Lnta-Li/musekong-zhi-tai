// Chat-bubble image thumbnails (task 162, CEO 2026-12-13).
//
// Every image shown inside a chat bubble (single image card and the
// multi-image grid alike) renders a compressed WebP thumbnail —
// longest side 640px, quality 0.52 — instead of the original bytes.
// The bubble box is at most 320 CSS px wide, so 640px stays sharp on
// retina screens while a multi-megabyte phone photo / PNG screenshot
// shrinks to a few dozen KB. The original is untouched and loads
// only when the preview opens (and for copy).
//
// Thumbnails are made ONCE, at send time, and stored beside the
// original: makeChatThumbnail runs on the picked file during a CEO
// send and the thumbnail rides along in the same request
// (file.thumbnail); member deliverables carry one the same way.
// Opening the chat only ever READS the stored thumbnail — there is
// deliberately no backfill/scan in the app (CEO 2026-12-13: history
// was backfilled once, outside the program; scanning/compressing on
// every open is a performance cost the design must not pay). An
// image stored without a thumbnail (already-tiny original, encode
// failure) simply renders its original in the bubble.
//
// Server-side guarantee (2026-12-15): the carried-only design had a
// hole — memberPostMedia deliveries in practice carried NO
// thumbnail, so large member-delivered images were stored without
// one permanently. storeFile now generates one host-side whenever
// an image lands without a usable carried thumbnail, so "stored
// without" is back to meaning only the tiny/failed cases above.

export const CHAT_THUMB_MAX_SIDE = 640;
export const CHAT_THUMB_QUALITY = 0.52;

/**
 * Downscale + WebP-encode an image blob into a bubble thumbnail.
 * Returns null when no thumbnail is worth storing: the image cannot
 * be decoded here (exotic format), the canvas cannot encode, or the
 * "thumbnail" would not actually be smaller than the original (an
 * already-tiny image renders as itself). Animated images thumbnail
 * to their first frame — the preview still plays the original.
 */
export async function makeChatThumbnail(
  blob: Blob,
  name: string,
): Promise<File | null> {
  let bitmap: ImageBitmap;
  try {
    // Respect EXIF orientation so a rotated phone photo's thumbnail
    // is not sideways relative to the (browser-rotated) original.
    bitmap = await createImageBitmap(blob, { imageOrientation: "from-image" });
  } catch {
    try {
      bitmap = await createImageBitmap(blob);
    } catch {
      return null;
    }
  }
  try {
    const scale = Math.min(
      1,
      CHAT_THUMB_MAX_SIDE / Math.max(bitmap.width, bitmap.height),
    );
    const width = Math.max(1, Math.round(bitmap.width * scale));
    const height = Math.max(1, Math.round(bitmap.height * scale));
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext("2d");
    if (!ctx) return null;
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(bitmap, 0, 0, width, height);
    const toBlob = (type: string, quality?: number) =>
      new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, type, quality));
    let out = await toBlob("image/webp", CHAT_THUMB_QUALITY);
    let ext = "webp";
    if (!out || out.type !== "image/webp") {
      // No WebP encoder (older Safari): JPEG at the same size is
      // still a small compressed bubble image. Flatten transparency
      // onto white first so PNG cutouts do not turn black.
      const flat = document.createElement("canvas");
      flat.width = width;
      flat.height = height;
      const fctx = flat.getContext("2d");
      if (!fctx) return null;
      fctx.fillStyle = "#fff";
      fctx.fillRect(0, 0, width, height);
      fctx.drawImage(canvas, 0, 0);
      out = await new Promise<Blob | null>((resolve) =>
        flat.toBlob(resolve, "image/jpeg", 0.6),
      );
      ext = "jpg";
    }
    if (!out || out.size === 0 || out.size >= blob.size) return null;
    const stem = name.replace(/\.[^.]*$/, "") || "image";
    return new File([out], `${stem}.thumb.${ext}`, { type: out.type });
  } catch {
    return null;
  } finally {
    bitmap.close();
  }
}
