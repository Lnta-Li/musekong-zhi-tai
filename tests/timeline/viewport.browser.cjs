const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'playwright');
const { execFileSync } = require('node:child_process');
const assert = require('node:assert/strict');
(async () => {
  const source = execFileSync('bun', ['-e',
    'console.log(new Bun.Transpiler({loader:"ts"}).transformSync(await Bun.file("client/src/timeline/viewport.ts").text()))'],
    {encoding:'utf8'}).replace(/^export /gm, '');
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage();
    await page.setContent('<style>#sc{height:400px;overflow:auto;overflow-anchor:none} [data-row-id]{height:80px}</style><div id=sc tabindex=0><div data-message-scroll-content></div></div>');
    await page.addScriptTag({content: source + '\nwindow.createViewport = () => new TimelineViewport();'});
    const result = await page.evaluate(async () => {
      const sc = document.querySelector('#sc');
      const content = sc.firstElementChild;
      const rows = (start, count) => Array.from({length:count}, (_,i) => {
        const row = document.createElement('div');
        row.dataset.rowId = start+i;
        row.textContent = start+i;
        return row;
      });
      content.append(...rows(51,50));
      const viewport = window.createViewport();
      sc.addEventListener('scroll', () => viewport.onScroll());
      viewport.attach(sc, () => {}, () => {});
      const frame = () => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)));
      const initial = viewport.gap;
      const takeover = () => sc.dispatchEvent(new WheelEvent('wheel'));
      takeover();
      sc.scrollTop -= 500;
      await frame();
      const intent = viewport.beginJump();
      takeover();
      sc.scrollTop -= 300;
      await frame();
      const row = content.querySelector('[data-row-id="86"]');
      const y = row.getBoundingClientRect().top;
      content.prepend(...rows(1,50));
      viewport.commit();
      const prepend = row.getBoundingClientRect().top - y;
      const staleJump = viewport.finishJump(intent, content.lastElementChild);
      content.firstElementChild.style.height = '280px';
      await frame();
      const growth = row.getBoundingClientRect().top - y;
      for (let i = 1; i <= 12; i++) {
        content.firstElementChild.style.height = 280 + i / 4 + 'px';
        await frame();
      }
      const fractional = row.getBoundingClientRect().top - y;
      for (let i=0;i<10;i++) {
        content.lastElementChild.style.height = 100+i*10+'px';
        await frame();
      }
      const stage = row.getBoundingClientRect().top - y;
      const gapAfterStage = viewport.gap;
      viewport.latest();
      content.lastElementChild.style.height = '280px';
      // Smooth follow (task 171 supplement): growth while following
      // glides scrollTop to the bottom on rAF — it must pass
      // through intermediate positions and land exactly at gap 0.
      const glideSamples = [];
      for (let i = 0; i < 120 && viewport.gap > 0; i++) {
        await frame();
        glideSamples.push(sc.scrollTop);
      }
      const final = viewport.gap;
      const glideSteps = glideSamples.slice(1).map((value, index) => Math.abs(value - glideSamples[index]));
      const keyboardIntent = viewport.beginJump();
      sc.dispatchEvent(new KeyboardEvent('keydown', { key: 'PageUp' }));
      const staleKeyboardJump = viewport.finishJump(keyboardIntent, content.lastElementChild);
      const pointerIntent = viewport.beginJump();
      sc.dispatchEvent(new PointerEvent('pointerdown', { pointerType: 'mouse' }));
      const stalePointerJump = viewport.finishJump(pointerIntent, content.lastElementChild);
      // Bottom-pinning rule (task 171): at the bottom, every
      // geometry change keeps the pin; only a deliberate scroll
      // away ends it, and scrolling back resumes it.
      const waitBottom = async () => {
        for (let i = 0; i < 100 && viewport.gap > 0; i++) await frame();
        return viewport.gap;
      };
      const tail = () => content.lastElementChild;
      viewport.latest();
      await frame();
      // A tap on the stream, then growth: still pinned.
      sc.dispatchEvent(new PointerEvent('pointerdown', { pointerType: 'touch', clientY: 200 }));
      tail().style.height = '480px';
      const tapGrowthGap = await waitBottom();
      const tapGrowthMode = viewport.mode;
      // A tap, then a large shrink (stage fold / typing exit).
      sc.dispatchEvent(new PointerEvent('pointerdown', { pointerType: 'touch', clientY: 200 }));
      tail().style.height = '180px';
      await frame();
      const tapShrinkGap = viewport.gap;
      // Large shrink with regrowth before the scroll event lands
      // (clamp + regrow well past the old 16px tolerance).
      tail().style.height = '80px';
      tail().style.height = '260px';
      sc.dispatchEvent(new Event('scroll'));
      const clampRegrowGap = await waitBottom();
      // Scroller resize both ways (composer / keyboard / window).
      sc.style.height = '250px';
      const resizeShrinkGap = await waitBottom();
      sc.style.height = '400px';
      await frame();
      const resizeGrowGap = viewport.gap;
      // Stage-bar style expand then collapse.
      tail().style.height = '500px';
      const expandGap = await waitBottom();
      tail().style.height = '260px';
      await frame();
      const collapseGap = viewport.gap;
      // A lagging programmatic scroll position with no away
      // gesture (pin/glide scroll event delivered late) re-pins.
      tail().style.height = '460px';
      await frame();
      sc.scrollTop -= 80;
      sc.dispatchEvent(new Event('scroll'));
      const laggingScrollGap = await waitBottom();
      const laggingScrollMode = viewport.mode;
      // Deliberate wheel-up leaves the bottom and growth no
      // longer pins.
      sc.dispatchEvent(new WheelEvent('wheel', { deltaY: -120 }));
      sc.scrollTop -= 200;
      await frame();
      const wheelAwayMode = viewport.mode;
      const wheelAwayGap = viewport.gap;
      tail().style.height = '560px';
      await frame();
      const wheelAwayGrowthGap = viewport.gap;
      // Scrolling back to the bottom resumes following.
      sc.scrollTop = sc.scrollHeight;
      sc.dispatchEvent(new Event('scroll'));
      await frame();
      const backMode = viewport.mode;
      tail().style.height = '660px';
      const backGrowthGap = await waitBottom();
      // Touch drag toward older messages leaves the bottom.
      const touch = (type, y) => sc.dispatchEvent(new TouchEvent(type, {
        touches: type === 'touchend' ? [] : [new Touch({ identifier: 0, target: sc, clientY: y })],
      }));
      touch('touchstart', 100);
      touch('touchmove', 170);
      sc.scrollTop -= 150;
      await frame();
      const touchAwayMode = viewport.mode;
      const touchAwayGap = viewport.gap;
      touch('touchend', 170);
      // A gesture DURING the follow glide (task 171, CEO report
      // 2026-12-13: task card + reply landed together and the
      // stream stayed offset above the bottom): tap / wheel-down /
      // touchstart bump the generation, which used to abort the
      // glide halfway with no further geometry change to re-pin.
      // The glide must still land exactly on the bottom.
      const waitMs = ms => new Promise(r => setTimeout(r, ms));
      viewport.latest();
      await frame();
      tail().style.height = '860px';
      await waitMs(60);
      const midGlideGap = viewport.gap;
      sc.dispatchEvent(new PointerEvent('pointerdown', { pointerType: 'touch', clientY: 200 }));
      await waitMs(900);
      const tapMidGlideGap = viewport.gap;
      const tapMidGlideMode = viewport.mode;
      tail().style.height = '1060px';
      await waitMs(60);
      sc.dispatchEvent(new WheelEvent('wheel', { deltaY: 120 }));
      await waitMs(900);
      const wheelDownMidGlideGap = viewport.gap;
      tail().style.height = '1260px';
      await waitMs(60);
      touch('touchstart', 200);
      await waitMs(900);
      const touchMidGlideGap = viewport.gap;
      touch('touchend', 200);
      // Leftover momentum vs pill tap (task 176): the reader
      // flicks toward older messages, the scroller keeps coasting
      // upward with no finger on it, and the new-message pill is
      // tapped mid-coast. latest() must brake the coast and the
      // follow pin must snap straight back from any residual
      // momentum step — never glide against it (the reported
      // up/down twitch) and never read the coast (or trackpad
      // wheel-up momentum events) as the reader leaving. A
      // deliberate touch drag right after still leaves at once,
      // and once the guard expires wheel-up leaves as before.
      viewport.latest();
      const brakeOverflow = sc.style.overflowY;
      await frame();
      const restoredOverflow = sc.style.overflowY;
      let momentumMaxGap = 0;
      for (let i = 0; i < 8; i++) {
        sc.scrollTop -= 60;
        sc.dispatchEvent(new Event('scroll'));
        momentumMaxGap = Math.max(momentumMaxGap, viewport.gap);
        await frame();
        momentumMaxGap = Math.max(momentumMaxGap, viewport.gap);
      }
      const momentumMode = viewport.mode;
      sc.dispatchEvent(new WheelEvent('wheel', { deltaY: -120 }));
      sc.scrollTop -= 120;
      sc.dispatchEvent(new Event('scroll'));
      await frame();
      const wheelMomentumMode = viewport.mode;
      const wheelMomentumGap = viewport.gap;
      touch('touchstart', 100);
      touch('touchmove', 170);
      sc.scrollTop -= 150;
      await frame();
      const grabAfterLatestMode = viewport.mode;
      const grabAfterLatestGap = viewport.gap;
      touch('touchend', 170);
      viewport.latest();
      await frame();
      await waitMs(1150);
      sc.dispatchEvent(new WheelEvent('wheel', { deltaY: -120 }));
      sc.scrollTop -= 200;
      await frame();
      const wheelAfterGuardMode = viewport.mode;
      const wheelAfterGuardGap = viewport.gap;
      return {
        brakeOverflow, restoredOverflow, momentumMaxGap, momentumMode,
        wheelMomentumMode, wheelMomentumGap,
        grabAfterLatestMode, grabAfterLatestGap,
        wheelAfterGuardMode, wheelAfterGuardGap,
        midGlideGap, tapMidGlideGap, tapMidGlideMode,
        wheelDownMidGlideGap, touchMidGlideGap,
        initial, prepend, staleJump, growth, fractional, stage, gapAfterStage, final,
        staleKeyboardJump, stalePointerJump, glideSamples, glideSteps,
        tapGrowthGap, tapGrowthMode, tapShrinkGap, clampRegrowGap,
        resizeShrinkGap, resizeGrowGap, expandGap, collapseGap,
        laggingScrollGap, laggingScrollMode, wheelAwayMode, wheelAwayGap,
        wheelAwayGrowthGap, backMode, backGrowthGap, touchAwayMode, touchAwayGap,
      };
    });
    assert.equal(result.initial,0);
    for (const key of ['prepend','growth','fractional','stage']) assert.ok(Math.abs(result[key]) <= 2, key);
    assert.equal(result.staleJump,false);
    assert.equal(result.staleKeyboardJump,false);
    assert.equal(result.stalePointerJump,false);
    assert.ok(result.gapAfterStage > 800);
    assert.equal(result.final,0);
    assert.ok(result.glideSamples.length >= 3, 'follow glide passes through intermediate positions');
    assert.ok(Math.max(...result.glideSteps) < 60, 'follow glide has no teleport step');
    for (const key of ['tapGrowthGap','tapShrinkGap','clampRegrowGap','resizeShrinkGap',
      'resizeGrowGap','expandGap','collapseGap','laggingScrollGap','backGrowthGap']) {
      assert.equal(result[key], 0, key);
    }
    assert.equal(result.tapGrowthMode, 'following');
    assert.equal(result.laggingScrollMode, 'following');
    assert.equal(result.wheelAwayMode, 'reading');
    assert.ok(result.wheelAwayGap > 100, 'wheel up leaves the bottom');
    assert.ok(result.wheelAwayGrowthGap > result.wheelAwayGap, 'growth does not pin while reading');
    assert.equal(result.backMode, 'following');
    assert.equal(result.touchAwayMode, 'reading');
    assert.ok(result.touchAwayGap > 100, 'touch drag leaves the bottom');
    assert.ok(result.midGlideGap > 20, 'glide was underway when the tap landed');
    assert.equal(result.tapMidGlideGap, 0, 'tap mid-glide still lands on the bottom');
    assert.equal(result.tapMidGlideMode, 'following');
    assert.equal(result.wheelDownMidGlideGap, 0, 'wheel-down mid-glide still lands on the bottom');
    assert.equal(result.touchMidGlideGap, 0, 'touchstart mid-glide still lands on the bottom');
    assert.equal(result.brakeOverflow, 'hidden', 'latest() brakes momentum via overflow toggle');
    assert.equal(result.restoredOverflow, '', 'overflow restored after the brake frame');
    assert.equal(result.momentumMaxGap, 0, 'residual momentum steps snap straight back to the bottom');
    assert.equal(result.momentumMode, 'following', 'momentum coast does not leave the bottom');
    assert.equal(result.wheelMomentumMode, 'following', 'wheel-up momentum does not leave the bottom');
    assert.equal(result.wheelMomentumGap, 0, 'wheel-up momentum step snaps back');
    assert.equal(result.grabAfterLatestMode, 'reading', 'deliberate touch drag after latest() still leaves');
    assert.ok(result.grabAfterLatestGap > 100, 'touch drag after latest() moves away');
    assert.equal(result.wheelAfterGuardMode, 'reading', 'wheel-up leaves once the momentum guard expires');
    assert.ok(result.wheelAfterGuardGap > 100, 'wheel-up after guard moves away');
    console.log(result);
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode=1; });
