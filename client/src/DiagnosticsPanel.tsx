// 性能诊断小面板（任务 166）：开启后悬浮在聊天区（默认右下角），
// 500ms 读一次 diagnostics 全局快照。读快照只是本地 state 更新，
// 面板自身的重渲染不经过 App 根组件、不碰时间线。
// 拖动（CEO，2026-12-13）：按住标题栏可拖动面板（指针事件，鼠标
// 与触摸通用），位置夹在屏幕内、松手即存 localStorage，下次打开
// 回到上次的位置；标题栏上的按钮不参与拖动，面板内的事件列表
// 滚动也不受影响（拖动只从标题栏发起）。
//
// 判读（给 Lnta总 真机对照）：
// - 发消息后「挂载」递增 → 宿主整页重载/重挂载了空间；
// - 挂载不变、抓取次数涨 → 只是数据刷新，看抓取耗时/载荷；
// - 挂载不变、长任务次数/最长时长涨 → 主线程被长任务卡住；
// - 戳变化次数与抓取次数同步涨 → 轮询/推送驱动的刷新量。

import { useEffect, useLayoutEffect, useRef, useState, type PointerEvent } from "react";
import { X } from "lucide-react";
import {
  clearDiagEvents,
  getDiagPanelPos,
  getDiagSnapshot,
  setDiagEnabled,
  setDiagPanelPos,
  diagLongTaskSupported,
  type DiagPanelPos,
  type DiagSnapshot,
} from "./diagnostics";

function fmtTime(at: number | null): string {
  if (at == null) return "—";
  const d = new Date(at);
  const p = (n: number, w = 2) => String(n).padStart(w, "0");
  return `${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}`;
}

function fmtEventTime(at: number): string {
  const d = new Date(at);
  const p = (n: number, w = 2) => String(n).padStart(w, "0");
  return `${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}.${p(d.getMilliseconds(), 3)}`;
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-baseline justify-between gap-2">
      <span style={{ color: "rgba(255,255,255,0.62)" }}>{label}</span>
      <span className="font-semibold tabular-nums" style={{ color: "#fff" }}>
        {value}
      </span>
    </div>
  );
}

