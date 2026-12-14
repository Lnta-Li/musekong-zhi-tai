// Viewer zoom-anchor regression (CEO, 2026-12-14): pinch zoom must
// keep the image point under the two-finger midpoint fixed (the
// midpoint's own travel pans 1:1), and desktop wheel zoom must keep
// the image point under the cursor fixed. Both are asserted with
// coordinates: the content fraction under the anchor is measured
// from the slide element's RENDERED transform before and after the
// gesture, independent of the app's own zoom math.
//
// Run (from the artifact root, source server in another shell):
//   bun tests/timeline/source-server.ts            # port 4197
//   PLAYWRIGHT_MODULE=/path/to/playwright \
//     node tests/timeline/viewer-anchor.browser.cjs
const assert = require('node:assert/strict');
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'playwright');
const fixture = 'http://muse.test';
const source = 'http://127.0.0.1:' + (process.env.MUSE_TEST_PORT || 4197);
const epoch = Date.now() - 180_000;
const date = id => new Date(epoch + id * 1000).toISOString();
const message = (id) => ({
  id, senderId: 2, assistantNo: null, kind: 'chat', createdAt: date(id), taskId: null,
  body: 'Synthetic message ' + id, replyTo: null, media: null, batchKey: null,
  mentions: { all: false, ids: [] },
});
const member = (id, name, role) => ({
  id, name, role, department: '', title: '', capabilities: '', initials: name,
  color: '#889999', status: 'idle', quotas: [], accountStats: [],
});
const svgUrl = color => 'data:image/svg+xml;utf8,' + encodeURIComponent(
  `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="900"><rect width="1200" height="900" fill="${color}"/></svg>`);
function snapshot() {
  const state = {
    members: [member(1, '用户', 'ceo'), member(2, '成员', 'gm')],
    messages: Array.from({ length: 50 }, (_, i) => message(i + 51)),
    hasMoreMessages: false, tasks: [], commands: [], discipline: '', enterToSend: false,
    syncAppTasks: false, showStageBar: true, relayContextCount: 20, autoAcceptHours: 24,
    staleCheckSecs: 30, infiniteChatDelaySecs: 30, infiniteChatEnabled: false,
    infiniteChatSessionId: 0, typingSignals: [], stageEvents: [], assistantAvatarUrl: null,
    escalations: [],
  };
  const mk = (id, name, color) => ({
    ...message(id), senderId: 1, body: '', batchKey: 'zoom-1',
    media: { kind: 'image', name, mime: 'image/svg+xml', url: svgUrl(color), blobKey: 'zoom-' + id },
  });
  state.messages.push(mk(211, 'zoom-a.svg', '#3366cc'), mk(212, 'zoom-b.svg', '#cc6633'));
  return state;
}

async function open(browser, viewport) {
  const page = await browser.newPage({ viewport, hasTouch: !!viewport.isMobile });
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
  await page.locator('.chat-scrollbar').getByRole('button', { name: '查看图片 zoom-a.svg' }).click();
  await page.getByRole('button', { name: '关闭预览' }).waitFor();
  await page.waitForTimeout(900); // expand animation + original swap
  return page;
}

// Content fraction (u,v in 0..1 of the untransformed box) of the
// image point rendered under client point (x,y), derived purely
// from the element's rendered transform + rect.
const CONTENT_POINT = (el, [x, y]) => {
  const m = new DOMMatrixReadOnly(getComputedStyle(el).transform);
  const rect = el.getBoundingClientRect();
  const cx0 = rect.left + rect.width / 2 - m.e;
  const cy0 = rect.top + rect.height / 2 - m.f;
  return {
    u: ((x - cx0 - m.e) / m.a + el.offsetWidth / 2) / el.offsetWidth,
    v: ((y - cy0 - m.f) / m.a + el.offsetHeight / 2) / el.offsetHeight,
    s: m.a,
  };
};
// Screen position where content fraction (u,v) is rendered now.
const SCREEN_POINT = (el, [u, v]) => {
  const m = new DOMMatrixReadOnly(getComputedStyle(el).transform);
  const rect = el.getBoundingClientRect();
  const cx0 = rect.left + rect.width / 2 - m.e;
  const cy0 = rect.top + rect.height / 2 - m.f;
  return {
    x: cx0 + m.e + (u - 0.5) * el.offsetWidth * m.a,
    y: cy0 + m.f + (v - 0.5) * el.offsetHeight * m.a,
    s: m.a,
  };
};

const results = [];
function report(name, errPx, tolPx) {
  results.push({ name, errPx: +errPx.toFixed(2), tolPx, pass: errPx <= tolPx });
}

