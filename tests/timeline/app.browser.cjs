const assert = require('node:assert/strict');
const zlib = require('node:zlib');
const { once } = require('node:events');
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'playwright');
const fixture = 'http://muse.test';
const source = 'http://127.0.0.1:' + (process.env.MUSE_TEST_PORT || 4197);
const compareOnly = process.env.MUSE_COMPARE_ONLY === '1';
const check = (condition, message) => { if (!compareOnly) assert.ok(condition, message); };
const wait = ms => new Promise(resolve => setTimeout(resolve, ms));
const scroller = '.chat-scrollbar';
const epoch = Date.now() - 180_000;
const date = id => new Date(epoch + id * 1000).toISOString();
const message = (id, heavy = 0) => ({
  id, senderId: 2, assistantNo: null, kind: 'chat', createdAt: date(id), taskId: null,
  body: heavy ? ('### Synthetic **message ' + id + '**\n\n- First\n- Second\n\n').repeat(heavy)
    : 'Synthetic message ' + id + ' '.repeat(10) + '测量内容'.repeat(15),
  replyTo: null, media: null, batchKey: null, mentions: { all: false, ids: [] },
});
const member = (id, name, role) => ({
  id, name, role, department: '', title: '', capabilities: '', initials: name,
  color: '#889999', status: 'idle', quotas: [], accountStats: [],
});
const snapshot = (heavy = 0) => ({
  members: [member(1, '用户', 'ceo'), member(2, '成员', 'gm')],
  messages: Array.from({ length: 50 }, (_, index) => message(index + 51, heavy)),
  hasMoreMessages: false, tasks: [], commands: [], discipline: '', enterToSend: false,
  syncAppTasks: false, showStageBar: true, relayContextCount: 20, autoAcceptHours: 24,
  staleCheckSecs: 30, infiniteChatDelaySecs: 30, infiniteChatEnabled: false, infiniteChatSessionId: 0,
  typingSignals: [], stageEvents: [], assistantAvatarUrl: null, escalations: [],
});
const stage = (id, name) => ({
  id, stage: name, messageId: 100, assistantNo: 1, detail: name === 'relay' ? '' : '阶段说明',
  createdAt: date(100 + id),
});
const task = {
  id: 7, title: '测试任务', status: 'working', progress: 25, assigneeId: 2, assistantNo: null,
  createdAt: date(100), updatedAt: date(100), detail: '', dispatchContext: null, result: '',
  reports: [], reviewingSince: null, autoAcceptAt: null,
};
const actionIs = name => request =>
  request.url().endsWith('/actions') && request.postDataJSON()?.action === name;
const metrics = page => page.$eval(scroller, el => ({
  top: el.scrollTop, height: el.scrollHeight, gap: el.scrollHeight - el.clientHeight - el.scrollTop,
  rows: el.querySelectorAll('[data-row-id]').length,
}));
const yOf = (page, id) => page.locator(`[data-message-id="${id}"]`)
  .evaluate(el => el.getBoundingClientRect().top);

