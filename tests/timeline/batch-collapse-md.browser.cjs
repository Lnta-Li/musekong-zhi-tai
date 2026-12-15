// Regression for the 2026-12-15 batch (CEO):
//  1. Multi-image merge: consecutive images from one member sharing
//     a batchKey — INCLUDING task-bound images (taskId set, the old
//     grouping exclusion) — render as ONE horizontal thumbnail strip
//     above the caption, and the viewer switches prev/next inside
//     the batch.
//  2. 自动折叠长文本 (default on): a >8-line bubble collapses with an
//     展开全文 button; the popup is the text-preview style window
//     titled with the sender's name, shows the FULL text, and has
//     no 「打开文件」 anywhere.
//  3. MD preview: a .md file renders formatted Markdown (an <h1>,
//     no raw "#" in a <pre>) and its header offers 「下载文件」, not
//     「打开文件」.
//
// Run (from the artifact root, source server in another shell):
//   bun tests/timeline/source-server.ts            # port 4197
//   PLAYWRIGHT_MODULE=/path/to/playwright \
//     node tests/timeline/batch-collapse-md.browser.cjs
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
const IMG = png(400, 300, [40, 90, 200]);
const THUMB = png(160, 120, [120, 160, 220]);
const MD_TEXT = '# 测试文档标题\n\n这是一个 **Markdown** 预览测试文档。\n\n- 列表项一\n- 列表项二\n';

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
    syncAppTasks: false, showStageBar: true, collapseLongText: true, relayContextCount: 20,
    autoAcceptHours: 24, staleCheckSecs: 30, infiniteChatDelaySecs: 30,
    infiniteChatEnabled: false, infiniteChatSessionId: 0, typingSignals: [],
    stageEvents: [], assistantAvatarUrl: null, escalations: [],
  };
  // Three task-bound images, one batch — the member-delivery shape
  // the CEO corrected (they used to land as three separate bubbles).
  for (let n = 1; n <= 3; n++) {
    state.messages.push({
      ...message(200 + n), body: '', taskId: 205, batchKey: 'test-batch',
      media: {
        kind: 'image', name: `strip-${n}.png`, mime: 'image/png',
        url: `${fixture}/strip-${n}.png`, blobKey: `strip-${n}`,
        thumbUrl: `${fixture}/strip-thumb.png`, thumbBlobKey: 'strip-thumb',
      },
    });
  }
  state.messages.push({ ...message(204), body: '三张图合并发送的说明文字' });
  const longBody = Array.from({ length: 20 }, (_, i) => `长文本第${i + 1}行，折叠测试内容。`).join('\n');
  state.messages.push({ ...message(205), body: longBody });
  state.messages.push({
    ...message(206), body: '',
    media: { kind: 'file', name: '说明.md', mime: 'text/markdown', url: `${fixture}/doc.md`, blobKey: 'doc' },
  });
  return state;
}

