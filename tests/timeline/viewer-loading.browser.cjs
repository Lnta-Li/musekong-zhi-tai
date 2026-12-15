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
// A stalled fetch must time out and resume through the shared transport.
// No competing direct image request is allowed.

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

async function openAndSample(page, state, imageName, seedSizes, beforeClick, video = false) {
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
  let stalled = false;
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
      assert.equal(route.request().resourceType(), 'fetch');
      if (!stalled) {
        stalled = true;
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
  const btn = page.locator('.chat-scrollbar').getByRole('button', { name: (video ? '播放视频 ' : '查看图片 ') + imageName });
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
  assert.equal(await page.locator(progressSelector).count(), 0, 'unknown total must not show a percentage bar');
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
    const placeholder = page.locator('[data-viewer-current] [data-image-placeholder]');
    assert.equal(await placeholder.locator('svg').count(), 1);
    assert.equal(await placeholder.evaluate(el => getComputedStyle(el).backgroundColor), 'rgba(128, 128, 128, 0.2)');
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

const progressSelector = '[data-viewer-chrome] [role="progressbar"]';

async function assertProgress(page, percent) {
  const bar = page.locator(progressSelector);
  assert.equal(await bar.getAttribute('aria-valuenow'), String(percent));
  const metrics = await bar.evaluate(track => {
    const pill = track.closest('[data-viewer-chrome]');
    const fill = track.firstElementChild;
    const rect = pill.getBoundingClientRect();
    return {
      text: pill.textContent,
      fits: rect.left >= 0 && rect.right <= innerWidth,
      rounded: [pill, track, fill].every(el =>
        parseFloat(getComputedStyle(el).borderRadius) >= el.getBoundingClientRect().height / 2),
      height: track.getBoundingClientRect().height,
      width: track.getBoundingClientRect().width,
      filled: fill.getBoundingClientRect().width,
    };
  });
  assert.ok(metrics.text.endsWith(percent + '%'));
  assert.ok(metrics.fits && metrics.rounded);
  assert.equal(metrics.height, 4);
  assert.ok(metrics.width >= 80 && metrics.width <= 96);
  assert.ok(Math.abs(metrics.filled - metrics.width * percent / 100) < 0.1);
}

async function runRetry(browser, mobile = false) {
  const page = await browser.newPage(mobile ? {
    viewport: { width: 320, height: 640 }, hasTouch: true, isMobile: true,
  } : {});
  const state = snapshot();
  const media = state.messages.find(m => m.id === 201).media;
  media.sizeBytes = ORIG.length;
  const cut = mobile ? Math.ceil(ORIG.length / 100) : Math.floor(ORIG.length / 2);
  const ranges = [];
  await openAndSample(page, state, media.name, null, async page => {
    await page.route('**/orig-a.png', async route => {
      ranges.push(route.request().headers().range);
      if (ranges.length === 1) return route.fulfill({ contentType: 'image/png', body: ORIG.subarray(0, cut) });
      if (ranges.length === 2) {
        await new Promise(resolve => setTimeout(resolve, 1200));
        return route.fulfill({ status: 403 });
      }
      return route.fulfill({ status: 206, contentType: 'image/png',
        headers: { 'Content-Range': 'bytes ' + cut + '-' + (ORIG.length - 1) + '/' + ORIG.length },
        body: ORIG.subarray(cut) });
    });
  });
  const percent = Math.floor(100 * cut / ORIG.length);
  await assertProgress(page, percent);
  const retry = page.getByRole('button', { name: '加载失败，点击重试' });
  await retry.waitFor();
  assert.equal(await page.locator('[data-viewer-current] img').evaluate(img => img.naturalWidth), 300);
  assert.equal(await page.locator('[data-viewer-current] [data-image-placeholder]').count(), 0);
  await retry.click();
  await assertOriginalLands(page, 'manual retry');
  assert.deepEqual(ranges, [undefined, 'bytes=' + cut + '-', 'bytes=' + cut + '-']);
  await page.close();
  console.log('ok retry: byte percentage, retained thumbnail and exact Range after manual retry');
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
  // Retry after the first stalled request.
  await page.waitForFunction(
    () => {
      const img = document.querySelector('[data-viewer-current] img');
      return img && img.complete && img.naturalWidth === 1200;
    },
    null,
    { timeout: 30000 },
  );
  await page.waitForTimeout(300);
  assert.equal(await pill.count(), 0, 'stall: pill must hide once the retry lands the original');
  console.log('ok stall: stalled fetch resumed via the shared downloader, thumbnail stayed on screen');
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
      const { lookup } = window.load('./imageCache', '/client/src/App.tsx');
      const blob = bytes => new Blob([new Uint8Array(bytes)], { type: 'image/png' });
      const orig = blob(original), other = blob(thumbnail);
      const cache = await caches.open('console-image-cache-v1');
      caches.open = async () => cache;
      const gate = new Promise(resolve => { window.releaseReads = resolve; });
      cache.match = async request => {
        const first = request.url.endsWith('/orig-a');
        if (first) {
          window.pressure = Promise.all(Array.from({ length: 161 }, (_, i) =>
            lookup({ key: 'pressure-' + i, url: '/thumb-a.png', image: true })));
        }
        await gate;
        return new Response(first ? orig : other);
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

// Gate the media body at 42% while allowing a distinct MP4 index range.
// Exercise real audio/video tracks and the browser decoder, including a
// rebuffer without a source reset. These cases require FFmpeg with x264/VP9.
async function runVideo(browser, format) {
  const webm = format === 'webm';
  const ext = webm ? 'webm' : 'mp4';
  const fs = require('node:fs');
  const dir = fs.mkdtempSync(require('node:path').join(require('node:os').tmpdir(), 'muse-stream-'));
  const path = dir + '/movie.' + ext;
  let bytes;
  try {
    require('node:child_process').execFileSync('ffmpeg', [
      '-loglevel', 'error', '-f', 'lavfi', '-i', 'testsrc2=size=192x108:rate=24',
      '-f', 'lavfi', '-i', 'sine=frequency=440', '-t', '6', '-c:v', webm ? 'libvpx-vp9' : 'libx264',
      '-g', '24', ...(webm ? ['-an'] : ['-c:a', 'aac']), ...(format === 'faststart' ? ['-movflags', '+faststart'] : []),
      path,
    ]);
    bytes = fs.readFileSync(path);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
  const page = await browser.newPage();
  const state = snapshot();
  const media = state.messages.at(-1).media;
  Object.assign(media, {kind: 'video', mime: 'video/' + ext, name: 'movie.' + ext,
    url: fixture + '/movie.' + ext, blobKey: 'movie', sizeBytes: bytes.length });
  const cut = Math.floor(bytes.length * 0.42);
  await page.addInitScript(({ base64, cut, ext }) => {
    const bytes = Uint8Array.from(atob(base64), c => c.charCodeAt(0));
    const fetch = window.fetch;
    window.ranges = [];
    const gate = new Promise(resolve => window.release = resolve);
    window.fetch = async (url, init) => {
      if (!String(url).endsWith('/movie.' + ext)) return fetch(url, init);
      const range = new Headers(init.headers).get('Range');
      window.ranges.push(range);
      const [, start, end] = /^bytes=(\d+)-(\d*)$/.exec(range || 'bytes=0-');
      const from = +start, to = end ? +end + 1 : bytes.length;
      const headers = { 'Content-Type': 'video/' + ext, 'Content-Length': String(to - from) };
      if (range) headers['Content-Range'] = 'bytes ' + from + '-' + (to-1) + '/' + bytes.length;
      let cancelled = false;
      const stream = new ReadableStream({
        cancel() { cancelled = true; },
        async start(controller) {
          if (from < cut) controller.enqueue(bytes.slice(from, cut));
          if (from <= cut) await gate;
          if (!cancelled && !init.signal.aborted) {
            controller.enqueue(bytes.slice(Math.max(from, cut), to));
            controller.close();
          }
        },
      });
      return new Response(stream, {status: range ? 206 : 200, headers});
    };
  }, {base64: bytes.toString('base64'), cut, ext});
  await openAndSample(page, state, media.name, null, null, true);
  const video = page.locator('[data-viewer-current] video');
  await video.evaluate(v => { v.muted = true; void v.play(); });
  await page.waitForFunction(() => document.querySelector('[data-viewer-current] video')?.currentTime > 0.1, null, {timeout: 5000});
  const src = await video.evaluate(v => v.src);
  assert.equal(await video.evaluate(v => getComputedStyle(v).opacity), '1');
  assert.deepEqual(await page.evaluate(() => window.ranges), format !== 'tail' ? [null] :
    [null, 'bytes=' + (bytes.indexOf('moov')-4) + '-', 'bytes=' + cut + '-' + (bytes.indexOf('moov')-5)]);
  if (format === 'tail') {
    const progress = page.locator(progressSelector);
    await progress.waitFor({ timeout: 5000 });
    const loaded = cut + bytes.length - (bytes.indexOf('moov') - 4);
    await assertProgress(page, Math.floor(100 * loaded / bytes.length));
    assert.equal(await video.evaluate(v => getComputedStyle(v).opacity), '1');
    assert.ok(await video.evaluate(v => v.currentTime) > 1);
  }
  await page.evaluate(() => window.release());
  await page.waitForFunction(() => {
    const v = document.querySelector('[data-viewer-current] video');
    return v && v.buffered.length && v.buffered.end(0) > 5.8 && v.currentTime > 3;
  }, null, { timeout: 5000 });
  assert.equal(await video.evaluate(v => v.src), src);
  assert.equal(await page.locator(progressSelector).count(), 0);
  await page.close();
  console.log('ok streaming before EOF and uninterrupted source: ' + format);
}

(async () => {
  const browser = await chromium.launch(
    { executablePath: process.env.PW_EXE, args: ['--no-sandbox'] },
  );
  await runVideo(browser, 'webm');
  await runVideo(browser, 'tail');
  await runVideo(browser, 'faststart');
  if (process.env.ONLY_VIDEO) return browser.close();
  await runRetry(browser);
  await runRetry(browser, true);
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
