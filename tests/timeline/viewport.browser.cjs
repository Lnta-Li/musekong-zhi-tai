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
      // Pill-tap fast smooth scroll (task 178): latest(true)
      // glides to the bottom instead of teleporting — through
      // intermediate positions, monotonically, landing exactly
      // on the bottom within the capped duration however far
      // away the reader was. Residual momentum steps during
      // must not snap it to the bottom, and a deliberate grab
      // mid-glide interrupts it into reading.
      const dragAway = async (distance) => {
        touch('touchstart', 100);
        touch('touchmove', 170);
        sc.scrollTop -= distance;
        await frame();
        touch('touchend', 170);
      };
      viewport.latest();
      await frame();
      await dragAway(3000);
      const smoothStartGap = viewport.gap;
      const smoothT0 = performance.now();
      viewport.latest(true);
      const smoothSamples = [];
      while (viewport.gap > 0 && performance.now() - smoothT0 < 1500) {
        await frame();
        smoothSamples.push(sc.scrollTop);
      }
      const smoothMs = performance.now() - smoothT0;
      const smoothFinalGap = viewport.gap;
      const smoothMode = viewport.mode;
      await dragAway(3000);
      viewport.latest(true);
      await frame();
      let smoothMomentumMinGap = Infinity;
      for (let i = 0; i < 6; i++) {
        sc.scrollTop -= 60;
        sc.dispatchEvent(new Event('scroll'));
        smoothMomentumMinGap = Math.min(smoothMomentumMinGap, viewport.gap);
        await frame();
      }
      const smoothMomentumFinalGap = await waitBottom();
      const smoothMomentumMode = viewport.mode;
      await dragAway(3000);
      viewport.latest(true);
      await waitMs(90);
      const smoothInterruptMidGap = viewport.gap;
      touch('touchstart', 200);
      touch('touchend', 200);
      await waitMs(700);
      const smoothInterruptGap = viewport.gap;
      const smoothInterruptMode = viewport.mode;
      // Stage-bar fold scroll sync (task 182): while a height
      // animation is tracked, a pinned stream's scrollTop follows
      // the measured height frame by frame — the same curve the
      // height itself animates on — so the gap stays ~0 with no
      // reverse jump in either direction; in reading mode the
      // track freezes scrollTop outright, even for growth above
      // the anchor rows, which the anchor reconcile would
      // otherwise compensate by writing scrollTop.
      const sampleTrack = async (durationMs, collect) => {
        await new Promise(resolve => {
          const start = performance.now();
          const tick = () => {
            collect();
            if (performance.now() - start > durationMs) resolve();
            else requestAnimationFrame(tick);
          };
          requestAnimationFrame(tick);
        });
      };
      viewport.latest();
      await frame();
      const foldGaps = [];
      const foldTops = [];
      const stopFold = viewport.trackAnimatedHeight(() => tail().getBoundingClientRect().height);
      const foldAnim = tail().animate(
        [{ height: '1260px' }, { height: '1560px' }],
        { duration: 520, easing: 'cubic-bezier(0.22, 1, 0.36, 1)', fill: 'forwards' });
      await sampleTrack(700, () => { foldGaps.push(viewport.gap); foldTops.push(sc.scrollTop); });
      await foldAnim.finished;
      stopFold();
      const foldEndGap = viewport.gap;
      const unfoldGaps = [];
      const unfoldTops = [];
      const stopUnfold = viewport.trackAnimatedHeight(() => tail().getBoundingClientRect().height);
      const unfoldAnim = tail().animate(
        [{ height: '1560px' }, { height: '1260px' }],
        { duration: 440, easing: 'cubic-bezier(0.32, 0.72, 0.24, 1)', fill: 'forwards' });
      await sampleTrack(640, () => { unfoldGaps.push(viewport.gap); unfoldTops.push(sc.scrollTop); });
      await unfoldAnim.finished;
      stopUnfold();
      const unfoldEndGap = viewport.gap;
      await dragAway(600);
      const readStartTop = sc.scrollTop;
      const readFirst = content.firstElementChild;
      const stopRead = viewport.trackAnimatedHeight(() => readFirst.getBoundingClientRect().height);
      const readAnim = readFirst.animate(
        [{ height: '80px' }, { height: '320px' }],
        { duration: 520, easing: 'cubic-bezier(0.22, 1, 0.36, 1)', fill: 'forwards' });
      const readTops = [];
      await sampleTrack(700, () => { readTops.push(sc.scrollTop); });
      await readAnim.finished;
      stopRead();
      const readEndTop = sc.scrollTop;
      const readMode = viewport.mode;
      return {
        foldGaps, foldTops, foldEndGap, unfoldGaps, unfoldTops, unfoldEndGap,
        readTops, readStartTop, readEndTop, readMode,
        smoothStartGap, smoothSamples, smoothMs, smoothFinalGap, smoothMode,
        smoothMomentumMinGap, smoothMomentumFinalGap, smoothMomentumMode,
        smoothInterruptMidGap, smoothInterruptGap, smoothInterruptMode,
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
    assert.ok(result.smoothStartGap > 2000, 'smooth scroll starts far from the bottom');
    assert.ok(result.smoothSamples.length >= 5, 'pill tap passes through intermediate positions, no teleport');
    assert.ok(result.smoothSamples.every((value, index) =>
      index === 0 || value >= result.smoothSamples[index - 1] - 1),
      'pill-tap glide moves monotonically toward the bottom');
    assert.ok(result.smoothMs < 900, 'pill-tap glide is fast (capped duration)');
    assert.equal(result.smoothFinalGap, 0, 'pill-tap glide lands exactly on the bottom');
    assert.equal(result.smoothMode, 'following', 'pill-tap glide ends following');
    assert.ok(result.smoothMomentumMinGap > 0, 'residual momentum during the glide does not snap to the bottom');
    assert.equal(result.smoothMomentumFinalGap, 0, 'glide with residual momentum still lands on the bottom');
    assert.equal(result.smoothMomentumMode, 'following', 'glide with residual momentum ends following');
    assert.ok(result.smoothInterruptMidGap > 200, 'glide was underway when the grab landed');
    assert.ok(result.smoothInterruptGap > 200, 'grab mid-glide stops the smooth scroll');
    assert.equal(result.smoothInterruptMode, 'reading', 'grab mid-glide hands control back to the reader');
    assert.ok(result.foldTops[result.foldTops.length - 1] - result.foldTops[0] > 200,
      'tracked expand actually grew the stream');
    assert.ok(result.foldGaps.every(gap => gap <= 2),
      'tracked expand keeps the bottom pinned every frame, max gap ' + Math.max(...result.foldGaps));
    assert.ok(result.foldTops.every((value, index) =>
      index === 0 || value >= result.foldTops[index - 1] - 1),
      'tracked expand never scrolls backwards (no reverse jump)');
    assert.equal(result.foldEndGap, 0, 'tracked expand lands exactly on the bottom');
    assert.ok(result.unfoldGaps.every(gap => gap <= 2),
      'tracked collapse keeps the bottom pinned every frame, max gap ' + Math.max(...result.unfoldGaps));
    assert.ok(result.unfoldTops.every((value, index) =>
      index === 0 || value <= result.unfoldTops[index - 1] + 1),
      'tracked collapse never scrolls backwards (no reverse jump)');
    assert.equal(result.unfoldEndGap, 0, 'tracked collapse lands exactly on the bottom');
    assert.ok(result.readTops.length > 10, 'reading-mode track sampled across the animation');
    assert.ok(result.readTops.every(top => Math.abs(top - result.readStartTop) <= 1),
      'tracked growth in reading mode never moves scrollTop');
    assert.ok(Math.abs(result.readEndTop - result.readStartTop) <= 1,
      'reading-mode track leaves scrollTop unchanged after settling');
    assert.equal(result.readMode, 'reading', 'reading-mode track does not flip the mode');
    console.log(result);
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode=1; });