async function run(browser, label, viewportOpts) {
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
      if (action === 'checkForUpdate') data = { hasUpdate: false, remoteVersion: '0.2.1215-7' };
      if (action === 'getMessagesBefore') data = { messages: [], hasMore: false };
      return route.fulfill({ contentType: 'application/json', body: JSON.stringify({ data }) });
    }
    if (/^\/strip-\d\.png$/.test(url.pathname)) {
      return route.fulfill({ contentType: 'image/png', body: IMG });
    }
    if (url.pathname === '/strip-thumb.png') {
      return route.fulfill({ contentType: 'image/png', body: THUMB });
    }
    if (url.pathname === '/doc.md') {
      return route.fulfill({ contentType: 'text/markdown; charset=utf-8', body: MD_TEXT });
    }
    const response = await fetch(source + url.pathname + url.search);
    return route.fulfill({
      status: response.status, headers: Object.fromEntries(response.headers),
      body: Buffer.from(await response.arrayBuffer()),
    });
  });
  await page.goto(fixture + '/', { timeout: 90000 });

  // 1. The strip: three cells on ONE row, thumbnail-sized.
  const cells = [];
  for (let n = 1; n <= 3; n++) {
    const btn = page.locator('.chat-scrollbar').getByRole('button', { name: `查看图片 strip-${n}.png` });
    await btn.waitFor();
    cells.push(await btn.boundingBox());
  }
  assert.ok(cells.every(b => b && b.width < 170), `${label}: strip cells are thumbnails, not large cards: ${JSON.stringify(cells.map(c => c && c.width))}`);
  assert.ok(Math.abs(cells[0].y - cells[1].y) < 3 && Math.abs(cells[1].y - cells[2].y) < 3,
    `${label}: strip cells share one row (y ${cells.map(c => c && c.y)})`);
  assert.ok(cells[0].x < cells[1].x && cells[1].x < cells[2].x, `${label}: strip cells are in order`);
  await page.getByText('三张图合并发送的说明文字').waitFor();
  console.log(`ok ${label}: batch strip renders as one thumbnail row above the caption`);

  // 1b. Viewer switching inside the batch.
  await page.locator('.chat-scrollbar').getByRole('button', { name: '查看图片 strip-2.png' }).click();
  await page.getByRole('button', { name: '关闭预览' }).waitFor();
  const currentSrc = () => page.evaluate(() => {
    const img = document.querySelector('[data-viewer-current] img');
    return img ? img.getAttribute('src') || '' : '';
  });
  await page.waitForFunction(() => {
    const img = document.querySelector('[data-viewer-current] img');
    return img && (img.getAttribute('src') || '').includes('strip-2');
  }, null, { timeout: 10000 });
  // Let the viewer's expand animation settle: mid-animation the
  // growing image still covers the nav buttons' hit area.
  await page.waitForTimeout(1500);
  await page.getByRole('button', { name: '下一张' }).click();
  await page.waitForFunction(() => {
    const img = document.querySelector('[data-viewer-current] img');
    return img && (img.getAttribute('src') || '').includes('strip-3');
  }, null, { timeout: 10000 });
  await page.waitForTimeout(600);
  await page.getByRole('button', { name: '上一张' }).click();
  await page.waitForFunction(() => {
    const img = document.querySelector('[data-viewer-current] img');
    return img && (img.getAttribute('src') || '').includes('strip-2');
  }, null, { timeout: 10000 });
  assert.ok((await currentSrc()).includes('strip-2'), `${label}: prev returns to strip-2`);
  await page.waitForTimeout(600);
  await page.locator('button[aria-label="关闭"]').click();
  console.log(`ok ${label}: viewer switches prev/next inside the batch`);

  // 2. Long-text collapse + full-text popup.
  const expandBtn = page.getByRole('button', { name: '展开全文' }).first();
  await expandBtn.waitFor();
  await expandBtn.click();
  const dialog = page.getByRole('dialog', { name: '消息全文' });
  await dialog.waitFor();
  assert.ok((await dialog.textContent()).includes('成员'), `${label}: popup title carries the sender name`);
  assert.ok((await dialog.textContent()).includes('长文本第20行'), `${label}: popup shows the full text to the last line`);
  assert.equal(await page.getByText('打开文件').count(), 0, `${label}: no 打开文件 anywhere`);
  await dialog.getByRole('button', { name: '关闭' }).click();
  console.log(`ok ${label}: long bubble collapses, popup shows full text under the sender's name`);

  // 3. MD preview renders + download button.
  await page.locator('.chat-scrollbar').getByRole('button', { name: '说明.md 点按打开' }).click();
  await page.getByRole('button', { name: '下载文件 说明.md' }).waitFor();
  const docView = page.locator('[data-viewer-current]');
  await docView.locator('h1', { hasText: '测试文档标题' }).waitFor();
  assert.equal(await docView.locator('pre').count(), 0, `${label}: md renders formatted, no raw <pre>`);
  assert.equal(await page.getByText('打开文件').count(), 0, `${label}: doc header has no 打开文件`);
  await page.locator('button[aria-label="关闭"]').click();
  console.log(`ok ${label}: .md renders as formatted preview with a 下载文件 button`);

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
  console.log('batch-collapse-md: all scenarios passed');
})().catch(e => { console.error(e); process.exit(1); });
