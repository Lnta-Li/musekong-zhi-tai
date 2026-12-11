// Local test loader. Transpiles modules on demand and reuses the existing CSS.
import ts from "typescript";
import { dirname, extname, join, resolve } from "node:path";
import { createRequire } from "node:module";
const root = process.cwd();
const built = resolve(process.env.MUSE_BASELINE_DIR ?? ".space-build");
const baselineSource = process.env.MUSE_BASELINE_SOURCE;
const baselineRef = process.env.MUSE_BASELINE_REF;
const index = await Bun.file(join(built, "index.html")).text();
const primary = "/client/src/main.tsx";
const bootstrap = `
const cache = new Map();
const resolutions = new Map();
function load(spec, from) {
  const key = spec + ":" + from;
  if (resolutions.has(key)) return cache.get(resolutions.get(key)).exports;
  const req = new XMLHttpRequest();
  req.open('GET','/__source?'+new URLSearchParams({spec,from}),false);
  req.send();
  if (req.status !== 200) throw new Error(req.responseText);
  const filename = req.getResponseHeader('x-test-path');
  resolutions.set(key, filename);
  if (cache.has(filename)) return cache.get(filename).exports;
  const mod = {exports:{}};
  cache.set(filename, mod);
  new Function('require','module','exports','process',req.responseText+'\\n//# sourceURL='+filename)
    ((child)=>load(child, filename),mod,mod.exports,{env:{NODE_ENV:'production'}});
  return mod.exports;
}
load('.${primary}', '/index.test.js');`;
const sourceCache = new Map();
Bun.serve({
  port: Number(process.env.MUSE_TEST_PORT ?? 4197), hostname:"127.0.0.1",
  async fetch(req) {
    const url = new URL(req.url);
    if (url.pathname === "/") {
      const html = index.replace(/<script[^>]*src=[^>]*><\/script>/g, "")
        .replace("</body>", "<script>" + bootstrap + "</script></body>");
      return new Response(html, {headers:{"content-type":"text/html"}});
    }
    if (/^\/assets\/[\w.-]+$/.test(url.pathname)) return new Response(Bun.file(join(built, url.pathname)));
    if (/^\/client\/src\/assets\/[\w.-]+$/.test(url.pathname)) return new Response(Bun.file(join(root, url.pathname)));
    if (url.pathname !== "/__source") return new Response("missing", {status:404});
    const spec = url.searchParams.get("spec")!;
    const from = url.searchParams.get("from")!;
    const caller = join(root, from);
    try {
      let resolved: string;
      try { resolved = createRequire(caller).resolve(spec); }
      catch { resolved = Bun.resolveSync(spec, dirname(caller)); }
      if (!resolved.startsWith(root + "/")) throw new Error("outside workspace");
      const relative = resolved.slice(root.length);
      if (!relative.startsWith("/client/src/") &&
          !relative.startsWith("/node_modules/") &&
          !["/server/src/version.ts", "/server/src/memberImages.ts"].includes(relative)) throw new Error("outside source-test modules");
      if (!sourceCache.has(resolved)) {
        let output = "";
        const ext = extname(resolved);
        if (/\.(png|svg|webp)$/.test(ext)) output = "module.exports="+JSON.stringify(relative);
        else if (ext !== ".css") {
          let source = await Bun.file(resolved).text();
          if (baselineSource && relative === "/client/src/App.tsx") {
            source = await Bun.file(baselineSource).text();
          } else if (baselineRef && ["/client/src/App.tsx", "/server/src/version.ts"].includes(relative)) {
            const snapshot = Bun.spawnSync(["git", "show", `${baselineRef}:${relative.slice(1)}`]);
            if (snapshot.exitCode) throw new Error(snapshot.stderr.toString());
            source = snapshot.stdout.toString();
          }
          if (relative.endsWith("/App.tsx")) {
            source = source
              .replace("export function App() {", "export function App() { globalThis.__appStart ??= performance.now(); globalThis.__appRenders++;")
              .replace("  const items = useMemo(() => {", "  globalThis.__timelineRenders++; const items = useMemo(() => {")
              .replace("function buildMarkdownHtml(body: string, names: string[]): string {", "$& globalThis.__markdownParses++;")
              .replace("  const textBubbleRef = useRef<HTMLDivElement>(null);", "$& globalThis.__rowRenders++;")
              .replace(/^import \{ actionFields \}.*$/m, "")
              .replace("actionFields<typeof Actions>()", "{}")
              .replace(/\.\.\.FIELDS\.\w+\.\w+/g, "...{}");
          }
          // The package serves CommonJS via require, with ES-module-only
          // client packages transformed on demand for this test loader.
          output = ts.transpileModule(source, {
            fileName: resolved.replace(/\.mjs$/, ".js"),
            compilerOptions:{jsx:ts.JsxEmit.ReactJSX,module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,esModuleInterop:true}
          }).outputText;
        }
        sourceCache.set(resolved,output);
      }
      return new Response(sourceCache.get(resolved), {headers:{"x-test-path":relative}});
    } catch (error) {
      return new Response(`${spec} from ${from}: ${error}`, {status:500});
    }
  }
});
