// Member image module (task 131): the single source of truth for every
// team-configured member image — avatar and profile-card cover.
//
// Why this module exists: avatars/covers are configured by the Muse team
// (not uploaded by the CEO in the UI, except his own), but they must
// still go through a real programmatic pipeline instead of being
// hardcoded as bundled client assets. The pipeline is:
//
//   1. Prepare any source image (any size / aspect ratio).
//   2. Run ops/set-member-image.py <avatar|cover> <image> — it center-
//      crops to the target aspect ratio FIRST, then resizes to the
//      exact spec size, then encodes medium-high-quality WebP. No AI
//      hand-tuning involved; the script is deterministic.
//   3. Store the result through the setMemberImage action (or the
//      legacy setCeoAvatar / setCeoCover / setMemberCover /
//      setAssistantAvatar wrappers, which all funnel through here):
//      bytes go to blob storage and the blob key is associated with
//      the member row (members.avatar_blob_key / cover_blob_key), so
//      the image is data, never code.
//
// The client imports the spec constants from this file for its own
// canvas-based preprocessing of CEO/assistant uploads, so UI uploads
// and team-script uploads land at exactly the same dimensions. The
// Python script carries its own copy of the numbers (it cannot import
// TypeScript); keep the two in sync — the server-side validation below
// rejects anything off-spec, so drift fails loudly instead of silently
// storing a wrong-sized image.
//
// Spec derivation (audited against client/src/App.tsx, 2026-12-11):
//   - Avatar display sizes: 80px on the profile card (the maximum),
//     44px in the sidebar / settings, 36px in chat rows and typing
//     rows, 30px in the @ picker. Maximum = 80 CSS px, square (1:1).
//   - Cover display size: the profile sheet is max-w-lg (512 CSS px)
//     and the cover banner is a fixed 208 CSS px tall, bleeding to the
//     sheet's full width. Maximum = 512x208 CSS px (32:13), rendered
//     object-cover at object-position 50% 30%.
//   Stored size = maximum display size x2, the minimum that stays
//   sharp on retina / high-DPI phone screens (an 80px file shown at
//   80 CSS px on a 2x screen is upscaled 2x and visibly soft). That
//   gives avatar 160x160 and cover 1024x416 — still tiny files once
//   WebP-compressed, and never larger than the UI can actually show.

export type MemberImageKind = "avatar" | "cover";

export const MEMBER_IMAGE_SPECS: Record<
  MemberImageKind,
  {
    /** Stored pixel size (maximum display size x2 for high-DPI). */
    width: number;
    height: number;
    /** Largest size the UI ever displays, in CSS px. */
    displayWidth: number;
    displayHeight: number;
    /** WebP encode quality: medium-high. */
    quality: number;
    /** Default crop focus (0..1); cover matches object-position 50% 30%. */
    focusX: number;
    focusY: number;
  }
> = {
  avatar: {
    width: 160,
    height: 160,
    displayWidth: 80,
    displayHeight: 80,
    quality: 82,
    focusX: 0.5,
    focusY: 0.5,
  },
  cover: {
    width: 1024,
    height: 416,
    displayWidth: 512,
    displayHeight: 208,
    quality: 82,
    focusX: 0.5,
    focusY: 0.3,
  },
};

/** Blob key for a freshly stored member image. Always .webp-named by
 *  the script/client pipeline; the extension follows the actual mime
 *  for the rare exact-size PNG/JPEG fallback (see validate below). */
export function memberImageBlobKey(
  kind: MemberImageKind,
  owner: string,
  mimeType: string,
): string {
  const ext =
    mimeType === "image/webp"
      ? "webp"
      : mimeType === "image/png"
        ? "png"
        : mimeType === "image/jpeg"
          ? "jpg"
          : "img";
  const folder = kind === "avatar" ? "avatars" : "covers";
  return `${folder}/${owner}-${Date.now()}.${ext}`;
}

/**
 * Read pixel dimensions from a WebP / PNG / JPEG header without any
 * image library. Returns null when the format is not recognized.
 */
