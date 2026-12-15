// Viewer loading regression (CEO, 2026-12-15): opening an image
// whose original is still downloading must (a) show the stored
// thumbnail right away at the fitted size, (b) show the
// 「原图加载中…」 pill while the original is in flight, and (c)
// swap the original in when it lands — on desktop AND mobile, for
// images WITHOUT a stored thumbnail too (grey placeholder box at
// the fitted size + pill), and for the second image of a batched
// multi-image post opened straight from its strip cell.
//
// Loading path under test: the viewer resolves thumbnails and
// originals through the stable-key byte cache (imageCache.ts),
// because blob URLs are re-signed on every poll and the browser
// HTTP cache can never hit them — the final <img> src is therefore
// a blob: objectURL, so "the original landed" is asserted by
// natural size, never by URL. Original responses are delayed 2.5s
// by route interception so the loading window is wide enough to
// sample mid-flight.
//
// Fifth scenario (2026-12-15, the CEO's actual failure): the
// fetch() transport STALLS — the request is never answered at all,
// neither completing nor erroring, the way a weak link / gateway
// can hold a multi-MB fetch open indefinitely. The old slide had
// no recovery (pill forever, verified at 40 s). The slide must
// rescue itself: after its stall window it starts a detached
// <img> preload of the same URL (image-type requests here answer
// normally after 2.5 s), the thumbnail stays on screen the whole
// time, and the original lands via the preload.
//
// Run (from the artifact root, source server in another shell):
//   bun tests/timeline/source-server.ts            # port 4197
//   PLAYWRIGHT_MODULE=/path/to/playwright \
//     node tests/timeline/viewer-loading.browser.cjs
const assert = require('node:assert/strict');
const zlib = require('node:zlib');
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'playwright');
// Loopback enables real Cache Storage in Chromium without security flags.
const fixture = 'http://localhost';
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
  // A member's batched two-image delivery (one batchKey, no body):
  // renders as a horizontal strip; the viewer must open on the
  // tapped cell with the batch as its gallery.
  const batched = (id, name, orig, key) => ({
    ...message(id), senderId: 2, body: '', batchKey: 'batch-viewer',
    media: { kind: 'image', name, mime: 'image/png', url: fixture + orig, blobKey: key, thumbUrl: fixture + '/thumb-a.png', thumbBlobKey: 'thumb-' + key },
  });
  state.messages.push(batched(203, 'batch-one.png', '/orig-a.png', 'batch-1'));
  state.messages.push(batched(204, 'batch-two.png', '/orig-b.png', 'batch-2'));
  state.messages.push({
    // A much later id (= timestamp) than the batch pair: the
    // historical ≤10s-gap grouping heuristic must not merge this
    // lone image into the batch's gallery.
    ...message(400), senderId: 2, body: '',
    media: { kind: 'image', name: 'stall.png', mime: 'image/png', url: fixture + '/orig-c.png', blobKey: 'orig-c', thumbUrl: fixture + '/thumb-a.png', thumbBlobKey: 'thumb-c' },
  });
  return state;
}

