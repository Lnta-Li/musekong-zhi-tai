// One-off verification for the sendImage WebP->JPEG fallback fix
// (2026-12-14): transpiles client/src/sendImage.ts, serves it with
// send-image-fallback.html, and runs prepareImageForSend in real
// Chromium and WebKit engines — natively, and with HTMLCanvasElement
// .toBlob patched to simulate iOS Safari (WebP request -> PNG blob).
const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const { spawn } = require("node:child_process");
const ts = require("typescript");
const { chromium, webkit } = require(process.env.PLAYWRIGHT_MODULE || "playwright");

const root = process.cwd();
const src = readFileSync("client/src/sendImage.ts", "utf8");
const js = ts.transpileModule(src, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
}).outputText;

const server = spawn("bun", ["tests/send-image-server.ts"], {
  env: { ...process.env, SEND_IMAGE_JS_B64: Buffer.from(js).toString("base64") },
  stdio: "inherit",
});

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

(async () => {
  await sleep(800);
  const results = [];
  for (const [name, engine] of (process.env.ONLY_WEBKIT ? [["webkit", webkit]] : [["chromium", chromium], ["webkit", webkit]])) {
    const browser = await engine.launch();
    try {
      for (const safariSim of [false, true]) {
        const page = await browser.newPage();
        await page.goto("http://127.0.0.1:4299/");
        const r = await page.evaluate((s) => window.__run(s), safariSim);
        results.push({ engine: name, ...r });
        console.log(JSON.stringify({ engine: name, ...r }));
        // The prepared file must never be the untouched original,
        // must be WebP or JPEG, scaled to short side <= 2048, and
        // far below the 8MB single-file cap.
        assert.equal(r.sameObject, false, "returned the original file");
        assert.ok(r.outType === "image/webp" || r.outType === "image/jpeg", "unexpected type " + r.outType);
        assert.equal(Math.min(r.width, r.height), 2048, "short side not capped at 2048");
        assert.ok(r.outBytes < 8 * 1024 * 1024, "still over the 8MB cap");
        if (safariSim) assert.equal(r.outType, "image/jpeg", "Safari-sim must fall back to JPEG");
        await page.close();
      }
    } finally {
      await browser.close();
    }
  }
  console.log("ALL PASS", results.length, "cases");
  server.kill();
  process.exit(0);
})().catch((e) => { console.error(e); server.kill(); process.exit(1); });