(async () => {
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_EXECUTABLE });
  console.log('Chromium', browser.version());
  const errors = [];
  async function open(state, options = {}) {
    const page = await browser.newPage({ viewport: { width: 1150, height: 820 } });
    let stamp = 1;
    const calls = {};
    const settingsArgs = [];
    const sendArgs = [];
    let stateBytes = 0;
    const requestTimes = [];
    page.on('pageerror', error => { errors.push(error.message); console.error(error.message); });
    await page.addInitScript(() => {
      window.__appRenders = 0;
      window.__timelineRenders = 0;
      window.__markdownParses = 0;
      window.__rowRenders = 0;
      window.storageWrites = 0;
      const setItem = Storage.prototype.setItem;
      Storage.prototype.setItem = function (...args) {
        window.storageWrites++;
        return setItem.apply(this, args);
      };
      window.rects = 0;
      window.long = [];
      window.loopDelays = [];
      window.inputEvents = [];
      let lastTick = performance.now();
      setInterval(() => {
        const now = performance.now();
        window.loopDelays.push(Math.max(0, now - lastTick - 25));
        lastTick = now;
      }, 25);
      for (const type of ['click', 'wheel', 'pointerdown']) {
        document.addEventListener(type, event => {
          window.inputEvents.push({
            type, delayMs: Math.round(performance.now() - event.timeStamp),
            inTimeline: Boolean(event.target.closest('.chat-scrollbar')),
          });
        }, true);
      }
      window.initial = [];
      const measure = Element.prototype.getBoundingClientRect;
      Element.prototype.getBoundingClientRect = function () {
        if (this.matches('[data-message-id]')) window.rects++;
        return measure.call(this);
      };
      new PerformanceObserver(list => window.long.push(...list.getEntries().map(entry =>
        Math.round(entry.duration)))).observe({ type: 'longtask', buffered: true });
      const frame = () => {
        const el = document.querySelector('.chat-scrollbar');
        if (el?.style.visibility === 'visible') {
          window.initial.push(el.scrollHeight - el.clientHeight - el.scrollTop);
          if (window.initial.length === 8) return;
        }
        requestAnimationFrame(frame);
      };
      requestAnimationFrame(frame);
    });
    await page.route('**/*', async route => {
      const url = new URL(route.request().url());
      if (url.origin !== fixture) return route.abort();
      if (url.pathname === '/host' && options.framed) {
        return route.fulfill({
          contentType: 'text/html',
          body: '<iframe name="muse-console" src="/" style="position:fixed;inset:0;width:100%;height:100%;border:0"></iframe>',
        });
      }
      if (url.pathname === '/actions') {
        const { action, args } = route.request().postDataJSON();
        calls[action] = (calls[action] || 0) + 1;
        requestTimes.push({ action, time: Date.now() });
        let data;
        let outcomeUnknown = false;
        let holdSettingsResponse = false;
        if (action === 'getState') {
          // Mutable on purpose: a test can raise this after the
          // first load (e.g. before a reload) to hold the snapshot
          // back while it inspects what the persisted seed renders.
          if (options.stateDelayMs) await wait(options.stateDelayMs);
          data = { ...state, changeStamp: String(stamp) };
        }
        if (action === 'getChangeStamp') data = { stamp: String(stamp) };
        if (action === 'getConsoleSettings') data = { discipline: state.discipline || '测试纪律', commands: state.commands };
        if (action === 'updateSettings') {
          settingsArgs.push(args);
          // Settle-guarantee scenarios (2026-12-13): 'late-applied'
          // lands the write but holds the confirmation past the
          // client's save deadline (the save must reconcile and
          // settle as success); 'late-dropped' never lands it and
          // also holds the confirmation (the save must settle as a
          // clear failure). Both hold for 30s — past the deadline,
          // well inside the test's own waits.
          if (options.settingsSaveMode === 'late-applied' || options.settingsSaveMode === 'late-dropped') {
            holdSettingsResponse = true;
          }
          if (options.settingsSaveMode !== 'late-dropped') {
            let next = { ...state };
            if (args.infiniteChatDelaySecs != null) next = { ...next, infiniteChatDelaySecs: args.infiniteChatDelaySecs };
            if (args.infiniteChatEnabled != null && args.infiniteChatEnabled !== state.infiniteChatEnabled) {
              next = { ...next, infiniteChatEnabled: args.infiniteChatEnabled, infiniteChatSessionId: (state.infiniteChatSessionId || 0) + 1 };
              // Mirror the server: a real on→off save posts the
              // 「无限续聊已关闭」 system notice into the group.
              if (!args.infiniteChatEnabled) {
                const noticeId = Math.max(...next.messages.map(row => row.id)) + 1;
                next = { ...next, messages: [...next.messages, { ...message(noticeId), senderId: null, kind: 'system', body: '无限续聊已关闭' }] };
              }
              stamp++;
            }
            state = next;
          }
          data = { ok: true };
        }
        if (action === 'getMessagesBefore') {
          await wait(options.historyDelay ?? 500);
          data = { messages: (options.history ?? []).filter(row => row.id < args.beforeId).slice(-50), hasMore: false };
        }
        if (action === 'getStageDetails') data = [{ id: 2, detail: '按需阶段描述' }];
        if (action === 'getTaskDetails') {
          await wait(options.taskDetailsDelay ?? 0);
          data = {
            detail: '按需任务输入',
            dispatchContext: { context: '按需上下文', employeeCard: '', commands: '', gmMessage: '' },
          };
        }
        if (action === 'checkForUpdate') data = { hasUpdate: true, remoteVersion: '0.99.1211-2' };
        if (action === 'setInfiniteChat') {
          // Mirror the server: asking for the state it is already
          // in is a no-op (no session bump, no stamp move). There
          // is no app-open reset call at all — off is the code
          // default, and the fixture's call counts assert startup
          // never calls this.
          if (state.infiniteChatEnabled !== args.enabled) {
            state = { ...state, infiniteChatEnabled: args.enabled, infiniteChatSessionId: (state.infiniteChatSessionId || 0) + 1 };
            stamp++;
          }
          data = { enabled: args.enabled, sessionId: state.infiniteChatSessionId || 0, delaySecs: state.infiniteChatDelaySecs ?? 30 };
        }
        if (action === 'sendMessage') {
          // Scenario hooks (2026-12-14 rework): refuse one batch
          // chunk call outright (partial-failure retry), or hold
          // later chunk calls before they mutate state so a test
          // can inspect — or reload — the page mid-batch.
          if (args.batch && (options.failBatchCall != null || options.batchDelayMs)) {
            options.__batchCalls = (options.__batchCalls || 0) + 1;
            if (options.failBatchCall != null && options.__batchCalls === options.failBatchCall) {
              return route.fulfill({
                status: 500, contentType: 'application/json',
                body: JSON.stringify({ code: 'simulated_failure', error: 'simulated chunk failure' }),
              });
            }
            if (options.batchDelayMs && options.__batchCalls > 1) await wait(options.batchDelayMs);
          }
          sendArgs.push(args);
          await wait(200);
          if (!args.attachments?.length && !args.batch) {
            const row = { ...message(101), senderId: 1, body: args.body };
            state = { ...state, messages: [...state.messages.slice(1), row] };
            stamp++;
            if (options.sendGate) await options.sendGate;
            else await wait(200);
            // Outcome-unknown simulation: the row above HAS landed
            // (state carries it, the stamp moved), but the response is
            // the host's action_outcome_unknown error — what a phone
            // sees when sendMessage's slow assistant spawn outlasts
            // the host's confirmation window.
            if (options.sendOutcomeUnknown) outcomeUnknown = true;
            else data = { messageIds: [101] };
          } else {
            // Attachment send (2026-12-14 batching): mirror the
            // server — one media row per attachment in order, the
            // batch key on every row, the text row last; a non-final
            // batch call returns only its own rows' ids, the final
            // call returns the whole batch's ids.
            let nextId = Math.max(...state.messages.map(row => row.id)) + 1;
            const tinyPng = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+X8z8AAAAASUVORK5CYII=';
            const ownIds = [];
            const rows = [];
            for (const att of args.attachments ?? []) {
              const id = nextId++;
              ownIds.push(id);
              rows.push({
                ...message(id), senderId: 1, body: '',
                batchKey: args.batch?.key ?? null,
                media: { kind: 'image', name: att.filename, mime: att.mimeType, url: tinyPng + '#' + id },
              });
            }
            let textId = null;
            if (args.body) {
              textId = nextId++;
              rows.push({ ...message(textId), senderId: 1, body: args.body, batchKey: args.batch?.key ?? null });
            }
            state = { ...state, messages: [...state.messages, ...rows] };
            stamp++;
            if (args.batch && !args.batch.final) {
              data = { messageIds: ownIds };
            } else if (args.batch) {
              const mediaIds = state.messages
                .filter(row => row.batchKey === args.batch.key && row.media)
                .map(row => row.id);
              data = { messageIds: textId != null ? [...mediaIds, textId] : mediaIds };
            } else {
              data = { messageIds: textId != null ? [...ownIds, textId] : ownIds };
            }
          }
        }
        if (outcomeUnknown) {
          return route.fulfill({
            status: 500, contentType: 'application/json',
            body: JSON.stringify({ code: 'action_outcome_unknown', error: 'simulated lost confirmation' }),
          });
        }
        if (holdSettingsResponse) await wait(30_000);
        const body = JSON.stringify({ data: data ?? null });
        if (action === 'getState') stateBytes += Buffer.byteLength(body);
        return route.fulfill({ contentType: 'application/json', body });
      }
      if (url.pathname === '/cover.png') {
        await wait(options.coverDelay ?? 0);
        return route.fulfill({
          contentType: 'image/png',
          body: Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+X8z8AAAAASUVORK5CYII=', 'base64'),
        });
      }
      const response = await fetch(source + url.pathname + url.search);
      return route.fulfill({
        status: response.status, headers: Object.fromEntries(response.headers),
        body: Buffer.from(await response.arrayBuffer()),
      });
    });
    await page.goto(fixture + (options.framed ? '/host' : '/'), { timeout: 90000 });
    const appFrame = options.framed ? page.frame({ name: 'muse-console' }) : page;
    assert.ok(appFrame, 'console frame mounted');
    await appFrame.waitForFunction(() => window.initial.length === 8);
    return {
      page: appFrame, hostPage: page, calls, requestTimes, settingsArgs, sendArgs, get stateBytes() { return stateBytes; },
      async push(patch) {
        state = { ...state, ...patch };
        stamp++;
        await page.evaluate(() => document.querySelector('iframe').contentWindow.postMessage({
          type: 'hatch:space:query-invalidated', payload: { queryKeys: [] },
        }, location.origin));
      },
      async poll(patch) {
        const response = page.waitForResponse(value => actionIs('getState')(value.request()));
        state = { ...state, ...patch };
        stamp++;
        await response;
      },
    };
  }
  async function wheel(page, delta) {
    await page.mouse.move(750, 310);
    await page.mouse.wheel(0, delta);
    await page.waitForTimeout(150);
  }
  async function sendBurst() {
    const start = snapshot(25);
    start.hasMoreMessages = true;
    const delayedAck = process.env.MUSE_PENDING_SEND === '1';
    const body = delayedAck ? '冻结回归 @' : '@成员 冻结回归';
    let acknowledge;
    const sendGate = delayedAck ? new Promise(resolve => { acknowledge = resolve; }) : undefined;
    if (delayedAck) {
      start.messages[49] = {
        ...message(100), body: '', media: {
          kind: 'image', name: 'synthetic.png', mime: 'image/png',
          url: 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jR1sAAAAASUVORK5CYII=',
        },
      };
    }
    const app = await open(start, { framed: true, sendGate });
    const { page, hostPage, calls } = app;
    const cdp = await hostPage.context().newCDPSession(hostPage);
    await cdp.send('Performance.enable');
    await cdp.send('Emulation.setCPUThrottlingRate', { rate: Number(process.env.MUSE_CPU_RATE || 4) });
    if (delayedAck) await page.waitForFunction(() =>
      document.querySelector('[data-message-id="100"] img')?.naturalWidth > 0);
    let navigations = 0;
    hostPage.on('framenavigated', () => navigations++);
    const read = async label => {
      const pageMeasures = await page.evaluate(() => ({
        longMs: window.long.splice(0),
        maxLoopDelayMs: Math.round(Math.max(0, ...window.loopDelays.splice(0))),
        input: window.inputEvents.splice(0), app: window.__appRenders, timeline: window.__timelineRenders,
        rows: window.__rowRenders, parses: window.__markdownParses, writes: window.storageWrites,
        dom: document.querySelectorAll('*').length,
      }));
      const metrics = Object.fromEntries((await cdp.send('Performance.getMetrics')).metrics.map(m => [m.name, m.value]));
        return { label, ...pageMeasures, cpu: Math.round(metrics.TaskDuration * 1000),
        layout: metrics.LayoutCount, layoutMs: Math.round(metrics.LayoutDuration * 1000),
        heapMiB: +(metrics.JSHeapUsedSize / 2 ** 20).toFixed(2), requests: { ...calls }, stateBytes: app.stateBytes };
    };
    await page.waitForTimeout(1800);
    const samples = [await read('ready')];
    const triggerAt = new Date().toISOString();
    const sent = hostPage.waitForResponse(res => actionIs('sendMessage')(res.request()), { timeout: 60000 });
    await page.locator('#composer').fill(body);
    if (delayedAck) await page.getByRole('listbox', { name: '选择要提及的成员' }).waitFor();
    await page.locator('#composer').press('Control+Enter');
    if (!delayedAck) await sent;
    else await page.locator('[data-message-id^="-"]').getByText(body).waitFor();
    const send = page.locator('[data-message-id="101"]');
    if (!delayedAck) await send.waitFor();
    samples.push(await read('send'));
    const stages = ['triaged', 'dispatching', 'waiting', 'done'].map((name, i) => ({
      ...stage(i + 1, name), messageId: 101, createdAt: new Date().toISOString(),
    }));
    const typing = [{ id: 1, memberId: 2, assistantNo: delayedAck ? 1 : null, triggerAt, signalAt: triggerAt }];
    await app.poll({ stageEvents: stages.slice(0, 1), typingSignals: typing,
      members: [start.members[0], { ...start.members[1], status: 'working' }] });
    // Task 180 rework: an assistant signal shows nothing (no typing
    // bubble, no floating capsule — the stage bar carries dispatch
    // state); a plain GM signal still shows the typing bubble.
    if (!delayedAck) {
      await page.locator('[role=status][aria-label$="正在输入中"]').waitFor();
    }
    await send.locator('button[aria-label="展开阶段明细"]').waitFor();
    if (delayedAck) {
      check(await page.locator('[data-assistant-capsule]').count() === 0 &&
        await page.locator('[data-row-id^="typing-"]').count() === 0,
        'assistant signal shows no capsule and no typing row');
    }
    samples.push(await read('typing/attached'));
    await app.poll({ stageEvents: stages.slice(0, 2) });
    await send.getByText(/正在派发/).first().waitFor();
    samples.push(await read('relay'));
    for (let i = 0; i < 12; i++) {
      await app.push({ members: [start.members[0], { ...start.members[1],
        status: i % 2 ? 'working' : 'idle' }] });
      await wait(35);
    }
    await page.waitForTimeout(500);
    samples.push(await read('bridge burst'));
    const assignment = { ...message(102), kind: 'assignment', taskId: 7, body: '' };
    const sentRow = { ...message(101), senderId: 1, body };
    await app.poll({ stageEvents: stages.slice(0, 3), tasks: [task],
      messages: [...start.messages.slice(2), sentRow, assignment] });
    await page.locator('[data-message-id="102"]').getByText('测试任务').waitFor();
    samples.push(await read('task'));
    let pendingInput;
    if (delayedAck) {
      const scroller = page.locator('.chat-scrollbar');
      await page.locator('[data-message-id="102"] [aria-label="进行中"]').waitFor();
      const blocked = await scroller.evaluate(el => el.inert);
      await page.waitForFunction(() => {
        const task = document.querySelector('[data-message-id="102"] .status-wave-char');
        return task?.getAnimations().some(animation =>
          animation.playState === 'running' && animation.currentTime > 0);
      });
      const target = send.locator('button[aria-label="展开阶段明细"]');
      const box = await target.boundingBox();
      assert.ok(box && box.y > 100 && box.y < 700, 'stage button is in the viewport');
      const before = await metrics(page);
      // Wheel over the chat and click the stage at its resulting screen position.
      await hostPage.mouse.move(750, 310);
      await hostPage.mouse.wheel(0, -100);
      await page.waitForTimeout(250);
      const delta = (await metrics(page)).top - before.top;
      const afterWheel = await target.boundingBox();
      assert.ok(afterWheel, 'stage button remains mounted after wheel input');
      await hostPage.mouse.click(afterWheel.x + afterWheel.width / 2, afterWheel.y + afterWheel.height / 2);
      await page.waitForTimeout(150);
      const expanded = await send.getByRole('button', { name: '收起阶段明细' }).count() > 0;
      pendingInput = { blocked, animationsRunning: true, wheelDeltaPx: delta, expanded };
      samples.push(await read('pending acknowledgement input'));
      acknowledge();
      await sent;
      // Close the expanded stage before measuring the same reply path.
      if (expanded) await send.getByRole('button', { name: '收起阶段明细' }).click();
    }
    const reply = { ...message(103, 25), createdAt: new Date().toISOString() };
    await app.poll({ stageEvents: stages, typingSignals: [],
      messages: [...start.messages.slice(3), sentRow, assignment, reply] });
    await page.locator('[data-message-id="103"] .md-body').waitFor();
    await send.getByText(/处理完成/).first().waitFor();
    if (delayedAck) {
      check(await page.locator('[data-assistant-capsule]').count() === 0,
        'assistant capsule never appears');
    } else {
      await page.locator('[role=status][aria-label$="正在输入中"]').waitFor({ state: 'hidden' });
    }
    await page.waitForTimeout(1700);
    samples.push(await read('reply'));
    const replacement = [...start.messages.slice(3), sentRow, assignment, reply].map(row =>
      row.body ? { ...row, body: row.body + '\n\n更新' } : row);
    const formattedIds = await page.locator('[data-message-id]:has(.md-body)').evaluateAll(rows =>
      rows.map(row => Number(row.dataset.messageId)).filter(id => id >= 54));
    await app.poll({ messages: replacement });
    await page.waitForFunction(ids => {
      const rows = [...document.querySelectorAll('[data-message-id]')]
        .filter(row => ids.includes(Number(row.dataset.messageId)) && row.querySelector('.md-body'));
      return rows.length === ids.length && rows.every(row => row.querySelector('.md-body').textContent.trimEnd().endsWith('更新'));
    }, formattedIds);
    await page.waitForTimeout(1700);
    samples.push(await read('bulk replacement control'));
    console.log(JSON.stringify({ navigations, pendingInput, samples }, null, 2));
    check(samples[4].requests.getState - samples[3].requests.getState <= 8,
      'host invalidations are combined into fewer state requests');
    const replySample = samples.find(sample => sample.label === 'reply');
    check(replySample.parses - samples[0].parses === 2, 'only the sent bubble and the reply parse');
    check(replySample.rows - samples[0].rows < 100, 'send and response keep historical row renders bounded');
    if (pendingInput) check(!pendingInput.blocked && pendingInput.wheelDeltaPx < -20 && pendingInput.expanded,
      'timeline accepts wheel and click before send acknowledgement');
    check(navigations === 0 && errors.length === 0, errors.join('\n') || 'unexpected navigation');
  }
  async function resume() {
    const start = snapshot(25);
    const app = await open(start, { framed: true });
    const { page, hostPage, requestTimes } = app;
    const cdp = await hostPage.context().newCDPSession(hostPage);
    await cdp.send('Performance.enable');
    await cdp.send('Emulation.setCPUThrottlingRate', { rate: Number(process.env.MUSE_CPU_RATE || 4) });
    await page.evaluate(() => {
      window.markdownPerFrame = [];
      let previous = window.__markdownParses;
      function countParses() {
        const current = window.__markdownParses;
        if (current > previous) window.markdownPerFrame.push(current - previous);
        previous = current;
        requestAnimationFrame(countParses);
      }
      requestAnimationFrame(countParses);
    });
    let navigations = 0;
    hostPage.on('framenavigated', () => navigations++);
    const phases = [];
    const sample = async (name, since) => {
      const requests = requestTimes.filter(item => item.time >= since);
      const stateTimes = requests.filter(item => item.action === 'getState').map(item => item.time);
      const browserStats = await page.evaluate(() => {
        const longs = window.long.splice(0);
        return {
          longestMs: Math.max(0, ...longs), totalLongMs: longs.reduce((sum, ms) => sum + ms, 0),
          loopMaxMs: Math.round(Math.max(0, ...window.loopDelays.splice(0))),
          rows: window.__rowRenders, parses: window.__markdownParses,
          input: window.inputEvents.splice(0),
        };
      });
      const heap = (await cdp.send('Performance.getMetrics')).metrics.find(metric => metric.name === 'JSHeapUsedSize').value;
      phases.push({
        name, ...browserStats, state: stateTimes.length, stamp: requests.filter(item => item.action === 'getChangeStamp').length,
        stateFirstSecond: stateTimes.filter(time => time < since + 1000).length,
        firstStateMs: stateTimes.length ? stateTimes[0] - since : null,
        stateBytes: app.stateBytes, heapMiB: +(heap / 2 ** 20).toFixed(2),
      });
    };
    const visibility = visible => page.evaluate(value => {
      Object.defineProperty(document, 'visibilityState', { configurable: true, value: value ? 'visible' : 'hidden' });
      document.dispatchEvent(new Event('visibilitychange'));
      if (value) {
        window.dispatchEvent(new PageTransitionEvent('pageshow', { persisted: true }));
        window.dispatchEvent(new Event('focus'));
      }
    }, visible);
    await page.waitForTimeout(1800);
    await sample('ready', requestTimes[0].time);
    const hiddenAt = Date.now();
    await visibility(false);
    for (let i = 0; i < 5; i++) {
      await app.push({ members: [start.members[0], { ...start.members[1], status: i % 2 ? 'idle' : 'working' }] });
      await wait(350);
    }
    await wait(700);
    await sample('hidden but runnable', hiddenAt);
    const freezeMs = Number(process.env.MUSE_FREEZE_MS ?? 60000);
    // Page.setWebLifecycleState can be a no-op for a visible headless
    // target. Pause execution and verify the debugger stopped in the iframe.
    await cdp.send('Debugger.enable');
    const paused = once(cdp, 'Debugger.paused', { signal: AbortSignal.timeout(15000) });
    const suspended = page.evaluate(function suspendConsoleJavaScript() {
      debugger;
    });
    const [pause] = await paused;
    const stoppedInIframe = pause.callFrames[0]?.functionName === 'suspendConsoleJavaScript';
    const suspendedAt = Date.now();
    await wait(freezeMs);
    const suspendedMs = Date.now() - suspendedAt;
    await cdp.send('Debugger.resume');
    await suspended;
    await cdp.send('Debugger.disable');
    // Clear the intentional timer suspension before measuring wake work.
    await page.waitForTimeout(100);
    await sample('thawed but hidden', Date.now() - 100);
    const resumedAt = Date.now();
    await visibility(true);
    const messages = [...start.messages.slice(6), ...Array.from({ length: 6 }, (_, i) => message(101 + i, 25))];
    for (let i = 0; i < 6; i++) {
      await app.push({ messages: [...start.messages.slice(i + 1), ...messages.slice(44, 45 + i)] });
      await wait(60);
    }
    await page.locator('[data-message-id="106"] .md-body').waitFor();
    const beforeWheel = await metrics(page);
    await wheel(hostPage, -100);
    const wheelDelta = (await metrics(page)).top - beforeWheel.top;
    await wait(Math.max(0, 3000 - (Date.now() - resumedAt)));
    await sample('first 3s after visible', resumedAt);
    const markdownPerFrame = await page.evaluate(() => window.markdownPerFrame);
    console.log(JSON.stringify({ suspendedMs, stoppedInIframe, navigations, wheelDelta, markdownPerFrame, phases, calls: app.calls }, null, 2));
    assert.ok(stoppedInIframe && suspendedMs >= freezeMs, 'Chromium paused execution inside the test iframe');
    check(phases[1].state === 0 && phases[1].stamp === 0, 'background bridge events do not run console queries');
    check(phases[3].stateFirstSecond <= 2 && phases[3].state <= 3, 'resume coalesces the bridge burst');
    check(wheelDelta < -20 && navigations === 0 && !app.calls.sendMessage && !errors.length,
      'resume receives new messages and accepts input without a send or navigation');
  }
  if (process.env.MUSE_RESUME === '1') {
    try { await resume(); } finally { await browser.close(); }
    return;
  }
  if (process.env.MUSE_SEND_BURST === '1' || process.env.MUSE_PENDING_SEND === '1') {
    try { await sendBurst(); } finally { await browser.close(); }
    return;
  }
  const sampleRows = Array.from({ length: 50 }, (_, index) => message(index + 1));
  try {
    let app = await open({ ...snapshot(), hasMoreMessages: true }, { history: sampleRows });
    const initialGaps = await app.page.evaluate(() => window.initial);
    await wheel(app.page, -220);
    check(initialGaps.every(gap => gap <= 2), 'every first visible frame is at the bottom');
    const request = app.page.waitForRequest(actionIs('getMessagesBefore'));
    await app.page.$eval(scroller, el => { el.scrollTop = 400; });
    await request;
    await app.page.$eval(scroller, el => { el.scrollTop = 700; });
    const before = await metrics(app.page);
    const beforeY = await yOf(app.page, 61);
    await app.page.waitForFunction(() => document.querySelectorAll('[data-row-id]').length === 100);
    const after = await metrics(app.page);
    const prepend = await yOf(app.page, 61) - beforeY;
    check(Math.abs(prepend) <= 2, 'delayed prepend preserves the latest reader position');
    console.log({ initialGaps, prepend, scrollDeltaError: after.top - before.top - (after.height - before.height) });
    await app.page.close();

    const starting = snapshot();
    app = await open({ ...starting, stageEvents: [stage(1, 'attached')] });
    await wheel(app.page, -100);
    const stageBefore = await metrics(app.page);
    await app.poll({ stageEvents: [stage(1, 'attached'), stage(2, 'relay')] });
    await app.page.waitForTimeout(750);
    const stageAfter = await metrics(app.page);
    check(Math.abs(stageAfter.top - stageBefore.top) <= 2, 'stage refresh respects wheel takeover');
    if (!compareOnly) {
      await app.page.getByRole('button', { name: '展开阶段明细' }).click();
      await app.page.getByText('按需阶段描述').waitFor();
      await app.page.waitForTimeout(550);
      await wheel(app.page, -450);
    }
    const y = await yOf(app.page, 94);
    await app.page.locator('[data-message-id="55"]').evaluate(el => { el.style.paddingBottom = '200px'; });
    await app.page.waitForTimeout(100);
    const growth = await yOf(app.page, 94) - y;
    check(Math.abs(growth) <= 2, 'late height above the viewport preserves the anchor');
    console.log({ stageGap: [stageBefore.gap, stageAfter.gap], growth });
    await app.page.close();

    // Task 182: stage-bar fold/unfold scroll sync. Pinned to the
    // bottom, clicking 展开 grows the detail region on its WAAPI
    // curve while the viewport moves scrollTop by the same
    // measured growth every frame — the gap must stay ~0 at every
    // sampled frame with no reverse jump (the old follow glide ran
    // on a different curve/duration: the stream first drifted up,
    // then the pin yanked it back). Collapse is symmetric. In
    // reading mode the fold must leave scrollTop untouched.
    app = await open({
      ...starting,
      stageEvents: [stage(1, 'triaged'), stage(2, 'dispatching'), stage(3, 'waiting'), stage(4, 'done')],
    });
    check((await metrics(app.page)).gap <= 2, 'stage fold test starts pinned to the bottom');
    // Painted-state sampling: a ResizeObserver callback runs
    // after the frame's rAF callbacks (where the viewport's track
    // writes scrollTop) and before paint, so each read is the
    // state that actually reaches the screen — an rAF sampler can
    // land before the track's write in the same frame and record
    // a one-frame growth step that is never painted.
    const sampleFold = ms => app.page.evaluate(async duration => {
      const el = document.querySelector('.chat-scrollbar');
      const content = el.querySelector('[data-message-scroll-content]');
      const out = [];
      const read = () => out.push({
        top: el.scrollTop, gap: el.scrollHeight - el.clientHeight - el.scrollTop,
      });
      read();
      const ro = new ResizeObserver(read);
      ro.observe(content);
      await new Promise(resolve => setTimeout(resolve, duration));
      ro.disconnect();
      read();
      return out;
    }, ms);
    const expandSampling = sampleFold(850);
    await app.page.getByRole('button', { name: '展开阶段明细' }).click();
    const expandSamples = await expandSampling;
    check(expandSamples.length > 10, 'pinned expand sampled across the animation');
    check(Math.max(...expandSamples.map(sample => sample.gap)) <= 3,
      'pinned expand keeps the gap at ~0 every frame, max ' +
      Math.max(...expandSamples.map(sample => sample.gap)));
    check(expandSamples.every((sample, index) =>
      index === 0 || sample.top >= expandSamples[index - 1].top - 1),
      'pinned expand never scrolls backwards (no reverse jump)');
    check(expandSamples[expandSamples.length - 1].top - expandSamples[0].top > 40,
      'pinned expand actually scrolled up with the growth');
    check((await metrics(app.page)).gap <= 2, 'pinned expand lands on the bottom');
    const collapseSampling = sampleFold(800);
    await app.page.getByRole('button', { name: '收起阶段明细' }).click();
    const collapseSamples = await collapseSampling;
    check(Math.max(...collapseSamples.map(sample => sample.gap)) <= 3,
      'pinned collapse keeps the gap at ~0 every frame, max ' +
      Math.max(...collapseSamples.map(sample => sample.gap)));
    check(collapseSamples.every((sample, index) =>
      index === 0 || sample.top <= collapseSamples[index - 1].top + 1),
      'pinned collapse never scrolls backwards (no reverse jump)');
    check((await metrics(app.page)).gap <= 2, 'pinned collapse lands on the bottom');
    await wheel(app.page, -300);
    const readTop = (await metrics(app.page)).top;
    check((await metrics(app.page)).gap > 40, 'reading fold test starts away from the bottom');
    const readSampling = sampleFold(850);
    // DOM click: a Playwright click could scroll the button into
    // view first and move scrollTop before the fold even starts.
    await app.page.getByRole('button', { name: '展开阶段明细' })
      .evaluate(el => el.click());
    const readSamples = await readSampling;
    check(readSamples.length > 10, 'reading expand sampled across the animation');
    check(readSamples.every(sample => Math.abs(sample.top - readTop) <= 1),
      'reading expand freezes scrollTop for the whole fold');
    check(Math.abs((await metrics(app.page)).top - readTop) <= 1,
      'reading expand leaves scrollTop unchanged after settling');
    console.log({
      foldExpandMaxGap: Math.max(...expandSamples.map(sample => sample.gap)),
      foldCollapseMaxGap: Math.max(...collapseSamples.map(sample => sample.gap)),
      foldReadSamples: readSamples.length,
    });
    await app.page.close();

    // Task 183 (CEO report 2026-12-13): opening the chat showed no
    // stage bar at first; a beat later the bar arrived with the
    // first snapshot and the whole stream bounced (the growth
    // shoved the bottom open, then the pin yanked it back). Two
    // halves: (1) a stage bar that arrives LATE, while the stream
    // is already pinned, must keep the gap at ~0 on every painted
    // frame with no reverse step — for a settled bar (old stages,
    // instant growth) and for a live one (the entrance unfold)
    // alike; (2) the persisted seed must carry stage events, so a
    // reopened chat renders its bars on the first frame instead of
    // waiting for the first snapshot.
    {
      const late = await open({ ...snapshot(), stageEvents: [] });
      const sampleLate = ms => late.page.evaluate(async duration => {
        const el = document.querySelector('.chat-scrollbar');
        const content = el.querySelector('[data-message-scroll-content]');
        const out = [];
        const read = () => out.push({
          top: el.scrollTop, gap: el.scrollHeight - el.clientHeight - el.scrollTop,
        });
        read();
        const ro = new ResizeObserver(read);
        ro.observe(content);
        await new Promise(resolve => setTimeout(resolve, duration));
        ro.disconnect();
        read();
        return out;
      }, ms);
      check((await metrics(late.page)).gap <= 2, 'late stage test starts pinned to the bottom');
      const settledSampling = sampleLate(1200);
      await late.poll({ stageEvents: [stage(1, 'triaged'), stage(2, 'done')] });
      await late.page.getByRole('button', { name: '展开阶段明细' }).waitFor();
      const settledSamples = await settledSampling;
      check(Math.max(...settledSamples.map(sample => sample.gap)) <= 2,
        'late settled stage bar keeps the gap at ~0 every frame, max ' +
        Math.max(...settledSamples.map(sample => sample.gap)));
      check(settledSamples.every((sample, index) =>
        index === 0 || sample.top >= settledSamples[index - 1].top - 1),
        'late settled stage bar never scrolls backwards');
      const liveSampling = sampleLate(1400);
      await late.poll({
        stageEvents: [stage(1, 'triaged'), stage(2, 'done'), {
          id: 3, stage: 'triaged', messageId: 99, assistantNo: 1,
          detail: '阶段说明', createdAt: new Date().toISOString(),
        }],
      });
      await late.page.waitForTimeout(200);
      const liveSamples = await liveSampling;
      check(Math.max(...liveSamples.map(sample => sample.gap)) <= 2,
        'late live stage bar keeps the gap at ~0 every frame, max ' +
        Math.max(...liveSamples.map(sample => sample.gap)));
      check(liveSamples.every((sample, index) =>
        index === 0 || sample.top >= liveSamples[index - 1].top - 1),
        'late live stage bar never scrolls backwards (no clamp drop, no yank back)');
      console.log({
        lateSettledMaxGap: Math.max(...settledSamples.map(sample => sample.gap)),
        lateLiveMaxGap: Math.max(...liveSamples.map(sample => sample.gap)),
        lateLiveFrames: liveSamples.length,
      });
      await late.page.close();

      const seedOptions = { stateDelayMs: 0 };
      const seeded = await open(
        { ...snapshot(), stageEvents: [stage(1, 'triaged'), stage(2, 'done')] },
        seedOptions,
      );
      await seeded.page.getByRole('button', { name: '展开阶段明细' }).waitFor();
      // The cache write is debounced + idle-scheduled; give it time.
      await seeded.page.waitForTimeout(4500);
      const seedEventCount = await seeded.page.evaluate(() => {
        const raw = window.localStorage.getItem('muse-console-state-v3');
        return raw ? (JSON.parse(raw).state.stageEvents ?? []).length : -1;
      });
      check(seedEventCount > 0, 'persisted seed carries stage events, found ' + seedEventCount);
      // Hold the next snapshot back: whatever renders now can only
      // come from the seed.
      seedOptions.stateDelayMs = 4000;
      await seeded.page.reload();
      await seeded.page.waitForTimeout(600);
      check(await seeded.page.getByRole('button', { name: '展开阶段明细' }).count() > 0,
        'stage bar renders from the seed before the first snapshot returns');
      check((await metrics(seeded.page)).gap <= 2, 'seeded open starts pinned to the bottom');
      await seeded.page.close();
    }

    app = await open(starting);
    await wheel(app.page, -450);
    await app.page.evaluate(() => {
      const list = document.querySelector('.chat-scrollbar [data-message-scroll-content]');
      window.rowCounts = [list.querySelectorAll('[data-row-id]').length];
      new MutationObserver(() => window.rowCounts.push(list.querySelectorAll('[data-row-id]').length))
        .observe(list, { childList: true });
    });
    await app.poll({ messages: [...starting.messages.slice(1), message(101)], hasMoreMessages: true });
    await app.page.waitForFunction(() => document.querySelector('[data-message-id="101"]'));
    const rowCounts = [...new Set(await app.page.evaluate(() => window.rowCounts))];
    check(rowCounts.join(',') === '50,51', 'no intermediate missing row when the polled window advances');
    await app.page.getByRole('button', { name: /条新消息/ }).click();
    await app.page.waitForFunction(() => {
      const el = document.querySelector('.chat-scrollbar');
      return el.scrollHeight - el.clientHeight - el.scrollTop <= 2;
    });
    // Typing follow (task 171 supplement): the indicator is a real
    // observed timeline row (data-row-id), and the bottom follow is
    // an rAF glide — scrollTop must pass through intermediate
    // values (no single-frame teleport by the row's height) and
    // land on the bottom when the entrance settles.
    const glideSamples = app.page.evaluate(async () => {
      const el = document.querySelector('.chat-scrollbar');
      const samples = [];
      const start = performance.now();
      const first = el.scrollTop;
      let last = first;
      let lastChange = 0;
      await new Promise(resolve => {
        const tick = () => {
          const now = performance.now();
          samples.push(el.scrollTop);
          if (el.scrollTop !== last) { last = el.scrollTop; lastChange = now; }
          // Settle = the scroll has actually travelled (the typing
          // entrance moved it) and has then been still for 600ms.
          // The poll that delivers the signal can take over a
          // second to land, and an unrelated blip before it must
          // not end the sampling early.
          const travelled = Math.abs(el.scrollTop - first) > 20;
          if ((travelled && now - lastChange > 600) || now - start > 8000) resolve();
          else requestAnimationFrame(tick);
        };
        requestAnimationFrame(tick);
      });
      return samples;
    });
    await app.poll({ typingSignals: [{ id: 1, memberId: 2, assistantNo: null, triggerAt: date(101), signalAt: date(101) }] });
    await app.page.getByRole('status', { name: /正在输入/ }).waitFor();
    check(await app.page.locator('[data-row-id="typing-1"]').count() === 1,
      'typing indicator is an observed timeline row');
    const samples = await glideSamples;
    const steps = samples.slice(1).map((value, index) => Math.abs(value - samples[index]));
    check(samples[samples.length - 1] - samples[0] > 20, 'typing expansion scrolls the stream up');
    check(Math.max(...steps) < 40, 'typing expansion glides without a teleport step');
    await app.page.waitForFunction(() => {
      const el = document.querySelector('.chat-scrollbar');
      return el.scrollHeight - el.clientHeight - el.scrollTop <= 2;
    });
    check((await metrics(app.page)).gap <= 2, 'typing expansion lands on the bottom');
    await app.poll({ typingSignals: [] });
    // Task 171 (CEO report 2026-12-13): the exiting copy re-mounts,
    // and its entrance effect used to press the height to 0 so the
    // exit effect measured 0 and unmounted instantly — the smooth
    // collapse never played. The row must still be collapsing a
    // beat after the signal is gone.
    await app.page.waitForTimeout(80);
    check(await app.page.locator('[data-row-id="typing-1"]').count() === 1,
      'typing exit collapses smoothly instead of vanishing instantly');
    await app.page.getByRole('status', { name: /正在输入/ }).waitFor({ state: 'hidden' });
    await app.page.waitForFunction(() => {
      const el = document.querySelector('.chat-scrollbar');
      return el.scrollHeight - el.clientHeight - el.scrollTop <= 2;
    });
    check((await metrics(app.page)).gap <= 2, 'typing removal stays on the bottom');
    // Task 171: a first stage bar landing as 已归入已有任务 in the
    // same poll that extinguishes typing. The bar's entrance shrink
    // plus its tuck re-measure used to read as the reader scrolling
    // away, dropping following mode so the growth left the newest
    // message below the fold (gap 54) for good. Fresh createdAt so
    // the entrance actually plays.
    await app.poll({ typingSignals: [{ id: 2, memberId: 2, assistantNo: 1, triggerAt: date(101), signalAt: date(101) }] });
    // Task 180 rework: the assistant signal shows nothing at all —
    // no floating capsule covering the chat, no typing row in the
    // stream; the stage status bar carries the dispatch state.
    await app.page.waitForTimeout(450);
    check(await app.page.locator('[data-assistant-capsule]').count() === 0,
      'assistant signal shows no floating capsule');
    check(await app.page.locator('[data-row-id^="typing-"]').count() === 0,
      'assistant signal leaves no typing row in the stream');
    await app.poll({
      typingSignals: [],
      stageEvents: [{
        id: 1, stage: 'attached', messageId: 101, assistantNo: 1,
        detail: '归入任务 7：继续推进', createdAt: new Date().toISOString(),
      }],
    });
    await app.page.getByText(/已归入已有任务/).first().waitFor();
    await app.page.waitForTimeout(900);
    check((await metrics(app.page)).gap <= 2, 'attached stage entrance keeps the bottom pinned');
    // Task 171 (CEO report 2026-12-13): task card + reply landing
    // in the SAME poll that extinguishes typing, with a tap on the
    // stream while the entrances/glide are still playing. The tap
    // used to abort the bottom-follow glide halfway and leave the
    // stream offset above the bottom for good.
    await app.poll({ typingSignals: [{ id: 3, memberId: 2, assistantNo: 1, triggerAt: date(101), signalAt: date(101) }] });
    await app.page.waitForTimeout(700);
    check(await app.page.locator('[data-assistant-capsule]').count() === 0,
      'assistant signal still shows no capsule before the reply lands');
    const sentRow171 = { ...message(101), senderId: 1 };
    const assignment171 = { ...message(102), kind: 'assignment', taskId: 7, body: '' };
    await app.poll({
      typingSignals: [], tasks: [task],
      messages: [...starting.messages.slice(3), sentRow171, assignment171, message(103)],
    });
    await app.page.locator('[data-message-id="102"]').getByText('测试任务').waitFor();
    await app.page.evaluate(() => {
      document.querySelector('.chat-scrollbar')
        .dispatchEvent(new PointerEvent('pointerdown', { pointerType: 'touch', clientY: 200, bubbles: true }));
    });
    await app.page.waitForTimeout(1500);
    check((await metrics(app.page)).gap <= 2,
      'simultaneous task card + reply with typing exit stays pinned after tap mid-entrance');
    // Task 179: version + 更新 moved from the sidebar header into the
    // settings sheet's first card — no update button before opening
    // settings, and the card (current version + blue 更新) inside it.
    check(await app.page.getByRole('button', { name: /更新到新版本/ }).count() === 0,
      'no update button in the sidebar header');
    await app.page.getByRole('button', { name: '设置', exact: true }).click();
    await app.page.getByText('当前版本', { exact: true }).waitFor();
    await app.page.getByText(/发现新版本 v0\.99\.1211-2/).waitFor();
    await app.page.getByRole('button', { name: /更新到新版本/ }).waitFor();
    // Task 183 (archived-switch rework): 无限续聊 is an ordinary
    // saved setting. The switch reads the saved value (fixture:
    // off); flipping it fires NO request — only the sheet's 保存
    // button writes it (updateSettings), and the floating stop
    // button no longer exists. The 续聊延迟 is a wheel picker over
    // 5–60 秒， usable whether the switch is on or off.
    const infiniteSwitch = app.page.getByRole('switch', { name: '无限续聊' });
    await infiniteSwitch.waitFor();
    check(!(await infiniteSwitch.isChecked()), '无限续聊 reads the saved value (off) on open');
    check(!app.calls.setInfiniteChat && !app.calls.updateSettings,
      'no switch-related request at startup or on opening settings');
    check(app.requestTimes[0]?.action === 'getState',
      'the first startup request is getState');
    check(await app.page.getByText(/不建议保持开启/).count() >= 1,
      '无限续聊说明写明不建议保持开启及原因');
    const delayWheel = app.page.getByRole('listbox', { name: '续聊延迟' });
    await delayWheel.waitFor();
    check(await delayWheel.getByRole('option', { name: '5 秒', exact: true }).count() === 1,
      '续聊延迟 wheel starts at 5 seconds');
    check(await delayWheel.getByRole('option', { name: '60 秒', exact: true }).count() === 1,
      '续聊延迟 wheel ends at 60 seconds');
    check(await delayWheel.getByRole('option', { name: '4 秒', exact: true }).count() === 0 &&
      await delayWheel.getByRole('option', { name: '61 秒', exact: true }).count() === 0,
      '续聊延迟 wheel has nothing outside 5–60');
    check(await delayWheel.getByRole('option', { name: '30 秒', exact: true }).getAttribute('aria-selected') === 'true',
      '续聊延迟 wheel starts on the saved 30 seconds');
    await delayWheel.getByRole('option', { name: '45 秒', exact: true }).click();
    await app.page.getByText('当前：45 秒').waitFor();
    check(true, '续聊延迟 wheel picks 45 seconds while the switch is off');
    // Flip the switch on: pure form state until 保存 is tapped.
    await app.page.locator('label').filter({ has: infiniteSwitch }).click();
    check(await infiniteSwitch.isChecked(), '无限续聊 switch flips locally');
    check(!app.calls.updateSettings && !app.calls.setInfiniteChat,
      'flipping the switch fires no request before save');
    await app.page.getByRole('button', { name: '保存设置' }).click();
    await app.page.waitForFunction(() => !document.querySelector('[role="dialog"]'));
    check(app.settingsArgs.at(-1)?.infiniteChatEnabled === true &&
      app.settingsArgs.at(-1)?.infiniteChatDelaySecs === 45,
      'save writes the switch and the wheel delay together');
    check(await app.page.getByRole('button', { name: '停止无限续聊' }).count() === 0,
      'no floating stop button exists even with the switch on');
    // Reopen settings: the switch and wheel show the SAVED values
    // (a reopen keeps the archived setting, nothing resets).
    await app.page.getByRole('button', { name: '设置', exact: true }).click();
    await infiniteSwitch.waitFor();
    check(await infiniteSwitch.isChecked(), 'reopened settings keep the saved switch on');
    check(await app.page.getByRole('listbox', { name: '续聊延迟' })
      .getByRole('option', { name: '45 秒', exact: true }).getAttribute('aria-selected') === 'true',
      'reopened settings keep the saved delay');
    // Turn it off and save: the stop path — the server notice
    // 「无限续聊已关闭」 lands in the group stream.
    await app.page.locator('label').filter({ has: infiniteSwitch }).click();
    await app.page.getByRole('button', { name: '保存设置' }).click();
    await app.page.getByText('无限续聊已关闭').waitFor();
    check(app.settingsArgs.at(-1)?.infiniteChatEnabled === false,
      'off save writes the switch off');
    check(true, 'off save lands the 无限续聊已关闭 notice in the group');
    console.log({ rowCounts, latestGap: (await metrics(app.page)).gap });
    await app.page.close();

    // Settings save settle guarantee (CEO report 2026-12-13: the
    // save button spun on 保存中… forever after flipping 无限续聊
    // on). When the host stops confirming the write, the save must
    // still settle inside its deadline: as success when the write
    // actually landed (only the confirmation was lost), as a clear
    // error when it did not — never as an endless spinner.
    {
      const lateApplied = await open(snapshot(), { settingsSaveMode: 'late-applied' });
      await lateApplied.page.getByRole('button', { name: '设置', exact: true }).click();
      const appliedSwitch = lateApplied.page.getByRole('switch', { name: '无限续聊' });
      await appliedSwitch.waitFor();
      await lateApplied.page.locator('label').filter({ has: appliedSwitch }).click();
      check(await appliedSwitch.isChecked(), 'late-applied: switch flips locally before save');
      const appliedAt = Date.now();
      await lateApplied.page.getByRole('button', { name: '保存设置' }).click();
      await lateApplied.page.waitForFunction(() => !document.querySelector('[role="dialog"]'), null, { timeout: 30_000 });
      check(Date.now() - appliedAt < 29_000,
        'late-applied: save settles as success via reconciliation before the lost confirmation returns');
      check(lateApplied.settingsArgs.at(-1)?.infiniteChatEnabled === true,
        'late-applied: the settings write itself was sent');
      await lateApplied.page.close();

      const lateDropped = await open(snapshot(), { settingsSaveMode: 'late-dropped' });
      await lateDropped.page.getByRole('button', { name: '设置', exact: true }).click();
      const droppedSwitch = lateDropped.page.getByRole('switch', { name: '无限续聊' });
      await droppedSwitch.waitFor();
      await lateDropped.page.locator('label').filter({ has: droppedSwitch }).click();
      const droppedAt = Date.now();
      await lateDropped.page.getByRole('button', { name: '保存设置' }).click();
      await lateDropped.page.getByText(/保存未确认/).waitFor({ timeout: 30_000 });
      check(Date.now() - droppedAt < 29_000,
        'late-dropped: save settles as a clear failure before the lost confirmation returns');
      check(await lateDropped.page.getByRole('button', { name: '保存设置' }).isEnabled(),
        'late-dropped: the save button re-enables after the failed save');
      check(await lateDropped.page.locator('[role="dialog"]').count() === 1,
        'late-dropped: the settings sheet stays open for a retry');
      await lateDropped.page.close();
    }

    if (!compareOnly) {
      const withQuote = snapshot();
      withQuote.messages[49] = { ...withQuote.messages[49], replyTo: { id: 35, senderName: '成员', snippet: '历史测试' } };
      app = await open({ ...withQuote, hasMoreMessages: true }, { history: sampleRows });
      const quote = app.page.getByRole('button', { name: /跳转到被引用的消息/ });
      const pending = app.page.waitForRequest(actionIs('getMessagesBefore'));
      await quote.click();
      await pending;
      await wheel(app.page, -350);
      await app.page.locator('#msg-35').waitFor();
      check(!(await app.page.locator('#msg-35.flash-ring').count()), 'wheel invalidates the pending quote jump');
      await quote.evaluate(button => button.click());
      await app.page.locator('#msg-35.flash-ring').waitFor();
      await app.page.close();

      const withTask = snapshot();
      withTask.messages[48] = {
        ...withTask.messages[48], body: '',
        media: {
          kind: 'image', name: 'synthetic.png', mime: 'image/png',
          url: 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+X8z8AAAAASUVORK5CYII=',
        },
      };
      withTask.messages[49] = { ...withTask.messages[49], kind: 'assignment', taskId: 7, body: '' };
      app = await open({ ...withTask, tasks: [task] }, { taskDetailsDelay: 900 });
      await app.page.locator(scroller).getByRole('button', { name: /查看任务详情/ }).click();
      await app.page.waitForTimeout(350);
      // Task 174: the detail text loads BEFORE the window opens, so
      // mid-load there is no half-empty popup on screen at all.
      check(await app.page.locator('.task-details-panel').count() === 0,
        'task details window waits for its content before opening');
      await app.page.getByText('按需任务输入').waitFor();
      await app.page.getByText('按需上下文').waitFor();
      check(app.calls.getTaskDetails === 1, 'task input is loaded when opened');
      await app.page.keyboard.press('Escape');
      await app.page.getByRole('button', { name: '查看图片 synthetic.png' }).click();
      await app.page.getByRole('button', { name: '关闭预览' }).waitFor();
      await app.page.keyboard.press('Escape');
      await app.page.getByRole('button', { name: '关闭预览' }).waitFor({ state: 'hidden' });
      await app.page.close();

      // Task 174: same for the member profile — the cover image
      // resolves/decodes before the sheet opens.
      const withCover = snapshot();
      withCover.members[1] = {
        ...withCover.members[1],
        coverUrl: 'http://muse.test/cover.png', coverBlobKey: 'cover-task174',
        avatarUrl: null, avatarBlobKey: null,
      };
      app = await open(withCover, { coverDelay: 900 });
      await app.page.locator(scroller).getByRole('button', { name: '查看成员的资料' }).first().click();
      await app.page.waitForTimeout(350);
      check(await app.page.getByRole('dialog', { name: '成员资料' }).count() === 0,
        'member profile waits for its cover image before opening');
      await app.page.getByRole('dialog', { name: '成员资料' }).waitFor();
      await app.page.keyboard.press('Escape');
      await app.page.close();

      app = await open(snapshot());
      const editor = app.page.locator('#composer');
      await app.page.getByLabel('选择要发送的文件').setInputFiles({
        name: 'oversized.txt', mimeType: 'text/plain', buffer: Buffer.alloc(8 * 1024 * 1024 + 1),
      });
      await app.page.getByText(/超过单个附件上限 8MB/).first().waitFor();
      check(!app.calls.sendMessage, 'an attachment larger than 8 MB is rejected before sending');
      // 2026-12-14 rework: upload hints are bottom toasts that
      // dismiss themselves — never a red banner occupying the
      // composer.
      check((await app.page.locator('[role="status"]').filter({ hasText: /超过单个附件上限/ }).count()) === 1,
        'the oversized hint rides the bottom toast pill, not a red composer banner');
      // 2026-12-14 regression: two phone-photo stand-ins whose RAW
      // bytes total ~8.8MB (each ~4.4MB, under the cap alone) must
      // BOTH stage — pick-time image preparation re-encodes them
      // (the HDR-original case: IMG_2068.jpeg refused as the second
      // photo although each original was "under 8MB"). The old
      // raw-byte accounting rejected the second one as 未添加.
      const crc32 = (buf) => {
        if (!crc32.table) {
          crc32.table = [];
          for (let n = 0; n < 256; n++) {
            let c = n;
            for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
            crc32.table[n] = c >>> 0;
          }
        }
        let c = 0xffffffff;
        for (const b of buf) c = crc32.table[(c ^ b) & 0xff] ^ (c >>> 8);
        return (c ^ 0xffffffff) >>> 0;
      };
      const pngChunk = (type, data) => {
        const len = Buffer.alloc(4);
        len.writeUInt32BE(data.length);
        const body = Buffer.concat([Buffer.from(type, 'ascii'), data]);
        const crc = Buffer.alloc(4);
        crc.writeUInt32BE(crc32(body));
        return Buffer.concat([len, body, crc]);
      };
      const noisePng = (w, h) => {
        const ihdr = Buffer.alloc(13);
        ihdr.writeUInt32BE(w, 0);
        ihdr.writeUInt32BE(h, 4);
        ihdr[8] = 8;
        ihdr[9] = 2; // 8-bit RGB
        const stride = w * 3 + 1;
        // True random pixels: deflate cannot shrink them, like a
        // real photo's entropy. (An LCG pattern compressed too well
        // and the stand-in came out under the size floor.)
        const raw = require('node:crypto').randomBytes(stride * h);
        for (let y = 0; y < h; y++) raw[y * stride] = 0; // filter byte
        return Buffer.concat([
          Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
          pngChunk('IHDR', ihdr),
          pngChunk('IDAT', zlib.deflateSync(raw, { level: 6 })),
          pngChunk('IEND', Buffer.alloc(0)),
        ]);
      };
      const bigPhoto = noisePng(1400, 1050);
      check(bigPhoto.length > 4 * 1024 * 1024 && bigPhoto.length < 8 * 1024 * 1024,
        'the photo stand-in is a multi-MB original under the single-file cap');
      await app.page.getByLabel('选择要发送的文件').setInputFiles([
        { name: 'photo-a.png', mimeType: 'image/png', buffer: bigPhoto },
        { name: 'photo-b.png', mimeType: 'image/png', buffer: bigPhoto },
      ]);
      await app.page.getByRole('button', { name: /移除附件 photo-b/ }).waitFor();
      check((await app.page.getByRole('button', { name: /移除附件/ }).count()) === 2,
        'both multi-MB photos stage after pick-time compression');
      check((await app.page.getByText(/未添加/).count()) === 0,
        'no photo is refused once images are charged at their prepared size');
      // CEO 2026-12-14: the staged count/total summary line under
      // the tray is gone — the thumbnails alone stage the batch.
      check((await app.page.getByText(/已选 \d+ 个附件，合计/).count()) === 0,
        'no staged-attachment summary line is rendered under the tray');
      // Unstage them again so the mention/draft flow below starts clean.
      await app.page.getByRole('button', { name: /移除附件 photo-a/ }).click();
      await app.page.getByRole('button', { name: /移除附件 photo-b/ }).click();
      check((await app.page.getByRole('button', { name: /移除附件/ }).count()) === 0,
        'staged photos can be removed again');
      await editor.pressSequentially('@成');
      await app.page.getByLabel('选择要提及的成员').waitFor();
      await editor.press('Tab');
      check((await editor.inputValue()).includes('@成员'), 'the mention picker inserts the member token');
      await editor.fill('发送前的草稿');
      const sent = app.page.waitForRequest(actionIs('sendMessage'));
      await editor.press('Control+Enter');
      await sent;
      const optimistic = app.page.locator('[data-row-id="-1"]');
      await optimistic.waitFor();
      const original = await optimistic.elementHandle();
      await app.page.locator('[data-message-id="101"]').waitFor();
      check(await original.evaluate(el => el.isConnected && el.dataset.messageId === '101'),
        'optimistic and confirmed DOM row have the same identity');
      // The pick hint has dismissed itself by now (a few seconds).
      await app.page.locator('[role="status"]').waitFor({ state: 'detached', timeout: 9000 });
      check((await app.page.locator('[role="status"]').count()) === 0,
        'the upload toast auto-dismisses after a few seconds');
      await app.page.close();

      // Regression (2026-12-14): a dozen large photos picked at once
      // must ALL stage and send — the composer splits the batch into
      // sequential sendMessage requests under the per-request
      // ceiling (one shared batch key, order preserved, the text
      // riding only the final call) and the stream renders the batch
      // as ONE multi-image strip.
      app = await open(snapshot());
      const batchEditor = app.page.locator('#composer');
      const batchPhotos = Array.from({ length: 12 }, (_, i) => ({
        name: `batch-${String(i + 1).padStart(2, '0')}.png`, mimeType: 'image/png', buffer: noisePng(1200, 900),
      }));
      await app.page.getByLabel('选择要发送的文件').setInputFiles(batchPhotos);
      await app.page.getByRole('button', { name: /移除附件 batch-12/ }).waitFor();
      check((await app.page.getByRole('button', { name: /移除附件/ }).count()) === 12,
        'all 12 large photos stage at once');
      check((await app.page.getByText(/未添加/).count()) === 0,
        'no photo of the dozen is refused');
      await batchEditor.fill('十二张分批发送');
      // 2026-12-14 rework: sample the chat strip for the whole
      // send. At every instant it must read as ONE strip of all 12
      // images — the local previews hold it whole while the chunks
      // land in the background, and the confirmed rows swap in
      // atomically at settle. (The old progressive match showed 2,
      // then 4, …, swapping and re-sorting cells per chunk.)
      const stripSamples = [];
      const sampling = (async () => {
        const stopAt = Date.now() + 7000;
        while (Date.now() < stopAt) {
          const sample = await app.page.evaluate(() =>
            [...document.querySelectorAll('.chat-scrollbar .image-strip')]
              .map(s => s.querySelectorAll('button').length),
          ).catch(() => null);
          if (sample) stripSamples.push(sample);
          await wait(200);
        }
      })();
      await batchEditor.press('Control+Enter');
      await app.page.waitForFunction(() => {
        const strip = document.querySelector('.chat-scrollbar .image-strip');
        return strip && strip.querySelectorAll('button').length === 12;
      });
      await sampling;
      // The sampling window is fixed; on a slow sandbox the last
      // chunk may still be in flight when it ends. Wait for the
      // send to actually finish before asserting on its calls
      // (the mid-send strip samples above are already recorded).
      for (let waited = 0; waited < 60_000; waited += 250) {
        const last = app.sendArgs.filter(a => a.batch).at(-1);
        if (last?.batch.final) break;
        await wait(250);
      }
      check(stripSamples.length >= 5,
        'sampled the strip through the send, got ' + stripSamples.length + ' samples');
      check(stripSamples.every(s => s.length === 0 || (s.length === 1 && s[0] === 12)),
        'the strip never showed a partial or duplicated batch mid-send: ' + JSON.stringify(stripSamples));
      check(app.calls.sendMessage >= 2,
        'the 12-photo batch travelled in multiple requests, got ' + app.calls.sendMessage);
      const batchCalls = app.sendArgs.filter(a => a.batch);
      check(batchCalls.length === app.calls.sendMessage, 'every chunk call carries the batch arg');
      check(batchCalls.slice(0, -1).every(a => a.batch.final === false && a.body === ''),
        'non-final chunks carry attachments only, no text');
      const finalCall = batchCalls.at(-1);
      check(finalCall.batch.final === true && finalCall.body === '十二张分批发送',
        'the final chunk carries the text exactly once: ' + JSON.stringify(batchCalls.map(a => ({ final: a.batch.final, body: a.body, n: (a.attachments ?? []).length }))));
      check(new Set(batchCalls.map(a => a.batch.key)).size === 1, 'all chunks share one batch key');
      const sentNames = batchCalls.flatMap(a => (a.attachments ?? []).map(f => f.filename));
      check(JSON.stringify(sentNames.map(n => n.replace(/\.jpg$/, '.png'))) === JSON.stringify(batchPhotos.map(p => p.name)),
        'attachment order is preserved across chunks: ' + sentNames.join(','));
      check((await app.page.locator('.image-strip').count()) === 1,
        'the batch renders as a single multi-image strip');
      check((await app.page.locator('.image-strip').getByRole('button', { name: /查看图片/ }).count()) === 12,
        'the strip holds all 12 images');
      // Cells are 120px squares (0.8× the earlier 150px); the
      // stream stayed pinned through the atomic swap; the strip
      // scrolls by mouse wheel and by drag, with no visible
      // scrollbar.
      const stripEl = app.page.locator('.chat-scrollbar .image-strip').first();
      const cellWidth = await stripEl.evaluate(el =>
        Math.round(el.querySelector('button').getBoundingClientRect().width));
      check(cellWidth === 120, 'multi-image cells are 120px (0.8x of 150), got ' + cellWidth);
      check((await metrics(app.page)).gap <= 2,
        'stream stays pinned to the bottom after the batch swap, gap=' + (await metrics(app.page)).gap);
      const stripBox = await stripEl.boundingBox();
      await app.page.mouse.move(stripBox.x + stripBox.width / 2, stripBox.y + stripBox.height / 2);
      await app.page.mouse.wheel(0, 400);
      await app.page.waitForTimeout(150);
      const afterWheel = await stripEl.evaluate(el => el.scrollLeft);
      check(afterWheel > 0, 'mouse wheel scrolls the strip horizontally, scrollLeft=' + afterWheel);
      await app.page.mouse.down();
      await app.page.mouse.move(stripBox.x + stripBox.width / 2 + 180, stripBox.y + stripBox.height / 2, { steps: 8 });
      await app.page.mouse.up();
      await app.page.waitForTimeout(100);
      const afterDrag = await stripEl.evaluate(el => el.scrollLeft);
      check(afterDrag < afterWheel, 'dragging the strip scrolls it back, scrollLeft=' + afterDrag);
      check(await stripEl.evaluate(el => el.scrollWidth > el.clientWidth && el.clientHeight >= el.offsetHeight - 1),
        'the strip overflows with no visible scrollbar');
      // Touch panning + edge fades (2026-12-14 fix): strip cells
      // compute touch-action pan-x pan-y (the app-wide
      // .long-press-target pan-y rule used to hand horizontal
      // swipes starting on an image to JS as pointer events, so
      // only swipes starting in the gaps scrolled), a real touch
      // swipe starting ON a cell scrolls the strip, and the edge
      // mask fades only the side(s) still hiding content.
      const cellTouchAction = await stripEl.evaluate(el =>
        getComputedStyle(el.querySelector('.long-press-target')).touchAction);
      check(cellTouchAction.includes('pan-x') && cellTouchAction.includes('pan-y'),
        'strip cells allow both pan directions, got ' + cellTouchAction);
      await stripEl.evaluate(el => { el.scrollLeft = 0; });
      await app.page.waitForTimeout(80);
      const maskAtStart = await stripEl.evaluate(el => getComputedStyle(el).maskImage);
      check(maskAtStart.includes('linear-gradient') &&
        (maskAtStart.match(/rgba\(0, 0, 0, 0\)/g) ?? []).length === 1,
        'at the left edge only the right fade shows: ' + maskAtStart);
      const cellBox = await stripEl.evaluate(el => {
        const r = el.querySelector('button').getBoundingClientRect();
        return { x: r.x, y: r.y, width: r.width, height: r.height };
      });
      const cdp = await app.page.context().newCDPSession(app.page);
      await cdp.send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 1 });
      const touchY = cellBox.y + cellBox.height / 2;
      const touchStartX = cellBox.x + cellBox.width - 8;
      await cdp.send('Input.dispatchTouchEvent', {
        type: 'touchStart',
        touchPoints: [{ x: touchStartX, y: touchY, id: 1 }],
      });
      for (let i = 1; i <= 6; i++) {
        await cdp.send('Input.dispatchTouchEvent', {
          type: 'touchMove',
          touchPoints: [{ x: touchStartX - i * 22, y: touchY, id: 1 }],
        });
        await wait(30);
      }
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
      await app.page.waitForTimeout(250);
      const afterTouch = await stripEl.evaluate(el => el.scrollLeft);
      check(afterTouch > 40,
        'a touch swipe starting on an image cell scrolls the strip, scrollLeft=' + afterTouch);
      const maskMid = await stripEl.evaluate(el => getComputedStyle(el).maskImage);
      check((maskMid.match(/rgba\(0, 0, 0, 0\)/g) ?? []).length === 2,
        'mid-strip both edge fades show: ' + maskMid);
      await stripEl.evaluate(el => { el.scrollLeft = el.scrollWidth; });
      await app.page.waitForTimeout(80);
      const maskAtEnd = await stripEl.evaluate(el => getComputedStyle(el).maskImage);
      check(maskAtEnd.includes('linear-gradient') &&
        (maskAtEnd.match(/rgba\(0, 0, 0, 0\)/g) ?? []).length === 1,
        'at the right edge only the left fade shows: ' + maskAtEnd);
      await stripEl.evaluate(el => { el.scrollLeft = 0; });
      await cdp.send('Emulation.setTouchEmulationEnabled', { enabled: false });
      // Gallery preview (task 189, iOS Photos behaviour): carousel
      // track with continuous drag, wheel/pinch zoom, double-click
      // 100%, frosted-glass chrome, clamped ends, and closing
      // scrolls the strip so the current thumbnail is the landing.
      const greyCell = app.page.locator('.chat-scrollbar .image-strip')
        .getByRole('button', { name: '查看图片 batch-01.png' });
      check((await greyCell.locator('img').getAttribute('alt')) === '',
        'grid images carry no filename alt (grey placeholder, no broken icon)');
      check((await greyCell.evaluate(el => getComputedStyle(el).backgroundColor)) === 'rgb(211, 211, 216)',
        'grid cell placeholder background is plain grey');
      await greyCell.click();
      await app.page.getByRole('button', { name: '关闭预览' }).waitFor();
      const pill = app.page.locator('[data-viewer-position]');
      await pill.waitFor();
      await app.page.waitForTimeout(900);
      check((await pill.textContent())?.includes('1 / 12'),
        'the viewer opens on the first image with its position, got ' + (await pill.textContent()));
      check(await app.page.getByRole('button', { name: '上一张' }).isDisabled(),
        'previous is clamped at the first image');
      const glass = await app.page.getByRole('button', { name: '关闭', exact: true })
        .evaluate(el => getComputedStyle(el).backdropFilter);
      check(glass.includes('blur'), 'close button is frosted glass: ' + glass);
      const currentSlide = app.page.locator('[data-viewer-current]');
      const viewerBox = await currentSlide.boundingBox();
      const viewerCx = viewerBox.x + viewerBox.width / 2;
      const viewerCy = viewerBox.y + viewerBox.height / 2;
      // Carousel drag: mid-drag the next image is already sliding
      // in beside the current one (continuous, not a flash swap).
      await app.page.mouse.move(viewerCx, viewerCy);
      await app.page.mouse.down();
      await app.page.mouse.move(viewerCx - 300, viewerCy, { steps: 10 });
      const nextBox = await app.page.locator('[data-viewer-track] > div').nth(1).boundingBox();
      check(nextBox && nextBox.x < 1150 && nextBox.x + nextBox.width > 0,
        'mid-drag the next image is partially on screen, x=' + (nextBox && nextBox.x));
      await app.page.mouse.up();
      await app.page.waitForFunction(() =>
        document.querySelector('[data-viewer-position]')?.textContent.includes('2 / 12'));
      check((await app.page.getByText('batch-02.png', { exact: true }).count()) >= 1,
        'drag switches the preview to the second image');
      for (let i = 0; i < 10; i++) await app.page.getByRole('button', { name: '下一张' }).click();
      await app.page.waitForFunction(() =>
        document.querySelector('[data-viewer-position]')?.textContent.includes('12 / 12'));
      check(await app.page.getByRole('button', { name: '下一张' }).isDisabled(),
        'next is clamped at the last image');
      await app.page.waitForTimeout(500);
      await app.page.mouse.move(viewerCx, viewerCy);
      await app.page.mouse.down();
      await app.page.mouse.move(viewerCx - 160, viewerCy, { steps: 8 });
      await app.page.mouse.up();
      await app.page.waitForTimeout(500);
      check((await pill.textContent())?.includes('12 / 12'),
        'dragging past the last image stays at 12 / 12');
      await app.page.keyboard.press('ArrowLeft');
      await app.page.waitForFunction(() =>
        document.querySelector('[data-viewer-position]')?.textContent.includes('11 / 12'));
      // Closing lands on the CURRENT thumbnail: the strip scrolls
      // so cell 11 is inside its visible range.
      await app.page.getByRole('button', { name: '关闭', exact: true }).click();
      await app.page.getByRole('button', { name: '关闭预览' }).waitFor({ state: 'hidden' });
      const landing = await app.page.evaluate(() => {
        const strip = document.querySelector('.chat-scrollbar .image-strip');
        const cell = [...strip.querySelectorAll('button')]
          .find(b => b.getAttribute('aria-label') === '查看图片 batch-11.png');
        const sr = strip.getBoundingClientRect();
        const cr = cell.getBoundingClientRect();
        return { scrollLeft: strip.scrollLeft, inside: cr.left >= sr.left - 1 && cr.right <= sr.right + 1 };
      });
      check(landing.scrollLeft > 0 && landing.inside,
        'close scrolled the strip to the current thumbnail: ' + JSON.stringify(landing));
      await app.page.close();

      // 2026-12-14 rework: a multi-image send whose total fits in
      // ONE request must not split — exactly one sendMessage call,
      // still carrying the batch key (final at once), one strip.
      app = await open(snapshot());
      const tinyPng = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+X8z8AAAAASUVORK5CYII=', 'base64');
      await app.page.getByLabel('选择要发送的文件').setInputFiles([
        { name: 'tiny-1.png', mimeType: 'image/png', buffer: tinyPng },
        { name: 'tiny-2.png', mimeType: 'image/png', buffer: tinyPng },
        { name: 'tiny-3.png', mimeType: 'image/png', buffer: tinyPng },
      ]);
      await app.page.getByRole('button', { name: /移除附件 tiny-3/ }).waitFor();
      const oneEditor = app.page.locator('#composer');
      await oneEditor.fill('三张小图');
      await oneEditor.press('Control+Enter');
      await app.page.waitForFunction(() =>
        document.querySelectorAll('.chat-scrollbar .image-strip button').length === 3);
      await app.page.waitForTimeout(1200);
      check(app.calls.sendMessage === 1,
        'a batch that fits in one request is sent in exactly one request, got ' + app.calls.sendMessage);
      check(app.sendArgs[0]?.batch?.final === true && typeof app.sendArgs[0]?.batch?.key === 'string',
        'the single request still carries the batch key, final at once');
      check((await app.page.locator('.chat-scrollbar .image-strip').count()) === 1,
        'the small batch renders as one strip');
      await app.page.close();

      // A single image still opens the plain viewer: no position
      // pill, no prev/next buttons (2026-12-14 gallery rework).
      app = await open(snapshot());
      await app.page.getByLabel('选择要发送的文件').setInputFiles([
        { name: 'solo.png', mimeType: 'image/png', buffer: tinyPng },
      ]);
      await app.page.getByRole('button', { name: /移除附件 solo/ }).waitFor();
      await app.page.locator('#composer').press('Control+Enter');
      const soloCell = app.page.locator('.chat-scrollbar').getByRole('button', { name: '查看图片 solo.png' });
      await soloCell.waitFor();
      await soloCell.click();
      await app.page.getByRole('button', { name: '关闭预览' }).waitFor();
      await app.page.waitForTimeout(400);
      check((await app.page.locator('[data-viewer-position]').count()) === 0,
        'single-image preview has no position pill');
      check((await app.page.getByRole('button', { name: '下一张' }).count()) === 0,
        'single-image preview has no next button');
      await app.page.keyboard.press('Escape');
      await app.page.getByRole('button', { name: '关闭预览' }).waitFor({ state: 'hidden' });
      await app.page.close();

      // Zoom/pan/100% (task 189) on real-sized images: SVG
      // stand-ins carry a true 1200x900 natural size (the batch
      // mock above serves 1x1 placeholders).
      {
        const svgUrl = color => 'data:image/svg+xml;utf8,' + encodeURIComponent(
          `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="900"><rect width="1200" height="900" fill="${color}"/></svg>`);
        const zoomSnap = snapshot();
        const mk = (id, name, color) => ({
          ...message(id), senderId: 1, body: '', batchKey: 'zoom-1',
          media: { kind: 'image', name, mime: 'image/svg+xml', url: svgUrl(color), blobKey: 'zoom-' + id },
        });
        zoomSnap.messages.push(mk(211, 'zoom-a.svg', '#3366cc'), mk(212, 'zoom-b.svg', '#cc6633'));
        app = await open(zoomSnap);
        await app.page.locator('.chat-scrollbar')
          .getByRole('button', { name: '查看图片 zoom-a.svg' }).click();
        await app.page.getByRole('button', { name: '关闭预览' }).waitFor();
        await app.page.waitForTimeout(900);
        const slide = app.page.locator('[data-viewer-current]');
        const box = await slide.boundingBox();
        const cx = box.x + box.width / 2;
        const cy = box.y + box.height / 2;
        const scaleOf = () => slide.evaluate(el =>
          new DOMMatrixReadOnly(getComputedStyle(el).transform).a);
        // Mid-drag, the next image itself is already sliding in.
        await app.page.mouse.move(cx, cy);
        await app.page.mouse.down();
        await app.page.mouse.move(cx - 300, cy, { steps: 10 });
        const nextImg = await app.page.locator('[data-viewer-track] .viewer-native-image').nth(1).boundingBox();
        check(nextImg && nextImg.x < 1150,
          'mid-drag the next image is partially on screen, x=' + (nextImg && nextImg.x));
        await app.page.mouse.move(cx, cy, { steps: 6 });
        await app.page.mouse.up();
        await app.page.waitForTimeout(550);
        check((await app.page.locator('[data-viewer-position]').textContent())?.includes('1 / 2'),
          'dragging back settles on the first image');
        // Wheel zooms around the cursor; it must not switch.
        await app.page.mouse.move(cx, cy);
        await app.page.mouse.wheel(0, -300);
        await app.page.waitForTimeout(200);
        check((await scaleOf()) > 1.25, 'wheel-up zooms in, scale=' + (await scaleOf()));
        check((await app.page.locator('[data-viewer-position]').textContent())?.includes('1 / 2'),
          'wheel zoom does not switch images');
        // Zoomed drag pans instead of switching.
        const tx0 = await slide.evaluate(el =>
          new DOMMatrixReadOnly(getComputedStyle(el).transform).e);
        await app.page.mouse.move(cx, cy);
        await app.page.mouse.down();
        await app.page.mouse.move(cx - 140, cy, { steps: 8 });
        await app.page.mouse.up();
        await app.page.waitForTimeout(650);
        const tx1 = await slide.evaluate(el =>
          new DOMMatrixReadOnly(getComputedStyle(el).transform).e);
        check(Math.abs(tx1 - tx0) > 40, 'zoomed drag pans, tx ' + tx0 + ' -> ' + tx1);
        check((await app.page.locator('[data-viewer-position]').textContent())?.includes('1 / 2'),
          'zoomed pan does not switch images');
        // Double-click: fit -> 100% (1200 natural over ~869 fit
        // box = ~1.38x) -> fit.
        await app.page.mouse.dblclick(cx, cy);
        await app.page.waitForTimeout(600);
        check(Math.abs((await scaleOf()) - 1) < 0.03,
          'double-click returns to fit, scale=' + (await scaleOf()));
        await app.page.mouse.dblclick(cx, cy);
        await app.page.waitForTimeout(600);
        const hundred = await scaleOf();
        const dbg = await slide.evaluate(el => ({
          offsetWidth: el.offsetWidth,
          imgNatural: el.querySelector('img')?.naturalWidth,
          styleWidth: el.style.width,
          vw: innerWidth, vh: innerHeight,
        }));
        check(hundred > 1.25 && hundred < 1.55,
          'double-click zooms to 100% natural size, scale=' + hundred + ' ' + JSON.stringify(dbg));
        await app.page.mouse.dblclick(cx, cy);
        await app.page.waitForTimeout(600);
        check(Math.abs((await scaleOf()) - 1) < 0.03,
          'double-click toggles back to fit');
        await app.page.keyboard.press('Escape');
        await app.page.getByRole('button', { name: '关闭预览' }).waitFor({ state: 'hidden' });
        await app.page.close();
      }

      // Mixed attachments (task 189): image/video/audio ride the
      // carousel together; the document and the archive in the
      // same batch stay out — the document previews independently
      // in a frame, the archive is an icon card with no open link.
      {
        const mixed = snapshot();
        const pngUrl = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+X8z8AAAAASUVORK5CYII=';
        const mk = (id, media) => ({
          ...message(id), senderId: 1, body: '', batchKey: 'mixed-1', media,
        });
        mixed.messages.push(
          mk(201, { kind: 'image', name: 'mix.png', mime: 'image/png', url: pngUrl, blobKey: 'mix-img' }),
          mk(202, { kind: 'video', name: 'mix.mp4', mime: 'video/mp4', url: 'data:video/mp4;base64,AAAA', blobKey: 'mix-vid' }),
          mk(203, { kind: 'audio', name: 'mix.mp3', mime: 'audio/mpeg', url: 'data:audio/mpeg;base64,AAAA', blobKey: 'mix-aud' }),
          mk(204, { kind: 'file', name: 'mix.pdf', mime: 'application/pdf', url: 'data:application/pdf;base64,JVBERi0=', blobKey: 'mix-pdf' }),
          mk(205, { kind: 'file', name: 'mix.zip', mime: 'application/zip', url: 'data:application/zip;base64,UEs=', blobKey: 'mix-zip' }),
        );
        app = await open(mixed);
        await app.page.locator('.chat-scrollbar')
          .getByRole('button', { name: '查看图片 mix.png' }).click();
        await app.page.getByRole('button', { name: '关闭预览' }).waitFor();
        await app.page.waitForTimeout(600);
        check((await app.page.locator('[data-viewer-position]').textContent())?.includes('1 / 3'),
          'mixed batch carousel holds image+video+audio only');
        await app.page.getByRole('button', { name: '下一张' }).click();
        await app.page.waitForTimeout(550);
        check((await app.page.locator('[data-viewer-current] video').count()) === 1,
          'carousel second slide is the playable video');
        await app.page.getByRole('button', { name: '下一张' }).click();
        await app.page.waitForTimeout(550);
        check((await app.page.locator('[data-viewer-current] audio').count()) === 1,
          'carousel third slide is the playable audio');
        check(await app.page.getByRole('button', { name: '下一张' }).isDisabled(),
          'document/archive do not extend the carousel');
        await app.page.keyboard.press('Escape');
        await app.page.getByRole('button', { name: '关闭预览' }).waitFor({ state: 'hidden' });
        await app.page.locator('.chat-scrollbar').getByText('mix.pdf').first().click();
        await app.page.waitForTimeout(500);
        check((await app.page.locator('iframe[title="mix.pdf"]').count()) === 1,
          'document opens an independent in-app preview frame');
        await app.page.keyboard.press('Escape');
        await app.page.getByRole('button', { name: '关闭预览' }).waitFor({ state: 'hidden' });
        await app.page.locator('.chat-scrollbar').getByText('mix.zip').first().click();
        await app.page.waitForTimeout(500);
        check((await app.page.getByText('此格式不支持预览').count()) >= 1,
          'archive shows the icon card with no preview');
        check((await app.page.getByRole('link', { name: '打开文件' }).count()) === 0,
          'archive offers no open affordance');
        await app.page.keyboard.press('Escape');
        await app.page.getByRole('button', { name: '关闭预览' }).waitFor({ state: 'hidden' });
        await app.page.close();
      }

      // 2026-12-14 rework: a chunk refused mid-batch keeps the
      // landed prefix in the stream, returns ONLY the unsent tail
      // (plus the text) to the composer under a toast, and the
      // retry completes the batch with no duplicates.
      const failOpts = { failBatchCall: 2 };
      app = await open(snapshot(), failOpts);
      const failEditor = app.page.locator('#composer');
      const failPhotos = Array.from({ length: 12 }, (_, i) => ({
        name: `retry-${String(i + 1).padStart(2, '0')}.png`, mimeType: 'image/png', buffer: noisePng(1200, 900),
      }));
      await app.page.getByLabel('选择要发送的文件').setInputFiles(failPhotos);
      await app.page.getByRole('button', { name: /移除附件 retry-12/ }).waitFor();
      await failEditor.fill('分批失败重试');
      await failEditor.press('Control+Enter');
      await app.page.locator('[role="status"]').filter({ hasText: /已发送成功/ }).waitFor();
      check((await app.page.locator('.chat-scrollbar .image-strip').getByRole('button', { name: /查看图片/ }).count()) === 2,
        'the landed prefix (first chunk) stays in the stream after a mid-batch failure');
      check((await app.page.getByRole('button', { name: /移除附件/ }).count()) === 10,
        'only the unsent tail returns to the composer, got ' +
          (await app.page.getByRole('button', { name: /移除附件/ }).count()));
      check((await failEditor.inputValue()) === '分批失败重试',
        'the text returns to the composer for the retry');
      failOpts.failBatchCall = null;
      await failEditor.press('Control+Enter');
      await app.page.waitForFunction(() =>
        document.querySelectorAll('.chat-scrollbar .image-strip button').length >= 12);
      await app.page.waitForTimeout(2500);
      check((await app.page.locator('.chat-scrollbar .image-strip').getByRole('button', { name: /查看图片/ }).count()) === 12,
        'after the retry the batch is complete with no duplicates');
      await app.page.close();

      // 2026-12-14 rework: leaving mid-send (page reload while a
      // later chunk is still held) — the strip reads as the full
      // local batch for as long as this page lives, and after the
      // reload the chunk that DID land shows as one strip, nothing
      // duplicated, nothing half-shown.
      const holdOpts = { batchDelayMs: 5000 };
      app = await open(snapshot(), holdOpts);
      const holdEditor = app.page.locator('#composer');
      const holdPhotos = Array.from({ length: 12 }, (_, i) => ({
        name: `hold-${String(i + 1).padStart(2, '0')}.png`, mimeType: 'image/png', buffer: noisePng(1200, 900),
      }));
      await app.page.getByLabel('选择要发送的文件').setInputFiles(holdPhotos);
      await app.page.getByRole('button', { name: /移除附件 hold-12/ }).waitFor();
      await holdEditor.fill('发送中重进');
      const firstChunk = app.page.waitForResponse(value => actionIs('sendMessage')(value.request()));
      await holdEditor.press('Control+Enter');
      await firstChunk;
      // Let at least one poll cycle surface chunk 1 server-side:
      // the batch hold must keep the strip at all 12 local previews.
      await app.page.waitForTimeout(2200);
      check((await app.page.evaluate(() =>
        document.querySelectorAll('.chat-scrollbar .image-strip button').length)) === 12,
        'mid-flight, after a poll surfaced chunk 1, the strip still shows all 12 local previews');
      await app.hostPage.reload();
      await app.page.waitForFunction(() => window.initial.length === 8);
      await app.page.waitForFunction(() =>
        document.querySelectorAll('.chat-scrollbar .image-strip button').length === 2);
      check((await app.page.locator('.chat-scrollbar .image-strip').count()) === 1,
        'after reloading mid-send, the landed chunk shows as one strip of 2');
      await app.page.close();

      // Regression (CEO 2026-12-13): a plain text send whose host
      // confirmation is lost (action_outcome_unknown) while the row
      // lands server-side must NOT cry 「附件太大了」, must NOT put
      // the text back into the composer, and must show exactly one
      // copy of the message. The old onError mapped every
      // "could not confirm" to the attachment-size copy and restored
      // the draft, so a delivered text send looked like a failed
      // oversized-attachment send.
      app = await open(snapshot(), { sendOutcomeUnknown: true });
      const unknownEditor = app.page.locator('#composer');
      await unknownEditor.fill('纯文字确认回归');
      await unknownEditor.press('Control+Enter');
      await app.page.locator('[data-message-id="101"]').waitFor();
      // Give the reconciliation its full window (it polls the state
      // cache for the landed rows before it would restore anything).
      await app.page.waitForTimeout(4000);
      check(app.calls.sendMessage === 1, 'outcome-unknown send was issued exactly once');
      check((await unknownEditor.inputValue()) === '',
        'delivered text send leaves the composer empty (no restored draft)');
      check(await app.page.getByText(/附件太大了/).count() === 0,
        'no attachment-too-big banner for a text-only send');
      check(await app.page.getByText(/发送结果未能确认/).count() === 0,
        'no unconfirmed banner once the landed rows reconcile');
      check(await app.page.locator('[data-message-id="101"]').count() === 1,
        'the message appears exactly once after reconciliation');
      await app.page.close();

      // Task 173: typing in a multi-line composer must not bounce the
      // stream. The old autosize collapsed the textarea to one line on
      // every keystroke to measure scrollHeight; the chat viewport
      // grew for that instant, scrollTop clamped to the taller
      // viewport's bottom, and restoring the height left the stream
      // a line-height or two above the bottom, gliding back down —
      // once per character. Sample the gap every frame while typing
      // (and deleting) inside a three-line draft: it must stay 0.
      app = await open(snapshot());
      const composer = app.page.locator('#composer');
      await composer.fill('第一行文字\n第二行文字\n第三行');
      await app.page.waitForTimeout(500);
      const multiHeight = await composer.evaluate(el => el.offsetHeight);
      check(multiHeight > 60, 'composer grows to three lines, got ' + multiHeight);
      check((await metrics(app.page)).gap <= 2, 'stream pinned before multiline typing');
      await app.page.evaluate(() => {
        window.__composerGaps = [];
        const el = document.querySelector('.chat-scrollbar');
        const tick = () => {
          window.__composerGaps.push(el.scrollHeight - el.clientHeight - el.scrollTop);
          if (window.__composerGaps.length < 240) requestAnimationFrame(tick);
        };
        requestAnimationFrame(tick);
      });
      await composer.pressSequentially('abcd', { delay: 70 });
      await app.page.waitForTimeout(700);
      await composer.press('Backspace');
      await app.page.waitForTimeout(500);
      const gaps = await app.page.evaluate(() => window.__composerGaps);
      check(Math.max(...gaps) <= 2,
        'multiline typing/deleting keeps the stream at the bottom, max gap ' + Math.max(...gaps));
      check(await composer.evaluate(el => el.offsetHeight) === multiHeight,
        'composer height unchanged while typing within the same lines');
      await composer.fill('只剩一行');
      await app.page.waitForTimeout(500);
      check(await composer.evaluate(el => el.offsetHeight) < multiHeight,
        'composer shrinks back when the draft returns to one line');
      check((await metrics(app.page)).gap <= 2, 'stream pinned after composer shrinks');
      await app.page.close();
    }

    const heavy = snapshot(15);
    app = await open(heavy);
    await app.page.waitForTimeout(800);
    const readMeasures = () => app.page.evaluate(() => ({
      long: window.long.splice(0), rects: window.rects,
      renders: [window.__appRenders, window.__timelineRenders],
    }));
    const start = await readMeasures();
    await app.page.locator('#composer').pressSequentially('abcdefg', { delay: 45 });
    const typing = await readMeasures();
    check(typing.renders.join(',') === start.renders.join(','), 'ordinary typing does not render App or TimelineRows');
    const cdp = await app.page.context().newCDPSession(app.page);
    await cdp.send('Performance.enable');
    const cpu = async () => (await cdp.send('Performance.getMetrics')).metrics
      .find(item => item.name === 'TaskDuration').value;
    async function benchmark(patch) {
      await app.page.evaluate(() => { window.long = []; window.rects = 0; });
      const start = await cpu();
      await app.poll(patch);
      await app.page.waitForTimeout(1850);
      return { taskMs: Math.round(1000 * ((await cpu()) - start)), ...(await readMeasures()) };
    }
    const status = await benchmark({ members: [heavy.members[0], { ...heavy.members[1], status: 'working' }] });
    const replacement = await benchmark({ messages: heavy.messages.map(row => ({ ...row, body: row.body + '\n\n更新' })) });
    console.log({ draftAppAndTimelineRenders: typing.renders.map((value, index) => value - start.renders[index]), status, replacement });
    await app.page.close();
    check(errors.length === 0, errors.join('\n'));
  } finally {
    await browser.close();
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