export function DiagnosticsPanel() {
  const [snap, setSnap] = useState<DiagSnapshot>(() => getDiagSnapshot());
  useEffect(() => {
    const t = window.setInterval(() => setSnap(getDiagSnapshot()), 500);
    return () => window.clearInterval(t);
  }, []);
  const events = [...snap.events].reverse().slice(0, 14);

  /* ---------------- 标题栏拖动（位置存档，见文件头） ---------------- */
  const panelRef = useRef<HTMLDivElement>(null);
  // null = 从未拖动过：停在默认的右下角锚点。一旦拖动，面板改用
  // left/top 定位并把落点存档，下次打开回到上次的位置。
  const [pos, setPos] = useState<DiagPanelPos | null>(() => getDiagPanelPos());
  const posRef = useRef<DiagPanelPos | null>(pos);
  const dragRef = useRef<{ pointerId: number; dx: number; dy: number } | null>(null);

  const clampPos = (p: DiagPanelPos): DiagPanelPos => {
    const el = panelRef.current;
    const w = el?.offsetWidth ?? 0;
    const h = el?.offsetHeight ?? 0;
    return {
      x: Math.min(Math.max(0, p.x), Math.max(0, window.innerWidth - w)),
      y: Math.min(Math.max(0, p.y), Math.max(0, window.innerHeight - h)),
    };
  };
  // 存档位置按当前视口重新夹取（挂载时与窗口尺寸变化时）：在大屏
  // 上存的位置换到小屏打开也不能把面板丢到屏幕外。
  useLayoutEffect(() => {
    const reclamp = () => {
      setPos((prev) => {
        if (prev == null) return prev;
        const next = clampPos(prev);
        if (next.x === prev.x && next.y === prev.y) return prev;
        posRef.current = next;
        return next;
      });
    };
    reclamp();
    window.addEventListener("resize", reclamp);
    return () => window.removeEventListener("resize", reclamp);
    // clampPos only reads refs/window — safe to run once + on resize.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const onTitlePointerDown = (e: PointerEvent<HTMLDivElement>) => {
    // 标题栏上的按钮（清空日志 / 关闭）保持各自点击，不发起拖动。
    if ((e.target as HTMLElement).closest("button")) return;
    if (e.pointerType === "mouse" && e.button !== 0) return;
    const el = panelRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    dragRef.current = {
      pointerId: e.pointerId,
      dx: e.clientX - rect.left,
      dy: e.clientY - rect.top,
    };
    e.currentTarget.setPointerCapture(e.pointerId);
    if (posRef.current == null) {
      // 从默认锚点切换到 left/top：以当前实际位置为起点，不跳位。
      const start = { x: rect.left, y: rect.top };
      posRef.current = start;
      setPos(start);
    }
    e.preventDefault();
  };
  const onTitlePointerMove = (e: PointerEvent<HTMLDivElement>) => {
    const drag = dragRef.current;
    if (!drag || e.pointerId !== drag.pointerId) return;
    const next = clampPos({ x: e.clientX - drag.dx, y: e.clientY - drag.dy });
    posRef.current = next;
    setPos(next);
  };
  const endTitleDrag = (e: PointerEvent<HTMLDivElement>) => {
    const drag = dragRef.current;
    if (!drag || e.pointerId !== drag.pointerId) return;
    dragRef.current = null;
    if (posRef.current) setDiagPanelPos(posRef.current);
  };

  return (
    <div
      ref={panelRef}
      className="fixed z-[95] select-text"
      style={{
        ...(pos ? { left: pos.x, top: pos.y } : { right: 10, bottom: 96 }),
        width: "min(320px, calc(100vw - 20px))",
        background: "rgba(20,20,24,0.92)",
        color: "#fff",
        borderRadius: 14,
        boxShadow: "0 10px 32px rgba(0,0,0,0.35)",
        backdropFilter: "blur(6px)",
        fontSize: 12,
        lineHeight: 1.55,
        padding: "10px 12px",
        WebkitUserSelect: "text",
        userSelect: "text",
      }}
      role="region"
      aria-label="debug窗口"
    >
      <div
        className="mb-1.5 flex items-center justify-between"
        style={{ touchAction: "none", cursor: "move" }}
        onPointerDown={onTitlePointerDown}
        onPointerMove={onTitlePointerMove}
        onPointerUp={endTitleDrag}
        onPointerCancel={endTitleDrag}
      >
        <span className="text-[13px] font-bold">debug窗口</span>
        <span className="flex items-center gap-1">
          <button
            type="button"
            className="rounded-full px-2 py-0.5 text-[11px]"
            style={{ background: "rgba(255,255,255,0.14)", minHeight: 24 }}
            onClick={() => clearDiagEvents()}
            aria-label="清空诊断事件日志"
          >
            清空日志
          </button>
          <button
            type="button"
            className="grid place-items-center rounded-full"
            style={{ background: "rgba(255,255,255,0.14)", width: 24, height: 24, minHeight: 24 }}
            onClick={() => setDiagEnabled(false)}
            aria-label="关闭debug窗口"
          >
            <X size={13} />
          </button>
        </span>
      </div>
      <Row label="① 挂载次数（整页重载才涨）" value={`${snap.mountCount} 次 · 最近 ${fmtTime(snap.lastMountAt)}`} />
      <Row
        label="② getState 抓取"
        value={
          `${snap.fetchCount} 次` +
          (snap.lastFetchMs != null ? ` · 末次 ${snap.lastFetchMs}ms` : "") +
          (snap.lastFetchBytes != null ? `/${(snap.lastFetchBytes / 1024).toFixed(1)}KB` : "")
        }
      />
      <Row label="③ 戳轮询 / 戳变化" value={`${snap.stampPollCount} / ${snap.stampChangeCount} 次`} />
      <Row
        label="③′ 戳询问往返耗时"
        value={
          snap.stampLastMs != null
            ? `末次 ${snap.stampLastMs}ms · 均 ${snap.stampAvgMs ?? "—"}ms · p95 ${snap.stampP95Ms ?? "—"}ms · 最长 ${snap.stampMaxMs ?? "—"}ms`
            : "暂无样本"
        }
      />
      <Row label="④ App 渲染提交" value={`${snap.renderCount} 次`} />
      <Row
        label="⑤ 长任务（>50ms）"
        value={
          diagLongTaskSupported()
            ? `${snap.longTaskCount} 次 · 最长 ${snap.longTaskMaxMs}ms`
            : "此 WebView 不支持"
        }
      />
      <p className="mt-1.5" style={{ color: "rgba(255,255,255,0.55)" }}>
        判读：发消息后挂载涨＝整页重挂载；挂载不变而长任务涨＝局部渲染卡主线程；戳变化与抓取同步涨＝推送/轮询驱动刷新。
      </p>
      <div
        className="mt-1.5 overflow-hidden rounded-lg px-2 py-1.5"
        style={{ background: "rgba(255,255,255,0.07)", maxHeight: 168, overflowY: "auto" }}
      >
        <p className="mb-0.5 font-semibold" style={{ color: "rgba(255,255,255,0.75)" }}>
          ⑥ 最近事件
        </p>
        {events.length === 0 ? (
          <p style={{ color: "rgba(255,255,255,0.5)" }}>暂无事件</p>
        ) : (
          events.map((e, i) => (
            <p key={`${e.at}-${i}`} className="tabular-nums" style={{ color: "rgba(255,255,255,0.88)" }}>
              {fmtEventTime(e.at)} [{e.type}] {e.detail}
            </p>
          ))
        )}
      </div>
    </div>
  );
}
