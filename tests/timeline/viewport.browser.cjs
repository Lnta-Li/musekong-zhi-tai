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
      await frame();
      const final = viewport.gap;
      const keyboardIntent = viewport.beginJump();
      sc.dispatchEvent(new KeyboardEvent('keydown', { key: 'PageUp' }));
      const staleKeyboardJump = viewport.finishJump(keyboardIntent, content.lastElementChild);
      const pointerIntent = viewport.beginJump();
      sc.dispatchEvent(new PointerEvent('pointerdown', { pointerType: 'mouse' }));
      const stalePointerJump = viewport.finishJump(pointerIntent, content.lastElementChild);
      return {
        initial, prepend, staleJump, growth, fractional, stage, gapAfterStage, final,
        staleKeyboardJump, stalePointerJump,
      };
    });
    assert.equal(result.initial,0);
    for (const key of ['prepend','growth','fractional','stage']) assert.ok(Math.abs(result[key]) <= 2, key);
    assert.equal(result.staleJump,false);
    assert.equal(result.staleKeyboardJump,false);
    assert.equal(result.stalePointerJump,false);
    assert.ok(result.gapAfterStage > 800);
    assert.equal(result.final,0);
    console.log(result);
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode=1; });