async function openAndSample(page, state, imageName, seedSizes, beforeClick) {
  if (seedSizes) {
    // Poisoned-profile simulation (CEO, 2026-12-15): a natural size
    // persisted by an earlier build generation sits in localStorage
    // before the app module hydrates its size cache from it.
    await page.addInitScript((sizes) => {
      try {
        window.localStorage.setItem('musekong-media-sizes-v1', JSON.stringify(sizes));
      } catch {}
    }, seedSizes);
  }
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
    if (url.pathname === '/orig-c.png') {
      // Stall scenario: fetch-type requests are never answered;
      // image-type requests (the slide's rescue preload) answer
      // after the usual delay.
      if (route.request().resourceType() === 'fetch') {
        return new Promise(() => {});
      }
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
  // Let the chat thumbnails settle into the byte cache first — the
  // production case is "the bubble already shows the thumbnail".
  await page.waitForTimeout(900);
  if (beforeClick) await beforeClick(page);
  await btn.click();
  await page.getByRole('button', { name: '关闭预览' }).waitFor();
  // Sample mid-flight: the original is still ~1.8s out.
  await page.waitForTimeout(700);
}

async function assertOriginalLands(page, label) {
  await page.waitForFunction(
    () => {
      const img = document.querySelector('[data-viewer-current] img');
      return img && img.complete && img.naturalWidth === 1200;
    },
    null,
    { timeout: 10000 },
  );
  await page.waitForTimeout(300);
  const pill = page.getByText('原图加载中…', { exact: false });
  assert.equal(await pill.count(), 0, `${label}: loading pill must hide once the original lands`);
}

async function run(browser, label, viewportOpts, imageName, mode) {
  const page = await browser.newPage(viewportOpts);
  await openAndSample(page, snapshot(), imageName);
  const pill = page.getByText('原图加载中…', { exact: false });
  assert.equal(await pill.count(), 1, `${label}/${imageName}: loading pill must be in the DOM while the original loads`);
  assert.equal(await pill.first().isVisible(), true, `${label}/${imageName}: loading pill must be visible while the original loads`);
  const slide = await page.evaluate(() => {
    const box = document.querySelector('[data-viewer-current]');
    const img = box ? box.querySelector('img') : null;
    const r = box ? box.getBoundingClientRect() : null;
    return {
      boxW: r ? Math.round(r.width) : 0,
      boxH: r ? Math.round(r.height) : 0,
      imgNatural: img ? img.naturalWidth : 0,
      imgComplete: img ? img.complete : false,
      imgOpacity: img ? getComputedStyle(img).opacity : '0',
    };
  });
  if (mode === 'thumb') {
    // The thumbnail itself is on screen at the fitted size — not
    // an empty frame: its own pixels (300px natural), fully opaque,
    // in a full-size box.
    assert.equal(slide.imgNatural, 300, `${label}/${imageName}: thumbnail must be displayed while the original loads`);
    assert.equal(slide.imgComplete, true, `${label}/${imageName}: thumbnail must be fully loaded mid-flight`);
    assert.equal(slide.imgOpacity, '1', `${label}/${imageName}: thumbnail must be opaque mid-flight`);
    assert.ok(slide.boxW >= 200 && slide.boxH >= 150, `${label}/${imageName}: slide box must hold the fitted size mid-flight, got ${slide.boxW}x${slide.boxH}`);
  } else {
    // No thumbnail: the grey placeholder box itself holds the
    // fitted size while the original downloads.
    assert.ok(slide.boxW >= 200 && slide.boxH >= 150, `${label}/${imageName}: grey placeholder must hold the fitted size mid-flight, got ${slide.boxW}x${slide.boxH}`);
  }
  await assertOriginalLands(page, `${label}/${imageName}`);
  console.log(`ok ${label}/${imageName}: thumbnail/placeholder + pill shown during load, original swapped in after`);
  await page.close();
}

async function runGallery(browser) {
  const page = await browser.newPage({ viewport: { width: 1200, height: 1600 } });
  await openAndSample(page, snapshot(), 'batch-two.png');
  const pos = page.locator('[data-viewer-position]');
  assert.equal(await pos.count(), 1, 'gallery: position pill must show for a batched post');
  assert.match(await pos.first().innerText(), /2\s*\/\s*2/, 'gallery: must open on the tapped (second) image');
  const pill = page.getByText('原图加载中…', { exact: false });
  assert.equal(await pill.count(), 1, 'gallery: loading pill must show while the original loads');
  const slide = await page.evaluate(() => {
    const box = document.querySelector('[data-viewer-current]');
    const img = box ? box.querySelector('img') : null;
    return {
      imgNatural: img ? img.naturalWidth : 0,
      imgOpacity: img ? getComputedStyle(img).opacity : '0',
    };
  });
  assert.equal(slide.imgNatural, 300, 'gallery: thumbnail must be displayed while the original loads');
  assert.equal(slide.imgOpacity, '1', 'gallery: thumbnail must be opaque mid-flight');
  await assertOriginalLands(page, 'gallery');
  console.log('ok gallery/batch-two.png: opened on 2/2, thumbnail + pill during load, original swapped in');
  await page.close();
}

async function runStall(browser) {
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  await openAndSample(page, snapshot(), 'stall.png');
  const pill = page.getByText('原图加载中…', { exact: false });
  assert.equal(await pill.count(), 1, 'stall: loading pill must show while the fetch is stalled');
  const mid = await page.evaluate(() => {
    const box = document.querySelector('[data-viewer-current]');
    const img = box ? box.querySelector('img') : null;
    return {
      imgNatural: img ? img.naturalWidth : 0,
      imgOpacity: img ? getComputedStyle(img).opacity : '0',
    };
  });
  assert.equal(mid.imgNatural, 300, 'stall: thumbnail must be displayed while the fetch is stalled');
  assert.equal(mid.imgOpacity, '1', 'stall: thumbnail must be opaque while the fetch is stalled');
  // The fetch never answers; the slide's stall window (10s) plus
  // the rescue preload's own 2.5s delay must still land the
  // original well inside this budget.
  await page.waitForFunction(
    () => {
      const img = document.querySelector('[data-viewer-current] img');
      return img && img.complete && img.naturalWidth === 1200;
    },
    null,
    { timeout: 30000 },
  );
  await page.waitForTimeout(300);
  assert.equal(await pill.count(), 0, 'stall: pill must hide once the rescue preload lands the original');
  console.log('ok stall: stalled fetch rescued by the parallel img preload, thumbnail stayed on screen');
  await page.close();
}

// Poisoned persisted size (CEO's actual desktop failure,
// 2026-12-15): his profile's localStorage carried a 2x2 natural
// size under the original's blob key from an earlier build
// generation. The viewer pinned the slide box to 2x2 — thumbnail
// squeezed invisibly inside, no pill-era frame, just a centre dot
// for the whole (long, weak-link) download. Reproduced in a
// controlled run before the fix (box measured 2x2 mid-flight);
// the size cache now drops implausible sizes (<16px) at hydration
// and refuses to record new ones, so the slide must hold the
// fitted size from the thumbnail's own recorded size instead.
async function runPoisonedSize(browser) {
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  await openAndSample(page, snapshot(), 'with-thumb.png', { 'orig-a': { w: 2, h: 2 } });
  const pill = page.getByText('原图加载中…', { exact: false });
  assert.equal(await pill.count(), 1, 'poisoned-size: loading pill must show while the original loads');
  const slide = await page.evaluate(() => {
    const box = document.querySelector('[data-viewer-current]');
    const img = box ? box.querySelector('img') : null;
    const r = box ? box.getBoundingClientRect() : null;
    return {
      boxW: r ? Math.round(r.width) : 0,
      boxH: r ? Math.round(r.height) : 0,
      imgNatural: img ? img.naturalWidth : 0,
      imgOpacity: img ? getComputedStyle(img).opacity : '0',
    };
  });
  assert.ok(slide.boxW >= 200 && slide.boxH >= 150, `poisoned-size: slide box must hold the fitted size, got ${slide.boxW}x${slide.boxH}`);
  assert.equal(slide.imgNatural, 300, 'poisoned-size: thumbnail must be displayed at the fitted size while the original loads');
  assert.equal(slide.imgOpacity, '1', 'poisoned-size: thumbnail must be opaque mid-flight');
  await assertOriginalLands(page, 'poisoned-size');
  console.log('ok poisoned-size: 2x2 persisted size ignored, thumbnail + pill shown, original swapped in');
  await page.close();
}

// A successful decode can still replace a good thumbnail with fully
// transparent pixels. Check the actual composited colour as well as size.
async function runPoisonedBytes(browser) {
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  await openAndSample(page, snapshot(), 'with-thumb.png', null, async page => {
    await page.evaluate(async () => {
      const bytes = Uint8Array.from(atob('iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAYAAABytg0kAAAAC0lEQVR4nGNgQAcAABIAAXfx+gAAAAAASUVORK5CYII='), c => c.charCodeAt(0));
      const cache = await caches.open('console-image-cache-v1');
      await cache.put('https://console-image-cache.invalid/orig-a',
        new Response(bytes, { headers: { 'content-type': 'image/png' } }));
    });
  });
  const center = async () => {
    const { x, y, width, height } = await page.locator('[data-viewer-current]').boundingBox();
    const shot = await page.screenshot({ clip: { x: Math.floor(x + width / 2), y: Math.floor(y + height / 2), width: 1, height: 1 } });
    return page.evaluate(async bytes => {
      const bitmap = await createImageBitmap(new Blob([new Uint8Array(bytes)]));
      const ctx = document.createElement('canvas').getContext('2d');
      ctx.drawImage(bitmap, 0, 0);
      return Array.from(ctx.getImageData(0, 0, 1, 1).data);
    }, Array.from(shot));
  };
  console.log('poisoned-bytes mid', await page.locator('[data-viewer-current] img').evaluate(img => ({
    width: img.naturalWidth, opacity: getComputedStyle(img).opacity, loading: document.body.innerText.includes('原图加载中'),
  })));
  assert.deepEqual(await center(), [120, 160, 220, 255], 'poisoned-bytes: thumbnail must remain painted during recovery');
  await assertOriginalLands(page, 'poisoned-bytes');
  assert.deepEqual(await center(), [40, 90, 200, 255], 'poisoned-bytes: real original pixels must be displayed');
  console.log('ok poisoned-bytes: invalid cached original discarded, thumbnail and original pixels verified');
  await page.close();
}

// Release a batch of Cache Storage reads in one turn, original first.
// React hasn't committed the new src when the last 161 entries land.
async function runEviction(browser) {
  const page = await browser.newPage();
  await openAndSample(page, snapshot(), 'with-thumb.png', null, async page => {
    await page.evaluate(async ([original, thumbnail]) => {
      const { resolveCachedImage } = window.load('./imageCache', '/client/src/App.tsx');
      const blob = bytes => new Blob([new Uint8Array(bytes)], { type: 'image/png' });
      const orig = blob(original), other = blob(thumbnail);
      const cache = await caches.open('console-image-cache-v1');
      caches.open = async () => cache;
      const gate = new Promise(resolve => { window.releaseReads = resolve; });
      cache.match = async request => {
        const first = request.url.endsWith('/orig-a');
        if (first) {
          window.pressure = Promise.all(Array.from({ length: 161 }, (_, i) =>
            resolveCachedImage('pressure-' + i, '/thumb-a.png')));
        }
        await gate;
        return { blob: async () => first ? orig : other };
      };
      window.errors = [];
      document.addEventListener('error', e => {
        if (e.target.matches?.('[data-viewer-current] img')) window.errors.push(e.target.src);
      }, true);
    }, [Array.from(ORIG), Array.from(THUMB)]);
  });
  const img = page.locator('[data-viewer-current] img');
  const thumb = await img.evaluate(el => el.src);
  assert.equal(await img.evaluate(el => el.naturalWidth), 300);
  assert.equal(await page.evaluate(async () => {
    window.releaseReads();
    return (await window.pressure).length;
  }), 161);
  await page.waitForFunction(() => !document.body.innerText.includes('原图加载中'));
  const result = await img.evaluate(el => ({
    errors: window.errors, width: el.naturalWidth, opacity: getComputedStyle(el).opacity,
  }));
  assert.deepEqual(result, { errors: [], width: 1200, opacity: '1' });
  // Eviction must not break a new reader of either held URL. Once
  // the slide unmounts only the bubble still owns the thumbnail.
  const original = await img.evaluate(el => el.src);
  const canRead = url => page.evaluate(async src => {
    const copy = new Image();
    copy.src = src;
    return copy.decode().then(() => true, () => false);
  }, url);
  assert.equal(await canRead(original), true);
  assert.equal(await canRead(thumb), true);
  await page.getByRole('button', { name: '关闭预览' }).evaluate(el => el.click());
  await img.waitFor({ state: 'detached' });
  assert.equal(await canRead(original), false);
  assert.equal(await canRead(thumb), true);
  console.log('ok eviction: original painted after 161 concurrent cache hits');
  await page.close();
}

(async () => {
  const browser = await chromium.launch(
    { executablePath: process.env.PW_EXE, args: ['--no-sandbox'] },
  );
  await runEviction(browser);
  await runPoisonedBytes(browser);
  await run(browser, 'desktop', { viewport: { width: 1440, height: 900 } }, 'with-thumb.png', 'thumb');
  await run(browser, 'mobile', { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true }, 'with-thumb.png', 'thumb');
  await run(browser, 'desktop', { viewport: { width: 1440, height: 900 } }, 'no-thumb.png', 'grey');
  await run(browser, 'mobile', { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true }, 'no-thumb.png', 'grey');
  await runGallery(browser);
  await runStall(browser);
  await runPoisonedSize(browser);
  await browser.close();
  console.log('viewer-loading: all scenarios passed');
})().catch(e => { console.error(e); process.exit(1); });
