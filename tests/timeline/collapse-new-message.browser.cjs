// Regression probe: a LONG text message that arrives AFTER the
// initial load (member post via poll, or the CEO's own send) must
// end up clipped at exactly the same 8th-line bottom as the same
// message loaded at first paint. The 2026-12-15 CEO report: new
// messages show the expand capsule / fade band misplaced and the
// bottom line peeking out, until a resize or a re-entry re-measures.
//
// Method: serve state v1 (short messages + one long CONTROL
// message), let it settle, then flip the stamp so the next poll
// delivers a new long MEMBER message, then another flip delivers a
// new long CEO message. For each long bubble, compare the applied
// clip (the clamp element's max-height) against the TRUE 8th-line
// bottom, re-measured in-page with the clamp temporarily lifted
// and every animation long finished.
//
// Run (from the artifact root, source server in another shell):
//   bun tests/timeline/source-server.ts            # port 4197
//   PLAYWRIGHT_MODULE=/path/to/playwright \
//     node tests/timeline/collapse-new-message.browser.cjs
const assert = require('node:assert/strict');
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'playwright');
const fixture = 'http://muse.test';
const source = 'http://127.0.0.1:' + (process.env.MUSE_TEST_PORT || 4197);
const epoch = Date.now() - 180_000;
const date = id => new Date(epoch + id * 1000).toISOString();

const member = (id, name, role) => ({
  id, name, role, department: '', title: '', capabilities: '', initials: name,
  color: '#889999', status: 'idle', quotas: [], accountStats: [],
});
const message = (id, senderId, body) => ({
  id, senderId, assistantNo: null, kind: 'chat', createdAt: date(id), taskId: null,
  body, replyTo: null, media: null, batchKey: null,
  mentions: { all: false, ids: [] },
});
// Multi-paragraph body (paragraph margins are part of the line
// grid): ~14 rendered lines at desktop width.
const LONG_BODY = [
  '请基于上传的原始图片进行高精度、照片级真实感的局部编辑，将画面中的市集摊位完善为一个已经正式营业的苏州观前街新春主题精品文化市集，画面整体氛围要热闹但不杂乱。',
  '一、严格保持原有设计与空间布局',
  '完整保留原图的拍摄机位、构图、透视关系、建筑背景、广场地面、摊位数量、摊位位置、摊位尺寸及排列方向，不得移动任何一个摊位，不得新增或删减建筑。',
  '二、严格保留现有摊位的米白色篷布结构、异形门楣造型、红橙色新春主题视觉设计、桌前挡板图案与配色，只允许在原有基础上做质感提升与细节补全。',
  '三、人物与活动可以适度增加，但必须符合市集真实运营状态，人物服装以冬季日常为主，不要出现夸张表演服饰。',
].join('\n\n');

function baseState() {
  return {
    members: [member(1, 'Lnta', 'ceo'), member(2, '成员', 'gm')],
    messages: [
      ...Array.from({ length: 10 }, (_, i) => message(51 + i, 2, '短消息 ' + (i + 1))),
      message(90, 2, LONG_BODY), // control: present at first paint
    ],
    hasMoreMessages: false, tasks: [], commands: [], discipline: '', enterToSend: false,
    syncAppTasks: false, showStageBar: true, collapseLongText: true, relayContextCount: 20,
    autoAcceptHours: 24, staleCheckSecs: 30, infiniteChatDelaySecs: 30,
    infiniteChatEnabled: false, infiniteChatSessionId: 0, typingSignals: [],
    stageEvents: [], assistantAvatarUrl: null, escalations: [],
  };
}

let live = baseState();
let stamp = '1';

