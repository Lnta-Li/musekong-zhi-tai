const assert = require('node:assert/strict');
const { readFileSync, readdirSync } = require('node:fs');
const { join } = require('node:path');
const { gzipSync } = require('node:zlib');
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'playwright');

const artifact = process.env.MUSE_BASELINE_DIR || '.space-build';
const published = process.env.MUSE_STARTUP_PUBLISHED === '1';
const compareOnly = process.env.MUSE_COMPARE_ONLY === '1' || published;
const loader = 'http://127.0.0.1:' + (process.env.MUSE_TEST_PORT || 4197);
const blobKeys = process.env.MUSE_STARTUP_BLOB_KEYS === '1';
const origin = blobKeys ? 'http://localhost' : 'http://startup.test';
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
const epoch = Date.now() - 120_000;
const members = ['ceo', 'gm', 'tool', 'tool'].map((role, i) => ({
  id: i + 1, role, name: '成员 ' + (i + 1), title: '', department: '', color: '#676780',
  status: 'idle', quotas: [], accountStats: [], initials: String(i + 1),
  avatarUrl: i < 3 ? '/fixture/avatar/' + i : null, avatarKey: i === 3 ? 'logo-doubao' : null,
  coverUrl: '/fixture/cover/' + i,
  ...(blobKeys ? { avatarBlobKey: i < 3 ? 'avatar-' + i : null, coverBlobKey: 'cover-' + i } : {}),
}));
const messages = Array.from({ length: 50 }, (_, i) => ({
  id: i + 1, senderId: i % 4 + 1, kind: 'chat', createdAt: new Date(epoch + i * 1000).toISOString(),
  assistantNo: null, taskId: null, replyTo: null, mentions: { all: false, ids: [] },
  body: i % 9 === 2 ? '' : ('### Startup **message ' + (i + 1) + '**\n\n- First\n- Second\n\n').repeat(25),
  media: i % 9 === 2 ? { kind: 'image', name: 'startup.webp', mime: 'image/webp', url: '/fixture/media/' + i, ...(blobKeys ? { blobKey: 'media-' + i } : {}) } : null,
}));
const snapshot = {
  members, messages, tasks: [], stageEvents: [], typingSignals: [], escalations: [], commands: [],
  discipline: 'fixture', hasMoreMessages: false, enterToSend: false, syncAppTasks: false,
  showStageBar: true, relayContextCount: 20, autoAcceptHours: 24, staleCheckSecs: 30, infiniteChatDelaySecs: 30, infiniteChatEnabled: false, infiniteChatSessionId: 0, assistantAvatarUrl: null,
};
const fresh = { ...snapshot, messages: [{ ...messages[0], body: messages[0].body + '\n\nFresh snapshot' }, ...messages.slice(1)] };
const payload = JSON.stringify({ data: fresh });
const seed = JSON.stringify({ savedAt: Date.now() - 1000, state: snapshot });
const assets = readdirSync(join(artifact, 'assets')).map(name => {
  const body = readFileSync(join(artifact, 'assets', name));
  return { name, bytes: body.length, gzip: gzipSync(body).length };
});
const avatar = readFileSync('client/src/assets/avatar-assistant.webp');
const network = async (bytes, latency = 150) => sleep(latency + bytes * 1000 / (200 * 1024));

