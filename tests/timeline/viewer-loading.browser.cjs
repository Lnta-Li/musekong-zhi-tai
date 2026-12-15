// Viewer loading-pill regression (CEO, 2026-12-15): opening an image
// whose original is still downloading must show the 「原图加载中…」
// pill — on desktop AND mobile, and for images WITHOUT a stored
// thumbnail too. The no-thumbnail path once reported "not loading"
// forever (originalLoading required a thumbnail), so member-delivered
// images (posters, cut-outs — no thumbnail, several MB) opened to a
// bare grey block with no loading indication; the CEO noticed it on
// desktop, where those are the images he opens. Original responses
// are delayed 2.5s by route interception so the loading window is
// wide enough to sample mid-flight.
//
// Run (from the artifact root, source server in another shell):
//   bun tests/timeline/source-server.ts            # port 4197
//   PLAYWRIGHT_MODULE=/path/to/playwright \
//     node tests/timeline/viewer-loading.browser.cjs
const assert = require('node:assert/strict');
const zlib = require('node:zlib');
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'playwright');
const fixture = 'http://muse.test';
const source = 'http://127.0.0.1:' + (process.env.MUSE_TEST_PORT || 4197);
const epoch = Date.now() - 180_000;
const date = id => new Date(epoch + id * 1000).toISOString();

function png(width, height, rgb) {
  const crcTable = [];
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    crcTable[n] = c >>> 0;
  }
  const crc = buf => {
    let c = 0xffffffff;
    for (const b of buf) c = crcTable[(c ^ b) & 0xff] ^ (c >>> 8);
    return (c ^ 0xffffffff) >>> 0;
  };
  const chunk = (type, data) => {
    const len = Buffer.alloc(4); len.writeUInt32BE(data.length);
    const body = Buffer.concat([Buffer.from(type), data]);
    const sum = Buffer.alloc(4); sum.writeUInt32BE(crc(body));
    return Buffer.concat([len, body, sum]);
  };
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0); ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; ihdr[9] = 2;
  const row = Buffer.alloc(1 + width * 3);
  for (let x = 0; x < width; x++) { row[1 + x * 3] = rgb[0]; row[2 + x * 3] = rgb[1]; row[3 + x * 3] = rgb[2]; }
  const raw = Buffer.concat(Array.from({ length: height }, () => row));
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk('IHDR', ihdr),
    chunk('IDAT', zlib.deflateSync(raw)),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}
const ORIG = png(1200, 900, [40, 90, 200]);
const THUMB = png(300, 225, [120, 160, 220]);

const member = (id, name, role) => ({
  id, name, role, department: '', title: '', capabilities: '', initials: name,
  color: '#889999', status: 'idle', quotas: [], accountStats: [],
});
const message = (id) => ({
  id, senderId: 2, assistantNo: null, kind: 'chat', createdAt: date(id), taskId: null,
  body: 'Synthetic message ' + id, replyTo: null, media: null, batchKey: null,
  mentions: { all: false, ids: [] },
});
function snapshot() {
  const state = {
    members: [member(1, '用户', 'ceo'), member(2, '成员', 'gm')],
    messages: Array.from({ length: 30 }, (_, i) => message(i + 51)),
    hasMoreMessages: false, tasks: [], commands: [], discipline: '', enterToSend: false,
    syncAppTasks: false, showStageBar: true, relayContextCount: 20, autoAcceptHours: 24,
    staleCheckSecs: 30, infiniteChatDelaySecs: 30, infiniteChatEnabled: false,
    infiniteChatSessionId: 0, typingSignals: [], stageEvents: [], assistantAvatarUrl: null,
    escalations: [],
  };
  state.messages.push({
    ...message(201), senderId: 1, body: '',
    media: { kind: 'image', name: 'with-thumb.png', mime: 'image/png', url: fixture + '/orig-a.png', blobKey: 'orig-a', thumbUrl: fixture + '/thumb-a.png', thumbBlobKey: 'thumb-a' },
  });
  state.messages.push({
    ...message(202), senderId: 1, body: '',
    media: { kind: 'image', name: 'no-thumb.png', mime: 'image/png', url: fixture + '/orig-b.png', blobKey: 'orig-b' },
  });
  return state;
}

async function run(browser, label, viewportOpts, imageName) {
  const page = await browser.newPage(viewportOpts);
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
    if (url.pathname === '/orig-a.png' || url.pathname === '/orig-b.png') {
      await new Promise(r => setTimeout(r, 2500));
      return route.fulfill({ contentType: 'image/png', body: ORIG });
    }
    if (url.pathname === '/thumb-a.png') {
      return route.fulfill({ contentType: 'image/png', body: THUMB });
    }
    const response = await fetch(source + url.pathname + url.search);
    return route.fulfill({
      status: response.status, headers: Object.fromEntries(response.headers),
      body: Buffer.from(await response.arrayBuffer()),
    });
  });
  await page.goto(fixture + '/', { timeout: 90000 });
  const btn = page.locator('.chat-scrollbar').getByRole('button', { name: '查看图片 ' + imageName });
  await btn.waitFor();
  await btn.click();
  await page.getByRole('button', { name: '关闭预览' }).waitFor();
  // Sample mid-flight: the original is still ~1.8s out, well past the
  // pill's 150ms anti-flash delay.
  await page.waitForTimeout(700);
  const pill = page.getByText('原图加载中…', { exact: false });
  assert.equal(await pill.count(), 1, `${label}/${imageName}: loading pill must be in the DOM while the original loads`);
  assert.equal(await pill.first().isVisible(), true, `${label}/${imageName}: loading pill must be visible while the original loads`);
  // After the original lands, the pill must go away.
  await page.waitForFunction(
    () => {
      const img = document.querySelector('[data-viewer-current] img');
      // The ORIGINAL specifically (1200px wide), not the thumbnail
      // that already satisfies complete/naturalWidth on its own.
      return img && (img.getAttribute('src') || '').includes('/orig-') && img.complete && img.naturalWidth === 1200;
    },
    null,
    { timeout: 10000 },
  );
  await page.waitForTimeout(300);
  assert.equal(await pill.count(), 0, `${label}/${imageName}: loading pill must hide once the original lands`);
  console.log(`ok ${label}/${imageName}: pill shown during load, hidden after`);
  await page.close();
}

(async () => {
  const browser = await chromium.launch(
    process.env.PW_EXE
      ? { executablePath: process.env.PW_EXE, args: ['--no-sandbox'] }
      : {},
  );
  await run(browser, 'desktop', { viewport: { width: 1440, height: 900 } }, 'with-thumb.png');
  await run(browser, 'mobile', { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true }, 'with-thumb.png');
  await run(browser, 'desktop', { viewport: { width: 1440, height: 900 } }, 'no-thumb.png');
  await run(browser, 'mobile', { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true }, 'no-thumb.png');
  await browser.close();
  console.log('viewer-loading: all scenarios passed');
})().catch(e => { console.error(e); process.exit(1); });