(async () => {
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_EXECUTABLE });
  try {
    /* ---------------- wheel, desktop 1150x820 ---------------- */
    {
      const page = await open(browser, { width: 1150, height: 820 });
      const slide = page.locator('[data-viewer-current]');
      const box = await slide.boundingBox();
      const W = box.width, H = box.height;
      const at = (fx, fy) => [box.x + W * fx, box.y + H * fy];

      // Case A: one big notch at an eccentric cursor (30% / 20%
      // left-above centre): scale 1 -> ~2.16.
      const pA = at(0.20, 0.30);
      const beforeA = await slide.evaluate(CONTENT_POINT, pA);
      await page.mouse.move(pA[0], pA[1]);
      await page.mouse.wheel(0, -480);
      await page.waitForTimeout(350);
      const afterA = await slide.evaluate(CONTENT_POINT, pA);
      report('wheel big notch eccentric: du (px)', Math.abs(afterA.u - beforeA.u) * W, 4);
      report('wheel big notch eccentric: dv (px)', Math.abs(afterA.v - beforeA.v) * H, 4);
      report('wheel big notch eccentric: scale', Math.abs(afterA.s - 2.16) < 0.25 ? 0 : 99, 0);

      await page.keyboard.press('Escape');
      await page.getByRole('button', { name: '关闭预览' }).waitFor({ state: 'hidden' });

      // Case B: two small notches, cursor below-left of centre —
      // the vertical anchor needs ty beyond the fit-coverage clamp
      // at these scales, which must not steal the anchor.
      await page.locator('.chat-scrollbar').getByRole('button', { name: '查看图片 zoom-a.svg' }).click();
      await page.getByRole('button', { name: '关闭预览' }).waitFor();
      await page.waitForTimeout(900);
      const box2 = await slide.boundingBox();
      const pB = [box2.x + box2.width * 0.28, box2.y + box2.height * 0.80];
      const beforeB = await slide.evaluate(CONTENT_POINT, pB);
      await page.mouse.move(pB[0], pB[1]);
      await page.mouse.wheel(0, -120);
      await page.waitForTimeout(300);
      const midB = await slide.evaluate(CONTENT_POINT, pB);
      report('wheel notch 1: dv (px)', Math.abs(midB.v - beforeB.v) * box2.height, 4);
      report('wheel notch 1: du (px)', Math.abs(midB.u - beforeB.u) * box2.width, 4);
      await page.mouse.wheel(0, -120);
      await page.waitForTimeout(300);
      const afterB = await slide.evaluate(CONTENT_POINT, pB);
      report('wheel notch 2: dv (px)', Math.abs(afterB.v - beforeB.v) * box2.height, 4);
      report('wheel notch 2: du (px)', Math.abs(afterB.u - beforeB.u) * box2.width, 4);
      await page.close();
    }

    /* ---------------- pinch, phone 390x844 ---------------- */
    {
      const page = await open(browser, { width: 390, height: 844, isMobile: true });
      const slide = page.locator('[data-viewer-current]');
      const box = await slide.boundingBox();
      // Anchor content fraction, eccentric: left-of-centre, above centre.
      const uv = [0.32, 0.38];
      const start = await slide.evaluate(SCREEN_POINT, uv);
      const mid0 = [start.x, start.y];
      const mid1 = [mid0[0] + 34, mid0[1] + 22]; // midpoint travel = pan
      // Fingers start 90px apart around mid0, end 250px apart
      // around mid1 (scale 250/90 = 2.78), in 6 steps, ALL moves
      // dispatched inside one JS turn — renders cannot interleave,
      // reproducing the device case where pointermove outruns
      // React's rendering.
      await slide.evaluate((el, { mid0, mid1 }) => {
        const target = el;
        const down = (id, x, y) => target.dispatchEvent(new PointerEvent('pointerdown', {
          bubbles: true, pointerId: id, pointerType: 'touch', clientX: x, clientY: y, isPrimary: id === 11,
        }));
        const move = (id, x, y) => window.dispatchEvent(new PointerEvent('pointermove', {
          pointerId: id, pointerType: 'touch', clientX: x, clientY: y,
        }));
        const pos = (mid, dist) => [[mid[0] - dist / 2, mid[1]], [mid[0] + dist / 2, mid[1]]];
        let [f1, f2] = pos(mid0, 90);
        down(11, f1[0], f1[1]);
        down(12, f2[0], f2[1]);
        const steps = 6;
        for (let i = 1; i <= steps; i++) {
          const t = i / steps;
          const mid = [mid0[0] + (mid1[0] - mid0[0]) * t, mid0[1] + (mid1[1] - mid0[1]) * t];
          const dist = 90 + (250 - 90) * t;
          [f1, f2] = pos(mid, dist);
          move(11, f1[0], f1[1]);
          move(12, f2[0], f2[1]);
        }
      }, { mid0, mid1 });
      await page.waitForTimeout(500);
      const landed = await slide.evaluate(SCREEN_POINT, uv);
      report('pinch: anchor x error (px)', Math.abs(landed.x - mid1[0]), 3);
      report('pinch: anchor y error (px)', Math.abs(landed.y - mid1[1]), 3);
      report('pinch: scale ~2.78', Math.abs(landed.s - 250 / 90) < 0.15 ? 0 : 99, 0);
      await page.close();
    }
  } finally {
    await browser.close();
  }
  for (const r of results) {
    console.log(`${r.pass ? 'PASS' : 'FAIL'}  ${r.name}: err=${r.errPx}px tol=${r.tolPx}px`);
  }
  const failed = results.filter(r => !r.pass);
  assert.equal(failed.length, 0, `${failed.length} anchor assertion(s) failed`);
  console.log('ALL ANCHOR ASSERTIONS PASSED');
})().catch(error => { console.error(error); process.exit(1); });
