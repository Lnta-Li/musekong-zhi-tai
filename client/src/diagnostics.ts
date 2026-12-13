// 性能诊断（任务 166，Lnta总 2026-12-13）：拿真机证据判定卡顿/刷新
// 到底是宿主整页重挂载，还是局部抓取/渲染长任务卡住主线程。
//
// 设计约束：诊断本身绝不能成为新的卡顿源。
// - 计数只是全局对象上的整数自增，不进 React state、不触发渲染；
// - 面板开启时以 500ms 间隔读快照（DiagnosticsPanel），与聊天
//   时间线的渲染完全解耦；
// - 载荷大小只在诊断开启时才 JSON.stringify 估算，关闭时零开销；
// - Long Task 观察者只在诊断开启时启动。
//
// 开关持久化在 localStorage（默认关）：设置页开关，或长按侧边栏
// 版本号胶囊切换。挂载计数存 sessionStorage：同一次打开里整页
// 重载/宿主重挂载会让 App 组件重新挂载从而递增，局部数据刷新
// （query 失效/轮询）不经过挂载、计数不变——这就是判定整页 vs
// 局部的核心证据。

export const DIAG_ENABLED_KEY = "muse-diag-enabled-v1";
const MOUNT_COUNT_KEY = "muse-diag-mount-count";
const MOUNT_AT_KEY = "muse-diag-last-mount-at";
export const DIAG_TOGGLE_EVENT = "muse-diag-toggle";
// Panel position (CEO, 2026-12-13): the debug window is draggable by
// its title bar; the dropped position persists in localStorage (same
// store as the on/off toggle) and the panel reopens where it was
// left. Stored as the panel's left/top in CSS pixels; the panel
// clamps it into the current viewport on mount and on resize, so a
// position saved on a larger screen can never strand it off-screen.
const DIAG_POS_KEY = "muse-diag-pos-v1";

export type DiagPanelPos = { x: number; y: number };

