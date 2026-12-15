// Markdown CJK strong-span regression (CEO, 2026-12-15): member
// messages written in Chinese markdown use strong spans whose last
// character is CJK punctuation with running text immediately after
// the closing ** — "**0:00–0:20 3秒钩子：**一屏四路…". CommonMark
// flanking rules (which marked follows) refuse to close such a
// span, so bubbles showed the literal ** even though the markdown
// pipeline existed (verified against the real DeepSeek message in
// the group: 18 literal ** in the rendered output). The renderer
// now moves that one trailing punctuation character outside the
// closing ** before parsing — rendered text identical, span
// parses. This test pins: the CJK pattern renders <strong> with no
// literal ** left; plain text that merely contains ** stays
// literal; inline code is never rewritten.
//
// Run (from the artifact root, source server in another shell):
//   bun tests/timeline/source-server.ts            # port 4197
//   PLAYWRIGHT_MODULE=/path/to/playwright \
//     node tests/timeline/markdown-strong.browser.cjs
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
const message = (id, body) => ({
  id, senderId: 2, assistantNo: null, kind: 'chat', createdAt: date(id), taskId: null,
  body, replyTo: null, media: null, batchKey: null,
  mentions: { all: false, ids: [] },
});
function snapshot() {
  return {
    members: [member(1, '用户', 'ceo'), member(2, '成员', 'gm')],
    messages: [
      message(101, '**主线论点（一句话）：** 不是“AI变强了”，而是另一回事。\n\n- **0:00–0:20 3秒钩子：**一屏四路同时出稿。\n- **0:20–1:20 论点立住（云电脑）：**30秒内讲透。'),
      message(102, '价格是 3 ** 5 = 15，不是加粗。'),
      message(103, '代码 `**x：**y` 里的星号不该动。'),
      message(104, '普通加粗 **重点** 后面有空格，一直正常。'),
    ],
    hasMoreMessages: false, tasks: [], commands: [], discipline: '', enterToSend: false,
    syncAppTasks: false, showStageBar: true, relayContextCount: 20, autoAcceptHours: 24,
    staleCheckSecs: 30, infiniteChatDelaySecs: 30, infiniteChatEnabled: false,
    infiniteChatSessionId: 0, typingSignals: [], stageEvents: [], assistantAvatarUrl: null,
    escalations: [],
  };
}

(async () => {
  const browser = await chromium.launch(
    process.env.PW_EXE
      ? { executablePath: process.env.PW_EXE, args: ['--no-sandbox'] }
      : {},
  );
  const page = await browser.newPage({ viewport: { width: 1200, height: 900 } });
  const state = snapshot();
  await page.route('**/*', async route => {
    const url = new URL(route.request().url());
    if (url.origin !== fixture) return route.abort();
    if (url.pathname === '/actions') {
      const { action } = route.request().postDataJSON();
      let data = null;
      if (action === 'getState') data = { ...state, changeStamp: '1' };
      if (action === 'getChangeStamp') data = { stamp: '1' };
      if (action === 'getConsoleSettings') data = { discipline: '', commands: [] };
      if (action === 'checkForUpdate') data = { hasUpdate: false, remoteVersion: '0.2.1214-11' };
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
  // Markdown rendering is queued/deferred; wait until the CJK
  // strong span has actually been parsed into a <strong>.
  await page.waitForFunction(
    () => [...document.querySelectorAll('.md-body strong')].some(
      (s) => (s.textContent || '').includes('3秒钩子'),
    ),
    null,
    { timeout: 20000 },
  );
  const result = await page.evaluate(() => {
    const bodies = [...document.querySelectorAll('.md-body')];
    const byText = (needle) => bodies.find((b) => (b.textContent || '').includes(needle));
    const cjk = byText('3秒钩子');
    const plain = byText('不是加粗');
    const code = byText('不该动');
    const normal = byText('一直正常');
    return {
      cjkStrong: cjk ? [...cjk.querySelectorAll('strong')].map((s) => s.textContent) : [],
      cjkLiteralStars: cjk ? (cjk.textContent || '').includes('**') : null,
      cjkText: cjk ? cjk.textContent : null,
      plainLiteralStars: plain ? (plain.textContent || '').includes('3 ** 5') : null,
      plainStrongCount: plain ? plain.querySelectorAll('strong').length : -1,
      codeText: code ? (code.querySelector('code')?.textContent ?? null) : null,
      codeStrongCount: code ? code.querySelectorAll('strong').length : -1,
      normalStrong: normal ? [...normal.querySelectorAll('strong')].map((s) => s.textContent) : [],
    };
  });
  assert.ok(
    result.cjkStrong.some((t) => t && t.includes('0:00') && t.includes('3秒钩子')),
    `CJK list strong span must render as <strong>, got ${JSON.stringify(result.cjkStrong)}`,
  );
  assert.ok(
    result.cjkStrong.some((t) => t && t.includes('论点立住')),
    `second CJK list item must render as <strong>, got ${JSON.stringify(result.cjkStrong)}`,
  );
  assert.equal(result.cjkLiteralStars, false, 'no literal ** may remain in the CJK markdown bubble');
  assert.ok(
    result.cjkText && result.cjkText.includes('3秒钩子：') && result.cjkText.includes('一屏四路同时出稿'),
    'rendered text content must stay identical (punctuation kept, order kept)',
  );
  assert.equal(result.plainLiteralStars, true, 'plain ** arithmetic text must stay literal');
  assert.equal(result.plainStrongCount, 0, 'plain ** text must not gain a <strong>');
  assert.equal(result.codeText, '**x：**y', 'inline code content must be untouched');
  assert.equal(result.codeStrongCount, 0, 'inline code must not gain a <strong>');
  assert.deepEqual(result.normalStrong, ['重点'], 'previously-working bold must keep rendering');
  console.log('markdown-strong: all assertions passed');
  await browser.close();
})().catch(e => { console.error(e); process.exit(1); });
