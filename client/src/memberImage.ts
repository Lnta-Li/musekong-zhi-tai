// Client half of the member-image module (task 131). The spec lives in
// server/src/memberImages.ts (single source of truth, imported here as
// values — that module is pure constants + header parsing, no server
// runtime); the team-side script ops/set-member-image.py mirrors it.
//
// UI uploads (CEO avatar/cover, shared assistant avatar) run through
// prepareMemberImage so they land at exactly the same cropped/resized/
// WebP-compressed spec as script-processed team images, instead of
// storing a multi-megabyte phone photo that the UI shows at 80px.
// The server re-validates dimensions on store, so this is a
// convenience, not a trust boundary.

import {
  MEMBER_IMAGE_SPECS,
  type MemberImageKind,
} from "../../server/src/memberImages";

export type { MemberImageKind };

/**
 * Crop (to the target aspect ratio, at the spec focus point), resize
 * to the exact spec size, and encode medium-high-quality WebP.
 * Falls back to PNG at the same exact size on browsers whose canvas
 * cannot encode WebP (the server accepts that fallback; the crop and
 * resize — the size win — have still happened).
 */
export async function prepareMemberImage(
  file: File,
  kind: MemberImageKind,
): Promise<File> {
  const spec = MEMBER_IMAGE_SPECS[kind];
  const bitmap = await createImageBitmap(file).catch(() => {
    throw new Error("图片无法读取，请换一张图片");
  });
  try {
    const targetRatio = spec.width / spec.height;
    const { width: w, height: h } = bitmap;
    let cropW = w;
    let cropH = h;
    if (w / h > targetRatio) {
      cropW = Math.round(h * targetRatio);
    } else {
      cropH = Math.round(w / targetRatio);
    }
    const left = Math.min(
      Math.max(Math.round((w - cropW) * spec.focusX), 0),
      w - cropW,
    );
    const top = Math.min(
      Math.max(Math.round((h - cropH) * spec.focusY), 0),
      h - cropH,
    );
    const canvas = document.createElement("canvas");
    canvas.width = spec.width;
    canvas.height = spec.height;
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("图片处理失败，请重试");
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(bitmap, left, top, cropW, cropH, 0, 0, spec.width, spec.height);

    const toBlob = (type: string, quality?: number) =>
      new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, type, quality));
    let blob = await toBlob("image/webp", spec.quality / 100);
    let ext = "webp";
    if (!blob || blob.type !== "image/webp") {
      blob = await toBlob("image/png");
      ext = "png";
    }
    if (!blob) throw new Error("图片处理失败，请重试");
    const stem = file.name.replace(/\.[^.]*$/, "") || kind;
    return new File([blob], `${stem}.${kind}.${ext}`, { type: blob.type });
  } finally {
    bitmap.close();
  }
}