export function imageDimensions(
  bytes: Uint8Array,
): { width: number; height: number; format: string } | null {
  const u16le = (o: number) => (bytes[o] ?? 0) | ((bytes[o + 1] ?? 0) << 8);
  const u24le = (o: number) =>
    (bytes[o] ?? 0) | ((bytes[o + 1] ?? 0) << 8) | ((bytes[o + 2] ?? 0) << 16);
  const u32be = (o: number) =>
    ((bytes[o] ?? 0) << 24) |
    ((bytes[o + 1] ?? 0) << 16) |
    ((bytes[o + 2] ?? 0) << 8) |
    (bytes[o + 3] ?? 0);
  const tag = (o: number, n: number) =>
    String.fromCharCode(...bytes.subarray(o, o + n));

  // PNG: IHDR width/height are big-endian u32 at offsets 16/20.
  if (bytes.length >= 24 && tag(1, 3) === "PNG") {
    return { width: u32be(16), height: u32be(20), format: "png" };
  }
  // WebP: RIFF....WEBP + VP8 / VP8L / VP8X chunk.
  if (bytes.length >= 30 && tag(0, 4) === "RIFF" && tag(8, 4) === "WEBP") {
    const chunk = tag(12, 4);
    if (chunk === "VP8X") {
      // Canvas size stored minus one, 24-bit LE at 24/27.
      return { width: u24le(24) + 1, height: u24le(27) + 1, format: "webp" };
    }
    if (chunk === "VP8L") {
      // 14-bit width-1 / height-1 packed after the 0x2f signature byte.
      const b0 = bytes[21] ?? 0;
      const b1 = bytes[22] ?? 0;
      const b2 = bytes[23] ?? 0;
      const b3 = bytes[24] ?? 0;
      const width = 1 + (((b1 & 0x3f) << 8) | b0);
      const height = 1 + (((b3 & 0x0f) << 10) | (b2 << 2) | ((b1 & 0xc0) >> 6));
      return { width, height, format: "webp" };
    }
    if (chunk === "VP8 ") {
      // Lossy keyframe: 14-bit dimensions at offsets 26/28.
      return {
        width: u16le(26) & 0x3fff,
        height: u16le(28) & 0x3fff,
        format: "webp",
      };
    }
    return null;
  }
  // JPEG: walk segments to the start-of-frame marker.
  if (bytes.length >= 4 && bytes[0] === 0xff && bytes[1] === 0xd8) {
    let o = 2;
    while (o + 9 < bytes.length) {
      if (bytes[o] !== 0xff) break;
      const marker = bytes[o + 1] ?? 0;
      const len = ((bytes[o + 2] ?? 0) << 8) | (bytes[o + 3] ?? 0);
      if (marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc) {
        const height = ((bytes[o + 5] ?? 0) << 8) | (bytes[o + 6] ?? 0);
        const width = ((bytes[o + 7] ?? 0) << 8) | (bytes[o + 8] ?? 0);
        return { width, height, format: "jpeg" };
      }
      if (len < 2) break;
      o += 2 + len;
    }
    return null;
  }
  return null;
}

/**
 * Enforce the spec at the storage boundary: exact stored dimensions,
 * WebP (the script/client pipeline output). An exact-size PNG/JPEG is
 * accepted only as a fallback for browsers whose canvas cannot encode
 * WebP — the crop/resize has still happened, only the codec differs.
 * Anything else is rejected with the remedy in the message, so a raw
 * unprocessed image can never silently land in the database.
 */
export function validateMemberImage(
  kind: MemberImageKind,
  bytes: Uint8Array,
  mimeType: string,
): void {
  const spec = MEMBER_IMAGE_SPECS[kind];
  const label = kind === "avatar" ? "头像" : "资料卡背景图";
  if (!mimeType.startsWith("image/")) {
    throw new Error(`${label}必须是图片文件`);
  }
  const dims = imageDimensions(bytes);
  if (!dims) {
    throw new Error(
      `${label}格式无法识别：请先用 ops/set-member-image.py ${kind} <图片> 处理成 ${spec.width}x${spec.height} WebP 再设置`,
    );
  }
  if (dims.width !== spec.width || dims.height !== spec.height) {
    throw new Error(
      `${label}尺寸须为 ${spec.width}x${spec.height}（当前 ${dims.width}x${dims.height}）：请先用 ops/set-member-image.py ${kind} <图片> 自动裁切缩放压缩再设置，不要直接传原图`,
    );
  }
  if (dims.format !== "webp" && dims.format !== "png" && dims.format !== "jpeg") {
    throw new Error(`${label}须为 WebP 格式（当前 ${dims.format}）`);
  }
}
