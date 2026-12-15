// Host-side image thumbnail generation (fix, CEO 2026-12-15).
//
// Why this exists: chat-bubble thumbnails (task 162) were only ever
// STORED by the server, never generated — storeFile kept whatever
// file.thumbnail the caller happened to carry. The CEO's client
// always carries one (canvas pipeline at pick time), but member
// deliverables arrive through memberPostMedia calls made by Muse
// subprocesses, and nothing required or produced a thumbnail on
// that path: every large member-delivered image (the winter-solstice
// posters, the seal cutout) landed with media_thumb_blob_key NULL
// and rendered its multi-megabyte original in the bubble forever.
// The server now guarantees the thumbnail itself: storeFile falls
// back to makeImageThumbnail whenever an image arrives without a
// usable carried thumbnail, and backfillMissingThumbnails repairs
// rows stored before the guarantee via makeStoredImageThumbnail.
//
// Generation mirrors the client spec exactly: longest side 640px,
// WebP quality ~0.52, EXIF orientation applied, animated images
// flatten to their first frame. Python/PIL does the work (present
// on the host); GraphicsMagick is the fallback. Any failure returns
// a null thumbnail — a missing thumbnail must never fail the send
// or delivery that carries the original.

import { execFile } from "node:child_process";
import { mkdtemp, readFile, rm, stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  definePrivilegedContracts,
  definePrivilegedHandlers,
  z,
} from "@hatch/space-sdk";

export const privileged = definePrivilegedContracts({
  makeImageThumbnail: {
    request: z.object({
      dataBase64: z.string().min(1).max(50_000_000),
    }),
    response: z.object({
      thumbnailBase64: z.string().nullable(),
    }),
    timeoutMs: 30_000,
  },
  makeStoredImageThumbnail: {
    request: z.object({
      spaceDir: z.string().min(1).max(500),
      blobKey: z.string().min(1).max(500),
    }),
    response: z.object({
      thumbnailBase64: z.string().nullable(),
    }),
    timeoutMs: 30_000,
  },
});

// One script, two modes:
//   bytes <in> <out>            — thumbnail the file at <in>
//   blob <spaceDir> <key> <out> — resolve <key> in the artifact's
//                                 blob index (read-only) and
//                                 thumbnail the stored object file
// Both write a WebP thumbnail to <out>; any problem exits non-zero
// and the caller reports a null thumbnail.
const THUMBNAIL_SCRIPT = `
import sys

def thumb(in_path, out_path):
    from PIL import Image, ImageOps
    im = Image.open(in_path)
    im = ImageOps.exif_transpose(im)
    if im.mode not in ("RGB", "RGBA"):
        keep_alpha = im.mode in ("P", "LA") or "transparency" in im.info
        im = im.convert("RGBA" if keep_alpha else "RGB")
    im.thumbnail((640, 640), Image.LANCZOS)
    im.save(out_path, "WEBP", quality=52, method=4)

mode = sys.argv[1]
if mode == "blob":
    import sqlite3
    space_dir, blob_key, out_path = sys.argv[2], sys.argv[3], sys.argv[4]
    conn = sqlite3.connect("file:" + space_dir + "/blobs/index.sqlite?mode=ro", uri=True)
    row = conn.execute("SELECT object_id FROM blobs WHERE key = ?", (blob_key,)).fetchone()
    conn.close()
    if not row:
        sys.exit(3)
    oid = row[0]
    thumb(space_dir + "/blobs/objects/" + oid[:2] + "/" + oid, out_path)
else:
    thumb(sys.argv[2], sys.argv[3])
`;

function runThumbnailScript(args: string[]): Promise<void> {
  return new Promise((resolve, reject) => {
    execFile(
      "python3",
      ["-c", THUMBNAIL_SCRIPT, ...args],
      { timeout: 25_000, maxBuffer: 1024 * 1024 },
      (error) => (error ? reject(error) : resolve()),
    );
  });
}

function runGraphicsMagick(inPath: string, outPath: string): Promise<void> {
  return new Promise((resolve, reject) => {
    execFile(
      "gm",
      ["convert", inPath, "-auto-orient", "-resize", "640x640>", "-quality", "52", outPath],
      { timeout: 25_000, maxBuffer: 1024 * 1024 },
      (error) => (error ? reject(error) : resolve()),
    );
  });
}

/** Thumbnail one image file on disk; returns its WebP bytes or null. */
async function thumbnailFile(inPath: string, workDir: string): Promise<Buffer | null> {
  const outPath = join(workDir, "thumb.webp");
  try {
    await runThumbnailScript(["bytes", inPath, outPath]);
  } catch {
    try {
      await runGraphicsMagick(inPath, outPath);
    } catch {
      return null;
    }
  }
  try {
    const bytes = await readFile(outPath);
    return bytes.length > 0 ? bytes : null;
  } catch {
    return null;
  }
}

export const privilegedHandlers = definePrivilegedHandlers(privileged, {
  async makeImageThumbnail(args) {
    let workDir: string | null = null;
    try {
      workDir = await mkdtemp(join(tmpdir(), "muse-thumb-"));
      const inPath = join(workDir, "original");
      await writeFile(inPath, Buffer.from(args.dataBase64, "base64"));
      const bytes = await thumbnailFile(inPath, workDir);
      return { thumbnailBase64: bytes ? bytes.toString("base64") : null };
    } catch {
      return { thumbnailBase64: null };
    } finally {
      if (workDir) await rm(workDir, { recursive: true, force: true }).catch(() => {});
    }
  },

  async makeStoredImageThumbnail(args) {
    let workDir: string | null = null;
    try {
      workDir = await mkdtemp(join(tmpdir(), "muse-thumb-"));
      const outPath = join(workDir, "thumb.webp");
      try {
        await runThumbnailScript(["blob", args.spaceDir, args.blobKey, outPath]);
      } catch {
        // PIL path failed (or the blob could not be resolved):
        // resolve the object path here and retry with gm.
        const { Database } = await import("bun:sqlite");
        const index = new Database(join(args.spaceDir, "blobs", "index.sqlite"), { readonly: true });
        try {
          const row = index
            .query("SELECT object_id FROM blobs WHERE key = ?")
            .get(args.blobKey) as { object_id: string } | null;
          if (!row) return { thumbnailBase64: null };
          const objectPath = join(
            args.spaceDir,
            "blobs",
            "objects",
            row.object_id.slice(0, 2),
            row.object_id,
          );
          if (!(await stat(objectPath)).isFile()) return { thumbnailBase64: null };
          await runGraphicsMagick(objectPath, outPath);
        } finally {
          index.close();
        }
      }
      const bytes = await readFile(outPath);
      return { thumbnailBase64: bytes.length > 0 ? bytes.toString("base64") : null };
    } catch {
      return { thumbnailBase64: null };
    } finally {
      if (workDir) await rm(workDir, { recursive: true, force: true }).catch(() => {});
    }
  },
});