async function run(browser, label, viewportOpts) {
  live = baseState();
  stamp = '1';
  const page = await browser.newPage(viewportOpts);
  await page.route('**/*', async route => {
    const url = new URL(route.request().url());
    if (url.origin !== fixture) return route.abort();
    if (url.pathname === '/actions') {
      const { action } = route.request().postDataJSON();
      let data = null;
      if (action === 'getState') data = { ...live, changeStamp: stamp };
      if (action === 'getChangeStamp') data = { stamp };
      if (action === 'getConsoleSettings') data = { discipline: '', commands: [] };
      if (action === 'checkForUpdate') data = { hasUpdate: false, remoteVersion: '0.2.1215-7' };
      if (action === 'getMessagesBefore') data = { messages: [], hasMore: false };
      return route.fulfill({ contentType: 'application/json', body: JSON.stringify({ data }) });
    }
    const response = await fetch(source + url.pathname + url.search);
    return route.fulfill({
      status: response.status, headers: Object.fromEntries(response.headers),
      body: Buffer.from(await response.arrayBuffer()),
    });
  });
  await page.goto(fixture + '/', { timeout: 90000 });

  // Measure one long bubble: applied clip vs the true 8th line.
  const measure = (marker) => page.evaluate((needle) => {
    const bubbles = [...document.querySelectorAll('.long-press-target')];
    const bubble = bubbles.find(b => b.textContent.includes(needle));
    if (!bubble) return { error: 'bubble not found' };
    const fade = bubble.querySelector('[data-expand-fade]');
    if (!fade) return { error: 'no fade (not clamped?)' };
    const clampEl = fade.parentElement.children[0];
    const applied = parseFloat(clampEl.style.maxHeight);
    const saved = clampEl.style.maxHeight;
    clampEl.style.maxHeight = 'none';
    void clampEl.offsetHeight;
    const origin = clampEl.getBoundingClientRect().top;
    const lineBottoms = new Map();
    const walker = document.createTreeWalker(clampEl, NodeFilter.SHOW_TEXT);
    const range = document.createRange();
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      if (!node.textContent || !node.textContent.trim()) continue;
      range.selectNodeContents(node);
      for (const rect of Array.from(range.getClientRects())) {
        if (rect.height === 0) continue;
        const top = Math.round((rect.top - origin) / 2);
        const bottom = rect.bottom - origin;
        const prev = lineBottoms.get(top);
        if (prev == null || bottom > prev) lineBottoms.set(top, bottom);
      }
    }
    const lines = [...lineBottoms.entries()].sort((a, b) => a[0] - b[0]);
    const truth = lines.length > 8 ? lines[7][1] : null;
    clampEl.style.maxHeight = saved;
    void clampEl.offsetHeight;
    const pill = bubble.querySelector('button[aria-label="展开全文"]');
    const pb = pill ? pill.getBoundingClientRect() : null;
    const bb = bubble.getBoundingClientRect();
    return {
      applied, truth, lineCount: lines.length,
      diff: truth == null ? null : applied - truth,
      pillBottomGap: pb ? bb.bottom - pb.bottom : null,
    };
  }, marker);

  // Control bubble (loaded at first paint) settles immediately.
  await page.getByRole('button', { name: '展开全文' }).first().waitFor();
  await page.waitForTimeout(1200);
  const control = await measure('严格保持原有设计与空间布局');
  console.log(`${label} control (first paint):`, JSON.stringify(control));

  // A new MEMBER long message arrives on a later poll.
  live = { ...live, messages: [...live.messages, message(200, 2, LONG_BODY)] };
  stamp = '2';
  await page.waitForFunction(() =>
    [...document.querySelectorAll('.long-press-target')]
      .filter(b => b.textContent.includes('严格保持原有设计与空间布局')).length >= 2,
    null, { timeout: 20000 });
  await page.waitForTimeout(2500); // entrance pop + shell slide long done
  const memberGeom = await measure('严格保持原有设计与空间布局');
  // measure() finds the FIRST match — the control is first in DOM
  // order, so re-measure targeting the newest bubble explicitly.
  const memberNew = await page.evaluate(() => {
    const bubbles = [...document.querySelectorAll('.long-press-target')]
      .filter(b => b.textContent.includes('严格保持原有设计与空间布局'));
    const bubble = bubbles[bubbles.length - 1];
    const fade = bubble.querySelector('[data-expand-fade]');
    const clampEl = fade.parentElement.children[0];
    const applied = parseFloat(clampEl.style.maxHeight);
    const saved = clampEl.style.maxHeight;
    clampEl.style.maxHeight = 'none';
    void clampEl.offsetHeight;
    const origin = clampEl.getBoundingClientRect().top;
    const lineBottoms = new Map();
    const walker = document.createTreeWalker(clampEl, NodeFilter.SHOW_TEXT);
    const range = document.createRange();
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      if (!node.textContent || !node.textContent.trim()) continue;
      range.selectNodeContents(node);
      for (const rect of Array.from(range.getClientRects())) {
        if (rect.height === 0) continue;
        const top = Math.round((rect.top - origin) / 2);
        const bottom = rect.bottom - origin;
        const prev = lineBottoms.get(top);
        if (prev == null || bottom > prev) lineBottoms.set(top, bottom);
      }
    }
    const lines = [...lineBottoms.entries()].sort((a, b) => a[0] - b[0]);
    const truth = lines.length > 8 ? lines[7][1] : null;
    clampEl.style.maxHeight = saved;
    return { applied, truth, diff: truth == null ? null : applied - truth };
  });
  console.log(`${label} new member message:`, JSON.stringify(memberNew));

  // A new CEO long message arrives (the shape in the CEO's report).
  live = { ...live, messages: [...live.messages, message(201, 1, LONG_BODY)] };
  stamp = '3';
  await page.waitForFunction(() =>
    [...document.querySelectorAll('.long-press-target')]
      .filter(b => b.textContent.includes('严格保持原有设计与空间布局')).length >= 3,
    null, { timeout: 20000 });
  await page.waitForTimeout(2500);
  const ceoNew = await page.evaluate(() => {
    const bubbles = [...document.querySelectorAll('.long-press-target')]
      .filter(b => b.textContent.includes('严格保持原有设计与空间布局'));
    const bubble = bubbles[bubbles.length - 1];
    const fade = bubble.querySelector('[data-expand-fade]');
    const clampEl = fade.parentElement.children[0];
    const applied = parseFloat(clampEl.style.maxHeight);
    const saved = clampEl.style.maxHeight;
    clampEl.style.maxHeight = 'none';
    void clampEl.offsetHeight;
    const origin = clampEl.getBoundingClientRect().top;
    const lineBottoms = new Map();
    const walker = document.createTreeWalker(clampEl, NodeFilter.SHOW_TEXT);
    const range = document.createRange();
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      if (!node.textContent || !node.textContent.trim()) continue;
      range.selectNodeContents(node);
      for (const rect of Array.from(range.getClientRects())) {
        if (rect.height === 0) continue;
        const top = Math.round((rect.top - origin) / 2);
        const bottom = rect.bottom - origin;
        const prev = lineBottoms.get(top);
        if (prev == null || bottom > prev) lineBottoms.set(top, bottom);
      }
    }
    const lines = [...lineBottoms.entries()].sort((a, b) => a[0] - b[0]);
    const truth = lines.length > 8 ? lines[7][1] : null;
    clampEl.style.maxHeight = saved;
    return { applied, truth, diff: truth == null ? null : applied - truth };
  });
  console.log(`${label} new CEO message:`, JSON.stringify(ceoNew));

  for (const [name, g] of [['control', control], ['new member', memberNew], ['new CEO', ceoNew]]) {
    assert.ok(g.truth != null, `${label} ${name}: expected >8 lines, got ${JSON.stringify(g)}`);
    assert.ok(Math.abs(g.diff) <= 1.5,
      `${label} ${name}: clip must land on the true 8th-line bottom (applied ${g.applied}, truth ${g.truth}, diff ${g.diff})`);
  }
  await page.close();
}

(async () => {
  const browser = await chromium.launch(
    process.env.PW_EXE
      ? { executablePath: process.env.PW_EXE, args: ['--no-sandbox'] }
      : {},
  );
  await run(browser, 'desktop', { viewport: { width: 1440, height: 900 } });
  await run(browser, 'mobile', { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
  await browser.close();
  console.log('collapse-new-message: passed');
})().catch(e => { console.error(e); process.exit(1); });
