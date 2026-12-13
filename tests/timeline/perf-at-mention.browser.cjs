// Runtime perf recorder for the "@member send -> freeze/white-screen" report.
//
// Loads the current client source through tests/timeline/source-server.ts
// (same mock-action approach as app.browser.cjs), replays one realistic
// @-mention round trip at real data magnitude, and records per step:
// longtask / long-animation-frame, event-loop delay (25ms ticker),
// rAF gaps, App/Timeline/row render counts, markdown parses,
// getState/getChangeStamp counts + payload bytes, image requests,
// JS heap (CDP + performance.memory peak), DOM nodes, layout/style,
// localStorage writes + large JSON.stringify/parse cost.
//
// Data magnitude (server caps): 50 messages (heavy markdown, tables, code,
// 8 images with blob keys + re-signed URLs per snapshot), 60 tasks,
// 300 stage events, 11 members with quotas/profile notes, long discipline.
// Steps are spaced seconds apart like the real report (first freeze a few
// seconds after send, second a few seconds later), with idle windows so
// delayed work (state-cache write at +1500ms/idle, markdown queue, image
// decode, stamp poll) is attributed to the window it lands in.
//
// Usage (repo root):
// PLAYWRIGHT_MODULE=/path/to/playwright node tests/timeline/perf-at-mention.browser.cjs
// Env: PERF_CPU_RATES=4,10 (default), PERF_VIEWPORT=desktop|mobile,
// PERF_PORT=4199, PERF_BULK=0 to skip the bulk-replacement control,
// PERF_JSON=/tmp/out.json to also write raw JSON.
// The script starts source-server.ts itself if nothing listens on PERF_PORT.
// No real data is touched: every action is mocked, state is synthetic.
const { spawn} = require('node:child_process');
const { writeFileSync, readFileSync} = require('node:fs');
const { deflateSync} = require('node:zlib');
const { chromium} = require(process.env.PLAYWRIGHT_MODULE || 'playwright');

const PORT = Number(process.env.PERF_PORT || 4199);
const source = 'http://127.0.0.1:' + PORT;
const fixture = 'http://muse.test';
const rates = (process.env.PERF_CPU_RATES || '4,10').split(',').map(Number);
const mobile = process.env.PERF_VIEWPORT === 'mobile';
const built = process.env.PERF_BUILT === '1'; // serve .space-build bundle; render counters unavailable
const wait = ms => new Promise(r => setTimeout(r, ms));
const epoch = Date.now() - 200 * 60_000; // all fixture rows in the past
const date = id => new Date(epoch + id * 60_000).toISOString();

/* ---------------- synthetic data at real magnitude ---------------- */
const MD_BLOCK = [
'### 阶段汇报 **重点** 与 `code`',
'',
'正文段落，包含 [链接](https://example.com) 与 **加粗**、*斜体*、~~删除~~，以及一段足够长的中文说明文字用来撑起真实量级。'.repeat(2),
'',
'| 指标 | 数值 | 说明 |',
'| --- | ---: | --- |',
'| 长任务 | 393ms | 4x 降速 |',
'| 堆内存 | 16.9MiB | 回复后 |',
'| DOM | 7037 | 元素 |',
'',
'- 第一项：渲染与布局',
'- 第二项：图片解码与缓存',
' - 子项：objectURL',
'- 第三项：轮询与失效通知',
'',
'```ts',
'export function sample(step: string) {',
' return { step, at: performance.now()};',
'}',
'```',
'',
'> 引用一段成员原话，保持完整呈现，不总结不修饰。',
'',
].join('\n');
const bodyFor = (id, reps) => ('## 消息 ' + id + '\n\n' + MD_BLOCK.repeat(reps)).slice(0, 9000);