export function getDiagPanelPos(): DiagPanelPos | null {
  try {
    const raw = window.localStorage.getItem(DIAG_POS_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<DiagPanelPos>;
    if (typeof parsed.x === "number" && typeof parsed.y === "number" &&
        Number.isFinite(parsed.x) && Number.isFinite(parsed.y)) {
      return { x: parsed.x, y: parsed.y };
    }
  } catch {
    // storage unavailable / garbled — fall back to the default spot
  }
  return null;
}

export function setDiagPanelPos(pos: DiagPanelPos) {
  try {
    window.localStorage.setItem(DIAG_POS_KEY, JSON.stringify(pos));
  } catch {
    // ignore — the panel still stays where it was dropped this session
  }
}

export type DiagEvent = {
  at: number;
  /** 挂载 / 抓取 / 戳变化 / 推送 / 长任务 / 开关 */
  type: string;
  detail: string;
};

export type DiagSnapshot = {
  mountCount: number;
  lastMountAt: number | null;
  fetchCount: number;
  lastFetchMs: number | null;
  lastFetchBytes: number | null;
  lastFetchAt: number | null;
  stampPollCount: number;
  stampChangeCount: number;
  lastStampAt: number | null;
  // 变更戳询问（getChangeStamp）的往返耗时统计：据此定自适应轮询
  // 间隔的下限——间隔不能短于单次询问本身的耗时。
  stampLastMs: number | null;
  stampAvgMs: number | null;
  stampP95Ms: number | null;
  stampMaxMs: number | null;
  renderCount: number;
  longTaskCount: number;
  longTaskMaxMs: number;
  lastLongTaskMs: number | null;
  events: DiagEvent[];
};

const MAX_EVENTS = 60;

const state: DiagSnapshot = {
  mountCount: 0,
  lastMountAt: null,
  fetchCount: 0,
  lastFetchMs: null,
  lastFetchBytes: null,
  lastFetchAt: null,
  stampPollCount: 0,
  stampChangeCount: 0,
  lastStampAt: null,
  stampLastMs: null,
  stampAvgMs: null,
  stampP95Ms: null,
  stampMaxMs: null,
  renderCount: 0,
  longTaskCount: 0,
  longTaskMaxMs: 0,
  lastLongTaskMs: null,
  events: [],
};

try {
  state.mountCount = Number(window.sessionStorage.getItem(MOUNT_COUNT_KEY) ?? 0) || 0;
  const at = Number(window.sessionStorage.getItem(MOUNT_AT_KEY) ?? 0) || 0;
  state.lastMountAt = at > 0 ? at : null;
} catch {
  // storage unavailable — counts stay in-memory only
}

let lastStampSeen: string | null = null;

export function isDiagEnabled(): boolean {
  try {
    return window.localStorage.getItem(DIAG_ENABLED_KEY) === "1";
  } catch {
    return false;
  }
}

export function setDiagEnabled(next: boolean) {
  try {
    window.localStorage.setItem(DIAG_ENABLED_KEY, next ? "1" : "0");
  } catch {
    // ignore — toggle still applies for this session via the event
  }
  pushDiagEvent("开关", next ? "debug窗口已开启" : "debug窗口已关闭");
  window.dispatchEvent(new CustomEvent(DIAG_TOGGLE_EVENT, { detail: next }));
}

export function pushDiagEvent(type: string, detail: string) {
  state.events = [...state.events.slice(-(MAX_EVENTS - 1)), { at: Date.now(), type, detail }];
}

/** App 根组件挂载时调用一次：整页重载/宿主重挂载递增，局部刷新不经过这里。 */
export function recordDiagMount() {
  state.mountCount += 1;
  state.lastMountAt = Date.now();
  try {
    window.sessionStorage.setItem(MOUNT_COUNT_KEY, String(state.mountCount));
    window.sessionStorage.setItem(MOUNT_AT_KEY, String(state.lastMountAt));
  } catch {
    // in-memory only
  }
  pushDiagEvent("挂载", `第 ${state.mountCount} 次挂载`);
}

/** getState 抓取完成时调用（consoleState 的默认 fetcher）。 */
export function recordDiagFetch(durationMs: number, payloadBytes: number | null) {
  state.fetchCount += 1;
  state.lastFetchMs = Math.round(durationMs);
  state.lastFetchBytes = payloadBytes;
  state.lastFetchAt = Date.now();
  pushDiagEvent(
    "抓取",
    `getState 第 ${state.fetchCount} 次 · ${Math.round(durationMs)}ms` +
      (payloadBytes != null ? ` · 约 ${(payloadBytes / 1024).toFixed(1)}KB` : ""),
  );
}

// 戳询问耗时的滑动样本（最近 120 次）：只存数字、只在记录时算
// 一次统计，不进 React state，面板读快照时直接取算好的值。
const STAMP_SAMPLE_CAP = 120;
const stampDurations: number[] = [];

/**
 * changeStamp 轮询返回时调用；内部比较得出是否变化。
 * durationMs 是这次 getChangeStamp 请求的往返耗时（调用方用
 * performance.now() 在请求前后打点）；不传则只计次不记耗时。
 */
export function recordDiagStamp(stamp: string, durationMs?: number) {
  state.stampPollCount += 1;
  state.lastStampAt = Date.now();
  if (durationMs != null && Number.isFinite(durationMs) && durationMs >= 0) {
    stampDurations.push(durationMs);
    if (stampDurations.length > STAMP_SAMPLE_CAP) stampDurations.shift();
    const sorted = [...stampDurations].sort((a, b) => a - b);
    const sum = stampDurations.reduce((acc, v) => acc + v, 0);
    state.stampLastMs = Math.round(durationMs);
    state.stampAvgMs = Math.round(sum / stampDurations.length);
    // p95 近似：排序后取 ceil(0.95·n) 位（样本少时即最大值）。
    state.stampP95Ms = Math.round(sorted[Math.max(0, Math.ceil(sorted.length * 0.95) - 1)] ?? durationMs);
    state.stampMaxMs = Math.round(sorted[sorted.length - 1] ?? durationMs);
  }
  if (lastStampSeen != null && stamp !== lastStampSeen) {
    state.stampChangeCount += 1;
    pushDiagEvent("戳变化", `第 ${state.stampChangeCount} 次变化 → 触发检查/抓取`);
  }
  lastStampSeen = stamp;
}

/** 戳变化导致客户端主动 invalidate（宿主推送之外的本地触发）时记录。 */
export function recordDiagPush(detail: string) {
  pushDiagEvent("推送", detail);
}

/** App 根组件每次提交渲染后调用（useEffect 无依赖）。 */
export function recordDiagRender() {
  state.renderCount += 1;
}

export function recordDiagLongTask(durationMs: number) {
  state.longTaskCount += 1;
  state.lastLongTaskMs = Math.round(durationMs);
  if (durationMs > state.longTaskMaxMs) state.longTaskMaxMs = Math.round(durationMs);
  pushDiagEvent("长任务", `${Math.round(durationMs)}ms 主线程阻塞`);
}

export function getDiagSnapshot(): DiagSnapshot {
  return { ...state, events: [...state.events] };
}

export function clearDiagEvents() {
  state.events = [];
}

/* ---------------- Long Task observer（仅开启时运行） ---------------- */

let longTaskObserver: PerformanceObserver | null = null;

export function startDiagLongTaskObserver() {
  if (longTaskObserver || typeof PerformanceObserver === "undefined") return;
  try {
    const observer = new PerformanceObserver((list) => {
      for (const entry of list.getEntries()) {
        recordDiagLongTask(entry.duration);
      }
    });
    observer.observe({ entryTypes: ["longtask"] });
    longTaskObserver = observer;
  } catch {
    // longtask unsupported (e.g. some WebViews) — panel shows 不支持
  }
}

export function stopDiagLongTaskObserver() {
  try {
    longTaskObserver?.disconnect();
  } catch {
    // ignore
  }
  longTaskObserver = null;
}

export function diagLongTaskSupported(): boolean {
  if (typeof PerformanceObserver === "undefined") return false;
  try {
    return (PerformanceObserver.supportedEntryTypes ?? []).includes("longtask");
  } catch {
    return false;
  }
}
