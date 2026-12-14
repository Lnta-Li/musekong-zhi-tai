// Send-time image preparation: why a photo "under 8MB" still failed
// the old 8MB attachment cap, and the current pipeline.
//
// The old cap was charged on the bytes that actually travel in one
// send request. A current iPhone original is far bigger than it
// looks in the Photos app: full sensor resolution (5712×4284 on the
// IMG_2068 original measured 2026-12-14) plus an HDR gain map — a
// second, embedded image carrying the HDR brightness layer — inside
// one JPEG. Two such originals at ~4.1 MiB each blew the old 8 MiB
// combined cap even though each file was "under 8MB".
//
// Current compression spec (CEO, 2026-12-14): the SHORT side is
// capped at 2048px — an image whose short side is already ≤2048
// keeps its exact dimensions — and the re-encode is WebP at
// quality 0.80. (The previous build kept the original dimensions
// at JPEG quality 0.92; a 2.4 MB HEIF original came back LARGER
// after that re-encode, which is why the CEO replaced it with this
// spec.) The canvas pipeline is SDR-only, so the re-encode drops
// the HDR gain map as a side effect (accepted by the CEO).
// Measured on IMG_2068 (5712×4284, 4,313,230 bytes incl. a
// 379,555-byte gain map): short side 4284 → 2048 gives 2731×2048,
// and the WebP q80 re-encode lands at 366,472 bytes ≈ 0.35 MiB —
// about 1/12 of the original (GraphicsMagick simulation, same
// order as the browser canvas encoder).
//
// PNG is NEVER compressed (CEO, 2026-12-14): PNG files are sent
// with their original bytes untouched, whatever their size or
// dimensions. Animated GIFs also pass through (a canvas pass would
// flatten them to their first frame), as do undecodable formats
// and images whose re-encode would not be smaller.
//
// Encoder fallback (fix, 2026-12-14): the first version of this
// pipeline encoded WebP ONLY, and read "no WebP blob came back"
// as "cannot compress" — returning the raw original. On the
// CEO's iPhone that is the NORMAL path, not an edge case: iOS
// Safari's canvas cannot encode WebP (toBlob silently falls back
// to PNG), so every photo went out uncompressed — the staged
// thumbnails above the input still showed the HDR original, and
// the single-file cap fired on the original's 9.1MB. The encode
// now falls back to JPEG at the same quality and the same scaled
// dimensions whenever WebP is unavailable (chatThumbnail.ts has
// always had this fallback; the send path was missing it). JPEG
// encodes on every browser, and the canvas pass is SDR-only
// either way, so the HDR gain map is dropped exactly as with
// WebP.

export const SEND_IMAGE_QUALITY = 0.8;
/** Short-side cap in pixels; at or under it, dimensions are kept. */
export const SEND_IMAGE_MAX_SHORT_SIDE = 2048;

export async function prepareImageForSend(file: File): Promise<File> {
  if (!file.type.startsWith("image/")) return file;
  // PNG is never compressed (CEO, 2026-12-14): sent as-is.
  if (file.type === "image/png") return file;
  // Animated images keep their frames: never canvas-flatten a GIF.
  if (file.type === "image/gif") return file;
  let bitmap: ImageBitmap;
  try {
    // Respect EXIF orientation so the re-encode is not sideways
    // relative to how every viewer renders the original.
    bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
  } catch {
    try {
      bitmap = await createImageBitmap(file);
    } catch {
      return file;
    }
  }
  try {
    // Short side capped at 2048 (CEO, 2026-12-14): scale only when
    // the short side exceeds the cap; at or under it the original
    // dimensions are kept exactly.
    const shortSide = Math.min(bitmap.width, bitmap.height);
    const scale = Math.min(1, SEND_IMAGE_MAX_SHORT_SIDE / shortSide);
    const width = Math.max(1, Math.round(bitmap.width * scale));
    const height = Math.max(1, Math.round(bitmap.height * scale));
    // Already WebP at the target dimensions: nothing to gain.
    if (scale === 1 && file.type === "image/webp") return file;
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext("2d");
    if (!ctx) return file;
    // No white flattening: WebP keeps the alpha channel, so
    // transparency survives the re-encode.
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(bitmap, 0, 0, width, height);
    let out = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob(resolve, "image/webp", SEND_IMAGE_QUALITY),
    );
    let outType = "image/webp";
    let outExt = "webp";
    if (!out || out.type !== "image/webp") {
      // No WebP encoder (iOS Safari — see the header note): fall
      // back to JPEG at the SAME quality and the SAME scaled
      // dimensions instead of giving up and sending the original.
      // Flatten onto white first: JPEG has no alpha channel, and
      // an unflattened transparent source would turn black.
      const flat = document.createElement("canvas");
      flat.width = width;
      flat.height = height;
      const fctx = flat.getContext("2d");
      if (!fctx) return file;
      fctx.fillStyle = "#fff";
      fctx.fillRect(0, 0, width, height);
      fctx.drawImage(canvas, 0, 0);
      out = await new Promise<Blob | null>((resolve) =>
        flat.toBlob(resolve, "image/jpeg", SEND_IMAGE_QUALITY),
      );
      outType = "image/jpeg";
      outExt = "jpg";
    }
    // Both encoders failed, or the encode would not shrink the
    // file: the original bytes go out untouched.
    if (!out || out.type !== outType || out.size === 0 || out.size >= file.size)
      return file;
    const stem = file.name.replace(/\.[^.]*$/, "") || "image";
    return new File([out], `${stem}.${outExt}`, { type: outType });
  } catch {
    return file;
  } finally {
    bitmap.close();
  }
}