let urlVersion = 0; // every getState re-signs blob URLs in production
const signed = (kind, key) => `/fixture/${kind}/${key}?sig=${urlVersion}-${key}`;
const message = (id, over = {}) => ({
id, senderId: 2 + (id % 9), assistantNo: id % 3? null: 1 + (id % 5),
kind: 'chat', createdAt: date(id), taskId: null,
body: bodyFor(id, 1 + (id % 5)), // ~1.5KB..7.5KB markdown
replyTo: id % 7 === 0? { id: id - 3, senderName: '成员', snippet: '被引用内容摘要'.repeat(4)}: null,
media: null, mentions: { all: false, ids: id % 6 === 0? [3]: []},
...over,
});
const imageMessage = id => message(id, {
body: id % 2? '图片成果如下，细节见图。'.repeat(3): '',
media: {
kind: 'image', name: `shot-${id}.png`, mime: 'image/png',
url: signed('media', 'media-' + id), blobKey: 'media-' + id,
},
});
const task = (id, over = {}) => ({
id, title: '任务 ' + id + '：控制台卡死排查与性能记录，含长标题撑量级',
detail: '', dispatchContext: null, assigneeId: 2 + (id % 9), assistantNo: 1 + (id % 5),
status: ['done', 'reviewing', 'working', 'queued', 'blocked'][id % 5],
progress: (id * 7) % 101, result: '', reports: [],
createdAt: date(id), updatedAt: date(100 + id),
reviewingSince: id % 5 === 1? date(90 + id): null,
autoAcceptAt: id % 5 === 1? date(200 + id): null,
boardOrder: -id * 1024,
...over,
});
const member = (id, name, role) => ({
id, name, role, department: '部门' + id, title: '工程师 ' + id,
capabilities: '能力说明'.repeat(30), initials: name.slice(0, 1), color: '#676780',
avatarKey: null, avatarUrl: signed('avatar', 'avatar-' + id), avatarBlobKey: 'avatar-' + id,
coverUrl: signed('cover', 'cover-' + id), coverBlobKey: 'cover-' + id,
profileNote: '员工卡接入与人格备注。'.repeat(60), // ~660 chars, stripped in cache write
platformKind: 'web', platformUrl: 'https://example.com', status: 'idle',
credentialStatus: 'ok', credentialNote: '凭证说明'.repeat(20),
accountStats: [{ label: '粉丝', value: '14,151'}, { label: '总播放', value: '117.8万'}],
accountStatsUpdatedAt: date(50),
quotas: [0, 1].map(i => ({
id: id * 10 + i, label: '额度' + i, kind: 'percent', total: 100, used: 40 + i,
unit: '%', resetNote: '每日 03:00 更新', updatedAt: date(60),
})),
activeTask: null,
});
const NAMES = ['用户', 'Muse', 'Gemini', 'Fal', 'MiniMax', 'Codex CLI', 'DeepSeek', '豆包', '哔哩哔哩', 'ChatGPT', '成员甲'];
function initialState() {
const messages = Array.from({ length: 50}, (_, i) => {
const id = 51 + i;
if (id % 6 === 2) return imageMessage(id); // 8 images in window
if (id % 8 === 3) return message(id, { kind: 'assignment', taskId: id - 40, body: ''});
return message(id);
});
// 300 stage events (server cap), spread over the visible window.
const stages = ['triaged', 'dispatching', 'waiting', 'done'];
const stageEvents = Array.from({ length: 300}, (_, i) => ({
id: i + 1, messageId: 51 + (i % 50), assistantNo: 1 + (i % 5),
stage: stages[i % 4], detail: '', createdAt: date(51 + (i % 50)),
}));
return {
members: NAMES.map((n, i) => member(i + 1, n, i === 0? 'ceo': i === 1? 'gm': 'tool')),
messages, hasMoreMessages: true,
tasks: Array.from({ length: 60}, (_, i) => task(60 - i)),
commands: Array.from({ length: 9}, (_, i) => ({
token: '', name: '口令' + i, kind: 'chat', description: '说明'.repeat(40),
})),
discipline: '中转纪律条文。'.repeat(900), // ~7.2KB standing text in every snapshot
enterToSend: false, syncAppTasks: false, showStageBar: true,
relayContextCount: 20, autoAcceptHours: 24, staleCheckSecs: 30, infiniteChatDelaySecs: 30, infiniteChatEnabled: false, infiniteChatSessionId: 0,
typingSignals: [], stageEvents, assistantAvatarUrl: signed('avatar', 'assistant'),
assistantAvatarBlobKey: 'assistant', escalations: [],
};
}

