// Privileged host capabilities for the Muse 控制台.
//
// The only host capability the console needs is reading the two Fal
// (HappyWan) deliverable videos from the cloud computer's disk so the
// `importDeliverableVideos` action can store them as owned blobs and post
// them into the group chat as playable video messages. The handler refuses
// every path except those two known deliverable files.

import { readFile } from "node:fs/promises";
import {
definePrivilegedContracts,
definePrivilegedHandlers,
z,
} from "@hatch/space-sdk";

export const privileged = definePrivilegedContracts({
  readDeliverableFile: {
    request: z.object({ path: z.string().min(1).max(500) }),
    response: z.object({ dataBase64: z.string(), sizeBytes: z.number() }),
    capabilities: ["fs.read"],
    timeoutMs: 60000,
  },
});

const ALLOWED_PATHS = new Set([
  "/home/hatch/workspace/your_files/HappyWan-test-10s.mp4",
  "/home/hatch/workspace/your_files/HappyWan-test-10s-v2.mp4",
]);

export const privilegedHandlers = definePrivilegedHandlers(privileged, {
  async readDeliverableFile(args) {
    if (!ALLOWED_PATHS.has(args.path)) {
      throw new Error("该路径不在允许读取的成果文件清单内");
    }
    const buf = await readFile(args.path);
    return { dataBase64: buf.toString("base64"), sizeBytes: buf.length };
  },
});