(async () => {
  const browser = await chromium.launch();
  console.log(JSON.stringify({ mode: published ? 'existing artifact' : 'source', chromium: browser.version(),
    payloadBytes: Buffer.byteLength(payload), cacheBytes: Buffer.byteLength(seed), chunks: assets.filter(x => x.name.endsWith('.js')) }));
  try {
    const imageCacheContext = blobKeys ? await browser.newContext({ viewport: { width: 1150, height: 820 } }) : null;
    for (const warm of [false, true]) {
      const page = imageCacheContext ? await imageCacheContext.newPage() : await browser.newPage({ viewport: { width: 1150, height: 820 } });
      const session = await page.context().newCDPSession(page);
      await session.send('Performance.enable');
      await session.send('Emulation.setCPUThrottlingRate', { rate: 4 });
      const fetched = [];
      const pageErrors = [];
      page.on('pageerror', error => pageErrors.push(error.message));
      await page.addInitScript(({ warm, seed }) => {
        if (window !== window.top) return;
        window.__appRenders = window.__timelineRenders = window.__rowRenders = window.__markdownParses = 0;
        if (warm) localStorage.setItem('muse-console-state-v3', seed);
        window.probe = { parses: {}, fcp: null, seen: null, ready: null, firstState: null, paints: [], objectUrls: 0 };
        const createObjectURL = URL.createObjectURL;
        URL.createObjectURL = function (blob) {
          window.probe.objectUrls++;
          return createObjectURL.call(this, blob);
        };
        const parse = JSON.parse;
        JSON.parse = function (raw, ...args) {
          const start = performance.now();
          const result = parse.call(this, raw, ...args);
          if (typeof raw === 'string' && raw.includes('"messages"') && raw.includes('"savedAt"')) {
            window.probe.parses.cache = performance.now() - start;
          }
          return result;
        };
        const json = Response.prototype.json;
        Response.prototype.json = async function () {
          if (!this.url.endsWith('/actions')) return json.call(this);
          const raw = await this.text();
          const start = performance.now();
          const result = parse(raw);
          if (result.data?.messages && window.probe.firstState == null) {
            window.probe.parses.state = performance.now() - start;
            window.probe.firstState = performance.now();
          }
          return result;
        };
        const fetchAction = window.fetch;
        window.fetch = function (...args) {
          if (typeof args[1]?.body === 'string' && args[1].body.includes('"getState"')) {
            window.probe.stateRequest ??= performance.now();
          }
          return fetchAction.apply(this, args);
        };
        new PerformanceObserver(list => {
          const first = list.getEntries().find(entry => entry.name === 'first-contentful-paint');
          if (first) window.probe.fcp = first.startTime;
        }).observe({ type: 'paint', buffered: true });
        const frame = () => {
          const scroller = document.querySelector('.chat-scrollbar');
          const latest = document.querySelector('[data-message-id="50"]');
          const input = document.querySelector('#composer');
          if (scroller?.style.visibility === 'visible' && latest) {
            const rect = latest.getBoundingClientRect();
            const view = scroller.getBoundingClientRect();
            if (rect.bottom > view.top && rect.top < view.bottom) {
              const gap = scroller.scrollHeight - scroller.clientHeight - scroller.scrollTop;
              window.probe.seen ??= performance.now();
              if (window.probe.paints.length < 8) window.probe.paints.push(gap);
              if (input?.checkVisibility() && !input.disabled && !input.closest('[inert]')) {
                window.probe.ready ??= performance.now();
              }
            }
          }
          requestAnimationFrame(() => setTimeout(frame, 0));
        };
        requestAnimationFrame(() => setTimeout(frame, 0));
      }, { warm, seed });
      await page.route('**/*', async route => {
        const url = new URL(route.request().url());
        if (url.origin !== origin) return route.abort();
        if (url.pathname === '/actions') {
          const { action } = route.request().postDataJSON();
          const body = action === 'getState' ? payload : JSON.stringify({ data: { stamp: '1' } });
          await network(gzipSync(body).length);
          return route.fulfill({ contentType: 'application/json', body });
        }
        if (url.pathname.startsWith('/fixture/')) {
          const image = { url: url.pathname, bytes: avatar.length };
          fetched.push(image);
          await network(avatar.length);
          image.fulfilledAt = Date.now();
          return route.fulfill({ contentType: 'image/webp', body: avatar });
        }
        if (published) {
          const path = url.pathname === '/' ? 'index.html' : url.pathname.slice(1);
          if (!/^(index\.html|assets\/[\w.-]+)$/.test(path)) return route.abort();
          const raw = readFileSync(join(artifact, path));
          const ext = path.split('.').at(-1);
          const mime = { js: 'text/javascript', css: 'text/css', html: 'text/html', png: 'image/png', svg: 'image/svg+xml', webp: 'image/webp' }[ext];
          const image = mime?.startsWith('image/') ? { url: path, bytes: raw.length } : null;
          if (image) fetched.push(image);
          await network(image ? raw.length : gzipSync(raw).length);
          if (image) image.fulfilledAt = Date.now();
          const body = ext === 'js' ? [
            `(window.chunkExecution ??= {})[${JSON.stringify(path)}] = performance.now();\n`,
            raw.toString(),
            `\nwindow.chunkExecution[${JSON.stringify(path)}] = performance.now() - window.chunkExecution[${JSON.stringify(path)}];`,
          ].join('') : raw;
          return route.fulfill({ body, contentType: mime });
        }
        const res = await fetch(loader + url.pathname + url.search);
        const body = Buffer.from(await res.arrayBuffer());
        const image = /\.(png|svg|webp)$/.test(url.pathname) ? { url: url.pathname, bytes: body.length } : null;
        if (image) fetched.push(image);
        if (!url.pathname.startsWith('/__source')) await network(body.length);
        if (image) image.fulfilledAt = Date.now();
        return route.fulfill({ status: res.status, headers: Object.fromEntries(res.headers), body });
      });
      await page.goto(origin, { waitUntil: 'domcontentloaded', timeout: 90000 });
      try {
        await page.waitForFunction(allowCacheOnly =>
          window.probe.ready != null && window.probe.paints.length === 8 &&
          (allowCacheOnly || window.probe.firstState != null), published && warm);
      } catch (error) {
        console.error({ warm, pageErrors, ...(await page.evaluate(() => ({
          probe: window.probe, text: document.body.innerText.slice(0, 200),
          resources: performance.getEntriesByType('resource').slice(-10).map(entry => entry.name),
        }))) });
        throw error;
      }
      const keyStart = Date.now();
      await page.locator('#composer').press('a');
      assert.equal(await page.locator('#composer').inputValue(), 'a');
      const keyRoundTripMs = Date.now() - keyStart;
      await sleep(1200);
      const measures = await page.evaluate(() => ({ ...window.probe, timeOrigin: performance.timeOrigin, appStart: window.__appStart, renders: window.__appRenders,
        timelineRenders: window.__timelineRenders, markdown: window.__markdownParses }));
      const cdp = Object.fromEntries((await session.send('Performance.getMetrics')).metrics.map(m => [m.name, m.value]));
      const scriptMs = published ? await page.evaluate(sources => {
        const compile = {};
        for (const [name, source] of sources) {
          const started = performance.now();
          try {
            // Parse the original chunk in isolation. V8 can still lazily
            // compile function bodies when executing the module itself.
            new Function(source);
            compile[name] = performance.now() - started;
          } catch {
            compile[name] = null; // Future chunks may require module syntax.
          }
        }
        return { compile, execute: window.chunkExecution };
      }, assets.filter(asset => asset.name.endsWith('.js')).map(({ name }) =>
        [name, readFileSync(join(artifact, 'assets', name), 'utf8')])) : {};
      console.log(JSON.stringify({ warm, ...measures, keyRoundTripMs, scriptMs, totalScriptMs: cdp.ScriptDuration * 1000,
        images: fetched.map(({ fulfilledAt, ...image }) => ({ ...image, fulfilledMs: fulfilledAt - measures.timeOrigin })), imagesBytes: fetched.reduce((sum, row) => sum + row.bytes, 0), pageErrors }));
      assert.ok(!pageErrors.length, pageErrors.join('\n'));
      if (!compareOnly) assert.ok(measures.paints.every(gap => gap <= 2), 'first visible frames are pinned to the bottom');
      const startupImages = fetched.slice();
      await page.locator('[data-message-id="1"]').scrollIntoViewIfNeeded();
      if (!published || measures.firstState != null) {
        await page.waitForFunction(() => document.querySelector('[data-message-id="1"] .md-body')?.textContent.includes('Fresh snapshot'));
      }
      if (blobKeys) {
        if (!compareOnly) {
          assert.ok(!startupImages.some(image => image.url.startsWith('/fixture/media/')),
            'offscreen cached thumbnails must not issue startup requests');
          if (warm) assert.ok(!startupImages.some(image => image.url.startsWith('/fixture/avatar/')),
            'warm uploaded avatars come from Cache Storage');
        }
        const historyImage = page.locator('[data-message-id="3"] img[alt="startup.webp"]');
        await historyImage.scrollIntoViewIfNeeded();
        await page.waitForFunction(() => document.querySelector('[data-message-id="3"] img[alt="startup.webp"]')?.naturalWidth > 0);
      }
      await page.close();
    }
  } finally {
    await browser.close();
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