/* ---------------- generated photo-size PNGs (decode cost) ---------------- */
function png(width, height, seed) {
const crcTable = png.table??= Array.from({ length: 256}, (_, n) => {
let c = n; for (let k = 0; k < 8; k++) c = c & 1? 0xedb88320 ^ (c >>> 1): c >>> 1; return c >>> 0;
});
const crc = buf => { let c = 0xffffffff; for (const b of buf) c = crcTable[(c ^ b) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0;};
const chunk = (type, data) => {
const len = Buffer.alloc(4); len.writeUInt32BE(data.length);
const body = Buffer.concat([Buffer.from(type), data]);
const sum = Buffer.alloc(4); sum.writeUInt32BE(crc(body));
return Buffer.concat([len, body, sum]);
};
const ihdr = Buffer.alloc(13);
ihdr.writeUInt32BE(width, 0); ihdr.writeUInt32BE(height, 4);
ihdr[8] = 8; ihdr[9] = 2; // 8-bit RGB
const raw = Buffer.alloc(height * (1 + width * 3));
let s = seed;
const rnd = () => (s = (s * 1103515245 + 12345) & 0x7fffffff) >> 8;
for (let y = 0; y < height; y++) {
let o = y * (1 + width * 3) + 1;
for (let x = 0; x < width; x++) { // 8px block noise: photo-like entropy, real decode
const bx = x >> 3, by = y >> 3;
raw[o++] = (bx * 37 + by * 17 + seed) & 255;
raw[o++] = (bx * 11 + by * 53) & 255;
raw[o++] = (bx * 71 + by * 7 + ((bx ^ by) & 15) * 9) & 255;
}
void rnd;
}
return Buffer.concat([
Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
chunk('IHDR', ihdr), chunk('IDAT', deflateSync(raw, { level: 6})), chunk('IEND', Buffer.alloc(0)),
]);
}
const MEDIA_PNG = png(1600, 1200, 7);
const AVATAR_WEBP = readFileSync('client/src/assets/avatar-assistant.webp');

/* ---------------- in-page instrumentation ---------------- */
const INIT = () => {
window.__appRenders = 0; window.__timelineRenders = 0;
window.__markdownParses = 0; window.__rowRenders = 0;
const P = window.__perf = {
long: [], loaf: [], loop: [], frames: [], heapPeak: 0, heapSamples: 0,
storage: [], stringify: [], parse: [], mutations: 0, mutationBatches: 0,
objectUrls: 0, input: [],
};
try {
new PerformanceObserver(l => {
for (const e of l.getEntries()) P.long.push({ at: Math.round(e.startTime), dur: Math.round(e.duration)});
}).observe({ type: 'longtask', buffered: true});
} catch {}
try {
new PerformanceObserver(l => {
for (const e of l.getEntries()) P.loaf.push({
at: Math.round(e.startTime), dur: Math.round(e.duration),
block: Math.round(e.blockingDuration || 0),
scripts: (e.scripts || []).slice(0, 3).map(s => ({
dur: Math.round(s.duration), invoker: s.invoker, src: (s.sourceURL || '').split('/').pop(),
fn: s.sourceFunctionName || '',
})),
});
}).observe({ type: 'long-animation-frame', buffered: true});
} catch {}
let lastTick = performance.now();
setInterval(() => {
const now = performance.now();
const delay = now - lastTick - 25;
if (delay > 20) P.loop.push({ at: Math.round(now), delay: Math.round(delay)});
lastTick = now;
const used = performance.memory?.usedJSHeapSize;
if (used) { P.heapSamples++; if (used > P.heapPeak) P.heapPeak = used;}
}, 25);
let lastFrame = performance.now();
const raf = now => {
const gap = now - lastFrame;
if (gap > 50) P.frames.push({ at: Math.round(now), gap: Math.round(gap)});
lastFrame = now;
requestAnimationFrame(raf);
};
requestAnimationFrame(raf);
const setItem = Storage.prototype.setItem;
Storage.prototype.setItem = function (k, v) {
const t = performance.now();
const r = setItem.call(this, k, v);
P.storage.push({ at: Math.round(t), key: String(k).slice(0, 40), bytes: String(v).length, dur: +(performance.now() - t).toFixed(1)});
return r;
};
const stringify = JSON.stringify;
JSON.stringify = function (v,...rest) {
const t = performance.now();
const r = stringify.call(this, v,...rest);
const dur = performance.now() - t;
if (typeof r === 'string' && r.length > 10000) P.stringify.push({ at: Math.round(t), bytes: r.length, dur: Math.round(dur)});
return r;
};
const parse = JSON.parse;
JSON.parse = function (raw,...rest) {
const t = performance.now();
const r = parse.call(this, raw,...rest);
if (typeof raw === 'string' && raw.length > 10000) P.parse.push({ at: Math.round(t), bytes: raw.length, dur: Math.round(performance.now() - t)});
return r;
};
const createObjectURL = URL.createObjectURL;
URL.createObjectURL = function (b) { P.objectUrls++; return createObjectURL.call(this, b);};
for (const type of ['click', 'wheel', 'pointerdown', 'keydown']) {
document.addEventListener(type, e => {
P.input.push({ type, delay: Math.round(performance.now() - e.timeStamp)});
}, true);
}
window.__perfDrain = () => {
const out = {
long: P.long.splice(0), loaf: P.loaf.splice(0), loop: P.loop.splice(0),
frames: P.frames.splice(0), storage: P.storage.splice(0),
stringify: P.stringify.splice(0), parse: P.parse.splice(0), input: P.input.splice(0),
heapPeakMiB: +(P.heapPeak / 2 ** 20).toFixed(2), objectUrls: P.objectUrls,
renders: { app: window.__appRenders, timeline: window.__timelineRenders, rows: window.__rowRenders, parses: window.__markdownParses},
dom: document.querySelectorAll('*').length,
rowsDom: document.querySelectorAll('[data-row-id]').length,
imgs: [...document.images].map(i => ({ nw: i.naturalWidth, complete: i.complete})).length,
imgsLoaded: [...document.images].filter(i => i.complete && i.naturalWidth > 0).length,
heapNowMiB: performance.memory? +(performance.memory.usedJSHeapSize / 2 ** 20).toFixed(2): null,
now: Math.round(performance.now()),
};
P.heapPeak = performance.memory?.usedJSHeapSize || 0;
return out;
};
};

/* ---------------- scenario ---------------- */
async function runRate(browser, rate) {
let state = initialState();
let stamp = 1;
const calls = {}; const callBytes = {}; const images = { count: 0, bytes: 0, byKind: {}};
const errors = []; let navigations = 0;
const context = await browser.newContext({
viewport: mobile? { width: 390, height: 844}: { width: 1150, height: 820},
isMobile: mobile, hasTouch: mobile,
deviceScaleFactor: mobile? 3: 1,
});
const page = await context.newPage();
page.on('pageerror', e => errors.push(e.message));
page.on('framenavigated', f => { if (f!== page.mainFrame()) navigations++;});
await page.addInitScript(INIT);
await page.route('**/*', async route => {
const url = new URL(route.request().url());
if (url.origin!== fixture) return route.abort();
if (url.pathname === '/host') {
return route.fulfill({
contentType: 'text/html',
body: '<iframe name="muse-console" src="/" style="position:fixed;inset:0;width:100%;height:100%;border:0"></iframe>',
});
}
if (url.pathname.startsWith('/fixture/')) {
const kind = url.pathname.split('/')[2];
const body = kind === 'media'? MEDIA_PNG: AVATAR_WEBP;
images.count++; images.bytes += body.length;
images.byKind[kind] = (images.byKind[kind] || 0) + 1;
return route.fulfill({ contentType: kind === 'media'? 'image/png': 'image/webp', body});
}
if (url.pathname === '/actions') {
const { action, args} = route.request().postDataJSON();
calls[action] = (calls[action] || 0) + 1;
let data = null;
if (action === 'getState') {
urlVersion++; // re-sign every blob URL, like production
// Rebuild signed URLs in place so structural sharing sees new strings.
data = JSON.parse(JSON.stringify(state, (k, v) =>
typeof v === 'string' && v.startsWith('/fixture/')
? v.replace(/sig=[^&]+/, 'sig=' + urlVersion): v));
// 0.2.1211-7 protocol: the snapshot carries the stamp it was read at.
data.changeStamp = String(stamp);
}
if (action === 'getChangeStamp') data = { stamp: String(stamp)};
if (action === 'getConsoleSettings') data = { discipline: state.discipline, commands: state.commands};
if (action === 'checkForUpdate') data = { hasUpdate: false, remoteVersion: ''};
if (action === 'getMessagesBefore') data = { messages: [], hasMore: false};
if (action === 'sendMessage') {
await wait(600); // server write + spawn, compressed
const row = {...message(101), senderId: 1, assistantNo: null, body: args.body, mentions: { all: false, ids: [3]}};
state = {...state, messages: [...state.messages.slice(1), row]};
stamp++;
data = { messageIds: [101]};
}
const body = JSON.stringify({ data});
callBytes[action] = (callBytes[action] || 0) + Buffer.byteLength(body);
return route.fulfill({ contentType: 'application/json', body});
}
if (built) {
const { existsSync } = require('node:fs');
const { join } = require('node:path');
const file = join('.space-build', url.pathname === '/' ? 'index.html' : url.pathname);
if (!existsSync(file)) return route.fulfill({ status: 404, body: 'missing' });
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.webp': 'image/webp', '.png': 'image/png' };
return route.fulfill({ contentType: types[file.slice(file.lastIndexOf('.'))] || 'application/octet-stream', body: readFileSync(file) });
}
const res = await fetch(source + url.pathname + url.search);
return route.fulfill({
status: res.status, headers: Object.fromEntries(res.headers),
body: Buffer.from(await res.arrayBuffer()),
});
});

const cdp = await context.newCDPSession(page);
await cdp.send('Performance.enable');
if (built && rate !== 1) await cdp.send('Emulation.setCPUThrottlingRate', { rate });

const steps = [];
let prev = null;
async function sample(label) {
const frame = page.frame({ name: 'muse-console'});
const p = await frame.evaluate(() => window.__perfDrain());
const metrics = Object.fromEntries((await cdp.send('Performance.getMetrics')).metrics.map(m => [m.name, m.value]));
const cur = {
calls: {...calls}, callBytes: {...callBytes}, images: {...images, byKind: {...images.byKind}},
renders: p.renders, objectUrls: p.objectUrls,
taskMs: metrics.TaskDuration * 1000, scriptMs: (metrics.ScriptDuration || 0) * 1000,
layoutMs: (metrics.LayoutDuration || 0) * 1000, layoutCount: metrics.LayoutCount,
styleMs: (metrics.RecalcStyleDuration || 0) * 1000, styleCount: metrics.RecalcStyleCount,
};
const d = (a, b) => Math.round((a || 0) - (b || 0));
const step = {
label, pageNowMs: p.now,
longCount: p.long.length,
longMaxMs: Math.max(0,...p.long.map(x => x.dur)),
longTotalMs: p.long.reduce((s, x) => s + x.dur, 0),
longTop: [...p.long].sort((a, b) => b.dur - a.dur).slice(0, 5),
loafMaxMs: Math.max(0,...p.loaf.map(x => x.dur)),
loafTop: [...p.loaf].sort((a, b) => b.dur - a.dur).slice(0, 3),
loopMaxMs: Math.max(0,...p.loop.map(x => x.delay)),
loopOver100: p.loop.filter(x => x.delay > 100).length,
frameGapMaxMs: Math.max(0,...p.frames.map(x => x.gap)),
frameGapsOver100: p.frames.filter(x => x.gap > 100).length,
inputMaxMs: Math.max(0,...p.input.map(x => x.delay)),
renders: prev? {
app: d(cur.renders.app, prev.renders.app), timeline: d(cur.renders.timeline, prev.renders.timeline),
rows: d(cur.renders.rows, prev.renders.rows), parses: d(cur.renders.parses, prev.renders.parses),
}: cur.renders,
getState: prev? d(cur.calls.getState, prev.calls.getState): cur.calls.getState || 0,
getStateBytes: prev? d(cur.callBytes.getState, prev.callBytes.getState): cur.callBytes.getState || 0,
getChangeStamp: prev? d(cur.calls.getChangeStamp, prev.calls.getChangeStamp): cur.calls.getChangeStamp || 0,
sendMessage: prev? d(cur.calls.sendMessage, prev.calls.sendMessage): 0,
imageReqs: prev? d(cur.images.count, prev.images.count): cur.images.count,
imageBytes: prev? d(cur.images.bytes, prev.images.bytes): cur.images.bytes,
imageByKind: cur.images.byKind,
objectUrls: prev? d(cur.objectUrls, prev.objectUrls): cur.objectUrls,
taskMs: prev? d(cur.taskMs, prev.taskMs): Math.round(cur.taskMs),
scriptMs: prev? d(cur.scriptMs, prev.scriptMs): Math.round(cur.scriptMs),
layoutMs: prev? d(cur.layoutMs, prev.layoutMs): Math.round(cur.layoutMs),
layoutCount: prev? d(cur.layoutCount, prev.layoutCount): cur.layoutCount,
styleMs: prev? d(cur.styleMs, prev.styleMs): Math.round(cur.styleMs),
heapMiB: +(metrics.JSHeapUsedSize / 2 ** 20).toFixed(2),
heapTotalMiB: +(metrics.JSHeapTotalSize / 2 ** 20).toFixed(2),
heapPeakMiB: p.heapPeakMiB, heapNowMiB: p.heapNowMiB,
dom: p.dom, rowsDom: p.rowsDom, cdpNodes: metrics.Nodes, listeners: metrics.JSEventListeners,
imgs: p.imgs, imgsLoaded: p.imgsLoaded,
storageWrites: p.storage.map(s => ({ key: s.key, bytes: s.bytes, dur: s.dur})),
stringify: p.stringify, parse: p.parse,
};
steps.push(step);
prev = cur;
console.log(`[cpu ${rate}x] ${label}: long ${step.longCount}x max ${step.longMaxMs}ms total ${step.longTotalMs}ms | loopMax ${step.loopMaxMs}ms | frameGap ${step.frameGapMaxMs}ms | renders app/tl/row/parse ${step.renders.app}/${step.renders.timeline}/${step.renders.rows}/${step.renders.parses} | getState ${step.getState} (${step.getStateBytes}B) stamp ${step.getChangeStamp} | img ${step.imageReqs} | heap ${step.heapMiB}MiB peak ${step.heapPeakMiB} | dom ${step.dom} | task ${step.taskMs}ms script ${step.scriptMs}ms layout ${step.layoutMs}ms/${step.layoutCount}`);
return step;
}

const push = async patch => { // host SDK query-invalidated burst channel
state = {...state,...patch}; stamp++;
await page.evaluate(() => document.querySelector('iframe').contentWindow.postMessage(
{ type: 'hatch:space:query-invalidated', payload: { queryKeys: []}}, location.origin));
};
const pollPatch = async patch => { // change-stamp poll discovers it (<=1.5s)
state = {...state,...patch}; stamp++;
};

const t0 = Date.now();
await page.goto(fixture + '/host', { timeout: 120000});
const frame = page.frame({ name: 'muse-console'});
await frame.locator('#composer').waitFor({ timeout: 120000});
await frame.waitForTimeout(3000);
await sample(built ? '0 load+settle 3s (built bundle, throttled)' : '0 load+settle 3s (source loader, UNthrottled - loader artifact)');
if (!built && rate !== 1) await cdp.send('Emulation.setCPUThrottlingRate', { rate });

// 1. @ picker + send (real composer path)
const triggerAt = new Date().toISOString();
await frame.locator('#composer').pressSequentially('@Gem', { delay: 60});
await frame.getByRole('listbox', { name: '选择要提及的成员'}).waitFor({ timeout: 30000});
await frame.locator('#composer').press('Tab');
await frame.locator('#composer').pressSequentially(' 帮我看看这个卡死问题，顺便汇报进展', { delay: 20});
await sample('1a @picker+typing');
await frame.locator('#composer').press('Control+Enter');
await frame.locator('[data-message-id="101"]').waitFor({ timeout: 60000});
await sample('1b send optimistic+ack');
await frame.waitForTimeout(3000); // report: first freeze "a few seconds later"
await sample('1c idle +3s after send (cache write window)');

// 2. typing + first stage, delivered as host invalidation burst x3
const stageRow = (id, stage, detail = '') => ({
id, messageId: 101, assistantNo: 3, stage, detail, createdAt: new Date().toISOString(),
});
const typing = [{ id: 900, memberId: 3, assistantNo: null, triggerAt, signalAt: triggerAt}];
const membersWorking = state.members.map(m => m.id === 3? {...m, status: 'working'}: m);
for (let i = 0; i < 3; i++) {
await push({ typingSignals: typing, stageEvents: [...state.stageEvents.slice(1), stageRow(301, 'triaged')], members: membersWorking});
await wait(35);
}
await frame.locator('[role=status][aria-label$="正在输入中"]').waitFor({ timeout: 30000});
await frame.waitForTimeout(800);
await sample('2 typing+triaged (host burst x3)');
await frame.waitForTimeout(3000); // report: second freeze a few seconds later
await sample('2b idle +3s (cache write window)');

// 3. stage events written continuously (relay working), via stamp poll
for (let i = 0; i < 6; i++) {
const stages = ['dispatching', 'waiting', 'waiting', 'dispatching', 'waiting', 'waiting'];
await pollPatch({ stageEvents: [...state.stageEvents.slice(1), stageRow(302 + i, stages[i])]});
await wait(700);
}
await frame.waitForTimeout(1800);
await sample('3 stage writes x6 @700ms (stamp poll)');

// 4. task card creation (assignment row + task) via host push
const assignment = {...message(102), senderId: 2, kind: 'assignment', taskId: 61, body: '', createdAt: new Date().toISOString()};
const newTask = task(61, { status: 'working', progress: 10, assigneeId: 3, title: '排查控制台卡死白屏'});
await push({
tasks: [newTask,...state.tasks.slice(0, 59)],
messages: [...state.messages.slice(1), assignment],
stageEvents: [...state.stageEvents.slice(1), stageRow(308, 'waiting')],
});
await frame.locator('[data-message-id="102"]').waitFor({ timeout: 30000});
await frame.waitForTimeout(1000);
await sample('4 task card created');
await frame.waitForTimeout(3000);
await sample('4b idle +3s');

// 5. member reply: heavy markdown + image, typing cleared, stage done
const reply = {...message(103), senderId: 3, body: bodyFor(103, 6), createdAt: new Date().toISOString()};
const replyImg = {...imageMessage(104), senderId: 3, createdAt: new Date().toISOString()};
await push({
typingSignals: [],
members: state.members.map(m => m.id === 3? {...m, status: 'idle'}: m),
tasks: state.tasks.map(t => t.id === 61? {...t, status: 'reviewing', progress: 100, reviewingSince: new Date().toISOString(), autoAcceptAt: new Date(Date.now() + 86400000).toISOString()}: t),
messages: [...state.messages.slice(2), reply, replyImg],
stageEvents: [...state.stageEvents.slice(1), stageRow(309, 'done')],
});
try {
await frame.locator('[data-message-id="103"]').waitFor({ timeout: 60000});
} catch (e) {
console.log('STEP5 TIMEOUT dump', JSON.stringify({ errors, calls,
text: await frame.evaluate(() => document.body.innerText.slice(0, 500)).catch(() => 'no frame') }));
throw e;
}
await frame.waitForTimeout(2500);
console.log('reply row state', await frame.evaluate(() => {
const row = document.querySelector('[data-message-id="103"]');
const sc = document.querySelector('.chat-scrollbar');
return { md: !!row?.querySelector('.md-body'), text: row?.textContent?.slice(0, 80),
gap: sc ? sc.scrollHeight - sc.clientHeight - sc.scrollTop : null,
mdTotal: document.querySelectorAll('.md-body').length };
}));
await sample('5 member reply heavy md+image');
await frame.waitForTimeout(3500);
await sample('5b idle +3.5s settle');

// 6. control: 12 host invalidations at 35ms (SDK burst worst case)
for (let i = 0; i < 12; i++) {
await push({ members: state.members.map(m => m.id === 3? {...m, status: i % 2? 'working': 'idle'}: m)});
await wait(35);
}
await frame.waitForTimeout(2500);
await sample('6 control host burst x12');

// 7. control: every visible body changes at once (not a real send path)
if (process.env.PERF_BULK!== '0') {
await pollPatch({ messages: state.messages.map(m => m.body? {...m, body: m.body + '\n\n更新段落。'.repeat(10)}: m)});
await frame.waitForTimeout(4000);
await sample('7 control bulk body replacement x~42');
}

// 8. Multi-member continuous replies (2026-12-11 field report): CEO asks
// everyone to reply; each member's dispatch steps and each arriving
// message visibly freeze+refresh the whole UI once. Replay 6 members in
// sequence; per member: (a) typing+stage+status change, (b) reply lands.
// Each change is delivered the way production delivers it: host SDK
// query-invalidated push AND the 1.5s change-stamp poll seeing the same
// change (push() bumps the stamp), so double-triggering is measured,
// not assumed. 2s windows let both triggers fire before sampling.
if (process.env.PERF_MULTI !== '0') {
let nextId = 200;
for (let i = 0; i < 6; i++) {
const memberId = 3 + i;
const trig = new Date().toISOString();
await push({
typingSignals: [{ id: 910 + i, memberId, assistantNo: null, triggerAt: trig, signalAt: trig }],
members: state.members.map(m => m.id === memberId ? { ...m, status: 'working' } : m),
stageEvents: [...state.stageEvents.slice(1),
{ id: 400 + i * 2, messageId: 101, assistantNo: 3 + i, stage: 'dispatching', detail: '', createdAt: trig }],
tasks: state.tasks.map((t, j) => j === i ? { ...t, progress: 50 + i * 5, updatedAt: trig } : t),
});
await frame.waitForTimeout(2000);
await sample(`8.${i + 1}a member${memberId} typing/stage/task`);
const replyRow = { ...message(nextId), senderId: memberId, assistantNo: null,
body: bodyFor(nextId, 2 + (i % 3)), createdAt: new Date().toISOString() };
nextId++;
await push({
typingSignals: [],
members: state.members.map(m => m.id === memberId ? { ...m, status: 'idle' } : m),
messages: [...state.messages.slice(1), replyRow],
stageEvents: [...state.stageEvents.slice(1),
{ id: 401 + i * 2, messageId: 101, assistantNo: 3 + i, stage: 'done', detail: '', createdAt: new Date().toISOString() }],
});
await frame.locator(`[data-message-id="${replyRow.id}"]`).waitFor({ timeout: 60000 });
await frame.waitForTimeout(2000);
await sample(`8.${i + 1}b member${memberId} reply lands`);
}
await frame.waitForTimeout(3000);
await sample('8c idle +3s after 6 replies');
}

// Final heap after forced GC: retained vs transient.
let heapAfterGcMiB = null;
try {
await cdp.send('HeapProfiler.enable');
await cdp.send('HeapProfiler.collectGarbage');
await wait(300);
const m = Object.fromEntries((await cdp.send('Performance.getMetrics')).metrics.map(x => [x.name, x.value]));
heapAfterGcMiB = +(m.JSHeapUsedSize / 2 ** 20).toFixed(2);
} catch {}
const summary = {
cpuRate: rate, mode: built ? 'built .space-build' : 'source loader (throttle after load)', viewport: mobile? '390x844@3x mobile': '1150x820 desktop',
wallMs: Date.now() - t0, errors, navigations, heapAfterGcMiB,
totals: { calls, callBytes, images},
payloadNote: 'getState bytes are uncompressed JSON per response',
steps,
};
await context.close();
return summary;
}

(async () => {
// Start the source loader if needed (it only serves transpiled source +
// existing.space-build shell; all actions are mocked above).
let server = null;
try { await fetch(source + '/', { signal: AbortSignal.timeout(800)});}
catch {
server = spawn('bun', ['tests/timeline/source-server.ts'], {
env: {...process.env, MUSE_TEST_PORT: String(PORT)}, stdio: 'ignore',
});
for (let i = 0; i < 50; i++) {
try { await fetch(source + '/', { signal: AbortSignal.timeout(800)}); break;}
catch { await wait(300);}
}
}
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_EXECUTABLE});
console.log('Chromium', browser.version(), '| media PNG bytes', MEDIA_PNG.length,
'| initial getState approx bytes', Buffer.byteLength(JSON.stringify({ data: initialState()})));
const results = [];
try {
for (const rate of rates) results.push(await runRate(browser, rate));
} finally {
await browser.close();
server?.kill();
}
const out = JSON.stringify(results, null, 2);
if (process.env.PERF_JSON) writeFileSync(process.env.PERF_JSON, out);
console.log(out);
})().catch(e => { console.error(e); process.exitCode = 1;});
