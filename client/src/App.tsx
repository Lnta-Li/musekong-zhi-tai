// Muse 控制台 — a turn-based group-chat console in the iOS Messages style.
// The CEO (right side) directs Muse and pulled-in AI tools (left
// side). The app is a faithful ledger: it never speaks for anyone — every
// message was posted by the CEO in the composer or relayed verbatim by the
// GM through the member-post actions.

import {
memo,
useCallback,
useEffect, useLayoutEffect, useMemo, useRef,
useState,
type DragEvent as RDragEvent,
type FormEvent,
type PointerEvent as RPointerEvent,
type RefObject,
type TouchEvent as RTouchEvent,
type ReactNode
} from "react";
import { fetchChangeStamp, fetchConsoleState, noteChangeStamp, shareConsoleState } from "./timeline/consoleState";
import {
DIAG_TOGGLE_EVENT,
isDiagEnabled,
recordDiagMount,
recordDiagPush,
recordDiagRender,
setDiagEnabled,
startDiagLongTaskObserver,
stopDiagLongTaskObserver,
} from "./diagnostics";
import { DiagnosticsPanel } from "./DiagnosticsPanel";
import { scheduleMarkdown } from "./timeline/markdownQueue";
import { createPortal } from "react-dom";
import { marked } from "marked";
import DOMPurify from "dompurify";
import { replaceEqualDeep, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { SafeAreaTopScrim, fileToBase64 } from "@hatch/space-sdk/client";
import { actionFields } from "@hatch/space-sdk/fields" with { type: "macro" };
import {
ArrowDown,
ArrowUp,
AtSign,
Ban,
ChevronDown,
ChevronLeft,
ChevronRight,
CircleCheck,
CircleHelp,
CloudUpload,
Coins,
Copy,
Eye,
FileText,
Globe,
Image as ImageIcon,
ImagePlus,
Info,
KeyRound,
Maximize2,
MessageCircle,
MessagesSquare,
LayoutGrid,
PanelLeft,
Paperclip,
Play,
RefreshCw,
Reply,
RotateCcw,
ScrollText,
TextCursor,
Settings,
Timer,
Trash2,
TrendingUp,
Upload,
UserPlus,
Users,
X,
} from "lucide-react";
import { api, type ApiResponse } from "./api";
import { useMessages } from "./timeline/useMessages";
import { createDraft, DraftFields } from "./timeline/draft";
import { TimelineViewport, snapTimelineToBottom, trackTimelineHeight } from "./timeline/viewport";
import { clipboardFiles } from "./clipboardFiles";
import { prepareMemberImage } from "./memberImage";
import {
  useMedia,
  videoPoster,
  rememberVideoFrame,
  prefetchOriginalImage,
  setOriginalPrefetchEnabled,
  useCachedImageSrc,
} from "./imageCache";
import { canStream, useVideoStream } from "./videoStream";
import { makeChatThumbnail } from "./chatThumbnail";
import { prepareImageForSend } from "./sendImage";
import { APP_VERSION } from "../../server/src/version";
import type { Actions } from "../../server/src/actions";
import logoMuse from "./assets/logo-muse.svg";
import logoGemini from "./assets/logo-gemini.svg";
import logoFal from "./assets/logo-fal.png";
import logoMinimax from "./assets/logo-minimax.png";
import logoChatgpt from "./assets/logo-chatgpt.svg";
import logoDeepseek from "./assets/logo-deepseek.svg";
import logoDoubao from "./assets/logo-doubao.webp";
import logoBilibili from "./assets/logo-bilibili.svg";

const FIELDS = actionFields<typeof Actions>();

type State = ApiResponse<typeof api, "getState">;

// First-paint cache. The live query refreshes this seed on mount.
const STATE_CACHE_KEY = "muse-console-state-v3";
const STATE_CACHE_KEY_V2 = "muse-console-state-v2";
type StateCacheEntry = { savedAt: number; state: State };
let stateCacheMemo: StateCacheEntry | null | undefined;
// 无限续聊 (task 183) is an ordinary archived setting: the server
// holds the saved switch, every getState snapshot reports it, and
// the settings sheet flips it only through its save button —
// reopening the app keeps whatever was saved. Startup carries no
// switch-related request of any kind: the first request of an
// open is getState, exactly as before the switch existed.
// Last good snapshot this session, outside the query lifecycle: the
// host SDK evicts inactive+invalidated queries, so the query object
// can be rebuilt at any remount — this survives that.
let lastKnownState: State | undefined;
function seedState(): State | undefined {
  return lastKnownState ?? readStateCache()?.state;
}
function readStateCache(): StateCacheEntry | null {
  if (stateCacheMemo !== undefined) return stateCacheMemo;
  stateCacheMemo = null;
  try {
    const raw = window.localStorage.getItem(STATE_CACHE_KEY)
      ?? window.localStorage.getItem(STATE_CACHE_KEY_V2);
    if (raw) {
      const parsed = JSON.parse(raw) as StateCacheEntry;
      if (
        parsed &&
        typeof parsed.savedAt === "number" &&
        parsed.state &&
        Array.isArray(parsed.state.members) &&
        Array.isArray(parsed.state.messages) &&
        Array.isArray(parsed.state.tasks)
      ) {
        stateCacheMemo = parsed;
      }
    }
  } catch {
    // storage unavailable — first-fetch path
  }
  return stateCacheMemo;
}
function writeStateCache(state: State) {
  try {
    const taskIds = new Set(state.messages.map((message) => message.taskId));
    const messageIds = new Set(state.messages.map((message) => message.id));
    const entry: StateCacheEntry = {
      savedAt: Date.now(),
      state: {
        ...state,
        tasks: state.tasks
          .filter((task, index) => index < 6 || taskIds.has(task.id))
          .map((task) => ({ ...task, detail: "", dispatchContext: null })),
        members: state.members.map((member) => ({
          ...member,
          profileNote: "",
          credentialNote: "",
          coverUrl: null,
        })),
        commands: [],
        discipline: "",
        // Stage events ARE persisted (CEO report 2026-12-13): the
        // seed used to zero them, so every open rendered the chat
        // WITHOUT its stage bars and the first real snapshot then
        // grew them in a beat later — a visible late appearance
        // (and, before the entrance/scroll-sync rework, a bounce).
        // Seeded bars render settled on the first frame and the
        // background refresh simply confirms them. Only events for
        // messages inside the cached window are kept, so the seed
        // stays small; events for messages the size fallback later
        // truncates away are inert (no row ever looks them up).
        stageEvents: state.stageEvents.filter((event) => messageIds.has(event.messageId)),
        typingSignals: [],
        escalations: [],
      },
    };
    stateCacheMemo = entry;
    lastKnownState = state;
    let serialized = JSON.stringify(entry);
    if (serialized.length > 256_000) {
      // Truncate oldest messages and retry instead of silently
      // giving up — a stale seed beats no seed.
      entry.state = { ...entry.state, messages: entry.state.messages.slice(-20) };
      serialized = JSON.stringify(entry);
      if (serialized.length > 256_000) {
        entry.state = { ...entry.state, messages: entry.state.messages.slice(-5) };
        serialized = JSON.stringify(entry);
      }
      if (serialized.length > 256_000) return;
    }
    window.localStorage.setItem(STATE_CACHE_KEY, serialized);
  } catch {
    // quota / private mode — caching is an optimization only
  }
}

type Member = State["members"][number];
type Quota = Member["quotas"][number];
type Task = State["tasks"][number];
type Message = State["messages"][number];
type Command = State["commands"][number];
type Media = NonNullable<Message["media"]>;

// Display labels for members.platform_kind (how the member's platform
// is reached); the kind itself is per-install data set by the GM.
const PLATFORM_KIND_LABELS: Record<string, string> = {
  "gemini-web": "Gemini 网页端",
  "chatgpt-web": "ChatGPT 网页端",
  "deepseek-web": "DeepSeek 网页端",
  "doubao-web": "豆包网页端",
  "fal-web": "Fal 网页端",
  "minimax-api": "MiniMax API",
  "codex-cli": "Codex CLI 命令行",
  "bilibili-web": "哔哩哔哩（本人账号托管）",
  custom: "自定义接入",
  none: "无平台路线",
};

// Mention identity (task 127 rework, CEO correction): only the real
// mention counts — picker/avatar token with the exact roster name
// (@Bilibili). @哔哩哔哩 / @B站 / @bilibili typed in prose are the CEO
// talking ABOUT the member, not @'ing him, and must neither resolve
// nor highlight as a mention. Server resolveMentions matches.

// Official platform brand logos, keyed by members.avatar_key — FALLBACK
// only (task 131): a team-configured avatar stored in the database
// (member.avatarUrl, set via ops/set-member-image.py + setMemberImage)
// always takes precedence, and new configured images must go through
// that pipeline, never be added here as bundled assets. The CEO has
// no logo — his avatar is his own uploaded photo (member.avatarUrl).
const AVATAR_IMAGES: Record<string, string> = {
  "logo-muse": logoMuse,
  "logo-gemini": logoGemini,
  "logo-fal": logoFal,
  "logo-minimax": logoMinimax,
  "logo-chatgpt": logoChatgpt,
  "logo-deepseek": logoDeepseek,
  "logo-doubao": logoDoubao,
  "logo-bilibili": logoBilibili,
};

/* --------------------- handler numbers (internal only) -------------------- */
// Muse's subprocesses are Muse's own分身. Rows a subprocess carried keep
// Muse's member id plus an internal handler number (assistantNo) —
// the number is linkage bookkeeping only and is NEVER displayed:
// such rows render exactly as Muse himself (his avatar, name,
// department and title), typing signals carried by a subprocess show
// as Muse typing, and the stage bar shows only the stage label.

/* ---------------------------------- utils --------------------------------- */

function fmtTime(iso: string): string {
  const d = new Date(iso);
  return d.toLocaleTimeString("zh-CN", { hour: "2-digit", minute: "2-digit", hour12: false });
}

function sameDay(a: Date, b: Date): boolean {
  return a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();
}

// WeChat-style centered timestamp label for a message: today shows just
// HH:MM; yesterday prefixes 昨天； within the last week (2–6 days ago) it
// shows 星期X; anything older falls back to the full YYYY年M月D日 date.
const WEEKDAY_NAMES = ["日", "一", "二", "三", "四", "五", "六"];

function timeDividerLabel(iso: string): string {
  const d = new Date(iso);
  const now = new Date();
  const time = fmtTime(iso);
  if (sameDay(d, now)) return time;
  const yesterday = new Date(now);
  yesterday.setDate(now.getDate() - 1);
  if (sameDay(d, yesterday)) return `昨天 ${time}`;
  const dayStart = (x: Date) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
  const daysAgo = Math.round((dayStart(now) - dayStart(d)) / 86_400_000);
  if (daysAgo >= 2 && daysAgo <= 6) return `星期${WEEKDAY_NAMES[d.getDay()]} ${time}`;
  return `${d.getFullYear()}年${d.getMonth() + 1}月${d.getDate()}日 ${time}`;
}

function quotaHealth(quota: Quota): { pct: number; color: string } | null {
  if (quota.total == null || quota.used == null || quota.total <= 0) return null;
  const pct = Math.max(0, Math.min(100, ((quota.total - quota.used) / quota.total) * 100));
  const color = pct > 50 ? "var(--green)" : pct > 20 ? "var(--amber)" : "var(--red)";
  return { pct, color };
}

function fmtCount(n: number): string {
  return Math.round(n).toLocaleString("en-US");
}

// The quota card's update stamp, exactly as CEO prescribed it: full
// date plus time, then 已更新 — 「12月10日 08:15 已更新」 and nothing else.
function updatedStamp(iso: string): string {
  const d = new Date(iso);
  const hh = String(d.getHours()).padStart(2, "0");
  const mm = String(d.getMinutes()).padStart(2, "0");
  return `${d.getMonth() + 1}月${d.getDate()}日 ${hh}:${mm} 已更新`;
}

function mediaKindOf(file: File): Media["kind"] {
  if (file.type.startsWith("image/")) return "image";
  if (file.type.startsWith("video/")) return "video";
  if (file.type.startsWith("audio/")) return "audio";
  return "file";
}

/* ------------------------------ clipboard --------------------------------- */
// Clipboard writes must survive the context menu's close (focus moves
// back to the page) and browsers that gate the async Clipboard API, so
// text copies try the API first and fall back to a temporary textarea +
// execCommand, and image copies write a real PNG ClipboardItem — the
// image then pastes as an image both into this composer and into other
// apps. Both helpers report success so the UI can confirm honestly.

async function copyTextRobust(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    // fall through to the legacy path
  }
  try {
    const ta = document.createElement("textarea");
    ta.value = text;
    ta.setAttribute("readonly", "");
    ta.style.position = "fixed";
    ta.style.top = "0";
    ta.style.opacity = "0";
    document.body.appendChild(ta);
    ta.focus({ preventScroll: true });
    ta.select();
    ta.setSelectionRange(0, text.length);
    const ok = document.execCommand("copy");
    ta.remove();
    return ok;
  } catch {
    return false;
  }
}

async function copyImageRobust(url: string): Promise<boolean> {
  try {
    const res = await fetch(url);
    if (!res.ok) return false;
    let blob = await res.blob();
    if (blob.type !== "image/png") {
      // ClipboardItem image data must be PNG in Chromium/WebKit —
      // re-encode anything else (JPEG/WebP) through a canvas.
      const bmp = await createImageBitmap(blob);
      const canvas = document.createElement("canvas");
      canvas.width = bmp.width;
      canvas.height = bmp.height;
      const g = canvas.getContext("2d");
      if (!g) return false;
      g.drawImage(bmp, 0, 0);
      const png = await new Promise<Blob | null>((resolve) =>
        canvas.toBlob(resolve, "image/png"),
      );
      if (!png) return false;
      blob = png;
    }
    await navigator.clipboard.write([new ClipboardItem({ "image/png": blob })]);
    return true;
  } catch {
    return false;
  }
}

/* ------------------------------- sound engine ------------------------------ */
// Soft iMessage-like tones synthesized with WebAudio — no audio assets.
// The context is created/resumed on the first user gesture, per browser
// autoplay rules, so sounds only ever play around real interaction.

let audioCtx: AudioContext | null = null;

function ensureAudio(): AudioContext | null {
  if (typeof window === "undefined") return null;
  try {
    if (!audioCtx) {
      const AC =
        window.AudioContext ??
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AC) return null;
      audioCtx = new AC();
    }
    if (audioCtx.state === "suspended") void audioCtx.resume();
    return audioCtx;
  } catch {
    return null;
  }
}

function tone(
  ctx: AudioContext,
  freqFrom: number,
  freqTo: number,
  startAt: number,
  duration: number,
  peak: number,
) {
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = "sine";
  osc.frequency.setValueAtTime(freqFrom, startAt);
  osc.frequency.exponentialRampToValueAtTime(Math.max(freqTo, 1), startAt + duration);
  gain.gain.setValueAtTime(0.0001, startAt);
  gain.gain.exponentialRampToValueAtTime(peak, startAt + 0.018);
  gain.gain.exponentialRampToValueAtTime(0.0001, startAt + duration);
  osc.connect(gain).connect(ctx.destination);
  osc.start(startAt);
  osc.stop(startAt + duration + 0.05);
}

/** Gentle rising "swoosh-pop" when the CEO sends a message. */
function playSendSound() {
  const ctx = ensureAudio();
  if (!ctx) return;
  const t = ctx.currentTime;
  tone(ctx, 520, 940, t, 0.16, 0.055);
  tone(ctx, 1180, 1320, t + 0.05, 0.1, 0.028);
}

// Task 166: a new row first slides the stream up to make room, then
// the bubble pops in this many ms later; the receive chime is
// scheduled for the pop, so sound and appearance land together.
const MESSAGE_POP_DELAY_MS = 140;

function prefersReducedMotion(): boolean {
  return (
    typeof window !== "undefined" &&
    typeof window.matchMedia === "function" &&
    window.matchMedia("(prefers-reduced-motion: reduce)").matches
  );
}

/** Warm two-note chime when a new message from someone else arrives. */
function playReceiveSound() {
  const ctx = ensureAudio();
  if (!ctx) return;
  const t = ctx.currentTime;
  tone(ctx, 880, 880, t, 0.22, 0.045);
  tone(ctx, 1174.7, 1174.7, t + 0.11, 0.3, 0.04);
}

/** Short soft "tok" when a task card is tapped to open its details. */
function playTaskCardClickSound() {
  const ctx = ensureAudio();
  if (!ctx) return;
  const t = ctx.currentTime;
  tone(ctx, 1500, 1080, t, 0.08, 0.05);
}

/* ------------------------------ long press ------------------------------- */
// Mobile counterpart of the desktop right-click: pressing a message
// bubble or a member avatar for ~500ms opens its context menu,
// anchored at the press point. The press is cancelled the moment
// the finger moves more than a few pixels (a scroll, a text-selection
// drag, or the drawer's horizontal swipe all move first), and the
// browser's own scroll takeover fires pointercancel, which cancels it
// too — so a normal scroll or swipe can never trip the menu. Desktop
// mice are excluded (right-click already covers them) except at phone
// widths, where a held mouse press is how the gesture is simulated.
const LONG_PRESS_MS = 500;
const LONG_PRESS_TOLERANCE = 10;

/* ----------------- bubble menu shrink animation (task 142) -----------------
   CEO order 2026-12-12, iOS-Photos style: the ONE bubble being
   right-clicked / long-pressed (never its row or run) shrinks a
   little with a non-linear ease, rebounds slightly, and stays
   shrunk while its menu is open; closing the menu restores it with
   the same kind of animation. A finger long press plays the shrink
   DURING the hold, over exactly LONG_PRESS_MS (the long-press
   judgement time — 500ms), so the bubble reaches its deepest point
   just as the menu opens and then rebounds into its settled size;
   releasing / scrolling away before the judgement springs it back.
   A desktop right-click has no hold, so it plays the whole
   shrink-and-rebound at once. Everything is imperative WAAPI on
   that single element — transform only, no layout, no React state,
   no re-render of the timeline (the app's freeze history demands
   it) — and the settled size is held by the animation's fill until
   the menu closes. */
// CEO tweak 2026-12-12 (task 142 follow-up): the bubble's minimum
// size goes a little SMALLER — a larger shrink amplitude than the
// first cut — rebound exactly ONCE when the menu appears, and a
// more natural speed curve. The first cut shrank to 0.953 /
// settled 0.965 and stacked an overshoot easing on top of a
// separate rebound keyframe, which read as two bounces. Now the
// deepest point is 0.942 and it settles at 0.955 via a single
// ease-out segment straight to the settled size — no intermediate
// rebound keyframe, no overshoot easing on the open path — so
// there is one smooth shrink and one gentle return, nothing more.
const BUBBLE_MENU_OVERSHOOT_SCALE = 0.942;
const BUBBLE_MENU_SETTLED_SCALE = 0.955;
const BUBBLE_MENU_OPEN_MS = 420;
const BUBBLE_MENU_SETTLE_MS = 260;
const BUBBLE_MENU_RESTORE_MS = 300;

type BubbleMenuPhase = "pressing" | "menu" | "restoring";
let activeBubbleMenu: {
  el: HTMLElement;
  phase: BubbleMenuPhase;
  anim: Animation | null;
} | null = null;

function bubbleMenuReducedMotion() {
  return (
    typeof window !== "undefined" &&
    window.matchMedia("(prefers-reduced-motion: reduce)").matches
  );
}

/** The scale the element is showing right now (mid-animation too). */
function bubbleCurrentScale(el: HTMLElement): number {
  try {
    const t = window.getComputedStyle(el).transform;
    if (!t || t === "none") return 1;
    const m = t.match(/matrix\(([^)]+)\)/);
    if (m) {
      const a = Number.parseFloat((m[1] ?? "").split(",")[0] ?? "");
      if (Number.isFinite(a) && a > 0) return a;
    }
  } catch {
    /* computed style is best-effort */
  }
  return 1;
}

function runBubbleMenuAnim(
  el: HTMLElement,
  phase: BubbleMenuPhase,
  keyframes: Keyframe[],
  duration: number,
): Animation | null {
  if (bubbleMenuReducedMotion() || typeof el.animate !== "function") {
    if (activeBubbleMenu?.el === el) activeBubbleMenu = null;
    return null;
  }
  // A different bubble taking over (or this one changing phase)
  // retires the previous record; its animation is cancelled only
  // AFTER the new one starts, so there is never a frame at scale 1
  // in between.
  const prev = activeBubbleMenu;
  el.style.transformOrigin = "center";
  el.style.willChange = "transform";
  const anim = el.animate(keyframes, {
    duration,
    fill: "forwards",
  });
  activeBubbleMenu = { el, phase, anim };
  if (prev && prev.el !== el && prev.phase !== "restoring") {
    // A bubble still springing back keeps its own animation and
    // lands by itself; anything else is retired at once.
    prev.anim?.cancel();
    prev.el.style.willChange = "";
  } else if (prev && prev.el === el && prev.anim && prev.anim !== anim) {
    prev.anim.cancel();
  }
  return anim;
}

/** Finger down: shrink over exactly the long-press judgement time. */
function beginBubbleMenuPress(el: HTMLElement) {
  runBubbleMenuAnim(
    el,
    "pressing",
    [
      {
        transform: `scale(${bubbleCurrentScale(el)})`,
        // Slow start (a scroll cancels within the first pixels,
        // before the shrink is visible), then a smooth, natural
        // ease into the deepest point as the menu opens.
        easing: "cubic-bezier(0.45, 0, 0.25, 1)",
      },
      { transform: `scale(${BUBBLE_MENU_OVERSHOOT_SCALE})` },
    ],
    LONG_PRESS_MS,
  );
}

/**
 * Long press fired, menu opening: ONE gentle rebound from the
 * deepest point straight into the settled size. A single segment
 * with a plain ease-out (no overshoot in the curve, no extra
 * keyframe) is what keeps it to a single bounce.
 */
function settleBubbleMenuPress(el: HTMLElement) {
  runBubbleMenuAnim(
    el,
    "menu",
    [
      {
        transform: `scale(${BUBBLE_MENU_OVERSHOOT_SCALE})`,
        easing: "cubic-bezier(0.22, 0.9, 0.32, 1)",
      },
      { transform: `scale(${BUBBLE_MENU_SETTLED_SCALE})` },
    ],
    BUBBLE_MENU_SETTLE_MS,
  );
}

/**
 * Desktop right-click: shrink, then the same single rebound into
 * the settled size, played at once. The shrink eases in and out
 * naturally; the return is one ease-out segment.
 */
function playBubbleMenuOpen(el: HTMLElement) {
  runBubbleMenuAnim(
    el,
    "menu",
    [
      {
        transform: `scale(${bubbleCurrentScale(el)})`,
        easing: "cubic-bezier(0.32, 0, 0.2, 1)",
      },
      {
        transform: `scale(${BUBBLE_MENU_OVERSHOOT_SCALE})`,
        offset: 0.55,
        easing: "cubic-bezier(0.22, 0.9, 0.32, 1)",
      },
      { transform: `scale(${BUBBLE_MENU_SETTLED_SCALE})` },
    ],
    BUBBLE_MENU_OPEN_MS,
  );
}

/**
 * Return the bubble to full size with the same character: one
 * smooth ease-out whose curve carries only a whisper of overshoot
 * past 1 before landing — a single soft rebound, matching the
 * open path. Used both when a press is released early and when
 * the menu closes.
 */
function restoreBubbleMenuEl(el: HTMLElement) {
  const from = bubbleCurrentScale(el);
  if (from >= 0.9995) {
    if (activeBubbleMenu?.el === el) {
      activeBubbleMenu.anim?.cancel();
      activeBubbleMenu = null;
    }
    el.style.willChange = "";
    return;
  }
  const anim = runBubbleMenuAnim(
    el,
    "restoring",
    [
      {
        transform: `scale(${from})`,
        easing: "cubic-bezier(0.3, 1.08, 0.4, 1)",
      },
      { transform: "scale(1)" },
    ],
    BUBBLE_MENU_RESTORE_MS,
  );
  if (!anim) return;
  const done = () => {
    if (activeBubbleMenu?.anim === anim) activeBubbleMenu = null;
    anim.cancel();
    el.style.willChange = "";
  };
  anim.onfinish = done;
  anim.oncancel = () => {
    if (activeBubbleMenu?.anim === anim) activeBubbleMenu = null;
  };
}

/** Menu closed (any path): restore the bubble it was opened from. */
function restoreActiveMenuBubble() {
  if (activeBubbleMenu?.phase === "menu") {
    restoreBubbleMenuEl(activeBubbleMenu.el);
  }
}

function useLongPress(
  onLongPress: (
    clientX: number,
    clientY: number,
    el: HTMLElement | null,
  ) => void,
  pressFx?: {
    onPressStart?: (el: HTMLElement) => void;
    onPressCancel?: (el: HTMLElement) => void;
  },
) {
  const timerRef = useRef<number | null>(null);
  const startRef = useRef<{ x: number; y: number } | null>(null);
  const pressElRef = useRef<HTMLElement | null>(null);
  const firedAtRef = useRef(0);
  const callbackRef = useRef(onLongPress);
  callbackRef.current = onLongPress;
  const pressFxRef = useRef(pressFx);
  pressFxRef.current = pressFx;

  // Cancelling only reports a press-cancel while the judgement is
  // still pending: once the long press has fired, the finger lift
  // that follows must not spring the bubble back under its menu.
  const cancel = useCallback(() => {
    if (timerRef.current != null) {
      window.clearTimeout(timerRef.current);
      timerRef.current = null;
      const el = pressElRef.current;
      if (el) pressFxRef.current?.onPressCancel?.(el);
    }
    startRef.current = null;
    pressElRef.current = null;
  }, []);

  useEffect(() => cancel, [cancel]);

  const start = useCallback(
    (
      x: number,
      y: number,
      pointerType: string,
      el: HTMLElement | null,
      button = 0,
    ) => {
      // A right-click is the desktop menu gesture, never the start
      // of a long press (at phone widths it would otherwise fire
      // the menu a second time, 500ms later).
      if (pointerType === "mouse" && button !== 0) return;
      if (
        pointerType === "mouse" &&
        typeof window !== "undefined" &&
        window.innerWidth >= 1024
      ) {
        return;
      }
      if (timerRef.current != null) return;
      startRef.current = { x, y };
      pressElRef.current = el;
      if (el) pressFxRef.current?.onPressStart?.(el);
      timerRef.current = window.setTimeout(() => {
        timerRef.current = null;
        const s = startRef.current;
        startRef.current = null;
        const pressEl = pressElRef.current;
        pressElRef.current = null;
        if (!s) return;
        firedAtRef.current = Date.now();
        try {
          window.getSelection()?.removeAllRanges();
        } catch {
          /* selection cleanup is best-effort */
        }
        try {
          navigator.vibrate?.(10);
        } catch {
          /* haptics are best-effort */
        }
        callbackRef.current(s.x, s.y, pressEl);
      }, LONG_PRESS_MS);
    },
    [],
  );

  const move = useCallback(
    (x: number, y: number) => {
      const s = startRef.current;
      if (!s || timerRef.current == null) return;
      if (Math.hypot(x - s.x, y - s.y) > LONG_PRESS_TOLERANCE) cancel();
    },
    [cancel],
  );

  // True (once) when a click arrives right after a long press fired —
  // the element's own click handler uses it to swallow that click, so
  // opening the menu doesn't also trigger the tap action underneath.
  const consumeLongPressClick = useCallback(() => {
    if (firedAtRef.current !== 0 && Date.now() - firedAtRef.current < 500) {
      firedAtRef.current = 0;
      return true;
    }
    return false;
  }, []);

  const handlers = {
    onPointerDown: (e: React.PointerEvent) => {
      start(
        e.clientX,
        e.clientY,
        e.pointerType,
        e.currentTarget as HTMLElement,
        e.button,
      );
    },
    onPointerMove: (e: React.PointerEvent) => {
      move(e.clientX, e.clientY);
    },
    onPointerUp: () => cancel(),
    onPointerCancel: () => cancel(),
    onPointerLeave: () => cancel(),
    onTouchStart: (e: RTouchEvent) => {
      const t = e.touches[0];
      if (t) start(t.clientX, t.clientY, "touch", e.currentTarget as HTMLElement);
    },
    onTouchMove: (e: RTouchEvent) => {
      const t = e.touches[0];
      if (t) move(t.clientX, t.clientY);
    },
    onTouchEnd: () => cancel(),
    onTouchCancel: () => cancel(),
    // Capture-phase click guard for DESCENDANT click targets (a media
    // card or quote strip inside a bubble): when the long press just
    // fired, stop the click before it reaches them.
    onClickCapture: (e: React.MouseEvent) => {
      if (
        firedAtRef.current !== 0 &&
        Date.now() - firedAtRef.current < 500
      ) {
        e.preventDefault();
        e.stopPropagation();
        firedAtRef.current = 0;
      }
    },
  };

  return { handlers, consumeLongPressClick };
}

function saveFile(blob: Blob, name: string) {
  const anchor = document.createElement("a");
  anchor.href = URL.createObjectURL(blob);
  anchor.download = name || "file";
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  window.setTimeout(() => URL.revokeObjectURL(anchor.href), 4000);
}

/* --------------------------------- avatar --------------------------------- */

function Avatar({
  member,
  size = 36,
}: {
  member: Member;
  size?: number;
}) {
  // Task 153 (CEO 2026-12-12): no blue border on sidebar avatars —
  // each member's avatar image carries its own colored background,
  // so the circle reads without a ring.
  // The CEO's own uploaded photo (byte-cached under its stable
  // blob key; placeholder disc color shows until it resolves).
  const cachedAvatar = useCachedImageSrc(member.avatarBlobKey, member.avatarUrl);
  if (member.avatarUrl) {
    return (
      <img
        // Task 159: marks the disc itself, so opening the profile
        // card can capture the avatar circle (not the whole sidebar
        // cell / row rectangle) as the expand origin.
        data-member-avatar=""
        src={cachedAvatar ?? undefined}
        alt={member.name}
        draggable={false}
        className="long-press-target shrink-0 select-none rounded-full object-cover"
        style={{
          width: size,
          height: size,
          background: "var(--surface-2)",
          boxSizing: "border-box",
        }}
      />
    );
  }
  // A member's platform official logo, letterboxed on a white disc so
  // transparent marks and full-bleed icons both read cleanly in either
  // color scheme.
  const src = member.avatarKey ? AVATAR_IMAGES[member.avatarKey] : undefined;
  if (src) {
    return (
      <span
        data-member-avatar=""
        className="long-press-target flex shrink-0 select-none items-center justify-center overflow-hidden rounded-full"
        style={{
          width: size,
          height: size,
          background: "#ffffff",
          border: "1px solid var(--border)",
          boxSizing: "border-box",
        }}
      >
        <img
          src={src}
          alt={member.name}
          draggable={false}
          className="object-contain"
          style={{ width: size * 0.72, height: size * 0.72 }}
        />
      </span>
    );
  }
  // Placeholder for members whose official logo has not been attached yet —
  // joining is never blocked on the avatar.
  return (
    <div
      aria-hidden
      data-member-avatar=""
      className="long-press-target flex shrink-0 select-none items-center justify-center rounded-full font-semibold text-white"
      style={{
        width: size,
        height: size,
        background: `linear-gradient(180deg, ${member.color}, ${member.color}cc)`,
        fontSize: size * 0.42,
        boxSizing: "border-box",
      }}
    >
      {member.initials}
    </div>
  );
}

// Task 159 (CEO, 2026-12-13): the avatar face that rides inside the
// profile panel while it morphs out of / back into the sidebar avatar
// disc. It fills the whole panel box as an SVG stretched with
// preserveAspectRatio="none": the panel's expand transform scales
// non-uniformly (disc size / panel size per axis), which exactly
// cancels the stretch, so at the disc end the face is pixel-identical
// to the avatar in the sidebar — same crop, same logo letterbox, same
// initials — and it crossfades with the card content as the shape
// grows from circle to popup (and back), instead of a plain white
// rectangle shrinking into the avatar area. Rendered only during the
// expand/shrink (Sheet's expandMorph overlay, opacity 0 at rest).
function AvatarMorphFace({ member }: { member: Member }) {
  const cachedAvatar = useCachedImageSrc(member.avatarBlobKey, member.avatarUrl);
  const logoSrc = member.avatarKey ? AVATAR_IMAGES[member.avatarKey] : undefined;
  return (
    <svg
      viewBox="0 0 100 100"
      preserveAspectRatio="none"
      className="absolute inset-0 h-full w-full select-none"
      aria-hidden
    >
      {member.avatarUrl ? (
        <>
          <rect width="100" height="100" fill="var(--surface-2)" />
          {cachedAvatar && (
            <image
              href={cachedAvatar}
              width="100"
              height="100"
              preserveAspectRatio="xMidYMid slice"
            />
          )}
        </>
      ) : logoSrc ? (
        <>
          <rect width="100" height="100" fill="#ffffff" />
          <image
            href={logoSrc}
            x="14"
            y="14"
            width="72"
            height="72"
            preserveAspectRatio="xMidYMid meet"
          />
        </>
      ) : (
        <>
          <defs>
            <linearGradient id="avatar-morph-gradient" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor={member.color} />
              <stop offset="100%" stopColor={`${member.color}cc`} />
            </linearGradient>
          </defs>
          <rect width="100" height="100" fill="url(#avatar-morph-gradient)" />
          <text
            x="50"
            y="50"
            textAnchor="middle"
            dominantBaseline="central"
            fill="#ffffff"
            fontSize="42"
            fontWeight="600"
          >
            {member.initials}
          </text>
        </>
      )}
    </svg>
  );
}

// Task 159 follow-up (CEO, 2026-12-13): the grid's last cell
// (拉入新成员) gets the same treatment as a member avatar — its
// sheet pops out of the dashed disc itself and shrinks back into
// it, instead of growing/shrinking as the whole cell rectangle
// (name capsule included) in plain white. This is that disc's
// face, riding inside the add-member panel exactly like
// AvatarMorphFace rides inside the profile panel: an SVG stretched
// with preserveAspectRatio="none" so the panel's non-uniform
// expand scale cancels the stretch and the disc end matches the
// sidebar disc — window background, dashed accent ring, UserPlus
// glyph at the grid cell's 20px-in-54px proportion (the list
// layout's 44px disc is near enough) — crossfading with the sheet
// content on the way out and back. Glyph paths are lucide's
// user-plus, the same icon the disc renders.
function AddMemberMorphFace() {
  return (
    <svg
      viewBox="0 0 100 100"
      preserveAspectRatio="none"
      className="absolute inset-0 h-full w-full select-none"
      aria-hidden
    >
      <rect width="100" height="100" fill="var(--window-bg)" />
      <circle
        cx="50"
        cy="50"
        r="48.6"
        fill="none"
        stroke="color-mix(in srgb, var(--accent) 55%, transparent)"
        strokeWidth="2.8"
        strokeDasharray="7.5 5.5"
      />
      <svg x="31.5" y="31.5" width="37" height="37" viewBox="0 0 24 24">
        <g
          fill="none"
          stroke="var(--accent)"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          <path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" />
          <circle cx="9" cy="7" r="4" />
          <line x1="19" x2="19" y1="8" y2="14" />
          <line x1="22" x2="16" y1="11" y2="11" />
        </g>
      </svg>
    </svg>
  );
}

function ChatAvatar({
  member,
  onOpen,
  onMenu,
}: {
  member: Member;
  onOpen: (member: Member, origin?: ExpandOrigin | null) => void;
  onMenu: (e: { clientX: number; clientY: number }, member: Member) => void;
}) {
  const pressStart = useRef<{ x: number; y: number } | null>(null);
  const suppressClick = useRef(false);
  const { handlers } = useLongPress((x, y) => {
    suppressClick.current = true;
    onMenu({ clientX: x, clientY: y }, member);
  });

  return (
    <button
      type="button"
      aria-label={`查看${member.name}的资料`}
      className="long-press-target block h-9 w-9 cursor-pointer rounded-full"
      {...handlers}
      onPointerDown={(e) => {
        pressStart.current = { x: e.clientX, y: e.clientY };
        suppressClick.current = false;
        handlers.onPointerDown(e);
      }}
      onPointerMove={(e) => {
        const start = pressStart.current;
        if (start && Math.hypot(e.clientX - start.x, e.clientY - start.y) > LONG_PRESS_TOLERANCE) {
          suppressClick.current = true;
        }
        handlers.onPointerMove(e);
      }}
      onClickCapture={undefined}
      onClick={(e) => {
        e.stopPropagation();
        if (e.detail > 0 && suppressClick.current) return;
        onOpen(member, captureAvatarExpandOrigin(e.currentTarget));
      }}
      onContextMenu={(e) => {
        suppressClick.current = true;
        onMenu(e, member);
      }}
    >
      <Avatar member={member} />
    </button>
  );
}

function StatusDot({ status, size = 8 }: { status: Member["status"]; size?: number }) {
  const color =
    status === "working" ? "var(--amber)" : status === "idle" ? "var(--green)" : "var(--dim)";
  return (
    <span
      className={`inline-block rounded-full ${status === "working" ? "animate-pulse" : ""}`}
      style={{ background: color, width: size, height: size }}
    />
  );
}

function statusText(member: Member): string {
  if (member.status === "offline") return "未接入";
  if (member.status === "working") {
    return member.activeTask ? `工作中：${member.activeTask.title}` : "工作中";
  }
  return member.role === "ceo" ? "决策与验收" : "空闲待命";
}

/* -------------------------------- quota bar ------------------------------- */

function QuotaBar({ quota, compact = false }: { quota: Quota; compact?: boolean }) {
  // One figure per entry, nothing repeated (CEO's simplification
  // pass): percentage windows get a slim bar plus a single 「剩余 X%」 —
  // no "/ 100%", no second percentage; money balances get one large
  // amount and no bar at all, so the two kinds read differently at a
  // glance; count quotas get a single 「剩 N 单位」; entries without
  // numbers (free chat, not yet recorded) show just their label. One
  // small line underneath carries only the short reset fact and the
  // update stamp — 「13:15 重置 · 12月10日 08:15 已更新」 — no
  // verification prose.
  const remaining =
    quota.total != null && quota.used != null ? quota.total - quota.used : null;
  const health = quotaHealth(quota);
  const isPercent = quota.unit === "%" && quota.total === 100 && remaining != null;
  const isMoney = (quota.unit === "元" || quota.unit === "$") && remaining != null;
  const moneyText = isMoney
    ? `${quota.unit === "元" ? "¥" : "$"}${remaining.toFixed(2)}`
    : null;
  const stamp = quota.updatedAt ? updatedStamp(quota.updatedAt) : null;
  const noteLine = [quota.resetNote, stamp].filter(Boolean).join(" · ");
  return (
    <div>
      <div className="flex items-baseline justify-between gap-2">
        <span className="text-xs font-medium" style={{ color: "var(--dim-2)" }}>
          {quota.label}
        </span>
        {isPercent ? (
          <span className="text-xs tabular-nums" style={{ color: "var(--dim)" }}>
            剩余 {Math.round(remaining)}%
          </span>
        ) : isMoney ? (
          <span
            className="text-xl font-semibold tabular-nums"
            style={{ color: "var(--text)" }}
          >
            {moneyText}
          </span>
        ) : remaining != null ? (
          <span className="text-xs tabular-nums" style={{ color: "var(--dim)" }}>
            剩 {fmtCount(remaining)}
            {quota.unit}
          </span>
        ) : null}
      </div>
      {isPercent && health && (
        <div
          className="mt-1 overflow-hidden rounded-full"
          style={{
            height: compact ? 4 : 5,
            // The track must stay visible even at 0% (Fal's exhausted
            // activity quota): a translucent text tint reads on both the
            // white sheet and the gray quota card, in light and dark.
            background: "color-mix(in srgb, var(--text) 12%, transparent)",
          }}
        >
          <div
            className="h-full rounded-full transition-all duration-500"
            style={{ width: `${health.pct}%`, background: health.color }}
          />
        </div>
      )}
      {!compact && noteLine && (
        <p className="mt-0.5 text-[11px]" style={{ color: "var(--dim)" }}>
          {noteLine}
        </p>
      )}
    </div>
  );
}

/* --------------------------- markdown rendering ---------------------------- */
// Message bodies render as Markdown: members like Codex and DeepSeek
// answer in Markdown, and shown raw it reads as source code. Pipeline:
// escape raw HTML in the source (anything typed as markup shows as
// literal text, exactly as the old plain-text renderer showed it) →
// marked with GFM (tables, strikethrough, bare-URL autolinks) and
// breaks:true, so the single newlines plain messages have always shown
// keep breaking lines → DOMPurify sanitize as a second wall (no raw
// HTML can ever reach the DOM) → @mention highlighting applied to the
// rendered text nodes, so mentions light up inside paragraphs, headings
// and list items just like they did before. Element styling lives in
// theme.css under .md-body; code blocks scroll inside the bubble and
// never stretch the layout.

function escapeRawHtml(source: string): string {
  // Only "<" needs escaping: it is the one character that can open a tag
  // or an angle-bracket autolink. ">" stays untouched so blockquotes
  // ("> …") keep parsing.
  return source.replace(/</g, "&lt;");
}

/** Wraps @成员名 (and @所有人） mentions in the rendered HTML with a
 *  .md-mention span, walking text nodes so markup structure is kept. */
function highlightMentions(root: DocumentFragment, names: string[]): void {
  if (names.length === 0) return;
  const escaped = names.map((n) => n.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"));
  const re = new RegExp(`@(${escaped.join("|")})`, "g");
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  const textNodes: Text[] = [];
  let node: Node | null;
  while ((node = walker.nextNode()) != null) textNodes.push(node as Text);
  for (const textNode of textNodes) {
    const text = textNode.data;
    re.lastIndex = 0;
    const matches = [...text.matchAll(re)];
    if (matches.length === 0) continue;
    const frag = document.createDocumentFragment();
    let last = 0;
    for (const match of matches) {
      const at = match.index ?? 0;
      const full = match[0] ?? "";
      if (at > last) frag.appendChild(document.createTextNode(text.slice(last, at)));
      const span = document.createElement("span");
      span.className = "md-mention";
      span.textContent = full;
      frag.appendChild(span);
      last = at + full.length;
    }
    if (last < text.length) frag.appendChild(document.createTextNode(text.slice(last)));
    textNode.parentNode?.replaceChild(frag, textNode);
  }
}

// CJK strong-span repair (CEO report, 2026-12-15): members write
// Chinese markdown like `- **0:00–0:20 3秒钩子：**一屏四路…` — a
// strong span whose last character is CJK punctuation (：，。 …)
// with running text immediately after the closing `**`. Marked
// follows the CommonMark delimiter-flanking rules, under which
// that closing run cannot close (preceded by punctuation, followed
// by a letter), so the span renders as literal `**` — verified
// against marked 18 with the real DeepSeek message from the group:
// 18 literal `**` in the output, every list item affected, while
// the same span followed by a space parsed fine. The repair moves
// exactly that one trailing punctuation character OUTSIDE the
// closing `**` before parsing: the rendered text is byte-identical
// in content and order (the punctuation just renders un-bolded),
// and the span parses. Guards keep it conservative: code fences
// and inline code spans are never touched; a segment whose `**`
// count is odd has ambiguous pairing and is left alone; spans the
// parser already handles (closing followed by space/punctuation/
// end) never match the lookahead, so their output is unchanged.
const STRONG_TRAILING_PUNCT_RE =
  /\*\*([^*]+?)([：:；;，。、！？·…）】」』〉”’])\*\*(?=[^\s\p{P}\p{S}*])/gu;
function relaxCjkStrong(source: string): string {
  const parts = source.split(/(```[\s\S]*?(?:```|$)|`[^`\n]*`)/g);
  return parts
    .map((part, i) => {
      if (i % 2 === 1) return part; // code fence / code span segment
      if ((part.match(/\*\*/g) ?? []).length % 2 !== 0) return part;
      return part.replace(STRONG_TRAILING_PUNCT_RE, "**$1**$2");
    })
    .join("");
}

function buildMarkdownHtml(body: string, names: string[]): string {
  const parsed = marked.parse(escapeRawHtml(relaxCjkStrong(body)), { gfm: true, breaks: true });
  const rawHtml = typeof parsed === "string" ? parsed : "";
  const clean = DOMPurify.sanitize(rawHtml);
  const tpl = document.createElement("template");
  tpl.innerHTML = clean;
  // Links open out of the chat (the shell owns the browser), never
  // navigate the artifact itself away.
  tpl.content.querySelectorAll("a").forEach((a) => {
    a.setAttribute("target", "_blank");
    a.setAttribute("rel", "noopener noreferrer");
  });
  highlightMentions(tpl.content, names);
  return tpl.innerHTML;
}

const MarkdownBody = memo(function MarkdownBody({
  body,
  names,
  onAccentBg,
  deferInitial,
  waitForViewport,
}: {
  body: string;
  names: string[];
  onAccentBg: boolean;
  deferInitial: boolean;
  waitForViewport: boolean;
}): ReactNode {
  const [rendered, setRendered] = useState(() => deferInitial || waitForViewport ? null : ({
    body, names, markup: { __html: buildMarkdownHtml(body, names) },
  }));
  const previewRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (rendered?.body === body && rendered.names === names) return;
    const queue = () => scheduleMarkdown(() => {
      setRendered({ body, names, markup: { __html: buildMarkdownHtml(body, names) } });
    });
    const preview = previewRef.current;
    if (rendered || !waitForViewport || !preview || typeof IntersectionObserver === "undefined") return queue();

    let cancel: (() => void) | undefined;
    const observer = new IntersectionObserver((entries) => {
      if (!entries.some(entry => entry.isIntersecting)) return;
      observer.disconnect();
      cancel = queue();
    }, { root: preview.closest(".chat-scrollbar"), rootMargin: "600px 0px" });
    observer.observe(preview);
    return () => {
      observer.disconnect();
      cancel?.();
    };
  }, [body, names, rendered, waitForViewport]);
  if (!rendered) {
    // Pre-render placeholder: plain text, cut at 160 chars with NO
    // appended ellipsis (CEO, 2026-12-15: no "…" anywhere in a
    // bubble — truncation is shown by the gradient fade, never by
    // an ellipsis character).
    return <div ref={previewRef} aria-busy="true" className="whitespace-pre-wrap break-words">
      {body.length > 160 ? body.slice(0, 160) : body}
    </div>;
  }
  return (
    <div
      className={`md-body${onAccentBg ? " md-on-accent" : ""}`}
      dangerouslySetInnerHTML={rendered.markup}
    />
  );
});

// 自动折叠长文本 (CEO, 2026-12-15): with the setting on, a text
// bubble shows at most 8 lines. Overflow is MEASURED, not guessed
// from character counts: the body first renders unclamped, and a
// layout effect collects the rendered line boxes (Range rects over
// the text nodes); once a 9th line exists, the wrapper clips at
// the 8th line's exact bottom edge (max-height + overflow hidden)
// and the expand affordance appears at the bubble's lower-right
// corner. Tapping it — or tapping anywhere on the bubble (the row
// owns that click; see MessageRow) — opens the full text in the
// preview-style popup (App root). The verdict is sticky per body —
// markdown that finishes rendering late (deferred parse) is
// re-measured until it overflows, and a clamped bubble never
// un-clamps at the same width, so the stream does not oscillate
// (a width change clears the verdict and re-measures, so
// rotation / window resizes re-clip on the new line grid). A
// measurement is only ever taken on the settled grid: while the
// entrance pop's transform or the markdown placeholder is in
// play, clipMeasureBlocked defers it (see there) — a verdict
// taken mid-entrance froze a ×0.94-scaled clip onto every new
// long message (CEO report 2026-12-15, fixed same day). With
// the setting off the body renders exactly as before.
//
// Why not -webkit-line-clamp (CEO fix, 2026-12-15): the engine's
// line-clamp APPENDS its own "…" ellipsis at the truncation point.
// Where the 8th line ends at a paragraph boundary that ellipsis
// lands mid-line, fully visible — the CEO saw "…" trailing text
// that simply stopped. There is no CSS switch to hide that
// ellipsis, so the clamp is a measured max-height instead: no
// ellipsis is ever generated, and the last line's end is covered
// purely by the gradient mask below.
//
// Expand affordance design (CEO rework, 2026-12-15): the old round
// accent-blue chip sat ON the text and blocked its corner. Now the
// last line fades out under a horizontal gradient mask in the
// bubble's own background colour, and a capsule button rides at
// the mask's right end. The capsule keeps the TEXT's colour (never
// the accent blue) and carries the same Maximize2 expand icon, on a
// much fainter shadow. Geometry: the capsule is 24px tall with a
// 12px (half-height) radius, and sits 8px from the bubble's bottom
// edge and 8px from its right edge — this wrapper lives inside the
// bubble's 8px bottom / 14px right padding, hence bottom: 0 /
// right: -6 here. 12px is exactly the bubble's 20px bottom-right
// corner radius minus the 8px inset, so the capsule's corner arc
// is concentric with the bubble's corner (a shared-centre quarter
// circle). The gradient band is one measured line tall, bottom-
// aligned with the last line, and — CEO fix, 2026-12-15 — runs the
// full width UNDER the capsule to the capsule's own right edge
// (right: -6, fully opaque from 64% on): the fade completes right
// at the capsule's left edge and the text disappears INTO the
// button. The earlier band stopped at the capsule's left edge, so
// whenever a line box ran taller than the 24px capsule, glyph
// parts in the unmasked strip under the button stayed visible —
// text "hidden" at the button's bottom edge.
const BUBBLE_MAX_LINES = 8;
const EXPAND_PILL_WIDTH = 44;
const EXPAND_PILL_HEIGHT = 24;
// A clip measurement is only valid on the SETTLED line grid, and
// two transient states make every Range rect lie (fix, CEO report
// 2026-12-15: every genuinely NEW long message — the CEO's own
// sends and members' arrivals alike — showed the fade band and
// capsule misplaced with the bottom line peeking out, until a
// resize or a re-entry re-measured it clean):
//  - the new-message entrance pop scales .message-enter-inner
//    (0.94 → 1.015 overshoot → 1), and Range rects are VISUAL
//    rects: measured mid-entrance, each line bottom comes back
//    multiplied by the running scale — a live arrival measured
//    173.4px for a true 184.5px clip (exactly ×0.94, the pop's
//    first keyframe), and the sticky verdict then froze that
//    error in place. Pure translation would be harmless (it
//    cancels in the relative measurement); scale / skew /
//    rotation on any ancestor up to the scroll container is not.
//  - the deferred-markdown placeholder (aria-busy) is plain text
//    cut at 160 chars — its line grid (no paragraph margins, raw
//    markdown syntax) is not the rendered body's.
// While either state holds, the measurement waits it out on the
// retry loop in BubbleText instead of taking a verdict it can
// never revise at the same width.
function clipMeasureBlocked(el: HTMLElement): boolean {
  if (el.querySelector('[aria-busy="true"]')) return true;
  let node: HTMLElement | null = el.parentElement;
  while (node && !node.classList.contains("chat-scrollbar")) {
    const transform = getComputedStyle(node).transform;
    if (transform && transform !== "none") {
      const parts = /matrix(?:3d)?\(([^)]+)\)/.exec(transform)?.[1]
        ?.split(",")
        .map(Number);
      if (parts && parts.length >= 6) {
        // matrix3d is column-major 4×4: scale/skew live at the
        // same conceptual slots (m11, m12, m21, m22).
        const is3d = transform.startsWith("matrix3d");
        const a = parts[0] ?? 1;
        const b = parts[1] ?? 0;
        const c = (is3d ? parts[4] : parts[2]) ?? 0;
        const d = (is3d ? parts[5] : parts[3]) ?? 1;
        if (
          Math.abs(a - 1) > 0.002 ||
          Math.abs(d - 1) > 0.002 ||
          Math.abs(b) > 0.002 ||
          Math.abs(c) > 0.002
        ) {
          return true;
        }
      }
    }
    node = node.parentElement;
  }
  return false;
}
// Gradient band width: the fade starts ~122px from the bubble's
// content right edge and is fully opaque by the capsule's left
// edge, then stays opaque underneath the capsule to its right
// edge (see the design note above).
const EXPAND_FADE_WIDTH = 128;
function BubbleText({
  body,
  names,
  onAccentBg,
  deferInitial,
  waitForViewport,
  collapse,
  onExpand,
  onOverflowChange,
}: {
  body: string;
  names: string[];
  onAccentBg: boolean;
  deferInitial: boolean;
  waitForViewport: boolean;
  collapse: boolean;
  onExpand: () => void;
  // Reports the clamped verdict to the row, which turns the whole
  // bubble into the expand tap target (pointer cursor + click).
  onOverflowChange?: (overflow: boolean) => void;
}) {
  const wrapRef = useRef<HTMLDivElement>(null);
  // The measured clip: the exact pixel height (from the content's
  // top) of the 8th rendered line's bottom edge, plus the width it
  // was measured at. Null = not (yet) known to overflow.
  const [clamp, setClamp] = useState<{ height: number; width: number } | null>(null);
  const [linePx, setLinePx] = useState(20);
  const overflow = clamp != null;
  // Retry pump for a blocked measurement (see clipMeasureBlocked):
  // bumping the tick re-renders this component so the layout
  // effect below re-checks on the next frame — a parent re-render
  // is NOT guaranteed to arrive (MarkdownBody swaps its content
  // internally, and the entrance ends on the shell's own timer).
  // The budget is generous against the entrance's worst case
  // (stagger ≤ 320ms + pop delay 140ms + 420ms of pop ≈ 0.9s):
  // 240 frame retries, then 400ms timer retries for a placeholder
  // still waiting on the viewport queue; once the budget is spent
  // the effect measures whatever is there rather than never
  // clipping at all.
  const measureRetries = useRef(0);
  const [, setMeasureTick] = useState(0);
  useLayoutEffect(() => {
    if (!collapse || clamp) return;
    const el = wrapRef.current;
    if (!el) return;
    if (clipMeasureBlocked(el) && measureRetries.current < 300) {
      measureRetries.current += 1;
      if (measureRetries.current <= 240) {
        const raf = requestAnimationFrame(() => setMeasureTick((t) => t + 1));
        return () => cancelAnimationFrame(raf);
      }
      const timer = window.setTimeout(() => setMeasureTick((t) => t + 1), 400);
      return () => window.clearTimeout(timer);
    }
    measureRetries.current = 0;
    const lh = parseFloat(getComputedStyle(el).lineHeight) || 20;
    setLinePx((prev) => (prev === lh ? prev : lh));
    // Line boxes of the rendered content: walk the text nodes and
    // group their Range rects by (rounded) top edge — each group
    // is one visual line, its value the line's bottom edge,
    // relative to the content's top. Inline runs with slightly
    // different metrics on the same line share a top within 2px.
    const origin = el.getBoundingClientRect().top;
    const lineBottoms = new Map<number, number>();
    const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
    const range = document.createRange();
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      if (!node.textContent?.trim()) continue;
      range.selectNodeContents(node);
      for (const rect of Array.from(range.getClientRects())) {
        if (rect.height === 0) continue;
        const top = Math.round((rect.top - origin) / 2);
        const bottom = rect.bottom - origin;
        const prev = lineBottoms.get(top);
        if (prev == null || bottom > prev) lineBottoms.set(top, bottom);
      }
    }
    const lines = [...lineBottoms.entries()].sort((a, b) => a[0] - b[0]);
    const eighth = lines[BUBBLE_MAX_LINES - 1];
    if (lines.length > BUBBLE_MAX_LINES && eighth) {
      setClamp({ height: eighth[1], width: el.clientWidth });
    } else if (el.scrollHeight > lh * BUBBLE_MAX_LINES + 2) {
      // No 9th text line, yet the content is taller than 8 line
      // heights — the excess is block spacing / non-text blocks.
      // Keep every rendered line; clip only what follows the last
      // one so the affordance still appears (parity with the old
      // scrollHeight verdict).
      const last = lines[lines.length - 1];
      setClamp({ height: last ? last[1] : lh * BUBBLE_MAX_LINES, width: el.clientWidth });
    }
  });
  // A width change invalidates the measured clip (the line grid
  // reflows): clear the verdict and let the layout effect above
  // re-measure at the new width. Clamping itself never changes
  // the width, so this only fires on real reflows.
  useEffect(() => {
    if (!collapse) return;
    const el = wrapRef.current;
    if (!el) return;
    let lastWidth = el.clientWidth;
    const ro = new ResizeObserver(() => {
      const w = el.clientWidth;
      if (w !== lastWidth) {
        lastWidth = w;
        setClamp((prev) => (prev && prev.width !== w ? null : prev));
      }
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, [collapse]);
  useEffect(() => {
    onOverflowChange?.(collapse && overflow);
  }, [collapse, overflow, onOverflowChange]);
  if (!collapse) {
    return (
      <MarkdownBody
        body={body}
        names={names}
        onAccentBg={onAccentBg}
        deferInitial={deferInitial}
        waitForViewport={waitForViewport}
      />
    );
  }
  const fadeBase = onAccentBg ? "#0a84ff" : "var(--bubble-in)";
  return (
    <div className="relative">
      <div
        ref={wrapRef}
        style={
          clamp
            ? { maxHeight: clamp.height, overflow: "hidden" }
            : undefined
        }
      >
        <MarkdownBody
          body={body}
          names={names}
          onAccentBg={onAccentBg}
          deferInitial={deferInitial}
          waitForViewport={waitForViewport}
        />
      </div>
      {overflow && (
        <>
          <div
            aria-hidden="true"
            data-expand-fade=""
            className="pointer-events-none absolute"
            style={{
              bottom: 0,
              right: -6,
              width: EXPAND_FADE_WIDTH,
              height: linePx,
              background: `linear-gradient(to right, color-mix(in srgb, ${fadeBase} 0%, transparent), ${fadeBase} 64%)`,
            }}
          />
          <button
            type="button"
            aria-label="展开全文"
            title="展开全文"
            onClick={(e) => {
              e.stopPropagation();
              onExpand();
            }}
            onPointerDown={(e) => e.stopPropagation()}
            className="pressable absolute flex items-center justify-center"
            style={{
              bottom: 0,
              right: -6,
              width: EXPAND_PILL_WIDTH,
              height: EXPAND_PILL_HEIGHT,
              // Load-bearing: the @layer base rule's button
              // min-height: 2rem would otherwise stretch the
              // capsule to 32px tall (same trap as .task-chip).
              minHeight: 0,
              borderRadius: EXPAND_PILL_HEIGHT / 2,
              background: onAccentBg ? "rgba(255,255,255,0.25)" : "var(--surface)",
              color: onAccentBg ? "#fff" : "var(--bubble-in-text)",
              boxShadow: "0 1px 3px rgba(0,0,0,0.10)",
            }}
          >
            <Maximize2 size={13} />
          </button>
        </>
      )}
    </div>
  );
}

function messageWordAtPoint(bubble: HTMLElement, x: number, y: number): Range | undefined {
  const doc = document as Document & {
    caretPositionFromPoint?(x: number, y: number): { offsetNode: Node; offset: number } | null;
  };
  // Resolve the press before the menu covers the message. Some engines
  // skip unselectable text during caret hit-testing.
  bubble.setAttribute("data-selecting-message", "");
  try {
    const caret = doc.caretPositionFromPoint?.(x, y);
    const fallback = caret ? null : doc.caretRangeFromPoint?.(x, y);
    const node = caret?.offsetNode ?? fallback?.startContainer;
    const offset = caret?.offset ?? fallback?.startOffset;
    if (!(node instanceof Text) || offset == null || !bubble.contains(node)) return;

    const segments = typeof Intl.Segmenter === "function"
      ? new Intl.Segmenter("zh", { granularity: "word" }).segment(node.data)
      : Array.from(node.data.matchAll(/\p{Script=Han}|[\p{L}\p{N}\p{M}_]+|[^\s]/gu),
          (match) => ({ index: match.index, segment: match[0] }));
    for (const { index, segment } of segments) {
      const end = index + segment.length;
      if (!segment.trim() || offset < index || offset > end) continue;
      const range = doc.createRange();
      range.setStart(node, index);
      range.setEnd(node, end);
      // A caret on a word boundary can belong to either neighboring word.
      if (Array.from(range.getClientRects()).some(
        (rect) => x >= rect.left && x <= rect.right && y >= rect.top && y <= rect.bottom,
      )) return range;
    }
  } finally {
    bubble.removeAttribute("data-selecting-message");
  }
}

function selectMessageWord(bubble: HTMLElement, range: Range) {
  const selection = window.getSelection();
  if (!selection || range.collapsed || !bubble.isConnected ||
      !bubble.contains(range.startContainer) || !bubble.contains(range.endContainer)) return;
  bubble.setAttribute("data-selecting-message", "");
  selection.removeAllRanges();
  selection.addRange(range);

  const resetWhenDeselected = () => {
    if (bubble.isConnected && !selection.isCollapsed &&
        (bubble.contains(selection.anchorNode) || bubble.contains(selection.focusNode))) return;
    bubble.removeAttribute("data-selecting-message");
    document.removeEventListener("selectionchange", resetWhenDeselected);
  };
  document.addEventListener("selectionchange", resetWhenDeselected);
  resetWhenDeselected();
}

/* ------------------------------ context menu ------------------------------- */

export type MenuItem = {
  label: string;
  icon?: ReactNode;
  danger?: boolean;
  onSelect?: () => void;
};

export type MenuState = { x: number; y: number; items: MenuItem[] } | null;

function ContextMenu({
  menu,
  onClose,
  closing = false,
}: {
  menu: NonNullable<MenuState>;
  onClose: () => void;
  closing?: boolean;
}) {
  const width = 216;
  const height = menu.items.length * 42 + 12;
  const left = Math.max(8, Math.min(menu.x, window.innerWidth - width - 8));
  const top = Math.max(8, Math.min(menu.y, window.innerHeight - height - 8));
  return (
    <div className="fixed inset-0 z-[70]">
      {/* The dim is a deliberate, constant layer bound to the menu's open
          state only: it fades in on open, stays exactly the same wherever
          the pointer moves (the .overlay-backdrop rules strip the host's
          button :hover wash that used to paint this full-screen button
          only while hovered — the flicker), and fades out on close. */}
      <button
        type="button"
        aria-label="关闭菜单"
        className={`overlay-backdrop absolute inset-0 h-full w-full cursor-default ${
          closing ? "backdrop-out" : "fade-in"
        }`}
        style={{ background: "rgba(0,0,0,0.14)", backgroundImage: "none" }}
        onClick={onClose}
        onContextMenu={(e) => {
          e.preventDefault();
          onClose();
        }}
      />
      <div
        role="menu"
        className={`${closing ? "menu-out" : "menu-pop"} absolute overflow-hidden rounded-2xl py-1.5 shadow-xl`}
        style={{
          left,
          top,
          width,
          background: "var(--surface)",
          border: "1px solid var(--border)",
          boxShadow: "0 12px 40px rgba(0,0,0,0.22)",
          transformOrigin: `${menu.x - left}px ${menu.y - top}px`,
        }}
      >
        {menu.items.map((item, i) => {
          const itemClassName =
            "pressable flex w-full items-center gap-2.5 px-3.5 text-left text-[15px]";
          const itemStyle: React.CSSProperties = {
            minHeight: 42,
            color: item.danger ? "var(--red)" : "var(--text)",
            textDecoration: "none",
            boxSizing: "border-box",
          };
          const itemContent = (
            <>
              <span className="flex w-5 shrink-0 items-center justify-center" style={{ color: item.danger ? "var(--red)" : "var(--dim-2)" }}>
                {item.icon}
              </span>
              {item.label}
            </>
          );
          const handleSelect = () => {
            onClose();
            item.onSelect?.();
          };
          return (
            <button
              key={i}
              type="button"
              role="menuitem"
              className={itemClassName}
              style={itemStyle}
              onClick={handleSelect}
            >
              {itemContent}
            </button>
          );
        })}
      </div>
    </div>
  );
}

/* ------------------------------ task status ------------------------------- */

// Task display states, maintained by the GM/assistants as the work
// really moves: 准备中 (queued — the card is posted the moment the task
// is raised; renamed from 接收中 at CEO's order, 2026-12-10),
// 进行中 (working — the member/platform has actually picked it up),
// 待验收 (reviewing — delivered, waiting for CEO's acceptance;
// added task 95, 2026-12-10, so delivered work no longer sits in
// 进行中 pretending to still run), 已阻塞 (blocked — cannot proceed,
// reported as-is instead of masquerading as working), 已完成 (done —
// CEO confirmed), 已取消 (cancelled). "review" is the legacy
// pre-2026-12-09 value and still reads 已完成.
const TASK_STATUS: Record<Task["status"], { label: string; color: string }> = {
  queued: { label: "准备中", color: "var(--dim-2)" },
  working: { label: "进行中", color: "var(--amber)" },
  review: { label: "已完成", color: "var(--green)" },
  reviewing: { label: "待验收", color: "var(--accent)" },
  blocked: { label: "已阻塞", color: "var(--red)" },
  done: { label: "已完成", color: "var(--green)" },
  cancelled: { label: "已取消", color: "var(--dim)" },
};

// The single status renderer shared by the chat task card and the
// sidebar recent-task rows, so a task reads identically everywhere:
// every state keeps its colored dot (the unified status symbol), and
// 进行中 and 准备中 both animate identically — breathing dot plus
// their three characters riding the typing dots' wave (see
// .status-wave-char in theme.css, added at CEO's order
// 2026-12-10; 准备中 joined the same animation later that day) —
// the only difference between the two is color: amber vs grey.
// 待验收 and 已阻塞 are still, honest end-of-motion states: a static
// dot (blue / red) and plain text, no breathing, no wave — visually
// quiet next to 进行中 so a delivered or stuck task never reads as
// still running. 已完成/已取消 stay plain static text.
function TaskStatusLabel({ status }: { status: Task["status"] }) {
  const st = TASK_STATUS[status];
  if (status === "working") {
    return (
      <span className="inline-flex items-center gap-1.5" style={{ color: "var(--amber)" }} aria-label="进行中">
        <span className="status-dot" aria-hidden="true" />
        <span className="inline-flex items-center" aria-hidden="true">
          <span className="status-wave-char">进</span>
          <span className="status-wave-char">行</span>
          <span className="status-wave-char">中</span>
        </span>
      </span>
    );
  }
  if (status === "queued") {
    return (
      <span className="inline-flex items-center gap-1.5" style={{ color: st.color }} aria-label="准备中">
        <span className="status-dot status-dot-queued" aria-hidden="true" />
        <span className="inline-flex items-center" aria-hidden="true">
          <span className="status-wave-char">准</span>
          <span className="status-wave-char">备</span>
          <span className="status-wave-char">中</span>
        </span>
      </span>
    );
  }
  if (status === "reviewing" || status === "blocked") {
    return (
      <span className="inline-flex items-center gap-1.5" style={{ color: st.color }} aria-label={st.label}>
        <span className="status-dot-plain" style={{ background: st.color }} aria-hidden="true" />
        <span aria-hidden="true">{st.label}</span>
      </span>
    );
  }
  return <span style={{ color: st.color }}>{st.label}</span>;
}

// CEO acceptance (task 97, CEO 2026-12-11): a 待验收 task carries a
// 「通过」 button — on the chat card, in the sidebar recent-task rows,
// and in the task details — and one tap completes the task directly
// through the approveTask action; no GM or assistant round-trip. The
// click flips the cached task to 已完成 optimistically, so the status
// changes and the button vanishes in the same frame; a failed call
// rolls the cache back and shows the error next to the button. The
// button disables itself while the call is in flight (no double
// clicks), and the server independently refuses any task that is not
// currently reviewing, so a stale tap can never complete the wrong
// task. Rendered only for status === "reviewing" by every caller.
function ApproveTaskButton({ taskId, compact = false }: { taskId: number; compact?: boolean }) {
  const queryClient = useQueryClient();
  const [error, setError] = useState("");
  const approve = useMutation({
    mutationFn: async () => await api.approveTask({ taskId }),
    onMutate: async () => {
      setError("");
      await queryClient.cancelQueries({ queryKey: ["state"] });
      const prev = queryClient.getQueryData<State>(["state"]);
      if (prev) {
        queryClient.setQueryData<State>(["state"], {
          ...prev,
          tasks: prev.tasks.map((t) =>
            t.id === taskId ? { ...t, status: "done" as Task["status"], progress: 100 } : t,
          ),
        });
      }
      return { prev };
    },
    onError: (e, _vars, context) => {
      if (context?.prev) queryClient.setQueryData(["state"], context.prev);
      setError(e instanceof Error ? e.message : "通过失败，请重试");
    },
    onSettled: () => {
      queryClient.invalidateQueries({ queryKey: ["state"] });
    },
  });
  return (
    <span className="inline-flex items-center gap-2">
      <button
        type="button"
        className="pressable task-chip gap-1 px-2 text-[11px] font-medium text-white"
        style={{ background: "var(--green)", opacity: approve.isPending ? 0.6 : 1 }}
        disabled={approve.isPending}
        aria-label="通过验收，标记为已完成"
        onClick={(e) => {
          e.stopPropagation();
          if (!approve.isPending) approve.mutate();
        }}
      >
        <CircleCheck size={compact ? 13 : 14} aria-hidden="true" />
        {approve.isPending ? "通过中…" : "通过"}
      </button>
      {error && (
        <span className="text-xs" style={{ color: "var(--red)" }} role="alert">
          {error}
        </span>
      )}
    </span>
  );
}

// The status pill (task 100): the task's status as a rounded chip —
// the same .task-chip height the 通过 and 返工 buttons use, so the
// three read as one aligned strip wherever the action row renders.
function TaskStatusPill({ status }: { status: Task["status"] }) {
  const st = TASK_STATUS[status];
  return (
    <span
      className="task-chip px-2 text-[11px] font-medium"
      style={{ background: "var(--surface-2)", color: st.color }}
    >
      <TaskStatusLabel status={status} />
    </span>
  );
}

// 返工 button (task 100, CEO 2026-12-11): tapping it quotes the task
// card in the composer (the quote strip shows 「返工任务 #编号 标题」,
// cancellable like any quote); the CEO types the rework requirements
// and sends — sendMessage recognizes the task-card quote, flips the
// task back to 进行中， and the spawned assistant continues the SAME
// task under its original assistant number with the task's full
// handling record in its context package. The button itself changes
// nothing on the server. Shown for every status except 已取消.
function ReworkTaskButton({ task, onRework }: {
  task: Task;
  onRework: (task: Task) => void;
}) {
  return (
    <button
      type="button"
      className="pressable task-chip gap-1 px-2 text-[11px] font-medium"
      style={{ background: "var(--rework-bg)", color: "var(--rework-text)" }}
      aria-label={`返工任务 #${task.id}：${task.title}`}
      onClick={(e) => {
        e.stopPropagation();
        onRework(task);
      }}
    >
      <RotateCcw size={12} aria-hidden="true" />
      返工
    </button>
  );
}

// The task action row (task 100): status pill first, then 通过 (only
// while 待验收）, then 返工 — one row, one height, identical on the
// chat card, in the sidebar recent-task rows and in the task details.
// Task 101: the auto-accept countdown no longer rides on the card —
// it moved into the task details window (see TaskDetails), so cards
// stay clean.
function TaskActionRow({ task, onRework }: {
  task: Task;
  onRework: (task: Task) => void;
}) {
  return (
    <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
      <TaskStatusPill status={task.status} />
      {task.status === "reviewing" && <ApproveTaskButton taskId={task.id} />}
      {task.status !== "cancelled" && <ReworkTaskButton task={task} onRework={onRework} />}
    </div>
  );
}

// Auto-acceptance countdown (task 99, CEO 2026-12-11): how long is
// left before the program accepts a 待验收 task automatically — the
// deadline (autoAcceptAt) is computed by the server from the task's
// reviewing start plus the CURRENT 自动验收时长 setting, so a
// settings change re-times the hint on the next state fetch. Days
// while there is time, hours/minutes as the deadline nears. A local
// 30s tick keeps the label honest between the state's own refetches;
// when auto-acceptance is off (or the task is not reviewing)
// autoAcceptAt is null and nothing renders. Task 101: rendered ONLY
// in the task details window — never on the card itself.
// On-demand surfaces (task board, prompt-archive sheet, task
// details) fetch once when they open and are NOT part of the polled
// getState snapshot — they used to stay stale for as long as they
// were open (CEO-noted cost of the poll-only refresh, 2026-12-13).
// This hook observes the shared ["changeStamp"] query that App
// polls every 1.5s (a disabled observer still receives its cache
// updates, so this adds no extra requests) and invalidates the
// given query key whenever the stamp moves past the value seen when
// the surface mounted — an open surface quietly refetches on real
// changes only, never on a timer of its own.
function useRefreshOnChangeStamp(queryKey: readonly unknown[]) {
  const queryClient = useQueryClient();
  const stampQuery = useQuery({
    queryKey: ["changeStamp"],
    queryFn: () => fetchChangeStamp(),
    enabled: false,
  });
  const keyJson = JSON.stringify(queryKey);
  const seenStampRef = useRef<string | null>(null);
  useEffect(() => {
    const stamp = stampQuery.data?.stamp;
    if (stamp == null) return;
    if (seenStampRef.current == null) {
      // First stamp seen is the baseline: the surface just fetched
      // its own data at (or after) this point.
      seenStampRef.current = stamp;
      return;
    }
    if (stamp === seenStampRef.current) return;
    seenStampRef.current = stamp;
    void queryClient.invalidateQueries({
      queryKey: JSON.parse(keyJson) as unknown[],
    });
  }, [stampQuery.data, queryClient, keyJson]);
}

function useNowTick(active: boolean, intervalMs = 30_000): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!active) return;
    setNow(Date.now());
    const t = window.setInterval(() => setNow(Date.now()), intervalMs);
    return () => window.clearInterval(t);
  }, [active, intervalMs]);
  return now;
}

function formatAutoAcceptRemaining(ms: number): string {
  if (ms <= 0) return "即将自动验收";
  const days = Math.floor(ms / 86_400_000);
  const hours = Math.floor((ms % 86_400_000) / 3_600_000);
  if (days > 0) {
    return hours > 0 ? `${days}天${hours}小时后自动验收` : `${days}天后自动验收`;
  }
  if (hours > 0) {
    const minutes = Math.floor((ms % 3_600_000) / 60_000);
    return minutes > 0 ? `${hours}小时${minutes}分后自动验收` : `${hours}小时后自动验收`;
  }
  return `${Math.max(1, Math.ceil(ms / 60_000))}分钟后自动验收`;
}

function AutoAcceptHint({ task }: { task: Task }) {
  const active = task.status === "reviewing" && task.autoAcceptAt != null;
  const now = useNowTick(active);
  if (!active || !task.autoAcceptAt) return null;
  const remaining = new Date(task.autoAcceptAt).getTime() - now;
  return (
    <span className="inline-flex items-center gap-1 text-xs" style={{ color: "var(--dim)" }}>
      <Timer size={12} aria-hidden="true" />
      {formatAutoAcceptRemaining(remaining)}
    </span>
  );
}

// The task card is its own message template with a fixed structure and a
// small, content-sized footprint: task title, assignee · department, and
// below them the action row (status pill · 通过 · 返工, task 100). It never carries media (deliverables are
// separate messages), and its width hugs its content instead of
// stretching to the bubble cap; only an over-long title truncates, at
// the card's max width.
//
// CEO rule (2026-12-10): the card records only the original command
// and system status (title / assignee / status). Replies to him — the
// GM's and every member's — are standalone chat messages, never shown
// inside the card.
const TaskCard = memo(function TaskCard({ task, assignee, onOpen, onRework }: {
  task: Task;
  assignee: Member | undefined;
  onOpen: (taskId: number) => void;
  onRework: (task: Task) => void;
}) {
  return (
    <div
      data-task-card={task.id}
      className="task-card-cap relative w-fit overflow-hidden rounded-2xl px-3 py-2.5"
      style={{
        background: "var(--surface)",
        border: "1px solid var(--border)",
      }}
    >
      <button
        type="button"
        className="task-card-details-trigger overlay-backdrop absolute inset-0 z-10 w-full rounded-2xl"
        aria-label={`查看任务详情：${task.title}`}
        aria-haspopup="dialog"
        onClick={() => {
          playTaskCardClickSound();
          onOpen(task.id);
        }}
      />
      <div className="relative">
      <p className="min-w-0 truncate text-sm font-semibold">#{task.id} {task.title}</p>
      <p className="mt-0.5 truncate text-xs" style={{ color: "var(--dim)" }}>
        {assignee
          ? `${assignee.name} · ${assignee.department}`
          : "待分派"}
      </p>
      {/* Action row (task 100): the status pill moved off the title
          line to below the card, sharing one row — and one height —
          with 通过 (while 待验收） and 返工. Above the card-wide
          details trigger (z-20), like the 通过 row before it. */}
      <div className="relative z-20 mt-2">
        <TaskActionRow task={task} onRework={onRework} />
      </div>
      </div>
    </div>
  );
}, (previous, next) =>
  previous.task === next.task &&
  previous.onOpen === next.onOpen &&
  previous.onRework === next.onRework &&
  // The card shows only the assignee's name/department (and role,
  // for the assistant identity) — a re-signed avatar URL or a quota
  // tick on the member object must not re-render every card.
  previous.assignee?.id === next.assignee?.id &&
  previous.assignee?.name === next.assignee?.name &&
  previous.assignee?.department === next.assignee?.department &&
  previous.assignee?.role === next.assignee?.role,
);

function taskCardElement(taskId: number) {
  return document.querySelector<HTMLElement>(`[data-task-card="${taskId}"]`);
}

// Task-card expand (task 114, CEO 2026-12-11): iOS-icon style — the
// details window grows directly out of the card's own position and
// size into its final rect, eased non-linearly by the animation's
// cubic-bezier, with NO tilt/skew on the way (the old mid-flight
// skewX read as a lean on wide desktop screens). Two keyframes only,
// so position, scale and corner radius all follow the one easing
// curve together. The panel shadow rides the same animation: its
// colour alpha goes 0 → final (and back on close, which reverses
// these frames) so the shadow never pops in or out at either end.
// Keep TASK_PANEL_SHADOW in sync with .task-details-panel in
// theme.css — that CSS value is the resting shadow the animation
// lands on.
const TASK_PANEL_SHADOW =
  "0 24px 85px rgba(0, 0, 0, 0.28), 0 4px 16px rgba(0, 0, 0, 0.12)";
const TASK_PANEL_SHADOW_TRANSPARENT =
  "0 24px 85px rgba(0, 0, 0, 0), 0 4px 16px rgba(0, 0, 0, 0)";
// Task 119 (CEO, 2026-12-11): the expand runs 1.5x faster than the
// task-114 original (430ms open / 320ms close), and the same
// grow-from-the-tapped-element animation now opens the settings,
// add-member and member-profile sheets and the task-management board
// — each panel grows non-linearly out of the button / avatar / row /
// 更多 chip that was tapped, and shrinks back into it on close.
const EXPAND_OPEN_MS = Math.round(430 / 1.5);
const EXPAND_CLOSE_MS = Math.round(320 / 1.5);
const EXPAND_EASING = "cubic-bezier(0.32, 0.72, 0, 1)";
// Task 129 (CEO, 2026-12-11): on mobile the add-member and settings
// sheets are bottom drawers (below the sm breakpoint the Sheet sits
// flush with the screen bottom, rounded top corners only), so they
// must slide up from the bottom edge — growing out of the sidebar
// button reads wrong there. Desktop keeps the grow-from-button
// expand. The slide rides the same non-linear easing; it travels a
// full panel height, so it runs a touch longer than the expand.
// Task 129 rework: the 更多 task-management board is likewise a
// bottom drawer on mobile, so it slides the same way. Task 140
// (CEO, 2026-12-12): the member profile card (chat avatar / sidebar
// row) joins them — bottom slide on mobile, no grow-from-avatar.
const SHEET_SLIDE_OPEN_MS = 360;
const SHEET_SLIDE_CLOSE_MS = 280;
function isBottomSheetViewport(): boolean {
  return (
    typeof window !== "undefined" &&
    window.matchMedia("(max-width: 639.98px)").matches
  );
}

// The tapped element's rect (+ its corner radii), captured at click
// time and handed to the sheet it opens.
type ExpandOrigin = {
  left: number;
  top: number;
  width: number;
  height: number;
  // Top-left corner radius only — kept for the media viewer, whose
  // thumbnails are uniformly rounded. The panel expand animation
  // must NOT use this single value for every corner: a chat bubble's
  // top-left is its 4px "tail" corner while its other three corners
  // are 20px, so growing a panel with the tail's radius on all four
  // corners made the whole window fly with tiny corners even though
  // both end states have large ones (CEO report, 2026-12-15).
  radius: number;
  // Every corner's radius in TL / TR / BR / BL order, each capped
  // by half the smaller side (rounded-full computes to a huge
  // radius; the visible corner is the cap). expandFrames morphs
  // each corner from its own origin radius to the panel's own.
  radii: [number, number, number, number];
  // Live source element (media viewer): re-measured on close so the
  // shrink lands on the thumbnail's CURRENT rect even if the chat
  // scrolled/shifted while the preview was open, and hidden while
  // the preview shows so one image never appears twice.
  el?: HTMLElement | null;
};

// One corner's computed radius (first token — corners here are
// circular, so the horizontal component is the radius), capped so
// a rounded-full element reads as its visible half-side corner.
function cornerRadiusOf(value: string, width: number, height: number): number {
  const radius = Number.parseFloat(value) || 0;
  return Math.min(radius, width / 2, height / 2);
}

function cornerRadiiOf(
  cs: CSSStyleDeclaration,
  width: number,
  height: number,
): [number, number, number, number] {
  return [
    cornerRadiusOf(cs.borderTopLeftRadius, width, height),
    cornerRadiusOf(cs.borderTopRightRadius, width, height),
    cornerRadiusOf(cs.borderBottomRightRadius, width, height),
    cornerRadiusOf(cs.borderBottomLeftRadius, width, height),
  ];
}

function captureExpandOrigin(el: Element | null | undefined): ExpandOrigin | null {
  if (!el) return null;
  const rect = el.getBoundingClientRect();
  if (!rect.width || !rect.height) return null;
  const radii = cornerRadiiOf(getComputedStyle(el), rect.width, rect.height);
  return {
    left: rect.left,
    top: rect.top,
    width: rect.width,
    height: rect.height,
    radius: radii[0],
    radii,
    el: el instanceof HTMLElement ? el : null,
  };
}

// Task 159 (CEO, 2026-12-13): the profile card must pop out of the
// avatar disc itself — a circle — not out of the rectangular sidebar
// cell / row that was tapped (that rectangle, name capsule included,
// is what the panel used to grow from and shrink back into as a plain
// white box). Capture the disc inside the tapped container; its live
// element rides along so the close can re-measure the disc's current
// rect (hover scale gone by then) and land exactly on it.
function captureAvatarExpandOrigin(
  container: Element | null | undefined,
): ExpandOrigin | null {
  if (!container) return null;
  const disc = container.querySelector("[data-member-avatar]") ?? container;
  return captureExpandOrigin(disc);
}

// Task 159 follow-up: same for the 拉入新成员 entry (grid cell and
// list row alike) — capture its dashed disc, not the whole
// cell/row rectangle, so the add-member sheet pops out of the
// circle and lands back on it (live element re-measured on close,
// as with the avatar disc).
function captureAddMemberExpandOrigin(
  container: Element | null | undefined,
): ExpandOrigin | null {
  if (!container) return null;
  const disc = container.querySelector("[data-add-member-disc]") ?? container;
  return captureExpandOrigin(disc);
}

// Task 174 (CEO, 2026-12-13) made task-card and member-profile
// popups wait for their content (task detail text, cover/avatar
// imagery, any in-flight state refresh) BEFORE opening, so the
// entrance animation ran at the final size. Reverted (CEO,
// 2026-12-14): a click opens the popup immediately again, from the
// tapped element's position as before, and content that has not
// loaded yet fills in inside the open popup through the popup's
// own query / image-cache logic, unchanged.

// The EXPAND_EASING cubic-bezier(0.32, 0.72, 0, 1) evaluated at a
// raw time fraction: solve Bx(t) = x for t (Newton, bisection
// fallback), then return By(t). expandFrames bakes this curve into
// sampled keyframes so the corner radius can follow it exactly.
function expandEaseAt(x: number): number {
  if (x <= 0) return 0;
  if (x >= 1) return 1;
  const [x1, y1, x2, y2] = [0.32, 0.72, 0, 1];
  const bx = (t: number) =>
    3 * (1 - t) * (1 - t) * t * x1 + 3 * (1 - t) * t * t * x2 + t * t * t;
  const by = (t: number) =>
    3 * (1 - t) * (1 - t) * t * y1 + 3 * (1 - t) * t * t * y2 + t * t * t;
  const dbx = (t: number) =>
    3 * (1 - t) * (1 - 3 * t) * x1 + 3 * t * (2 - 3 * t) * x2 + 3 * t * t;
  let t = x;
  for (let i = 0; i < 8; i++) {
    const err = bx(t) - x;
    if (Math.abs(err) < 1e-6) return by(t);
    const slope = dbx(t);
    if (Math.abs(slope) < 1e-6) break;
    t -= err / slope;
    if (t < 0 || t > 1) break;
  }
  let lo = 0;
  let hi = 1;
  t = x;
  for (let i = 0; i < 24; i++) {
    if (bx(t) < x) lo = t;
    else hi = t;
    t = (lo + hi) / 2;
  }
  return by(t);
}

function expandShadowAt(e: number): string {
  // TASK_PANEL_SHADOW with its alphas scaled by the eased progress,
  // so the shadow eases in/out with the travel instead of popping.
  return `0 24px 85px rgba(0, 0, 0, ${0.28 * e}), 0 4px 16px rgba(0, 0, 0, ${0.12 * e})`;
}

function expandFrames(
  panel: HTMLElement,
  origin: ExpandOrigin,
  withShadow = true,
): Keyframe[] | null {
  const target = panel.getBoundingClientRect();
  if (!target.width || !target.height) return null;
  if (origin.top + origin.height <= 0 || origin.top >= window.innerHeight) return null;
  const x = origin.left + (origin.width - target.width) / 2 - target.left;
  const y = origin.top + (origin.height - target.height) / 2 - target.top;
  const sx = origin.width / target.width;
  const sy = origin.height / target.height;
  const endRadii = cornerRadiiOf(
    getComputedStyle(panel),
    target.width,
    target.height,
  );
  // Corner-radius morph (CEO, 2026-12-15): the old two-keyframe
  // version took the SINGLE top-left radius of the origin for all
  // four corners — a chat bubble's top-left is its 4px tail, so the
  // full-text window flew with ~4px corners although the bubble
  // (20px) and the window (16px) both have large corners. And even
  // with the right radius, two keyframes cannot keep the VISIBLE
  // corner on the line between the two end states: the browser
  // interpolates the applied (counter-scaled) radius and the scale
  // separately, so the visible radius — their product — bulges off
  // that line whenever sx ≠ sy. The frames are therefore sampled
  // along the expand easing: at each eased progress e the transform
  // is the e-interpolation of the two end transforms, the visible
  // radius of EACH corner is the e-interpolation of that corner's
  // origin radius and the panel's own radius for that corner, and
  // the applied radius is that visible radius counter-scaled by
  // the CURRENT scale — so every corner's visible radius travels
  // monotonically from the bubble's state to the window's state.
  const originRadii = origin.radii ?? [
    origin.radius,
    origin.radius,
    origin.radius,
    origin.radius,
  ];
  const STEPS = 20;
  const frames: Keyframe[] = [];
  for (let i = 0; i <= STEPS; i++) {
    const raw = i / STEPS;
    const e = expandEaseAt(raw);
    const curSx = sx + (1 - sx) * e;
    const curSy = sy + (1 - sy) * e;
    const visible = originRadii.map(
      (r, c) => r + (endRadii[c]! - r) * e,
    );
    frames.push({
      transform:
        e === 1
          ? "none"
          : `translate(${x * (1 - e)}px, ${y * (1 - e)}px) scale(${curSx}, ${curSy})`,
      borderRadius:
        `${visible[0]! / curSx}px ${visible[1]! / curSx}px ` +
        `${visible[2]! / curSx}px ${visible[3]! / curSx}px / ` +
        `${visible[0]! / curSy}px ${visible[1]! / curSy}px ` +
        `${visible[2]! / curSy}px ${visible[3]! / curSy}px`,
      // The media viewer (task 137) grows the image/video element
      // itself — no panel, so no shadow to ease in or out.
      ...(withShadow ? { boxShadow: expandShadowAt(e) } : {}),
      opacity: 1,
      offset: raw,
    });
  }
  return frames;
}

// Media viewer frames (task 137 follow-up, CEO 2026-12-11): chat
// thumbnails are object-cover cropped to a clamped box ratio
// (0.5..2.35, square in grids) while the preview shows the full
// natural ratio. The generic expandFrames non-uniform scale
// (sx != sy) squashes the full image into the thumbnail box, so on
// close the landing frame's content does not match the cropped
// thumbnail and it visibly jumps. Instead: uniform cover scale
// (content matches the thumbnail's crop exactly) + clip-path inset
// animating the crop window open to the full frame. Landing rect,
// content crop and corner radius all coincide with the thumbnail.
function mediaExpandFrames(
  panel: HTMLElement,
  origin: ExpandOrigin,
  layoutRect?: { left: number; top: number; width: number; height: number },
): Keyframe[] | null {
  // Task 189: closing from a zoomed/panned preview — the caller
  // passes the element's untransformed layout rect, so the shrink
  // geometry is computed from the fit box, not the zoomed box.
  const target = layoutRect ?? panel.getBoundingClientRect();
  if (!target.width || !target.height) return null;
  if (origin.top + origin.height <= 0 || origin.top >= window.innerHeight) return null;
  const k = Math.max(origin.width / target.width, origin.height / target.height);
  const x = origin.left + origin.width / 2 - (target.left + target.width / 2);
  const y = origin.top + origin.height / 2 - (target.top + target.height / 2);
  const insetX = Math.max(0, ((target.width * k - origin.width) / 2 / (target.width * k)) * 100);
  const insetY = Math.max(0, ((target.height * k - origin.height) / 2 / (target.height * k)) * 100);
  const cs = getComputedStyle(panel);
  const endRadius =
    `${cs.borderTopLeftRadius} ${cs.borderTopRightRadius} ` +
    `${cs.borderBottomRightRadius} ${cs.borderBottomLeftRadius}`;
  return [
    {
      transform: `translate(${x}px, ${y}px) scale(${k})`,
      clipPath: `inset(${insetY}% ${insetX}% ${insetY}% ${insetX}% round ${origin.radius / k}px)`,
      borderRadius: `${origin.radius / k}px`,
      opacity: 1,
    },
    {
      transform: "none",
      clipPath: `inset(0% 0% 0% 0% round ${cs.borderTopLeftRadius})`,
      borderRadius: endRadius,
      opacity: 1,
    },
  ];
}

// Grow `panel` out of `origin` on mount and shrink it back when
// `closing` flips (the App keeps the sheet mounted ~200ms for the
// exit; EXPAND_CLOSE_MS is 213ms, so the shrink lands essentially
// whole). Content fades in once the window is mostly grown, like the
// task details. No origin (opened from a context menu) or reduced
// motion: no WAAPI animation — the caller keeps the old sheet-up /
// sheet-out classes for that path.
//
// Task 129: with `slideFromBottom` (mobile add-member / settings /
// task-board / member-profile bottom drawers) the panel instead slides up from below
// the screen edge on the same non-linear easing and slides back
// down on close; the content rides the panel (no separate fade) and
// the shadow alpha eases with the travel so it never pops at either
// end. The App keeps those panels mounted a little longer on mobile
// so the slide-down lands whole before unmount.
function bottomSlideFrames(): Keyframe[] {
  return [
    {
      transform: "translateY(100%)",
      boxShadow: TASK_PANEL_SHADOW_TRANSPARENT,
      opacity: 1,
    },
    { transform: "none", boxShadow: TASK_PANEL_SHADOW, opacity: 1 },
  ];
}

function useExpandAnimation(
  panelRef: RefObject<HTMLElement | null>,
  contentRef: RefObject<HTMLElement | null>,
  origin: ExpandOrigin | null | undefined,
  closing: boolean,
  slideFromBottom = false,
  // Task 159: optional morph face inside the panel (the member
  // profile's avatar face). When present it crossfades complementarily
  // with the content — same delay, duration and easing, opposite
  // opacity — so the growing circle is the avatar itself dissolving
  // into the card, and the shrinking card gradually becomes the
  // avatar again, never a plain white box. Its resting opacity is 0
  // (inline); the animations below are the only thing that shows it.
  morphRef?: RefObject<HTMLElement | null>,
) {
  const animations = useRef<Animation[]>([]);
  useLayoutEffect(() => {
    const panel = panelRef.current;
    if (!panel || (!origin && !slideFromBottom)) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const frames = slideFromBottom
      ? bottomSlideFrames()
      : expandFrames(panel, origin!);
    if (!frames) return;
    const morph = !slideFromBottom ? morphRef?.current : null;
    // With a morph face the crossfade starts earlier than the plain
    // content fade: the avatar face is fully opaque while the shape
    // is still the disc, then dissolves as the card content emerges.
    const fadeDelay = morph ? 60 : Math.round(150 / 1.5);
    const fadeDuration = morph ? 160 : Math.round(200 / 1.5);
    animations.current = [
      panel.animate(frames, {
        duration: slideFromBottom ? SHEET_SLIDE_OPEN_MS : EXPAND_OPEN_MS,
        // expandFrames' sampled keyframes already bake EXPAND_EASING
        // into their offsets/transforms (see expandEaseAt). Passing
        // the same easing to WAAPI applied it TWICE: at 25% of the
        // duration the panel was already ~88% grown, so the open
        // read as an instant pop (CEO report, 2026-12-16, full-text
        // popup), while the reversed close — eased the other way —
        // stayed visible. Linear here lets the baked curve run
        // exactly once, symmetric with the close below.
        easing: slideFromBottom ? EXPAND_EASING : "linear",
        fill: "backwards" as FillMode,
      }),
      ...(!slideFromBottom && contentRef.current
        ? [
            contentRef.current.animate([{ opacity: 0 }, { opacity: 1 }], {
              delay: fadeDelay,
              duration: fadeDuration,
              easing: "ease-out",
              fill: "backwards" as FillMode,
            }),
          ]
        : []),
      ...(morph
        ? [
            morph.animate([{ opacity: 1 }, { opacity: 0 }], {
              delay: fadeDelay,
              duration: fadeDuration,
              easing: "ease-out",
              // Backwards fill holds the avatar face opaque from the
              // first frame until the crossfade starts; afterwards it
              // falls back to its resting opacity 0.
              fill: "backwards" as FillMode,
            }),
          ]
        : []),
    ];
    return () => animations.current.forEach((animation) => animation.cancel());
    // Mount only: the origin is fixed for this opening.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useLayoutEffect(() => {
    if (!closing) return;
    const panel = panelRef.current;
    if (!panel || (!origin && !slideFromBottom)) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    // Task 159: land on the origin element's CURRENT rect when it is
    // still on screen — the sidebar avatar's hover scale is gone once
    // the backdrop covers it, so the disc the card shrinks into is
    // its resting size, not the hover-enlarged size it grew from.
    // Off-screen / unmounted origins keep the captured rect.
    let closeOrigin = origin;
    if (!slideFromBottom && origin?.el?.isConnected) {
      const live = captureExpandOrigin(origin.el);
      if (
        live &&
        live.top + live.height > 0 &&
        live.top < window.innerHeight &&
        live.left + live.width > 0 &&
        live.left < window.innerWidth
      ) {
        closeOrigin = live;
      }
    }
    const frames = slideFromBottom
      ? bottomSlideFrames()
      : expandFrames(panel, closeOrigin!);
    if (!frames) return;
    const current = getComputedStyle(panel);
    const start = {
      transform: current.transform,
      borderRadius: current.borderRadius,
      boxShadow: current.boxShadow,
      opacity: current.opacity,
    };
    const contentOpacity = contentRef.current
      ? getComputedStyle(contentRef.current).opacity
      : "1";
    const morph = !slideFromBottom ? morphRef?.current : null;
    const morphOpacity = morph ? getComputedStyle(morph).opacity : "0";
    animations.current.forEach((animation) => animation.cancel());
    // expandFrames now returns sampled frames with explicit
    // offsets (see its corner-morph note): reversing the ARRAY is
    // not enough — each frame's offset must mirror too, or WAAPI
    // gets descending offsets and drops the animation. The sampled
    // close then retraces the open's per-corner radius morph in
    // reverse, landing each corner back on the origin's own radius.
    const reverseFrames: Keyframe[] = frames
      .map(({ offset, ...frame }) => ({
        ...frame,
        offset: offset == null ? undefined : 1 - offset,
      }))
      .reverse();
    reverseFrames[0] = { ...start, offset: 0 };
    // With a morph face, content and avatar face crossfade over the
    // same window (a short hold first, so the card starts shrinking
    // as itself, then gradually becomes the avatar; the face is fully
    // opaque for the final settle into the disc). Closing mid-open,
    // the face is already partly visible — start from its current
    // opacity with no hold so nothing pops.
    const morphMidOpen = Number.parseFloat(morphOpacity) > 0.05;
    const fadeDelay = morph && !morphMidOpen ? 40 : 0;
    const fadeDuration = morph ? 130 : Math.round(120 / 1.5);
    animations.current = [
      panel.animate(reverseFrames, {
        duration: slideFromBottom ? SHEET_SLIDE_CLOSE_MS : EXPAND_CLOSE_MS,
        // Same double-easing fix as the open above: the sampled
        // frames carry the curve; WAAPI must not apply it again.
        easing: slideFromBottom ? EXPAND_EASING : "linear",
        fill: "forwards",
      }),
      ...(!slideFromBottom && contentRef.current
        ? [
            contentRef.current.animate(
              [{ opacity: contentOpacity }, { opacity: 0 }],
              {
                delay: fadeDelay,
                duration: fadeDuration,
                easing: morph ? "ease-in-out" : undefined,
                fill: "both" as FillMode,
              },
            ),
          ]
        : []),
      ...(morph
        ? [
            morph.animate([{ opacity: morphOpacity }, { opacity: 1 }], {
              delay: fadeDelay,
              duration: fadeDuration,
              easing: "ease-in-out",
              // Both fills: hold the starting opacity through the
              // delay, then hold the avatar face opaque until the
              // sheet unmounts on the disc.
              fill: "both" as FillMode,
            }),
          ]
        : []),
    ];
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [closing]);
}

function taskPanelFrames(panel: HTMLElement, taskId: number): Keyframe[] {
  const card = taskCardElement(taskId);
  const source = card?.getBoundingClientRect();
  const viewport = card?.closest("[data-message-scroll-content]")?.parentElement?.parentElement?.getBoundingClientRect();
  const target = panel.getBoundingClientRect();
  if (!source?.width || !source.height ||
    source.bottom <= Math.max(0, viewport?.top ?? 0) ||
    source.top >= Math.min(window.innerHeight, viewport?.bottom ?? window.innerHeight)) {
    // Source card off-screen: no rect to grow from, fade in place —
    // shadow still eases in with the fade instead of appearing whole.
    return [
      { opacity: 0, boxShadow: TASK_PANEL_SHADOW_TRANSPARENT },
      { opacity: 1, boxShadow: TASK_PANEL_SHADOW },
    ];
  }

  const x = source.left + (source.width - target.width) / 2 - target.left;
  const y = source.top + (source.height - target.height) / 2 - target.top;
  const sx = source.width / target.width;
  const sy = source.height / target.height;
  return [
    {
      transform: `translate(${x}px, ${y}px) scale(${sx}, ${sy})`,
      // Counter-scaled so the visible corner matches the card's 16px
      // radius at the start, then morphs to the panel's 26px.
      borderRadius: `${16 / sx}px / ${16 / sy}px`,
      boxShadow: TASK_PANEL_SHADOW_TRANSPARENT,
      opacity: 1,
    },
    { transform: "none", borderRadius: "26px", boxShadow: TASK_PANEL_SHADOW, opacity: 1 },
  ];
}

const BACKDROP_BLUR_MAX_PX = 15;

function animateTaskPanel(
  panel: HTMLElement,
  dialog: HTMLDialogElement,
  frames: Keyframe[],
  blurFrames: Keyframe[],
  timing: KeyframeAnimationOptions,
) {
  const panelAnimation = panel.animate(frames, timing);
  const backdropAnimation = dialog.animate(blurFrames, timing);
  // Share the same timeline origin so the blur follows the eased panel progress.
  const startTime = document.timeline.currentTime;
  panelAnimation.startTime = startTime;
  backdropAnimation.startTime = startTime;
  return [panelAnimation, backdropAnimation];
}

// Panel background morph (CEO, 2026-12-16): the details window
// grows out of a task card whose background is translucent on the
// mobile drawer (--surface-2 at 50% + 20px backdrop blur) and
// solid elsewhere, while the window itself is opaque --surface.
// Animate backgroundColor between the two states on the same
// duration/easing as the geometry so the flying window starts as
// the card's glass and lands as the opaque panel (reverse on
// close). Colours are resolved to rgba() here because WAAPI
// cannot interpolate var()/color-mix() keyframe values.
function themeColorRgba(varName: string, alpha: number): string {
  const raw = getComputedStyle(document.documentElement)
    .getPropertyValue(varName)
    .trim();
  const hex = /^#([0-9a-f]{6})$/i.exec(raw);
  if (!hex) return raw;
  const n = Number.parseInt(hex[1]!, 16);
  return `rgba(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}, ${alpha})`;
}
function taskCardBgRgba(fromSidebar: boolean): string {
  // Mobile drawer cards are glass (50%); desktop sidebar and chat
  // cards are solid --surface-2.
  return themeColorRgba(
    "--surface-2",
    fromSidebar && isBottomSheetViewport() ? 0.5 : 1,
  );
}

function TaskDetails({ task, members, onClose, onRework, expandOrigin = null }: {
  task: Task;
  members: Member[];
  messages: Message[];
  onClose: () => void;
  onRework: (task: Task) => void;
  // Task 129: rect of the sidebar recent-task card that was tapped.
  // Sidebar cards carry no data-task-card marker (that is the chat
  // card's), so taskPanelFrames could not find them and the window
  // only faded in; with the captured origin it grows out of the
  // sidebar card and shrinks back into it, like every other card.
  expandOrigin?: ExpandOrigin | null;
}) {
  const details = useQuery({
    queryKey: ["taskDetails", task.id, task.updatedAt],
    queryFn: () => api.getTaskDetails({ taskId: task.id }),
  });
  // Linked messages / stage events can land while this window is
  // open without moving task.updatedAt (the key above) — ride the
  // change stamp so the open window refreshes on its own.
  useRefreshOnChangeStamp(["taskDetails"]);
  const detail = details.data?.detail ?? task.detail;
  const dispatch = details.data?.dispatchContext ?? task.dispatchContext;
  const detailStatus = details.isPending ? "正在加载…" : details.isError ? "详情加载失败" : null;
  const dialog = useRef<HTMLDialogElement>(null);
  const panel = useRef<HTMLElement>(null);
  const scrim = useRef<HTMLDivElement>(null);
  const content = useRef<HTMLDivElement>(null);
  const animations = useRef<Animation[]>([]);
  const closing = useRef(false);
  const assignee = members.find((member) => member.id === task.assigneeId);
  useLayoutEffect(() => {
    const modal = dialog.current!;
    modal.showModal();
    if (!window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      animations.current = [
        ...animateTaskPanel(
          panel.current!, modal,
          (expandOrigin && expandFrames(panel.current!, expandOrigin)) ||
            taskPanelFrames(panel.current!, task.id),
          [{ backdropFilter: "blur(0px)" }, { backdropFilter: `blur(${BACKDROP_BLUR_MAX_PX}px)` }],
          // iOS-like non-linear ease: quick lift-off, long soft
          // settle. Sidebar path uses expandFrames' sampled
          // keyframes, which already bake this easing in — passing
          // it to WAAPI too double-applied it and the window popped
          // open (same root cause as the full-text popup, CEO
          // report 2026-12-16). Chat-card frames are two plain
          // keyframes and keep the WAAPI easing.
          {
            duration: EXPAND_OPEN_MS,
            easing: expandOrigin ? "linear" : EXPAND_EASING,
          },
        ),
        // Background morph: card glass (50% on the mobile drawer)
        // → opaque panel, same duration and curve as the geometry.
        panel.current!.animate(
          [
            { backgroundColor: taskCardBgRgba(expandOrigin != null) },
            { backgroundColor: themeColorRgba("--surface", 1) },
          ],
          { duration: EXPAND_OPEN_MS, easing: EXPAND_EASING, fill: "backwards" },
        ),
        // Content fades in once the window is mostly grown, so text
        // doesn't ride the whole scale-up squeezed inside the card.
        content.current!.animate([{ opacity: 0 }, { opacity: 1 }], {
          delay: Math.round(150 / 1.5), duration: Math.round(200 / 1.5), easing: "ease-out", fill: "backwards",
        }),
      ];
    }
    return () => {
      animations.current.forEach((animation) => animation.cancel());
      modal.close();
    };
  }, [task.id]);

  async function close() {
    if (closing.current) return;
    closing.current = true;
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (!reduced) {
      const surface = panel.current!;
      const body = content.current!;
      const current = getComputedStyle(surface);
      // Capture the live shadow too: closing mid-open must continue
      // from the shadow's current alpha, not jump to the resting one.
      const start = {
        transform: current.transform,
        borderRadius: current.borderRadius,
        boxShadow: current.boxShadow,
        opacity: current.opacity,
      };
      const modal = dialog.current!;
      const backdropFilter = getComputedStyle(modal).backdropFilter;
      const bodyOpacity = getComputedStyle(body).opacity;
      animations.current.forEach((animation) => animation.cancel());
      const frames =
        (expandOrigin && expandFrames(surface, expandOrigin)) ||
        taskPanelFrames(surface, task.id);
      const reverseFrames: Keyframe[] = frames.map(({ offset, ...frame }) => ({
        ...frame, offset: offset == null ? undefined : 1 - offset,
      })).reverse();
      reverseFrames[0] = { ...start, offset: 0 };
      animations.current = [
        ...animateTaskPanel(
          surface, modal, reverseFrames,
          [{ backdropFilter }, { backdropFilter: "blur(0px)" }],
          // Same curve family as opening, a touch quicker; the
          // reversed frames fade the shadow alpha back to 0 as the
          // window shrinks into the card. Linear for the sampled
          // sidebar frames (easing already baked in), as on open.
          {
            duration: EXPAND_CLOSE_MS,
            easing: expandOrigin ? "linear" : EXPAND_EASING,
            fill: "forwards",
          },
        ),
        // Background morph in reverse: opaque panel → card glass
        // (50% on the mobile drawer), synced with the shrink.
        surface.animate(
          [
            { backgroundColor: current.backgroundColor },
            { backgroundColor: taskCardBgRgba(expandOrigin != null) },
          ],
          { duration: EXPAND_CLOSE_MS, easing: EXPAND_EASING, fill: "forwards" },
        ),
        body.animate([{ opacity: bodyOpacity }, { opacity: 0 }], { duration: Math.round(120 / 1.5), fill: "forwards" }),
      ];
      try {
        await animations.current[0]!.finished;
      } catch {
        return;
      }
    }
    dialog.current?.close();
    // Sidebar-opened details return focus to the page as-is; the
    // chat card's trigger is a different element (possibly off-screen
    // behind the drawer), so only the chat-card path refocuses it.
    if (!expandOrigin) {
      taskCardElement(task.id)?.querySelector<HTMLButtonElement>(".task-card-details-trigger")?.focus({ preventScroll: true });
    }
    onClose();
  }

  return createPortal(
    <dialog
      ref={dialog}
      className="task-details-dialog"
      style={{ backdropFilter: `blur(${BACKDROP_BLUR_MAX_PX}px)` }}
      aria-labelledby="task-details-title"
      onKeyDown={(event) => {
        if (event.key === "Escape") {
          event.preventDefault();
          event.stopPropagation();
          void close();
        }
      }}
      onCancel={(event) => {
        event.preventDefault();
        void close();
      }}
      onClick={(event) => {
        if (event.target === event.currentTarget || event.target === scrim.current) void close();
      }}
    >
      <div ref={scrim} className="task-details-scrim" aria-hidden="true" />
      <section ref={panel} className="task-details-panel">
        <div ref={content} className="task-details-content">
          <header className="task-details-header">
            <span>任务详情</span>
            <button type="button" className="pressable task-details-close" aria-label="关闭任务详情" autoFocus onClick={() => void close()}>
              <X size={19} />
            </button>
          </header>
          <div className="task-details-scroll" tabIndex={0} aria-label="任务详情内容">
            <h2 id="task-details-title">{task.title}</h2>
            <dl className="task-details-meta">
              <div><dt>承接部门</dt><dd>{assignee?.department || "暂无记录"}</dd></div>
              <div><dt>承接人</dt><dd>{assignee?.name ?? (task.assigneeId == null ? "待分派" : "暂无记录")}</dd></div>
              <div><dt>当前状态</dt><dd><TaskStatusLabel status={task.status} /></dd></div>
              <div><dt>当前进度</dt><dd>{task.progress}%</dd></div>
              {/* Auto-accept countdown (task 101): lives here in the
                  details window only — the card no longer shows it.
                  Renders nothing unless the task is 待验收 with
                  auto-acceptance on. */}
              {task.status === "reviewing" && task.autoAcceptAt != null && (
                <div><dt>自动验收</dt><dd><AutoAcceptHint task={task} /></dd></div>
              )}
            </dl>
            {/* Action row (task 100): same strip as the chat card —
                status pill · 通过 · 返工 at one height, under the
                meta grid. */}
            <div className="mt-3">
              <TaskActionRow task={task} onRework={onRework} />
            </div>
            <section className="task-details-section">
              <h3>任务输入</h3>
              <p className="task-details-text">{detail.trim() ? detail : detailStatus ?? "暂无任务说明"}</p>
            </section>
            <section className="task-details-section">
              <h3>派发上下文</h3>
              {dispatch ? (
                <dl className="task-dispatch-context">
                  <div><dt>相关上下文</dt><dd className="task-details-text">{dispatch.context}</dd></div>
                  <div><dt>员工卡</dt><dd className="task-details-text">{dispatch.employeeCard}</dd></div>
                  <div><dt>口令集</dt><dd className="task-details-text">{dispatch.commands}</dd></div>
                  <div><dt>派发发言</dt><dd className="task-details-text">{dispatch.gmMessage}</dd></div>
                </dl>
              ) : <p className="task-details-text">{detailStatus ?? "暂无记录"}</p>}
            </section>
          </div>
        </div>
      </section>
    </dialog>,
    document.body,
  );
}

/* ---------------------------- typing indicator ---------------------------- */
// The human-like typing rhythm lives entirely in the app. A signal from
// the GM only says "this member started on that message at that time";
// the indicator then alternates on its own: a typing stretch of ~2–4s
// (three dots breathing), then a thinking pause of at least 3s (dots
// settled, faint). The alternation continues until the member's real
// message lands (CEO rule, 2026-12-10: the signal persists until the
// reply arrives); a 10-minute safety cap keeps a signal whose reply
// never comes from hanging forever. A signal is only ever shown when
// it arrived within 15 seconds of the triggering message, and the
// member's real message removes it instantly (the parent stops
// rendering it).
// Every signal renders as its member himself (CEO, 2026-12-14): a
// signal carrying an internal handler number is a Muse subprocess
// at work, and the indicator shows Muse — his avatar, name and the
// typing dots — exactly like a member's own signal. The parent filters assistant signals out entirely.

type TypingSignal = State["typingSignals"][number];

const TypingIndicator = memo(function TypingIndicator({
  signal,
  member,
  exiting = false,
  onExited,
}: {
  signal: TypingSignal;
  member: Member;
  exiting?: boolean;
  onExited?: (id: number) => void;
}) {
  const displayName = member.name;
  const displayDeptTitle = `${member.department} ${member.title}`;
  const [phase, setPhase] = useState<"typing" | "paused">("typing");
  // Entrance/exit (task 171, CEO 2026-12-13): the indicator used to
  // snap into the stream at full height with only a fade — the
  // viewport pinned to the new bottom in the same commit, so the
  // whole interface teleported up by the row's height and the
  // typing row appeared in the space it had just vacated. Now it
  // opens like a new message row: height 0 → natural (pinned to 0
  // synchronously in this layout effect, task 171's rule — a WAAPI
  // fill alone bites a frame late, after the pin), the viewport's
  // resize reconcile slides the stream up frame by frame while
  // following, and the avatar/name/bubble fade-rise in a beat
  // later. Leaving is the mirror image: TimelineRows keeps a
  // removed signal mounted as `exiting`, the row collapses to 0,
  // and only then unmounts — a reply landing (or a terminal stage
  // extinguishing the signal) no longer drops the stream by the
  // row's height in one frame either.
  // The root is a real timeline row (data-row-id, same shell
  // treatment as MessageRowShell): TimelineViewport.commit()
  // collects and individually observes it, so its growth reconciles
  // through the same anchor/follow machinery as a message row —
  // including the rAF smooth follow — instead of only surfacing as
  // an anonymous content resize. The key is namespaced so it can
  // never collide with a message row key.
  const rootRef = useRef<HTMLDivElement>(null);
  const innerRef = useRef<HTMLDivElement>(null);
  const enterAnimRef = useRef<Animation | null>(null);
  useLayoutEffect(() => {
    const el = rootRef.current;
    // Never replay the entrance on the exiting copy: TimelineRows
    // re-mounts a removed signal as `exiting` (it leaves the active
    // list for a commit first), so this mount effect runs again on
    // the way out — pressing the height to 0 here made the exit
    // effect below measure 0 and unmount instantly, and the smooth
    // collapse never played (task 171, CEO report 2026-12-13:
    // typing vanished in the same poll the task card + reply
    // landed). The exiting row starts at natural height and the
    // exit effect collapses it.
    if (exiting || !el || prefersReducedMotion() || typeof el.animate !== "function") return;
    const height = el.getBoundingClientRect().height;
    if (!(height > 0)) return;
    el.style.overflow = "hidden";
    el.style.height = "0px";
    const grow = el.animate(
      [{ height: "0px" }, { height: `${height}px` }],
      {
        duration: Math.round(Math.min(520, Math.max(300, 260 + height * 0.35))),
        easing: "cubic-bezier(0.32, 0.72, 0.24, 1)",
        fill: "backwards",
      },
    );
    enterAnimRef.current = grow;
    grow.onfinish = () => {
      if (enterAnimRef.current === grow) enterAnimRef.current = null;
      el.style.overflow = "";
      el.style.height = "";
    };
    const rise = innerRef.current?.animate(
      [
        { opacity: 0, transform: "translateY(10px)" },
        { opacity: 1, transform: "translateY(0px)" },
      ],
      {
        duration: 380,
        delay: MESSAGE_POP_DELAY_MS,
        easing: "cubic-bezier(0.22, 1, 0.36, 1)",
        fill: "backwards",
      },
    );
    return () => {
      grow.cancel();
      rise?.cancel();
      el.style.overflow = "";
      el.style.height = "";
    };
    // Mount only: a signal's entrance plays once.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useLayoutEffect(() => {
    if (!exiting) return;
    const el = rootRef.current;
    const done = () => onExited?.(signal.id);
    if (!el || prefersReducedMotion() || typeof el.animate !== "function") {
      done();
      return;
    }
    enterAnimRef.current?.cancel();
    enterAnimRef.current = null;
    const height = el.getBoundingClientRect().height;
    if (!(height > 0)) {
      done();
      return;
    }
    el.style.overflow = "hidden";
    el.style.height = `${height}px`;
    const shrink = el.animate(
      [{ height: `${height}px` }, { height: "0px" }],
      {
        duration: 320,
        easing: "cubic-bezier(0.32, 0.72, 0.24, 1)",
        fill: "forwards",
      },
    );
    const fade = innerRef.current?.animate(
      [{ opacity: 1 }, { opacity: 0 }],
      { duration: 200, easing: "ease-out", fill: "forwards" },
    );
    let settled = false;
    const settle = () => {
      if (settled) return;
      settled = true;
      done();
    };
    shrink.onfinish = settle;
    // A cancelled animation (hidden page, unmount race) must not
    // strand the exiting row in the stream.
    const timer = window.setTimeout(settle, 450);
    return () => {
      window.clearTimeout(timer);
      shrink.cancel();
      fade?.cancel();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [exiting]);

  useEffect(() => {
    let timer: number | undefined;
    const typeMs = 2000 + ((signal.id * 733) % 2000);
    const pauseMs = 3000 + ((signal.id * 517) % 1500);
    const cycle = (typing: boolean) => {
      if (document.visibilityState !== "visible") return;
      setPhase(typing ? "typing" : "paused");
      timer = window.setTimeout(() => cycle(!typing), typing ? typeMs : pauseMs);
    };
    const sync = () => {
      window.clearTimeout(timer);
      cycle(true);
    };
    sync();
    document.addEventListener("visibilitychange", sync);
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener("visibilitychange", sync);
    };
  }, [signal.id]);

  return (
    <div ref={rootRef} data-row-id={`typing-${signal.id}`} style={timelineRowStyle}>
    <div ref={innerRef} className="flex justify-start px-3 py-[3px]">
      <div className="mr-2 w-9 shrink-0">
        <Avatar member={member} size={36} />
      </div>
      <div className="flex flex-col items-start">
        <p className="mb-0.5 ml-1 text-xs" style={{ color: "var(--dim)" }}>
          {displayName} · {displayDeptTitle}
        </p>
        <div
          className="flex items-center gap-1.5 px-3.5"
          style={{
            background: "var(--bubble-in)",
            borderRadius: 20,
            borderTopLeftRadius: 4,
            height: 34,
          }}
          role="status"
          aria-label={`${displayName} 正在输入中`}
        >
          <span className={`flex items-center gap-1 ${phase === "paused" ? "typing-dots-paused" : ""}`}>
            <span className="typing-dot" />
            <span className="typing-dot" />
            <span className="typing-dot" />
          </span>
        </div>
      </div>
    </div>
    </div>
  );
}, (previous, next) =>
  previous.signal === next.signal &&
  previous.exiting === next.exiting &&
  previous.member.id === next.member.id &&
  previous.member.name === next.member.name &&
  previous.member.department === next.member.department &&
  previous.member.title === next.member.title &&
  previous.member.role === next.member.role &&
  previous.member.avatarBlobKey === next.member.avatarBlobKey,
);

/* ---------------------------- media display box ---------------------------- */
// Chat images and videos render inside a display box, the way mature IM
// apps (WeChat / Telegram / iMessage) handle media: the media keeps its
// natural aspect ratio — never stretched — clamped to a box ratio range.
// The widest box ratio is 2.35:1 (cinema width) and the tallest is 1:2, so
// 21:9 (2.33), 16:9, 4:3 and vertical 9:16 (0.5625) all display in full,
// while panoramas wider than 2.35:1 and long screenshots taller than 1:2
// are center-cropped to the box edge (images get a 「查看原图」 hint).
// Tapping always opens the viewer/player with the complete original.
const MEDIA_RATIO_MAX = 2.35;
const MEDIA_RATIO_MIN = 0.5;
const MEDIA_BOX_MAX_W = 320;
const MEDIA_BOX_MAX_H = 420;

type NaturalSize = { w: number; h: number };

// Measured natural sizes, cached by media URL for the page's lifetime.
// A media component that remounts (list churn around it) starts from
// its true ratio immediately instead of snapping back to the fallback
// ratio and resizing again when the load event fires — that snap was a
// visible height flicker in every row below the media.
const naturalSizeCache = new Map<string, NaturalSize>();
// Persisted across opens (v0.1.1211-7): a media box that starts at the
// fallback ratio and resizes on load is a first-screen jump source, so
// measured sizes survive in localStorage and the next open renders the
// final geometry immediately. Bounded: oldest entries drop past 400.
const NATURAL_SIZE_STORE_KEY = "musekong-media-sizes-v1";
// Poison guard (CEO report, 2026-12-15): a stored size is trusted
// only when both dimensions are plausibly a real image. The CEO's
// desktop profile carried a 2x2 entry under an original's blob key
// (written by an earlier build generation); the viewer pinned its
// slide box to min(2px, …) = 2px, so the thumbnail and the loading
// original were squeezed into a 2px dot at screen centre for the
// whole download — and on his link the multi-MB original stays "in
// flight" long enough that the dot looked permanent. Every fresh-
// profile test passed because the poison lives in localStorage,
// not in code or data. Real content in this app is never smaller:
// stored thumbnails are up to 640px on the long side and originals
// are larger still, so anything under 16px on either side is a
// spacer/placeholder measurement, not an image size. Filtering at
// BOTH ends — hydration drops stored poison (the profile heals on
// the next open, no manual cache clearing) and the writer refuses
// to record a new one.
const MIN_PLAUSIBLE_NATURAL_PX = 16;
function isPlausibleNaturalSize(size: NaturalSize | null | undefined): boolean {
  return (
    !!size &&
    size.w >= MIN_PLAUSIBLE_NATURAL_PX &&
    size.h >= MIN_PLAUSIBLE_NATURAL_PX
  );
}
try {
  const raw = window.localStorage.getItem(NATURAL_SIZE_STORE_KEY);
  if (raw) {
    for (const [url, size] of Object.entries(JSON.parse(raw) as Record<string, NaturalSize>)) {
      if (isPlausibleNaturalSize(size)) naturalSizeCache.set(url, size);
    }
  }
} catch { /* storage unavailable: session cache only */ }
function rememberNaturalSize(url: string, size: NaturalSize) {
  if (!isPlausibleNaturalSize(size)) return;
  naturalSizeCache.set(url, size);
  try {
    const entries = [...naturalSizeCache.entries()].slice(-400);
    window.localStorage.setItem(NATURAL_SIZE_STORE_KEY, JSON.stringify(Object.fromEntries(entries)));
  } catch { /* quota/private mode: ignore */ }
}

function mediaBox(
  natural: NaturalSize | null,
  fallbackRatio: number,
): { width: number; ratio: number; cropped: boolean } {
  const ratio =
    natural && natural.w > 0 && natural.h > 0 ? natural.w / natural.h : fallbackRatio;
  const clamped = Math.max(MEDIA_RATIO_MIN, Math.min(MEDIA_RATIO_MAX, ratio));
  let width = Math.min(MEDIA_BOX_MAX_W, natural ? natural.w : MEDIA_BOX_MAX_W);
  if (width / clamped > MEDIA_BOX_MAX_H) width = Math.round(MEDIA_BOX_MAX_H * clamped);
  return { width, ratio: clamped, cropped: natural != null && Math.abs(ratio - clamped) > 0.01 };
}

function mediaSource(media: Media) {
  return { key: media.blobKey || media.url || "", url: media.url || "",
    size: media.sizeBytes, mime: media.mime, image: media.kind === "image" };
}

function EmptyImage({ failed }: { failed?: boolean } = {}) {
  return (
    <span aria-hidden="true" data-image-placeholder=""
      className="pointer-events-none absolute inset-0 flex items-center justify-center"
      style={{ background: "rgba(128,128,128,0.2)", color: "var(--dim)" }}>
      <ImageIcon size={28} />
      {failed && <span className="absolute bottom-2 text-xs">点按查看原图</span>}
    </span>
  );
}

// Vertical chat clipping and horizontal gallery clipping are independent.
// An expanded chat root alone cannot see through a nested overflow strip.
function useTimelineImage(media: Media) {
  const ref = useRef<HTMLButtonElement>(null);
  const [tier, setTier] = useState<"visible" | "background" | null>(null);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el || typeof IntersectionObserver === "undefined") {
      setTier("visible");
      return;
    }
    const strip = el.closest("[data-image-strip]");
    const chat = el.closest(".chat-scrollbar");
    let visible = false, vertical = false, horizontal = !strip;
    const update = () => setTier(visible ? "visible" : vertical && horizontal ? "background" : null);
    function observe(target: Element, root: Element | null, rootMargin: string, set: (value: boolean) => void) {
      const observer = new IntersectionObserver(entries => {
        for (const entry of entries) set(entry.isIntersecting);
        update();
      }, { root, rootMargin });
      observer.observe(target);
      return observer;
    }
    const observers = [
      observe(el, chat, "0px", value => visible = value),
      observe(strip || el, chat, "600px", value => vertical = value),
    ];
    if (strip) observers.push(observe(el, strip, "360px", value => horizontal = value));
    return () => observers.forEach(observer => observer.disconnect());
  }, []);
  const source = media.thumbUrl
    ? { key: media.thumbBlobKey || media.thumbUrl, url: media.thumbUrl, image: true }
    : media.kind === "video" ? videoPoster(viewerMediaKey(media)) : mediaSource(media);
  const image = useMedia(source, tier && media.kind === "video" && !media.thumbUrl ? "cached" : tier);
  const cachedOriginal = useMedia(mediaSource(media),
    tier && media.kind === "image" && media.thumbUrl && !image.src ? "cached" : null);
  useEffect(() => {
    if (tier === "visible" && media.thumbUrl && media.kind === "image")
      return prefetchOriginalImage(mediaSource(media));
  }, [tier, media]);
  return { ref, src: image.src || cachedOriginal.src, tier, failed: image.failed };
}

function ImageMedia({
  media,
  onOpen,
}: {
  media: Media;
  onOpen: (media: Media, origin?: ExpandOrigin | null) => void;
}) {
  // The bubble renders the thumbnail (task 162): its natural size
  // is the thumbnail's, recorded under the thumbnail's own key —
  // never under the original's, or the preview would pin its box
  // to thumbnail dimensions. Aspect ratio is identical either way.
  const sizeKey = media.thumbBlobKey ?? media.blobKey ?? media.url;
  const [natural, setNatural] = useState<NaturalSize | null>(() =>
    sizeKey ? (naturalSizeCache.get(sizeKey) ?? null) : null,
  );
  const { ref, src, failed } = useTimelineImage(media);
  const box = mediaBox(natural, 4 / 3);
  const [loadedSrc, setLoadedSrc] = useState<string>();
  const imgLoaded = !!src && loadedSrc === src;
  return (
    <button
      ref={ref}
      type="button"
      aria-label={`查看图片 ${media.name}`}
      data-media-thumb={media.blobKey ?? media.url ?? media.name}
      className="pressable block overflow-hidden rounded-2xl"
      style={{
        border: "1px solid var(--border)",
        lineHeight: 0,
        background: "transparent",
        width: box.width,
        maxWidth: "100%",
      }}
      onClick={(e) => onOpen(media, captureExpandOrigin(e.currentTarget))}
    >
      <span className="relative block w-full" style={{ aspectRatio: String(box.ratio) }}>
        {!imgLoaded && <EmptyImage failed={failed} />}
        <img
          src={src ?? undefined}
          alt=""
          loading="lazy"
          draggable={false}
          className="absolute inset-0 h-full w-full object-cover"
          style={{ opacity: imgLoaded ? 1 : 0, transition: "opacity 180ms ease" }}
          onLoad={(e) => {
            setLoadedSrc(e.currentTarget.src);
            const size = {
              w: e.currentTarget.naturalWidth,
              h: e.currentTarget.naturalHeight,
            };
            if (sizeKey) rememberNaturalSize(sizeKey, size);
            setNatural(size);
          }}
        />
        {box.cropped && (
          <span
            className="absolute bottom-2 right-2 rounded-md px-1.5 py-0.5 text-[11px] text-white"
            style={{ background: "rgba(0,0,0,0.5)", lineHeight: 1.4 }}
          >
            查看原图
          </span>
        )}
      </span>
    </button>
  );
}

// A visible legacy bubble can borrow the beginning of the shared transfer.
// Stop after the first decoded frame or a bounded preview budget. The viewer
// promotes/replays those bytes instead of racing a native metadata request.
function VideoPosterFrame({ media }: { media: Media }) {
  const key = viewerMediaKey(media);
  const stream = useVideoStream(key);
  const [stop, setStop] = useState(false);
  const original = useMedia(mediaSource(media), stop ? null : canStream ? "visible" : "cached", stream.consume);
  const src = stream.src || original.src;
  const [shown, setShown] = useState<string>();
  useEffect(() => {
    if ((original.progress?.loaded ?? 0) >= 2 * 1024 ** 2) setStop(true);
  }, [original.progress]);
  return <>
    {(!src || src !== shown) && <EmptyImage />}
    {src && <video src={src} preload="auto" playsInline muted disableRemotePlayback
      className="absolute inset-0 h-full w-full object-cover"
      style={{ opacity: src === shown ? 1 : 0 }}
      onLoadedData={e => {
        const video = e.currentTarget;
        rememberNaturalSize(key, { w: video.videoWidth, h: video.videoHeight });
        rememberVideoFrame(key, video);
        setShown(src);
        setStop(true);
      }}
      onError={() => { setStop(true); setShown(undefined); }}
    />}
  </>;
}

function VideoMedia({
  media,
  onOpen,
}: {
  media: Media;
  onOpen: (media: Media, origin?: ExpandOrigin | null) => void;
}) {
  const natural = naturalSizeCache.get(viewerMediaKey(media)) ?? null;
  const box = mediaBox(natural, 16 / 9);
  const { ref, src, tier } = useTimelineImage(media);
  return (
    <div
      data-media-thumb={media.blobKey ?? media.url ?? media.name}
      className="relative overflow-hidden rounded-2xl"
      style={{ border: "1px solid var(--border)", lineHeight: 0, width: box.width, maxWidth: "100%" }}
    >
      <div className="relative w-full" style={{ aspectRatio: String(box.ratio) }}>
        {src ? <img src={src} alt="" className="absolute inset-0 h-full w-full object-cover" />
          : tier === "visible" && media.url && !media.thumbUrl
            ? <VideoPosterFrame key={viewerMediaKey(media)} media={media} /> : <EmptyImage />}
      </div>
      <button
        type="button"
        ref={ref}
        aria-label={`播放视频 ${media.name}`}
        className="absolute inset-0 flex items-center justify-center"
        onClick={(e) =>
          onOpen(media, captureExpandOrigin(e.currentTarget.parentElement))
        }
      >
        <span
          className="flex items-center justify-center rounded-full"
          style={{
            width: 52,
            height: 52,
            background: "rgba(0,0,0,0.45)",
            backdropFilter: "blur(6px)",
            color: "#fff",
          }}
        >
          <Play size={24} fill="#fff" />
        </span>
      </button>
      <span
        className="absolute bottom-2 left-2 max-w-[85%] truncate rounded-md px-1.5 py-0.5 text-[11px] text-white"
        style={{ background: "rgba(0,0,0,0.5)", lineHeight: 1.4 }}
      >
        {media.name}
      </span>
    </div>
  );
}

/* -------------------------------- media card ------------------------------- */

const MediaCard = memo(function MediaCard({
  media,
  isCeo,
  onOpen,
}: {
  media: Media;
  isCeo: boolean;
  onOpen: (media: Media, origin?: ExpandOrigin | null) => void;
}) {
  if (media.kind === "image") {
    return media.url ? (
      <ImageMedia media={media} onOpen={onOpen} />
    ) : (
      <MediaPlaceholder media={media} isCeo={isCeo} />
    );
  }
  if (media.kind === "video") {
    return media.url ? (
      <VideoMedia media={media} onOpen={onOpen} />
    ) : (
      <MediaPlaceholder media={media} isCeo={isCeo} />
    );
  }
  if (media.kind === "audio") {
    return media.url ? (
      <div
        data-media-thumb={media.blobKey ?? media.url ?? media.name}
        className="rounded-2xl px-3 py-2.5"
        style={{
          background: isCeo ? "rgba(10,132,255,0.12)" : "var(--surface)",
          border: "1px solid var(--border)",
          width: 264,
          maxWidth: "100%",
        }}
      >
        <p className="mb-1.5 flex items-center gap-1.5 truncate text-xs font-medium" style={{ color: "var(--dim-2)" }}>
          <FileText size={13} /> {media.name}
        </p>
        <button type="button" className="flex items-center gap-2 text-sm"
          onClick={e => onOpen(media, captureExpandOrigin(e.currentTarget.parentElement))}>
          <Play size={16} /> 播放音频
        </button>
      </div>
    ) : (
      <MediaPlaceholder media={media} isCeo={isCeo} />
    );
  }
  return (
    <button
      type="button"
      data-media-thumb={media.blobKey ?? media.url ?? media.name}
      className="pressable flex items-center gap-2.5 rounded-2xl px-3 py-2.5 text-left"
      style={{
        background: isCeo ? "rgba(10,132,255,0.12)" : "var(--surface)",
        border: "1px solid var(--border)",
        maxWidth: 264,
      }}
      onClick={(e) => onOpen(media, captureExpandOrigin(e.currentTarget))}
    >
      <span
        className="flex shrink-0 items-center justify-center rounded-xl"
        style={{ width: 38, height: 38, background: "var(--surface-2)", color: "var(--accent)" }}
      >
        <FileText size={19} />
      </span>
      <span className="min-w-0">
        <span className="block truncate text-sm font-medium">{media.name}</span>
        <span className="block text-xs" style={{ color: "var(--dim)" }}>
          点按打开
        </span>
      </span>
    </button>
  );
});

function MediaPlaceholder({ media, isCeo }: { media: Media; isCeo: boolean }) {
  return (
    <div
      className="flex items-center gap-2 rounded-2xl px-3 py-2.5 text-sm"
      style={{
        background: isCeo ? "rgba(10,132,255,0.12)" : "var(--surface)",
        border: "1px dashed var(--border)",
        color: "var(--dim)",
        maxWidth: 264,
      }}
    >
      <FileText size={16} /> {media.name}（附件暂不可用）
    </div>
  );
}

/* ------------------------------- message row ------------------------------ */


/* ----------------------------- stage status bar ---------------------------- */
// Per-message stage bar (CEO, 2026-12-10): under a CEO message that has
// stage events, a small timeline card shows where its handling stands.
// While processing it stays expanded and each new stage is appended as a
// new row below the previous ones — the row fades/rises in while the box
// extends downward in the same motion, and a reader at the bottom is
// kept pinned there frame by frame so the whole stream slides up with
// the extension instead of the bottom dropping below the fold. Once a
// terminal stage arrives it folds to a one-line summary (tap to reopen).
// Layout (CEO, 2026-12-10): each stage's title sits on its own line
// with the detail text on the line below it, full width; an in-progress
// title carries three wave-jumping dots behind it. No events, no bar:
// historical messages are untouched.
type StageEvent = State["stageEvents"][number];
const STAGE_LABELS: Record<string, string> = {
  triaged: "正在分析",
  dispatching: "正在派发",
  waiting: "等待回复",
  replied: "已收到回复",
  done: "处理完成",
  blocked: "已阻塞",
  no_action: "无需回应",
  attached: "已归入已有任务",
  escalated: "已通知应用外 Muse",
  spawn_failed: "派生失败",
  // Written by the program itself (task 100) when a message's spawned
  // assistant reported no stage at all within 3 minutes — the bar
  // shows the failure honestly instead of leaving silent nothing.
  no_response: "无响应",
};
const STAGE_TERMINAL = new Set(["done", "no_action", "blocked", "spawn_failed", "attached", "escalated", "no_response"]);

// Triage codes stay internal (CEO, task 93): the A/B/C classification
// is the assistant's private routing judgement and must never show in
// the group, yet assistants used to write it into stage details
// ("C新任务", "A类：纯确认，无需回应"). The spawn prompt no longer asks
// for a code; this display filter also scrubs details already stored.
// It strips a lone leading code letter (half- or full-width, optionally
// bracketed, optionally followed by 类 and/or one separator) and any
// remaining "X类" token. Ordinary text is safe: the leading strip only
// fires when the letter is NOT followed by another Latin letter or
// digit, so a detail like "Codex 已接手" keeps its first letter.
function stageDetailText(detail: string): string {
  let text = detail.trim();
  text = text.replace(
    /^[（(【\[]?\s*[ABCＡＢＣ]\s*类?\s*[）)】\]]?\s*[：:、，,．.·・＋+—\-/]?\s*(?![A-Za-z0-9Ａ-Ｚａ-ｚ０-９])/
    ,
    "",
  );
  text = text.replace(/[ABCＡＢＣ]\s*类/g, "");
  text = text.replace(/^[：:、，,．.·・＋+\s]+/, "").replace(/\s{2,}/g, " ").trim();
  return text;
}

// Three dots hopping in a wave behind an in-progress stage title
// (正在派发…), same rhythm as the 进行中 characters on a task card
// (CEO, 2026-12-10). Decorative only — the title text carries the
// meaning, so it is hidden from assistive tech.
function StageJumpDots() {
  return (
    <span aria-hidden className="stage-jump-dots">
      <span className="stage-jump-dot" />
      <span className="stage-jump-dot" />
      <span className="stage-jump-dot" />
    </span>
  );
}

// Stage-bar tuck depth (task 96 acceptance rework): half the
// triggering content's measured height, floored at 26px — always
// clear of the bubble's 20px bottom-corner arcs, even on a one-line
// bubble — and capped at 120px so a tall media card never drags the
// frame halfway up the stream. Measured with a ResizeObserver on the
// content wrapper; the first measure runs in a layout effect, before
// paint, so the bar never flashes at a wrong depth.
// The same measurement also yields the triggering bubble's own width
// (task 117, CEO 2026-12-11): the stage bar is exactly as wide as the
// bubble above it, with a 450px floor — the old fixed 360px bar sat
// visibly narrower than a wide desktop bubble (and wider than a short
// one) with no relation to either. For a text/media row the wrapper
// spans the whole message column, so the bubble width is its widest
// child's width (widthFromChildren); for the image grid the wrapper
// IS the content, so its own width is the bubble width. Measuring the
// bubble itself — not the column — keeps the bar's own width out of
// the feedback loop: a short bubble leaves the bar at its 450px floor
// extending past the bubble, a wide bubble pulls the bar to match it
// pixel for pixel.
function useStageTuck(
  ref: RefObject<HTMLDivElement | null>,
  enabled: boolean,
  widthFromChildren = false,
): { tuckPx: number; compact: boolean; bubbleWidth: number } {
  const [size, setSize] = useState({ height: 0, width: 0 });
  useLayoutEffect(() => {
    const el = ref.current;
    if (!enabled || !el) return;
    const measure = () => {
      const rect = el.getBoundingClientRect();
      const width = widthFromChildren
        ? Math.max(0, ...Array.from(el.children, (child) => child.getBoundingClientRect().width))
        : rect.width;
      setSize((prev) =>
        Math.round(prev.height) === Math.round(rect.height) &&
        Math.round(prev.width) === Math.round(width)
          ? prev
          : { height: rect.height, width },
      );
    };
    measure();
    if (typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    // A media card can resize on its own when its natural size lands;
    // watch the children too so the bar tracks the bubble, not just
    // the column around it.
    if (widthFromChildren) {
      for (const child of Array.from(el.children)) ro.observe(child);
    }
    return () => ro.disconnect();
  }, [enabled, ref, widthFromChildren]);
  const { height, width: bubbleWidth } = size;
  // Short-bubble compact tuck (CEO, 2026-12-11): a single-line bubble
  // (content ≲ 50px tall) can be much narrower than the 450px-minimum
  // bar, so the standard half-height tuck leaves a tall, wide,
  // square-cornered strip of the frame exposed to the bubble's left —
  // abrupt against the small bubble. Compact mode tucks only by the
  // bubble's own bottom-corner radius (20px): the frame's top edge
  // lands exactly where the bubble's bottom arcs end, the bar reads
  // shorter, and its top-right stays square so it still fills
  // completely under the bubble's bottom-right. The top-left corner
  // rounds off only while the bar extends past the bubble; at exactly
  // the bubble's width it stays a full square corner (task 125).
  // Anything taller keeps the half-height tuck.
  const compact = height > 0 && height <= 50;
  return {
    tuckPx: compact ? 20 : Math.min(120, Math.max(26, Math.round(height / 2))),
    compact,
    bubbleWidth,
  };
}

const StageBar = memo(function StageBar({
  events,
  tuckPx = 24,
  compact = false,
  bubbleWidth = 0,
}: {
  events: StageEvent[];
  tuckPx?: number;
  compact?: boolean;
  bubbleWidth?: number;
}) {
  // Default: ALWAYS collapsed to the one-line summary — newest stage
  // title only — whether the handling is still running or already
  // terminal (task 105, CEO 2026-12-11). The bar never auto-expands
  // and never auto-collapses: only the reader's tap on the header
  // opens the detail list (each stage a row, newest first — task 96
  // acceptance rework), and that manual choice then stands.
  const [expandedOverride, setExpandedOverride] = useState<boolean | null>(null);
  const [now, setNow] = useState(() => Date.now());
  const rootRef = useRef<HTMLDivElement>(null);
  // Task 125 (CEO, 2026-12-11): the bar's own rendered width, measured
  // so the top-left corner can tell "exactly as wide as the bubble"
  // apart from "wider than the bubble" — the 450px floor and the
  // max-w-full column cap both feed into the rendered width, so the
  // style formula alone cannot decide it (a bubble filling a narrow
  // column is the same width as the capped bar even below 450px).
  const [barWidth, setBarWidth] = useState<number | null>(null);
  useLayoutEffect(() => {
    const el = rootRef.current;
    if (!el) return;
    const measure = () => {
      const width = el.getBoundingClientRect().width;
      setBarWidth((prev) =>
        prev != null && Math.round(prev) === Math.round(width) ? prev : width,
      );
    };
    measure();
    if (typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  // Rows present at mount render settled; only a stage that arrives
  // while this bar is on screen plays the entrance (and the box
  // extension that comes with it). A remount therefore never replays.
  const [initialIds] = useState(() => new Set(events.map((ev) => ev.id)));
  // Entrance (task 169, CEO 2026-12-13): the bar used to snap into
  // existence under the bubble the moment its first stage landed.
  // Now, when it appears live, it unfolds out from under the bubble
  // — the root height opens 0 → natural on the same quint-style
  // ease as the fold, the frame fades/rises the last few pixels —
  // so the stream below slides down to make room instead of
  // jumping. The growth is scroll-synced through the viewport's
  // height track (below), not chased by the follow glide.
  // "Live" is judged by the first event's age at mount: a bar whose
  // first stage just landed animates; a bar mounted from history
  // (first paint, an older page prepended, the 显示状态条 switch
  // flipped back on over old messages, returning from background
  // long after the stage landed) renders settled and never replays.
  const [enterLive] = useState(() => {
    const firstMs = Math.min(...events.map((ev) => new Date(ev.createdAt).getTime()));
    const age = Date.now() - firstMs;
    return Number.isFinite(age) && age >= -2000 && age < 12_000;
  });
  const frameRef = useRef<HTMLDivElement>(null);
  // Entrance state machine (CEO report 2026-12-13): the unfold no
  // longer starts from height 0. The root carries marginTop:
  // -tuckPx, so at height 0 its net contribution to the row is
  // -tuckPx — the stream SHRANK by the tuck the moment the bar
  // mounted, the browser clamped scrollTop down by that much
  // (measured: a 37px drop), and the growth then had to win it
  // back: half the visible bounce. And the old target height was
  // measured in the mount commit, where the row's tuck was still
  // its unmeasured default — when the real tuck landed a frame
  // later the natural height grew past the animation's target and
  // the bar stepped up by the difference the moment the animation
  // ended. So the entrance now:
  //   armed   — root pinned to height == tuckPx (net contribution
  //             exactly 0: the bar sits fully tucked under the
  //             bubble, invisible, the stream bit-for-bit as if
  //             the bar were not there). A [tuckPx] layout effect
  //             below re-pins whenever the row's measured tuck
  //             lands, so the invariant survives the re-render.
  //   running — one frame later (tuck settled), the true natural
  //             height is measured and the root unfolds tuck →
  //             natural on the quint ease, scroll-synced through
  //             the viewport's height track (the task-182 fold
  //             mechanism): pinned, scrollTop advances by exactly
  //             the measured growth every frame on the
  //             animation's own curve, gap 0 throughout, no glide
  //             chase and no yank back. Reading history, no track
  //             is registered and the bar simply extends downward.
  const enterRef = useRef<{
    phase: "idle" | "armed" | "running" | "done";
    raf: number;
    grow: Animation | null;
    rise: Animation | null;
    stopTrack: (() => void) | null;
  }>({ phase: "idle", raf: 0, grow: null, rise: null, stopTrack: null });
  useLayoutEffect(() => {
    const root = rootRef.current;
    const frame = frameRef.current;
    if (!enterLive || prefersReducedMotion() || !root || typeof root.animate !== "function") {
      // Settled appearance (CEO report 2026-12-13): the bar lands
      // at its full height inside this commit — a snapshot that
      // brings a bar the cache seed did not have (first-ever open,
      // a stage that landed after the last cache write), a history
      // page, 显示状态条 flipping back on. That instant growth used to be
      // chased by the follow GLIDE, which lags any growth that is
      // not itself animated: the bottom gaped open by the bar's
      // height and the pin then yanked the stream back — the
      // whole chat visibly bounced a beat after opening. Arm the
      // one-shot instant pin instead: this layout effect runs
      // before the app-level commit in the same flush, so the pin
      // lands in the same commit as the growth and the gap stays
      // 0 on every painted frame.
      enterRef.current.phase = "done";
      snapTimelineToBottom();
      return;
    }
    const st = enterRef.current;
    // Task 171: collapse the detail region BEFORE measuring. Its
    // own mount effect (declared below) runs after this one, so
    // the root still carried the region's full natural height
    // here — the entrance animated toward header + detail list,
    // overshot the settled collapsed height by the whole detail
    // block, then snapped back down when the animation landed.
    const region = root.querySelector<HTMLElement>(".stage-region");
    if (region) region.style.height = "0px";
    st.phase = "armed";
    root.style.overflow = "hidden";
    root.style.height = `${tuckPx}px`;
    const start = () => {
      st.raf = 0;
      if (st.phase !== "armed") return;
      const from = root.getBoundingClientRect().height;
      root.style.height = "";
      const natural = root.getBoundingClientRect().height;
      if (!(natural > from)) {
        root.style.overflow = "";
        st.phase = "done";
        return;
      }
      root.style.height = `${from}px`;
      st.phase = "running";
      st.stopTrack = trackTimelineHeight(
        () => root.getBoundingClientRect().height,
        true,
      );
      const grow = root.animate(
        [{ height: `${from}px` }, { height: `${natural}px` }],
        { duration: 480, easing: "cubic-bezier(0.22, 1, 0.36, 1)", fill: "backwards" },
      );
      const rise = frame?.animate(
        [
          { opacity: 0, transform: "translateY(-8px)" },
          { opacity: 1, transform: "translateY(0px)" },
        ],
        { duration: 480, easing: "cubic-bezier(0.22, 1, 0.36, 1)", fill: "backwards" },
      );
      st.grow = grow;
      st.rise = rise ?? null;
      grow.onfinish = () => {
        root.style.overflow = "";
        root.style.height = "";
        st.stopTrack?.();
        st.stopTrack = null;
        st.phase = "done";
      };
    };
    st.raf = requestAnimationFrame(start);
    return () => {
      if (st.raf) cancelAnimationFrame(st.raf);
      st.raf = 0;
      st.grow?.cancel();
      st.rise?.cancel();
      st.grow = null;
      st.rise = null;
      st.stopTrack?.();
      st.stopTrack = null;
      st.phase = "idle";
      root.style.overflow = "";
      root.style.height = "";
    };
    // Mount only: the entrance arms once, when the bar first appears.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  // While armed (the frame before the unfold starts), keep the
  // root pinned at the CURRENT tuck: the row's measured tuck lands
  // in a synchronous re-render before the first paint, and the
  // invariant height == tuckPx (net contribution 0) must hold for
  // the value that actually paints, not the mount commit's default.
  useLayoutEffect(() => {
    if (enterRef.current.phase !== "armed") return;
    const root = rootRef.current;
    if (root) root.style.height = `${tuckPx}px`;
  }, [tuckPx]);
  const sorted = useMemo(() => [...events].sort((a, b) => a.id - b.id), [events]);
  const first = sorted[0];
  const last = sorted[sorted.length - 1];
  const terminal = last ? STAGE_TERMINAL.has(last.stage) : false;
  const expanded = expandedOverride ?? false;
  const detailIds = useMemo(() => sorted.filter((event) => !event.detail).map((event) => event.id), [sorted]);
  const details = useQuery({
    queryKey: ["stageDetails", first?.messageId, detailIds],
    enabled: expanded && first != null && detailIds.length > 0,
    queryFn: () => api.getStageDetails({ messageId: first!.messageId, eventIds: detailIds }),
    staleTime: Infinity,
    placeholderData: (previous) => previous,
  });
  const detailById = useMemo(() => new Map(details.data?.map((event) => [event.id, event.detail])),
    [details.data]);

  // Fold/unfold animation (CEO, 2026-12-10): the detail region's
  // height is animated frame by frame from its measured pixel height
  // (Web Animations API), not by a CSS grid-rows transition — the
  // grid 0fr->1fr transition does not animate in the phone WebView,
  // so the region used to snap open/shut. Expand eases out quint-
  // style (fast start, long soft landing); collapse is a touch
  // quicker with a gentler ease, and the inner rows fade/slide a few
  // pixels with it. Height lives outside React's style prop so a
  // re-render never stomps a running animation; it settles back to
  // auto (expanded) or 0 (collapsed) when the animation lands, so
  // new stage rows can still extend the box on their own.
  const regionRef = useRef<HTMLDivElement>(null);
  const regionInnerRef = useRef<HTMLDivElement>(null);
  const prevExpandedRef = useRef(expanded);
  const regionAnimRef = useRef<Animation | null>(null);
  const innerAnimRef = useRef<Animation | null>(null);
  const [detailVisible, setDetailVisible] = useState(expanded);
  useLayoutEffect(() => {
    const region = regionRef.current;
    if (region) region.style.height = expanded ? "auto" : "0px";
    // Mount only: later height changes are the toggle effect's job.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => {
    if (terminal) return;
    let timer: number | undefined;
    const sync = () => {
      window.clearInterval(timer);
      if (document.visibilityState !== "visible") return;
      setNow(Date.now());
      timer = window.setInterval(() => setNow(Date.now()), 1000);
    };
    sync();
    document.addEventListener("visibilitychange", sync);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", sync);
    };
  }, [terminal]);
  useLayoutEffect(() => {
    if (prevExpandedRef.current === expanded) return;
    prevExpandedRef.current = expanded;
    const region = regionRef.current;
    const inner = regionInnerRef.current;
    if (!region || !inner) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      regionAnimRef.current?.cancel();
      innerAnimRef.current?.cancel();
      region.style.height = expanded ? "auto" : "0px";
      setDetailVisible(expanded);
      return;
    }
    const from = region.getBoundingClientRect().height;
    const natural = inner.getBoundingClientRect().height;
    const fromOpacity = Number.parseFloat(
      window.getComputedStyle(inner).opacity,
    );
    const to = expanded ? natural : 0;
    setDetailVisible(true);
    regionAnimRef.current?.cancel();
    innerAnimRef.current?.cancel();
    region.style.height = `${from}px`;
    // Scroll sync for the fold (task 182, CEO 2026-12-13): hand
    // the running height animation to the timeline viewport before
    // it starts. Pinned to the bottom, the viewport now moves
    // scrollTop by exactly the region's measured height change
    // every frame — the same curve the region itself grows on —
    // so the bottom stays put while the stream rolls up (the old
    // follow glide ran on a different curve/duration from a
    // coarse first resize step: the growth first outran it and
    // the stream drifted up, then the pin yanked it back — the
    // visible bounce). Reading history, the viewport freezes
    // scrollTop for the fold's duration and the region simply
    // extends downward. Released when the animation lands; a
    // reverse tap's cleanup releases it too, and that tap's own
    // effect run starts a fresh sync from the current height.
    const stopHeightTrack = trackTimelineHeight(
      () => region.getBoundingClientRect().height,
    );
    const duration = expanded ? 520 : 440;
    const easing = expanded
      ? "cubic-bezier(0.22, 1, 0.36, 1)"
      : "cubic-bezier(0.32, 0.72, 0.24, 1)";
    const anim = region.animate(
      [{ height: `${from}px` }, { height: `${to}px` }],
      { duration, easing, fill: "forwards" },
    );
    regionAnimRef.current = anim;
    const innerAnim = inner.animate(
      expanded
        ? [
            {
              opacity: Number.isFinite(fromOpacity) ? fromOpacity : 0.3,
              transform: "translateY(-7px)",
            },
            { opacity: 1, transform: "translateY(0px)" },
          ]
        : [
            {
              opacity: Number.isFinite(fromOpacity) ? fromOpacity : 1,
              transform: "translateY(0px)",
            },
            { opacity: 0, transform: "translateY(-7px)" },
          ],
      {
        duration: expanded ? duration : Math.round(duration * 0.78),
        easing,
        fill: "forwards",
      },
    );
    innerAnimRef.current = innerAnim;
    let superseded = false;
    anim.finished
      .then(() => {
        if (superseded) return;
        region.style.height = expanded ? "auto" : "0px";
        anim.cancel();
        innerAnim.cancel();
        if (!expanded) setDetailVisible(false);
        stopHeightTrack?.();
      })
      .catch(() => {
        // Cancelled by a reverse tap; that tap's effect owns it now.
      });
    return () => {
      superseded = true;
      stopHeightTrack?.();
    };
  }, [expanded]);
  if (!first || !last) return null;
  const startMs = new Date(first.createdAt).getTime();
  const endMs = terminal ? new Date(last.createdAt).getTime() : now;
  const totalSecs = Math.max(0, Math.round((endMs - startMs) / 1000));
  // The bar shows only the stage itself (CEO, 2026-12-14): no handler
  // name or number — it is simply this message's handling progress.
  const label = STAGE_LABELS[last.stage] ?? last.stage;
  const headerLabel = label;
  const headerDetail =
    terminal && last.stage !== "done" && last.detail
      ? stageDetailText(last.detail) || null
      : null;
  // Task 125 (CEO, 2026-12-11): when the bar is exactly as wide as the
  // bubble above it, its top-left corner is a FULL square corner
  // (radius 0) — even in compact short-bubble mode, whose 18px rounded
  // top-left otherwise peeks out below the bubble's bottom-left arc as
  // a small stray radius, breaking the "extends straight out from
  // under the bubble" read. Only a bar WIDER than its bubble (the
  // 450px floor extending past a short bubble) keeps the existing
  // rounded top-left. Before the first width measure lands, the
  // 450px-floor formula is the best guess and matches the common
  // desktop case, so there is no rounded flash.
  const sameWidthAsBubble =
    bubbleWidth > 0 &&
    (barWidth != null
      ? Math.abs(barWidth - bubbleWidth) <= 1
      : bubbleWidth >= 450);
  const topLeftRadius = compact && !sameWidthAsBubble ? 18 : 0;
  return (
    <div
      ref={rootRef}
      className="max-w-full"
      style={{
        // Width (task 117, CEO 2026-12-11): always exactly the
        // triggering bubble's measured width, floored at 450px — a
        // wide desktop bubble gets a bar just as wide, a short one
        // still gets a readable 450px tab extending past it (the
        // column's items-end/items-start keeps the shared edge
        // flush with the bubble's). max-w-full above still caps the
        // bar at the message column (.bubble-cap), so on a phone or
        // a narrow window the bar stops at the column edge instead
        // of overflowing the chat.
        width: `max(450px, ${Math.round(bubbleWidth)}px)`,
        // Tucked overlap (task 96, deepened twice in its acceptance
        // reworks): the bar slides UP under the triggering bubble —
        // the negative top margin pulls it into the bubble's
        // footprint by tuckPx and zIndex 1 keeps it on the lower
        // layer (the bubble wrapper paints at zIndex 2), so the
        // frame reads as extending out from beneath the bubble.
        // tuckPx is measured by the row as HALF the triggering
        // content's height, so the frame's top edge lands in the
        // bubble's straight-walled middle section — far above its
        // 20px bottom-corner arcs, which can therefore never expose
        // the edge — and the frame's own top corners are square
        // (radius 0 below), so no rounded corner of the frame can
        // peek out anywhere either. The frame's top padding grows
        // by the same tuck, so the header title keeps its exact
        // position below the bubble's bottom edge, never covered,
        // and the bar's net layout height is unchanged by the tuck.
        marginTop: -tuckPx,
        position: "relative",
        zIndex: 1,
      }}
    >
      <div className="stage-bar-inner">
        {/* Hanging frame (task 94, tucked under the bubble in task
            96): a very light blue tab whose top edge disappears under
            the triggering message bubble. The top corners are SQUARE
            (task 96 rework: a rounded top corner still leaked a
            sliver of arc where the frame emerged beside the bubble);
            only the large bottom radii close the frame. Compact
            short-bubble mode (CEO, 2026-12-11) is the one exception,
            and only while the bar is WIDER than its bubble: the tuck
            there is only the bubble's 20px corner radius, so the
            frame's top edge ends where the bubble's arcs end and its
            far-left corner is mostly EXPOSED — that corner rounds
            (18px) so the tab reads deliberate, while the top-right
            stays square and keeps filling the whole width under the
            bubble's bottom-right arc. At exactly the bubble's width
            the top-left is a full square corner (task 125, see
            topLeftRadius above).
            --stage-bg/--stage-border carry the light/dark variants
            (dark = low-opacity blue, never glaring). */}
        <div
          ref={frameRef}
          className="px-3"
          style={{
            background: "var(--stage-bg)",
            border: "1px solid var(--stage-border)",
            borderRadius: `${topLeftRadius}px 0 18px 18px`,
            boxShadow: "0 1px 2px rgba(0,0,0,0.03)",
            color: "var(--dim-2)",
            // Task 119, restored in the task 120 rework (CEO,
            // 2026-12-11): the fixed-48px total tried in task 120
            // read far too tall, so the bar is back to its previous
            // height — the header line's breathing room above and
            // below is 3px each around the 20px-minimum row (3 + 20
            // + 3, plus the 1px borders). paddingTop still grows by
            // the tuck so the title keeps its place below the bubble.
            paddingTop: 3 + tuckPx,
            paddingBottom: 3,
          }}
        >
          <button
            type="button"
            aria-expanded={expanded}
            aria-label={expanded ? "收起阶段明细" : "展开阶段明细"}
            className="pressable stage-toggle block w-full min-w-0 text-left"
            style={{ minHeight: 20 }}
            onClick={() => {
              setExpandedOverride(!expanded);
            }}
          >
            {/* Title on its own line, detail on the line below it
                (CEO, 2026-12-10) — the title no longer eats the
                front of the line and squeezes the text behind it. */}
            <span className="flex w-full min-w-0 items-center gap-2">
            {terminal && last.stage === "done" ? (
              <CircleCheck size={15} className="shrink-0" style={{ color: "var(--green)" }} />
            ) : terminal ? (
              <span
                className="shrink-0 rounded-full"
                style={{
                  width: 7,
                  height: 7,
                  margin: "0 4px",
                  background:
                    last.stage === "blocked" || last.stage === "spawn_failed" || last.stage === "no_response"
                      ? "var(--red)"
                      : "var(--dim)",
                }}
              />
            ) : (
              <span className="stage-dot-live shrink-0" style={{ margin: "0 4px" }} />
            )}
            {/* Task 124 (CEO, 2026-12-11): the header's current-status
                line is regular weight, not semibold. */}
            <span
              className="min-w-0 shrink text-[13px] font-normal"
              style={{ color: "var(--text)" }}
            >
              {headerLabel}
              {!terminal && <StageJumpDots />}
            </span>
            <span
              className="ml-auto shrink-0 text-xs tabular-nums"
              style={{ color: "var(--dim)" }}
            >
              {terminal ? `共 ${totalSecs} 秒` : `${totalSecs} 秒`}
            </span>
            <ChevronDown
              size={14}
              className="shrink-0"
              style={{
                color: "var(--dim)",
                transform: expanded ? "rotate(180deg)" : "rotate(0deg)",
                transition: "transform 0.5s cubic-bezier(0.22, 1, 0.36, 1)",
              }}
            />
            </span>
          </button>
          <div
            ref={regionRef}
            aria-hidden={!expanded}
            className="stage-region"
            style={{
              visibility: detailVisible ? "visible" : "hidden",
              pointerEvents: expanded ? "auto" : "none",
            }}
          >
            <div ref={regionInnerRef} className="stage-region-inner">
              {/* Header detail paragraph (task 96 rework, moved in
                  the task 101 fold fix): the latest terminal stage's
                  detail line lives INSIDE the animated region, as
                  its first row — not in the header above it. It used
                  to sit inside the toggle button and ride
                  detailVisible instead: on collapse it stayed at full
                  height through the whole fold and then vanished the
                  moment the fold landed (a second, unanimated height
                  snap from 「标题＋详情」 to title-only), and on
                  expand it popped in at full height while the rows
                  were still unfolding. Inside the region its height
                  is part of the one measured fold/unfold animation,
                  so the bar goes title-only in a single motion both
                  ways. It renders whenever the detail exists — never
                  gated on detailVisible, or the toggle effect would
                  measure the region without it and snap at settle.
                  Settled-collapsed stays exactly one line: the
                  region is height 0 and hidden, paragraph included. */}
              {headerDetail && (
                <p
                  className="mt-0.5 break-words text-xs"
                  style={{
                    // Paragraph text (task 94): thinner weight, a
                    // more translucent grey, slightly tighter line
                    // spacing. Titles keep their weight and color.
                    color: "color-mix(in srgb, var(--dim) 88%, transparent)",
                    fontWeight: 300,
                    lineHeight: 1.45,
                    paddingLeft: 23,
                  }}
                >
                  {headerDetail}
                </p>
              )}
              <ul className="pt-1">
                {/* Newest first (task 96 acceptance rework): the
                    expanded list reads top-down from the latest stage
                    to the earliest, each row keeping its own title,
                    segment time and detail. Per-event values are still
                    computed from the chronological array (a stage's
                    segment runs until the NEXT stage arrives); only
                    the render order flips. The timeline adapts with
                    it: the connector line now hangs from every row
                    except the bottom one (the earliest stage), and
                    the newest stage — live dot / check / red dot,
                    full-strength title — sits at the top. */}
                {[...sorted].reverse().map((ev, ri) => {
                  const i = sorted.length - 1 - ri;
                  const evMs = new Date(ev.createdAt).getTime();
                  const next = sorted[i + 1];
                  const segSecs = next
                    ? Math.max(0, Math.round((new Date(next.createdAt).getTime() - evMs) / 1000))
                    : terminal
                      ? 0
                      : Math.max(0, Math.round((now - evMs) / 1000));
                  const isNewest = i === sorted.length - 1;
                  const isBottom = ri === sorted.length - 1;
                  const isNew = !initialIds.has(ev.id);
                  const detail = stageDetailText(ev.detail || detailById.get(ev.id) || "");
                  return (
                    <li key={ev.id} className={isNew ? "stage-row-in" : undefined}>
                      <div className="stage-row-inner">
                        <div
                          className="relative flex gap-2.5"
                          style={{ paddingBottom: isBottom ? 2 : 9 }}
                        >
                          {!isBottom && (
                            <span
                              aria-hidden
                              className="absolute"
                              style={{
                                left: 6,
                                top: 16,
                                bottom: -2,
                                width: 1,
                                background: "var(--stage-border)",
                              }}
                            />
                          )}
                          <span className="relative z-10 flex w-[13px] shrink-0 justify-center pt-[5px]">
                            {isNewest && !terminal ? (
                              <span className="stage-dot-live" />
                            ) : isNewest && ev.stage === "done" ? (
                              <CircleCheck
                                size={13}
                                style={{ color: "var(--green)", marginTop: -2 }}
                              />
                            ) : (
                              <span
                                className="rounded-full"
                                style={{
                                  width: 7,
                                  height: 7,
                                  background:
                                    isNewest &&
                                    (ev.stage === "blocked" || ev.stage === "spawn_failed" || ev.stage === "no_response")
                                      ? "var(--red)"
                                      : "var(--dim)",
                                  opacity: isNewest ? 1 : 0.55,
                                }}
                              />
                            )}
                          </span>
                          <div className="min-w-0 flex-1">
                            <div className="flex items-baseline gap-2">
                              <span
                                className="text-[13px] font-medium leading-snug"
                                style={{ color: isNewest ? "var(--text)" : "var(--dim-2)" }}
                              >
                                {STAGE_LABELS[ev.stage] ?? ev.stage}
                                {isNewest && !terminal && <StageJumpDots />}
                              </span>
                              <span
                                className="ml-auto shrink-0 text-[11px] tabular-nums"
                                style={{ color: "var(--dim)" }}
                              >
                                {segSecs} 秒
                              </span>
                            </div>
                            {detail && (
                              <p
                                className="mt-0.5 break-words text-xs"
                                style={{
                                  color:
                                    "color-mix(in srgb, var(--dim) 88%, transparent)",
                                  fontWeight: 300,
                                  lineHeight: 1.45,
                                }}
                              >
                                {detail}
                              </p>
                            )}
                          </div>
                        </div>
                      </div>
                    </li>
                  );
                })}
              </ul>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
});

const MessageRow = memo(function MessageRow({
  message,
  sender,
  isCeo,
  showName,
  showAvatar,
  task,
  taskAssignee,
  mentionNames,
  deferMarkdown,
  lazyStartupMarkdown,
  flash,
  onOpenMember,
  onAvatarMenu,
  onMessageMenu,
  onOpenMedia,
  onOpenTask,
  onReworkTask,
  onJumpTo,
  collapseLongText,
  onShowFullText,
  stageEvents,
}: {
  message: Message;
  stageEvents?: StageEvent[];
  sender: Member | undefined;
  isCeo: boolean;
  showName: boolean;
  showAvatar: boolean;
  task: Task | undefined;
  taskAssignee: Member | undefined;
  mentionNames: string[];
  deferMarkdown: boolean;
  lazyStartupMarkdown: boolean;
  collapseLongText: boolean;
  onShowFullText: (message: Message, origin?: ExpandOrigin | null) => void;
  flash: boolean;
  onOpenMember: (member: Member, origin?: ExpandOrigin | null) => void;
  onAvatarMenu: (e: { clientX: number; clientY: number }, member: Member) => void;
  onMessageMenu: (
    e: { clientX: number; clientY: number },
    message: Message,
    selectWord?: () => void,
  ) => void;
  onOpenMedia: (media: Media, origin?: ExpandOrigin | null, gallery?: Media[]) => void;
  onOpenTask: (taskId: number) => void;
  onReworkTask: (task: Task) => void;
  onJumpTo: (id: number) => void;
}) {
  // Resolve the optional word from the original press before opening the menu.
  const textBubbleRef = useRef<HTMLDivElement>(null);
  // Stage-bar tuck (task 96 rework): the bar under this row tucks up
  // by half of THIS wrapper's measured height (bubble / task card /
  // media), so its top edge hides in the content's mid-section.
  const contentWrapRef = useRef<HTMLDivElement>(null);
  const { tuckPx: stageTuck, compact: stageCompact, bubbleWidth: stageBubbleWidth } =
    useStageTuck(contentWrapRef, Boolean(stageEvents?.length), true);
  const touchPressRef = useRef(false);
  const bubbleLongPress = useLongPress(
    (x, y, el) => {
      // Task 142: the shrink played during the hold (exactly
      // LONG_PRESS_MS) now rebounds slightly into its settled size
      // while the menu is open.
      if (el) settleBubbleMenuPress(el);
      const bubble = textBubbleRef.current;
      const range = bubble && messageWordAtPoint(bubble, x, y);
      onMessageMenu(
        { clientX: x, clientY: y },
        message,
        bubble && range ? () => selectMessageWord(bubble, range) : undefined,
      );
    },
    {
      onPressStart: beginBubbleMenuPress,
      onPressCancel: restoreBubbleMenuEl,
    },
  );
  // Task 141: the menu gestures bind to the single bubble itself —
  // the text bubble, the media card, or the task card — never to the
  // full-width row wrapper around it. Right-clicking / long-pressing
  // the empty space beside a bubble, the sender name, or the quote
  // chip opens no message menu, and every menu item （引用 / 复制 /
  // 删除 / …) acts on this one message only, not on the sender's
  // whole run or the conversation around it.
  // Whole-bubble expand (CEO, 2026-12-15): a clamped long-text
  // bubble is itself the tap target for the full-text popup —
  // pointer cursor on hover, and a clean tap anywhere on it opens
  // the popup. Text selection is untouched: the discriminator is
  // the press itself — a press that travelled is a selection drag,
  // never a tap; a micro-drag that created a selection where the
  // bubble held none at press-down is likewise left alone (a tap
  // landing inside an OLD selection still opens: the browser
  // collapses that selection itself). Links and buttons inside
  // the bubble keep their own behaviour, and the click trailing a
  // long press (which opened the context menu) is swallowed.
  const [textOverflow, setTextOverflow] = useState(false);
  const bubblePressRef = useRef<{ x: number; y: number; hadSelection: boolean } | null>(null);
  const bubbleHoldsSelection = () => {
    const bubble = textBubbleRef.current;
    const sel = window.getSelection();
    return Boolean(
      sel &&
        !sel.isCollapsed &&
        bubble &&
        ((sel.anchorNode != null && bubble.contains(sel.anchorNode)) ||
          (sel.focusNode != null && bubble.contains(sel.focusNode))),
    );
  };
  const handleBubbleClick = (e: React.MouseEvent) => {
    if (!textOverflow) return;
    if (bubbleLongPress.consumeLongPressClick()) return;
    if ((e.target as Element).closest("a, button")) return;
    const start = bubblePressRef.current;
    if (start && Math.hypot(e.clientX - start.x, e.clientY - start.y) > 6) return;
    if (start && !start.hadSelection && bubbleHoldsSelection()) return;
    onShowFullText(message, captureExpandOrigin(textBubbleRef.current));
  };
  const bubbleMenuProps = {
    ...bubbleLongPress.handlers,
    onPointerDown: (e: React.PointerEvent) => {
      touchPressRef.current = e.pointerType === "touch";
      bubblePressRef.current = {
        x: e.clientX,
        y: e.clientY,
        hadSelection: bubbleHoldsSelection(),
      };
      if (!(e.target as Element).closest("[data-selecting-message]")) {
        bubbleLongPress.handlers.onPointerDown(e);
      }
    },
    onTouchStart: (e: RTouchEvent) => {
      touchPressRef.current = true;
      if (!(e.target as Element).closest("[data-selecting-message]")) {
        bubbleLongPress.handlers.onTouchStart(e);
      }
    },
    onContextMenu: (e: React.MouseEvent) => {
      if (!touchPressRef.current) {
        // Task 142: desktop right-click — this single bubble plays
        // the shrink-and-rebound at once and holds its settled size
        // until the menu closes.
        playBubbleMenuOpen(e.currentTarget as HTMLElement);
        onMessageMenu(e, message);
      }
    },
  };
  if (message.kind === "system" || !sender) {
    return (
      <div className="px-6 py-1.5 text-center">
        <p className="text-xs" style={{ color: "var(--dim)" }}>
          {message.body}
        </p>
      </div>
    );
  }
  // One message holds exactly one kind of content: an assignment message
  // is the task card itself (title / assignee / status only); every other
  // message is a single media item or a single text bubble — media and
  // text never share a bubble.
  const isTaskCard = message.kind === "assignment" && task != null;
  // Every row renders under its member's own identity — including
  // rows a Muse subprocess carried: they are Muse's posts, with
  // Muse's avatar, name, department and title (CEO, 2026-12-14).
  const displayName = sender.name;
  const displayDeptTitle = `${sender.department} ${sender.title}`;
  // WeChat-style row: the avatar is pinned at the top of its side, and to
  // its side a vertical column — sender name on top, the message content
  // (text bubble / task card / media) below it. CEO rows are mirrored on
  // the right. The CEO's right-side avatar is hidden ONLY on phones
  // (below lg), where hiding it widens the chat area (see .bubble-cap in
  // theme.css, which reserves only the left avatar column); on desktop
  // it renders exactly like a member's avatar, in a right-side column.
  return (
    <div
      id={`msg-${message.id}`}
      className={`flex px-3 ${isCeo ? "justify-end" : "justify-start"} py-[3px] ${flash ? "flash-ring" : ""}`}
    >
      {!isCeo && (
        <div className="mr-2 w-9 shrink-0">
          {showAvatar ? (
            <ChatAvatar member={sender} onOpen={onOpenMember} onMenu={onAvatarMenu} />
          ) : null}
        </div>
      )}
      {/* Every message column — text/media bubbles AND the task card —
          is capped by .bubble-cap: on phones 95% of the middle region
          (the row content box minus only the LEFT avatar column; CEO
          rows render no right avatar below lg), on desktop the smaller
          of 950px and 65% of the chat column width. The task card adds
          its own 430px ceiling inside the column (.task-card-cap). */}
      <div
        className={`min-w-0 ${isCeo ? "items-end" : "items-start"} bubble-cap flex flex-col`}
      >
        {showName && (
          <p className={`mb-0.5 text-xs ${isCeo ? "mr-1" : "ml-1"}`} style={{ color: "var(--dim)" }}>
            {displayName} · {displayDeptTitle}
          </p>
        )}
        {message.replyTo && (
          <button
            type="button"
            className="pressable mb-1 max-w-full truncate rounded-xl px-2.5 py-1.5 text-left text-xs"
            style={{
              background: "var(--surface-2)",
              color: "var(--dim-2)",
            }}
            onClick={() => onJumpTo(message.replyTo!.id)}
            aria-label={`跳转到被引用的消息：${message.replyTo.senderName} 说 ${message.replyTo.snippet}`}
          >
            <span className="font-semibold">{message.replyTo.senderName}</span>
            <span style={{ color: "var(--dim)" }}>：{message.replyTo.snippet}</span>
          </button>
        )}
        <div
          ref={contentWrapRef}
          className="flex w-full min-w-0 flex-col gap-1.5"
          style={{
            alignItems: isCeo ? "flex-end" : "flex-start",
            // Task 96: the bubble layer paints ABOVE the stage bar,
            // whose top edge tucks up under it by half the bubble's
            // height (see useStageTuck / StageBar).
            position: "relative",
            zIndex: 2,
          }}
        >
          {isTaskCard ? (
            <div className="long-press-target w-fit max-w-full" {...bubbleMenuProps}>
              <TaskCard task={task} assignee={taskAssignee} onOpen={onOpenTask} onRework={onReworkTask} />
            </div>
          ) : (
            <>
              {message.media && (
                <div className="long-press-target w-fit max-w-full" {...bubbleMenuProps}>
                  <MediaCard media={message.media} isCeo={isCeo} onOpen={onOpenMedia} />
                </div>
              )}
              {message.body && (
                <div
                  ref={textBubbleRef}
                  className="long-press-target min-w-0 max-w-full px-3.5 py-2 text-sm leading-snug"
                  {...bubbleMenuProps}
                  onClick={handleBubbleClick}
                  style={{
                    background: isCeo
                      ? "linear-gradient(180deg, #2f9bff, #0a84ff)"
                      : "var(--bubble-in)",
                    color: isCeo ? "#fff" : "var(--bubble-in-text)",
                    borderRadius: 20,
                    // The bubble's one small corner (its "tail") sits at
                    // the top, next to the sender name: top-left for
                    // members, top-right for the CEO.
                    borderTopLeftRadius: isCeo ? 20 : 4,
                    borderTopRightRadius: isCeo ? 4 : 20,
                    // A clamped bubble is a tap target (see
                    // handleBubbleClick): the pointer cursor says so.
                    cursor: textOverflow ? "pointer" : undefined,
                  }}
                >
                  <BubbleText body={message.body} names={mentionNames} onAccentBg={isCeo} deferInitial={deferMarkdown} waitForViewport={lazyStartupMarkdown} collapse={collapseLongText} onExpand={() => onShowFullText(message, captureExpandOrigin(textBubbleRef.current))} onOverflowChange={setTextOverflow} />
                </div>
              )}
            </>
          )}
        </div>
        {stageEvents && stageEvents.length > 0 && (
          <StageBar
            events={stageEvents}
            tuckPx={stageTuck}
            compact={stageCompact}
            bubbleWidth={stageBubbleWidth}
          />
        )}
      </div>
      {isCeo && (
        // Desktop only: the CEO's own avatar column, mirroring the
        // members' left column. Below lg it renders nothing at all
        // (display:none), so no width is reserved on phones and the
        // phone bubble cap keeps counting only the left column.
        <div className="ml-2 hidden w-9 shrink-0 lg:block">
          {showAvatar ? (
            <ChatAvatar member={sender} onOpen={onOpenMember} onMenu={onAvatarMenu} />
          ) : null}
        </div>
      )}
    </div>
  );
}, (previous, next) => {
  const { sender: previousSender, ...previousProps } = previous;
  const { sender: nextSender, ...nextProps } = next;
  if (previousSender !== nextSender) {
    if (!previousSender || !nextSender || next.showAvatar || previousSender.role !== nextSender.role) return false;
    if (next.showName && (previousSender.name !== nextSender.name ||
      previousSender.department !== nextSender.department || previousSender.title !== nextSender.title)) return false;
  }
  if (
    previous.taskAssignee?.id === next.taskAssignee?.id &&
    previous.taskAssignee?.name === next.taskAssignee?.name &&
    previous.taskAssignee?.department === next.taskAssignee?.department &&
    previous.taskAssignee?.role === next.taskAssignee?.role
  ) {
    previousProps.taskAssignee = nextProps.taskAssignee;
  }
  if (
    previous.message !== next.message &&
    previous.message.media?.blobKey != null &&
    previous.message.media.blobKey === next.message.media?.blobKey
  ) {
    const { media: _previousMedia, ...previousRest } = previous.message;
    const { media: _nextMedia, ...nextRest } = next.message;
    if (
      (Object.keys(nextRest) as (keyof typeof nextRest)[]).every(
        (key) => previousRest[key] === nextRest[key],
      ) &&
      previous.message.media.kind === next.message.media?.kind &&
      previous.message.media.name === next.message.media?.name &&
      previous.message.media.sizeBytes === next.message.media?.sizeBytes &&
      previous.message.media.url === next.message.media?.url &&
      previous.message.media.thumbUrl === next.message.media?.thumbUrl &&
      previous.message.media.thumbBlobKey === next.message.media?.thumbBlobKey
    ) {
      previousProps.message = nextProps.message;
    }
  }
  return (Object.keys(nextProps) as (keyof typeof nextProps)[]).every(
    (key) => previousProps[key] === nextProps[key],
  );
});

/* --------------------------- image grid (task 90) --------------------------- */
// A run of consecutive image-only messages from one send (the server
// stores a send's attachments as consecutive rows) renders as ONE row:
// square thumbnails side by side, object-cover cropped, instead of a
// stack of full-size image cards. A single image keeps the existing
// large ImageMedia presentation — the grid only forms at 2+. Cells
// are aspect-ratio squares, so the grid's height is fixed by its
// width before any image bytes arrive: no load-driven height jump,
// and the bottom-anchored follow scroll is unaffected. Each cell
// keeps its own message identity — tap opens the viewer on that
// image, long-press opens that message's menu, and the cell carries
// the msg-<id> anchor so quote-jumps and the flash highlight land on
// the exact image.
// Strip cells (CEO 2026-12-14, resized the same day): fixed 120px
// squares — 0.8× the 150px the enlarged strip shipped with earlier
// that day — laid out in a SINGLE row that never wraps, and scroll
// horizontally when a batch overflows (touch pan, mouse-wheel and
// mouse-drag alike, no visible scrollbar — see HStrip), so a large
// batch never squeezes the cells. Strip width (CEO 2026-12-15):
// the strip sizes to its cells (fit-content) up to the SAME cap as
// a text bubble — the message column's .bubble-cap width (phones:
// 95% of the middle region beside the avatar column; desktop:
// min(950px, 65%), the CEO's right avatar column included exactly
// as the bubble cap already accounts for it). The old fixed 362px
// cap — barely three cells — is gone: a batch wider than the cap
// fills the full bubble width and scrolls inside it, a batch that
// fits (two cells, say) is exactly its cells wide with no scroll
// box at all. The strip's width is its own: the text bubble of the
// same send is a separate row, and neither row's width influences
// the other's — a short text never shrinks the strip, a long one
// never stretches a small batch. This is the shared row for every
// sender — the grouping above is sender-agnostic, so a member's
// multi-image batch renders exactly like the CEO's.

/* ------------------------- horizontal strip -------------------------
   Single-row strip that scrolls sideways when its content overflows
   (CEO, 2026-12-14 rework). Touch pans natively (pan-x / pan-y lets
   the browser hand a vertical gesture back to the page), a mouse
   wheel's dominant delta turns into horizontal scroll while the
   strip can still move that way (at the edge the event falls
   through to the page), and a mouse drag scrolls it too — the click
   a real drag ends with is swallowed in the capture phase, so a
   drag never opens a cell, stages a removal, or taps anything else
   inside. The scrollbar is never shown (.image-strip in theme.css);
   an edge whose side still hides content fades its cells out under
   a gradient mask (see the fade state inside), replacing the
   clipped-cell-only affordance. Touch panning works from the cells
   themselves: .image-strip .long-press-target in theme.css lifts
   the app-wide pan-y-only constraint inside strips, so a swipe
   starting on an image scrolls instead of dying as pointer events.
   Shared by the chat multi-image strip and the composer's
   staged-attachment row, so both behave identically. */
function HStrip({
  className = "",
  style,
  elementRef,
  children,
}: {
  className?: string;
  style?: React.CSSProperties;
  elementRef?: RefObject<HTMLDivElement | null>;
  children: ReactNode;
}) {
  const ownRef = useRef<HTMLDivElement>(null);
  const dragRef = useRef<{ x: number; scrollLeft: number; moved: boolean } | null>(null);
  const suppressClickUntilRef = useRef(0);
  // Edge fades (CEO, 2026-12-14): when the strip can scroll further
  // in a direction, that edge's cells fade out under a 28px gradient
  // mask — the "more this way" affordance the clipped last cell used
  // to carry alone. The mask rides the scroller itself (it does not
  // scroll with the content), is backdrop-agnostic (it fades the
  // cells, not a colored overlay), and tracks the live scroll
  // position: an edge's fade exists only while content is actually
  // hidden on that side.
  const [fade, setFade] = useState({ left: false, right: false });
  const updateFade = useCallback(() => {
    const el = ownRef.current;
    if (!el) return;
    const max = el.scrollWidth - el.clientWidth;
    const next = {
      left: el.scrollLeft > 1,
      right: max > 1 && el.scrollLeft < max - 1,
    };
    setFade((prev) =>
      prev.left === next.left && prev.right === next.right ? prev : next,
    );
  }, []);
  useEffect(() => {
    const el = ownRef.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      if (el.scrollWidth <= el.clientWidth) return;
      const delta =
        Math.abs(e.deltaX) >= Math.abs(e.deltaY) ? e.deltaX : e.deltaY;
      if (delta === 0) return;
      const max = el.scrollWidth - el.clientWidth;
      const next = Math.min(max, Math.max(0, el.scrollLeft + delta));
      if (next === el.scrollLeft) return;
      el.scrollLeft = next;
      e.preventDefault();
    };
    // React's root wheel listener is passive; this one must be able
    // to keep the page from scrolling while the strip still moves.
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => el.removeEventListener("wheel", onWheel);
  }, []);
  // Re-measure the fades whenever the strip re-renders (cells mount,
  // a batch grows) and whenever its own box changes size; scroll
  // position changes ride the onScroll prop below.
  useLayoutEffect(updateFade);
  useEffect(() => {
    const el = ownRef.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(updateFade);
    ro.observe(el);
    return () => ro.disconnect();
  }, [updateFade]);
  const FADE_PX = 28;
  const maskImage =
    fade.left || fade.right
      ? `linear-gradient(to right, ${
          fade.left ? `transparent 0, black ${FADE_PX}px` : "black 0"
        }, ${
          fade.right
            ? `black calc(100% - ${FADE_PX}px), transparent 100%`
            : "black 100%"
        })`
      : undefined;
  return (
    <div data-image-strip=""
      ref={(el) => {
        ownRef.current = el;
        if (elementRef) elementRef.current = el;
      }}
      className={`image-strip ${className}`}
      onScroll={updateFade}
      style={{
        overflowX: "auto",
        overflowY: "hidden",
        overscrollBehaviorX: "contain",
        WebkitOverflowScrolling: "touch",
        touchAction: "pan-x pan-y",
        ...(maskImage
          ? { WebkitMaskImage: maskImage, maskImage }
          : null),
        ...style,
      }}
      onPointerDown={(e) => {
        if (e.pointerType !== "mouse" || e.button !== 0) return;
        const el = ownRef.current;
        if (!el || el.scrollWidth <= el.clientWidth) return;
        dragRef.current = { x: e.clientX, scrollLeft: el.scrollLeft, moved: false };
        const move = (ev: PointerEvent) => {
          const drag = dragRef.current;
          if (!drag) return;
          const dx = ev.clientX - drag.x;
          if (Math.abs(dx) > 6) drag.moved = true;
          if (drag.moved) el.scrollLeft = drag.scrollLeft - dx;
        };
        const up = () => {
          if (dragRef.current?.moved) {
            suppressClickUntilRef.current = Date.now() + 120;
          }
          dragRef.current = null;
          window.removeEventListener("pointermove", move);
          window.removeEventListener("pointerup", up);
        };
        window.addEventListener("pointermove", move);
        window.addEventListener("pointerup", up);
      }}
      onClickCapture={(e) => {
        if (Date.now() < suppressClickUntilRef.current) {
          e.preventDefault();
          e.stopPropagation();
        }
      }}
    >
      {children}
    </div>
  );
}

const ImageGridCell = memo(function ImageGridCell({
  message,
  flash,
  onOpenMedia,
  onMessageMenu,
  gallery,
}: {
  message: Message;
  flash: boolean;
  // The whole strip's images, in order: opening the preview from
  // any cell carries the batch so the viewer can switch inside it.
  gallery?: Media[];
  onOpenMedia: (media: Media, origin?: ExpandOrigin | null, gallery?: Media[]) => void;
  onMessageMenu: (
    e: { clientX: number; clientY: number },
    message: Message,
    selectWord?: () => void,
  ) => void;
}) {
  const media = message.media!;
  const { ref, src, failed } = useTimelineImage(media);
  const [loadedSrc, setLoadedSrc] = useState<string>();
  const imgLoaded = !!src && loadedSrc === src;
  const touchPressRef = useRef(false);
  const cellLongPress = useLongPress(
    (x, y, el) => {
      if (el) settleBubbleMenuPress(el);
      onMessageMenu({ clientX: x, clientY: y }, message);
    },
    {
      onPressStart: beginBubbleMenuPress,
      onPressCancel: restoreBubbleMenuEl,
    },
  );
  return (
    <div
      id={`msg-${message.id}`}
      className={`long-press-target relative shrink-0 ${flash ? "flash-ring" : ""}`}
      style={{ width: 120, height: 120, borderRadius: 10 }}
      {...cellLongPress.handlers}
      onPointerDown={(e) => {
        touchPressRef.current = e.pointerType === "touch";
        cellLongPress.handlers.onPointerDown(e);
      }}
      onTouchStart={(e) => {
        touchPressRef.current = true;
        cellLongPress.handlers.onTouchStart(e);
      }}
      onContextMenu={(e) => {
        if (!touchPressRef.current) {
          playBubbleMenuOpen(e.currentTarget as HTMLElement);
          onMessageMenu(e, message);
        }
      }}
    >
      <button
        ref={ref}
        type="button"
        aria-label={`查看图片 ${media.name}`}
        data-media-thumb={media.blobKey ?? media.url ?? media.name}
        className="pressable absolute inset-0 block h-full w-full overflow-hidden"
        style={{
          border: "1px solid var(--border)",
          borderRadius: 10,
          background: "transparent",
          lineHeight: 0,
          padding: 0,
        }}
        onClick={(e) => {
          if (media.url) onOpenMedia(media, captureExpandOrigin(e.currentTarget), gallery);
        }}
      >
        {media.url && !imgLoaded && <EmptyImage failed={failed} />}
        {media.url ? (
          <img
            src={src ?? undefined}
            alt=""
            loading="lazy"
            draggable={false}
            className="absolute inset-0 h-full w-full object-cover"
            style={{ opacity: imgLoaded ? 1 : 0, transition: "opacity 180ms ease" }}
            onLoad={(e) => {
              setLoadedSrc(e.currentTarget.src);
              // Task 189: remember the thumbnail's size so the
              // carousel slide can pin its box to the right aspect
              // before the original lands (no size jump on swap).
              const sizeKey = media.thumbBlobKey ?? media.blobKey ?? media.url;
              if (sizeKey) {
                rememberNaturalSize(sizeKey, {
                  w: e.currentTarget.naturalWidth,
                  h: e.currentTarget.naturalHeight,
                });
              }
            }}
          />
        ) : (
          <EmptyImage />
        )}
      </button>
    </div>
  );
});

const ImageGridRow = memo(function ImageGridRow({
  messages,
  sender,
  isCeo,
  showName,
  showAvatar,
  flashId,
  rowKeys,
  onOpenMember,
  onAvatarMenu,
  onMessageMenu,
  onOpenMedia,
  onJumpTo,
  stageEvents,
}: {
  messages: Message[];
  rowKeys: ReadonlyMap<number, number>;
  sender: Member | undefined;
  isCeo: boolean;
  showName: boolean;
  showAvatar: boolean;
  flashId: number | null;
  onOpenMember: (member: Member, origin?: ExpandOrigin | null) => void;
  onAvatarMenu: (e: { clientX: number; clientY: number }, member: Member) => void;
  onMessageMenu: (
    e: { clientX: number; clientY: number },
    message: Message,
    selectWord?: () => void,
  ) => void;
  onOpenMedia: (media: Media, origin?: ExpandOrigin | null, gallery?: Media[]) => void;
  onJumpTo: (id: number) => void;
  stageEvents?: StageEvent[];
}) {
  // Stage-bar tuck (task 96 rework): half the image grid's measured
  // height, same rule as the text-bubble rows.
  const gridWrapRef = useRef<HTMLDivElement>(null);
  // The strip's images in order, for the viewer's in-batch gallery.
  const galleryMedias = useMemo(
    () => messages.map((m) => m.media).filter((m): m is Media => m != null),
    [messages],
  );
  const { tuckPx: stageTuck, compact: stageCompact, bubbleWidth: stageBubbleWidth } =
    useStageTuck(gridWrapRef, Boolean(stageEvents?.length));
  const first = messages[0];
  if (!first || !sender) return null;
  // Same identity chrome as MessageRow: the run's first message heads
  // it (avatar, name line, quote chip); the cells carry the rest.
  const displayName = sender.name;
  const displayDeptTitle = `${sender.department} ${sender.title}`;
  return (
    <div
      className={`flex px-3 ${isCeo ? "justify-end" : "justify-start"} py-[3px]`}
    >
      {!isCeo && (
        <div className="mr-2 w-9 shrink-0">
          {showAvatar ? (
            <ChatAvatar member={sender} onOpen={onOpenMember} onMenu={onAvatarMenu} />
          ) : null}
        </div>
      )}
      <div className={`min-w-0 ${isCeo ? "items-end" : "items-start"} bubble-cap flex flex-col`}>
        {showName && (
          <p className={`mb-0.5 text-xs ${isCeo ? "mr-1" : "ml-1"}`} style={{ color: "var(--dim)" }}>
            {displayName} · {displayDeptTitle}
          </p>
        )}
        {first.replyTo && (
          <button
            type="button"
            className="pressable mb-1 max-w-full truncate rounded-xl px-2.5 py-1.5 text-left text-xs"
            style={{
              background: "var(--surface-2)",
              color: "var(--dim-2)",
            }}
            onClick={() => onJumpTo(first.replyTo!.id)}
            aria-label={`跳转到被引用的消息：${first.replyTo.senderName} 说 ${first.replyTo.snippet}`}
          >
            <span className="font-semibold">{first.replyTo.senderName}</span>
            <span style={{ color: "var(--dim)" }}>：{first.replyTo.snippet}</span>
          </button>
        )}
        <HStrip
          elementRef={gridWrapRef}
          className="flex gap-1.5"
          style={{
            // Width follows the cells up to the column cap (the
            // .bubble-cap on the parent column): fit-content keeps
            // a small batch exactly as wide as its images — no
            // empty scroll box — while maxWidth caps a large batch
            // at the full bubble width, where it scrolls inside.
            width: "fit-content",
            maxWidth: "100%",
            paddingBottom: 2,
            // Task 96: same upper layer as the text bubble — the
            // stage bar tucks under the image grid too.
            position: "relative",
            zIndex: 2,
          }}
        >
          {messages.map((m) => (
            <ImageGridCell
              key={rowKeys.get(m.id) ?? m.id}
              message={m}
              flash={flashId === m.id}
              onOpenMedia={onOpenMedia}
              onMessageMenu={onMessageMenu}
              gallery={galleryMedias}
            />
          ))}
        </HStrip>
        {stageEvents && stageEvents.length > 0 && (
          <StageBar
            events={stageEvents}
            tuckPx={stageTuck}
            compact={stageCompact}
            bubbleWidth={stageBubbleWidth}
          />
        )}
      </div>
      {isCeo && (
        <div className="ml-2 hidden w-9 shrink-0 lg:block">
          {showAvatar ? (
            <ChatAvatar member={sender} onOpen={onOpenMember} onMenu={onAvatarMenu} />
          ) : null}
        </div>
      )}
    </div>
  );
}, (previous, next) =>
  previous.messages.length === next.messages.length &&
  previous.messages.every((message, index) => message === next.messages[index]) &&
  previous.sender?.id === next.sender?.id &&
  previous.sender?.name === next.sender?.name &&
  previous.sender?.department === next.sender?.department &&
  previous.sender?.title === next.sender?.title &&
  previous.sender?.role === next.sender?.role &&
  previous.sender?.avatarBlobKey === next.sender?.avatarBlobKey &&
  previous.isCeo === next.isCeo &&
  previous.showName === next.showName &&
  previous.showAvatar === next.showAvatar &&
  previous.flashId === next.flashId &&
  previous.rowKeys === next.rowKeys &&
  previous.stageEvents === next.stageEvents &&
  previous.onOpenMember === next.onOpenMember &&
  previous.onAvatarMenu === next.onAvatarMenu &&
  previous.onMessageMenu === next.onMessageMenu &&
  previous.onOpenMedia === next.onOpenMedia &&
  previous.onJumpTo === next.onJumpTo,
);

/* ------------------------------- media viewer ------------------------------ */
// Task 189 (CEO, 2026-12-14): the preview is rebuilt to the iOS
// Photos browser's behaviour, replacing the old one-image-at-a-time
// viewer whose switch flashed the next image in:
//  1. Carousel: every item is a full-width slide on one track; drag
//     and button/keyboard switches translate the track, so images
//     scroll continuously one after another (neighbours visible
//     mid-gesture), rubber-banding at both ends, snapping with the
//     iOS cubic-bezier(0.32,0.72,0,1) curve and flick velocity.
//  2. The close / prev / next buttons (and the position + loading
//     pills) are frosted glass: translucent dark, backdrop blur +
//     saturate, hairline light border.
//  3. Closing shrinks back into the CURRENT item's thumbnail —
//     scrolling the chat strip (and the chat itself) first when
//     that thumbnail sits outside the visible strip/viewport.
//  4. The wheel zooms around the cursor (it no longer switches);
//     two-finger pinch zooms around the pinch centre. Anchor fix
//     (CEO, 2026-12-14): the point under the anchor stays fixed —
//     the layout centre is derived from the rendered frame's own
//     rect + transform pair (fast gesture events outrun React
//     renders, and pairing a stale rect with the newest state
//     translation drifted the centre by the render lag, amplified
//     by the scale ratio each move), and in-progress zooming is
//     bounded only by the loose clamp (the coverage clamp stole
//     off-centre anchors at moderate scales). Verified by the
//     coordinate assertions in tests/timeline/viewer-anchor.browser.cjs.
//  5. At fit size a drag switches images; zoomed in (and the image
//     overflows the screen) the same drag pans the image, with
//     rubber-band edges and momentum. Swipe-down at fit size
//     dismisses, backdrop fading with the travel, like iOS.
//  6. Fit-to-screen by default; double-tap / double-click toggles
//     100% (natural pixels; small images zoom to 2.5x so the toggle
//     is never a no-op). Single tap toggles the chrome. Mixed
//     batches: image/video/audio ride the carousel (video/audio
//     playable, only the current one plays); documents open an
//     independent in-app preview (PDF/text in a frame), other file
//     types show an icon card with no open affordance.
//  7. Keep the thumbnail painted through decode. Only empty frames show an icon.
// Kept from before: thumbnail-first display with the original
// swapped in once it lands (task 162; since 2026-12-15 both images
// resolve through the stable-key byte cache — see ViewerSlide), the 「原图加载中」 pill
// (task 165), the grow-out-of-thumbnail entrance (task 137), the
// browser-native image menu (task 160续2), clamped ends and the
// 「N / 总数」 position pill.

type ViewerZoom = { s: number; tx: number; ty: number };
const VIEWER_ZOOM_IDENTITY: ViewerZoom = { s: 1, tx: 0, ty: 0 };
const VIEWER_GLASS: React.CSSProperties = {
  background: "rgba(28,28,30,0.42)",
  backdropFilter: "blur(18px) saturate(1.6)",
  WebkitBackdropFilter: "blur(18px) saturate(1.6)",
  border: "1px solid rgba(255,255,255,0.18)",
  boxShadow: "0 4px 18px rgba(0,0,0,0.28)",
};
function viewerMediaKey(m: Media): string {
  return m.blobKey ?? m.url ?? m.name;
}

// The untransformed (layout) centre of a viewer slide element, in
// client coordinates. The bounding rect and the transform are read
// from the SAME rendered frame — the matrix parsed out of the
// computed style — so the pair is always self-consistent: centre =
// rect centre − rendered translation, whatever zoom state that
// frame happens to show. Deriving it with the newest state values
// instead (liveRef zoom) breaks whenever a gesture event arrives
// before React has rendered the previous one: the centre shifts by
// the unrendered translation and every anchor computation built on
// it drifts (task 189 anchor fix, 2026-12-14).
function renderedLayoutCenter(el: HTMLElement): { cx: number; cy: number } {
  const rect = el.getBoundingClientRect();
  let tx = 0;
  let ty = 0;
  try {
    const m = new DOMMatrixReadOnly(getComputedStyle(el).transform);
    if (Number.isFinite(m.e)) tx = m.e;
    if (Number.isFinite(m.f)) ty = m.f;
  } catch {
    // No parseable transform (e.g. "none"): translation is 0.
  }
  return {
    cx: rect.left + rect.width / 2 - tx,
    cy: rect.top + rect.height / 2 - ty,
  };
}

// Documents that preview in-app (task 189): PDF and plain-text
// family render in a frame; everything else file-kind is an icon
// card only. Office formats have no in-browser renderer here.
function isPreviewableDoc(m: Media): boolean {
  if (m.kind !== "file" || !m.url) return false;
  const mime = (m.mime || "").toLowerCase();
  if (
    mime === "application/pdf" ||
    mime.startsWith("text/") ||
    mime === "application/json"
  ) {
    return true;
  }
  return /\.(pdf|txt|md|markdown|csv|json|log)$/i.test(m.name);
}

// Text-family documents (everything previewable except PDF). These
// never go into the iframe: blob responses carry no charset, so a
// browser left to open the raw URL guesses the encoding from the
// viewer's locale — on a Chinese-locale browser it guesses GBK and
// a UTF-8 .md turns into mojibake (CEO report, 2026-12-14). The
// preview instead fetches the bytes and decodes them explicitly
// (TextDocView below): strict UTF-8 first, GB18030 as the fallback
// for legacy-encoded files. Because decoding happens at open time
// from the stored bytes, files sent before this fix render
// correctly too — nothing needs re-uploading.
function isTextDoc(m: Media): boolean {
  if (!isPreviewableDoc(m)) return false;
  const mime = (m.mime || "").toLowerCase();
  if (mime === "application/pdf" || /\.pdf$/i.test(m.name)) return false;
  return true;
}

// In-app text document body: fetch the blob bytes, decode, render
// (plain text for most files; Markdown files render formatted —
// see the render branch below). Decode order: a UTF-8 BOM wins
// outright; then strict UTF-8 (fatal — any invalid sequence
// throws); then GB18030 for files genuinely written in a legacy
// Chinese encoding.
function TextDocView({ blob, name }: { blob: Blob; name: string }) {
  const [state, setState] = useState<
    | { phase: "loading" }
    | { phase: "ready"; text: string }
    | { phase: "error" }
  >({ phase: "loading" });
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const buf = await blob.arrayBuffer();
        if (cancelled) return;
        const bytes = new Uint8Array(buf);
        let text: string;
        if (
          bytes.length >= 3 &&
          bytes[0] === 0xef &&
          bytes[1] === 0xbb &&
          bytes[2] === 0xbf
        ) {
          text = new TextDecoder("utf-8").decode(bytes.subarray(3));
        } else {
          try {
            text = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
          } catch {
            text = new TextDecoder("gb18030").decode(bytes);
          }
        }
        if (!cancelled) setState({ phase: "ready", text });
      } catch {
        if (!cancelled) setState({ phase: "error" });
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [blob]);
  if (state.phase === "loading") return <span>正在解析文档…</span>;
  if (state.phase === "error") {
    return (
      <div className="flex min-h-0 w-full flex-1 items-center justify-center px-6 text-center text-sm" style={{ color: "var(--dim)" }}>
        文档加载失败，可点上方「下载文件」保存{name ? `「${name}」` : ""}后查看。
      </div>
    );
  }
  // Markdown documents render as a formatted preview (CEO,
  // 2026-12-15) through the same marked + DOMPurify pipeline the
  // chat bubbles use; every other text-family file keeps the raw
  // monospace view.
  if (/\.(md|markdown)$/i.test(name)) {
    return (
      <div className="min-h-0 w-full flex-1 overflow-auto px-4 py-3">
        <div
          className="md-body text-sm"
          style={{ lineHeight: 1.65, color: "var(--text)" }}
          dangerouslySetInnerHTML={{ __html: buildMarkdownHtml(state.text, []) }}
        />
      </div>
    );
  }
  return (
    <pre
      className="min-h-0 w-full flex-1 overflow-auto whitespace-pre-wrap break-words px-4 py-3"
      style={{
        fontFamily:
          "ui-monospace, SFMono-Regular, Menlo, Consolas, monospace",
        fontSize: 13,
        lineHeight: 1.65,
        color: "var(--text)",
      }}
    >
      {state.text}
    </pre>
  );
}

function ViewerTransferProgress({ label, loaded, total }: {
  label: string;
  loaded: number;
  total?: number | null;
}) {
  const percent = total && total > 0 ? Math.min(100, Math.floor(100 * loaded / total)) : null;
  return (
    <>
      <span className="tabular-nums">{label} {percent == null ? `${loaded} B` : `${percent}%`}</span>
      {percent != null && (
        <span
          role="progressbar"
          aria-label={label}
          aria-valuenow={percent}
          className="block h-1 overflow-hidden rounded-full"
          style={{ width: "min(6rem, 25vw)", background: "rgba(255,255,255,0.28)" }}
        >
          <span
            className="block h-full rounded-full"
            style={{ width: `${percent}%`, background: "currentColor" }}
          />
        </span>
      )}
    </>
  );
}

const ViewerSlide = memo(function ViewerSlide({
  media,
  active,
  near,
  zoom,
  zoomAnim,
  registerEl,
}: {
  media: Media;
  active: boolean;
  // Current ±1: only these preload their original bytes; farther
  // slides show the thumbnail (or grey) until they approach.
  near: boolean;
  zoom: ViewerZoom | null;
  zoomAnim: boolean;
  registerEl: (key: string, el: HTMLElement | null) => void;
}) {
  const key = viewerMediaKey(media);
  const poster = useMedia(videoPoster(key), near && media.kind === "video" && !media.thumbUrl ? "cached" : null);
  const thumb = useCachedImageSrc(media.thumbBlobKey, media.thumbUrl, active ? "foreground" : near ? "neighbour" : null) || poster.src;
  const [download, setDownload] = useState(false);
  const needed = media.kind !== "file" || isPreviewableDoc(media) || download;
  const video = active && media.kind === "video";
  const stream = useVideoStream(video ? key : null);
  const original = useMedia(mediaSource(media), !needed ? null : active ? "foreground" : near ? "neighbour" : null, stream.consume);
  const src = stream.src || original.src;
  const [waiting, setWaiting] = useState(false);
  const [shown, setShown] = useState<string>();
  const playbackTime = useRef(0);
  useLayoutEffect(() => {
    if (media.kind !== "video") return;
    if (!active) playbackTime.current = 0;
    setShown(undefined);
    setWaiting(false);
  }, [active, media.kind, src]);
  const [, setNaturalTick] = useState(0);
  const ready = !!src && (media.kind === "file" || shown === src);
  const progress = original.progress;
  const total = progress?.total ?? media.sizeBytes;
  const loaded = progress?.loaded ?? 0;
  const label = progress?.status === "offline" ? "网络已断开，等待重连"
    : progress?.status === "retrying" ? `等待第 ${progress.attempt} 次尝试`
    : progress?.status === "queued" ? "等待下载"
    : video && !original.blob ? "视频缓冲中…"
    : original.src || progress?.status === "checking" ? "正在解析"
    : media.kind === "image" ? "原图加载中…" : "文件加载中…";
  useEffect(() => {
    if (download && original.blob) {
      saveFile(original.blob, media.name);
      setDownload(false);
    }
  }, [download, original.blob, media.name]);
  const downloadButton = (
    <button type="button" aria-label={`下载文件 ${media.name}`}
      onClick={() => {
        if (original.failed) original.retry();
        setDownload(true);
      }}
      className="ml-auto shrink-0 rounded-full px-3.5 py-1.5 text-xs font-semibold text-white"
      style={{ background: "var(--accent)" }}>
      {download && !original.failed ? "下载中…" : "下载文件"}
    </button>
  );
  const originalNatural =
    (media.blobKey ? naturalSizeCache.get(media.blobKey) : null) ??
    (media.url ? (naturalSizeCache.get(media.url) ?? null) : null) ??
    null;
  const natural =
    originalNatural ??
    (media.thumbBlobKey ? naturalSizeCache.get(media.thumbBlobKey) : null) ??
    null;
  // Fit box: never past natural width for images (fit = min(100%,
  // screen)), inside the viewport minus the chrome bands. When
  // only the thumbnail's size is known, its aspect pins the box
  // but its width does not cap it — the box is already the size
  // the original will occupy, so the swap never jumps.
  const boxStyle: React.CSSProperties | undefined = natural
    ? {
        width: `min(${media.kind === "image" ? (originalNatural ? `${originalNatural.w}px` : "100vw") : "960px"}, calc(100vw - 32px), calc((100dvh - 168px) * ${natural.w / natural.h}))`,
        aspectRatio: `${natural.w} / ${natural.h}`,
      }
    : undefined;
  // No recorded size at all (a thumbnail-less image whose original
  // never loaded anywhere — the member-delivered posters / seal
  // cutout before the 2026-12-15 server-side thumbnail guarantee):
  // the image slide still holds a grey placeholder block at the
  // standard fitted size (bubble fallback ratio 4:3, same caps as a
  // known-size box) instead of collapsing to zero height while the
  // original downloads (CEO, 2026-12-15). The img's onLoad records
  // the real size and the box snaps to the true aspect.
  const imageBoxStyle: React.CSSProperties | undefined =
    boxStyle ??
    (media.kind === "image"
      ? {
          width: "min(560px, calc(100vw - 32px), calc((100dvh - 168px) * 1.3333))",
          aspectRatio: "4 / 3",
        }
      : undefined);
  const zoomStyle: React.CSSProperties = zoom
    ? {
        transform: `translate3d(${zoom.tx}px, ${zoom.ty}px, 0) scale(${zoom.s})`,
        transition: zoomAnim
          ? "transform 380ms cubic-bezier(0.32, 0.72, 0, 1)"
          : "none",
        willChange: "transform",
      }
    : {};

  return (
    <div
      className="relative flex h-full w-full shrink-0 items-center justify-center px-4"
      style={{
        paddingTop: "calc(env(safe-area-inset-top, 0px) + 60px)",
        paddingBottom: "calc(env(safe-area-inset-bottom, 0px) + 76px)",
      }}
      aria-hidden={!active}
    >
      {active && needed && media.url && (!ready || (video && (waiting || original.failed || progress?.status === "offline" || progress?.status === "retrying"))) && (
        <div data-viewer-chrome="" role="status"
          className="fade-in absolute left-1/2 z-10 flex -translate-x-1/2 items-center gap-2.5 whitespace-nowrap rounded-full px-3.5 py-2 text-xs font-medium text-white"
          style={{ bottom: "calc(env(safe-area-inset-bottom, 0px) + 86px)", ...VIEWER_GLASS }}>
          {original.failed ? (
            <button type="button" className="flex items-center gap-2" onClick={original.retry}>
              <RefreshCw size={14} /> 加载失败，点击重试
            </button>
          ) : (
            <ViewerTransferProgress label={label} loaded={loaded} total={total} />
          )}
        </div>
      )}
      {media.kind === "image" && media.url && (
        <div
          ref={(el) => registerEl(key, el)}
          data-viewer-current={active ? "" : undefined}
          className="relative overflow-hidden rounded-xl"
          style={{ lineHeight: 0, ...imageBoxStyle, ...zoomStyle }}
        >
          {!ready && !thumb && <EmptyImage />}
          {!ready && thumb && (
            <img key="thumbnail" src={thumb} alt="" draggable={false}
              className="absolute inset-0 h-full w-full object-contain"
              onLoad={e => {
                if (media.thumbBlobKey) rememberNaturalSize(media.thumbBlobKey, {
                  w: e.currentTarget.naturalWidth, h: e.currentTarget.naturalHeight,
                });
                setNaturalTick(n => n + 1);
              }} />
          )}
          {original.src && (
            <img key={original.src} src={original.src} alt="" draggable={false} data-native-context-menu=""
              className="viewer-native-image absolute inset-0 h-full w-full object-contain"
              style={{ opacity: ready ? 1 : 0 }}
              onLoad={e => {
                rememberNaturalSize(key, { w: e.currentTarget.naturalWidth, h: e.currentTarget.naturalHeight });
                setShown(e.currentTarget.src);
              }}
              onError={original.fail} />
          )}
        </div>
      )}
      {media.kind === "video" && media.url && (
        <div
          ref={(el) => registerEl(key, el)}
          data-viewer-current={active ? "" : undefined}
          className="relative overflow-hidden rounded-xl"
          style={{ lineHeight: 0, ...(boxStyle || { width: "min(960px, 90vw)", aspectRatio: "16 / 9" }) }}
        >
          {!ready && (thumb ? <img alt="" src={thumb} className="absolute inset-0 h-full w-full object-contain" /> : <EmptyImage />)}
          {active && src && <video
            key={src} src={src} controls autoPlay playsInline disableRemotePlayback
            onLoadedData={e => {
              setShown(src);
              if (!media.thumbUrl) rememberVideoFrame(key, e.currentTarget);
            }}
            onTimeUpdate={e => { playbackTime.current = e.currentTarget.currentTime; }}
            onWaiting={() => setWaiting(true)}
            onCanPlay={() => setWaiting(false)}
            onPlaying={() => setWaiting(false)}
            onError={stream.src ? stream.fail : original.fail}
            className="block h-full max-h-[calc(100dvh-168px)] w-full"
            style={{ opacity: ready ? 1 : 0 }}
            onLoadedMetadata={e => {
              if (playbackTime.current > 0) e.currentTarget.currentTime = playbackTime.current;
              rememberNaturalSize(key, { w: e.currentTarget.videoWidth, h: e.currentTarget.videoHeight });
              setNaturalTick(t => t + 1);
            }}
          />}
          {!active && (
            <span className="absolute inset-0 flex items-center justify-center">
              <span
                className="flex items-center justify-center rounded-full text-white"
                style={{ width: 52, height: 52, ...VIEWER_GLASS }}
              >
                <Play size={24} fill="#fff" />
              </span>
            </span>
          )}
        </div>
      )}
      {media.kind === "audio" && media.url && (
        <div
          ref={(el) => registerEl(key, el)}
          data-viewer-current={active ? "" : undefined}
          className="w-full max-w-md rounded-2xl p-5"
          style={{ background: "var(--surface)" }}
        >
          <p className="mb-3 flex items-center gap-2 text-sm font-medium">
            <FileText size={16} /> {media.name}
          </p>
          {active && original.src && <audio src={original.src} controls autoPlay className="w-full"
            onLoadedData={e => setShown(e.currentTarget.src)} onError={original.fail} />}
        </div>
      )}
      {(media.kind === "file" || !media.url) &&
        (isPreviewableDoc(media) ? (
          <div
            ref={(el) => registerEl(key, el)}
            data-viewer-current={active ? "" : undefined}
            className="flex h-full w-full max-w-3xl flex-col overflow-hidden rounded-2xl"
            style={{ background: "var(--surface)" }}
          >
            <p className="flex items-center gap-2 px-4 py-3 text-sm font-medium">
              <FileText size={16} style={{ color: "var(--accent)" }} />
              <span className="min-w-0 truncate">{media.name}</span>
              {downloadButton}
            </p>
            {!original.blob ? <FileText size={52} className="m-auto" /> : isTextDoc(media) ? (
              <TextDocView blob={original.blob} name={media.name} />
            ) : (
              <iframe
                title={media.name}
                src={original.src || undefined}
                className="min-h-0 w-full flex-1"
                style={{ border: 0, background: "#fff" }}
              />
            )}
          </div>
        ) : (
          <div
            ref={(el) => registerEl(key, el)}
            data-viewer-current={active ? "" : undefined}
            className="w-full max-w-md rounded-2xl p-5 text-center"
            style={{ background: "var(--surface)" }}
          >
            <FileText size={36} className="mx-auto" style={{ color: "var(--accent)" }} />
            <p className="mt-2 break-all text-sm font-medium">{media.name}</p>
            <p className="mt-2 text-sm" style={{ color: "var(--dim)" }}>
              {media.url ? "此格式不支持预览" : "附件暂不可用"}
            </p>
            {media.url && downloadButton}
          </div>
        ))}
    </div>
  );
});

function MediaViewer({
  media,
  onClose,
  closing = false,
  expandOrigin = null,
  galleryItems = null,
}: {
  media: Media;
  onClose: () => void;
  closing?: boolean;
  galleryItems?: Media[] | null;
  expandOrigin?: ExpandOrigin | null;
}) {
  const items = useMemo(() => {
    const base = galleryItems && galleryItems.length > 1 ? galleryItems : [media];
    // Documents/files never ride the carousel (task 189); a lone
    // file keeps its single independent preview.
    const eligible = base.filter((m) => m.kind !== "file" && !!m.url);
    return eligible.length > 0 ? eligible : [media];
  }, [galleryItems, media]);
  const carousel = items.length > 1;
  const [index, setIndex] = useState(() => {
    const found = items.findIndex(
      (m) =>
        m === media ||
        (m.blobKey != null && m.blobKey === media.blobKey) ||
        (m.url != null && m.url === media.url && m.name === media.name),
    );
    return found >= 0 ? found : 0;
  });
  const current = items[index] ?? media;
  const currentKey = viewerMediaKey(current);

  const [drag, setDrag] = useState({ x: 0, y: 0 });
  const [trackAnim, setTrackAnim] = useState(false);
  const [zoom, setZoom] = useState<ViewerZoom>(VIEWER_ZOOM_IDENTITY);
  const [zoomAnim, setZoomAnim] = useState(false);
  const [chromeVisible, setChromeVisible] = useState(true);
  const rootRef = useRef<HTMLDivElement>(null);
  const slideEls = useRef(new Map<string, HTMLElement>());
  const registerEl = useCallback((key: string, el: HTMLElement | null) => {
    if (el) slideEls.current.set(key, el);
    else slideEls.current.delete(key);
  }, []);
  // Live mirror for the window-level gesture handlers.
  const liveRef = useRef({ index, zoom, drag, current, carousel, closing });
  liveRef.current = { index, zoom, drag, current, carousel, closing };
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  const goTo = useCallback(
    (next: number) => {
      const clamped = Math.max(0, Math.min(items.length - 1, next));
      setTrackAnim(true);
      setDrag({ x: 0, y: 0 });
      setZoomAnim(false);
      setZoom(VIEWER_ZOOM_IDENTITY);
      setIndex(clamped);
    },
    [items.length],
  );
  const navigate = useCallback(
    (dir: 1 | -1) => goTo(liveRef.current.index + dir),
    [goTo],
  );

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "ArrowRight") navigate(1);
      else if (e.key === "ArrowLeft") navigate(-1);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [navigate]);

  /* ------------------------------ zoom math ------------------------------ */
  const currentEl = useCallback(
    () => slideEls.current.get(viewerMediaKey(liveRef.current.current)) ?? null,
    [],
  );
  const naturalScale = useCallback(() => {
    const el = currentEl();
    const m = liveRef.current.current;
    if (!el || !el.offsetWidth) return 1;
    const natural =
      (m.blobKey ? naturalSizeCache.get(m.blobKey) : null) ??
      (m.url ? naturalSizeCache.get(m.url) : null) ??
      null;
    return natural ? natural.w / el.offsetWidth : 1;
  }, [currentEl]);
  const maxScale = useCallback(
    () => Math.max(4, naturalScale()),
    [naturalScale],
  );
  const clampPan = useCallback(
    (z: ViewerZoom): ViewerZoom => {
      const el = currentEl();
      const root = rootRef.current;
      if (!el || !root) return z;
      const maxTx = Math.max(0, (el.offsetWidth * z.s - root.clientWidth) / 2);
      const maxTy = Math.max(0, (el.offsetHeight * z.s - root.clientHeight) / 2);
      return {
        s: z.s,
        tx: Math.max(-maxTx, Math.min(maxTx, z.tx)),
        ty: Math.max(-maxTy, Math.min(maxTy, z.ty)),
      };
    },
    [currentEl],
  );
  // Loose clamp for IN-PROGRESS zooming (wheel steps, task 189
  // anchor fix, CEO 2026-12-14): the coverage clamp above must not
  // run mid-zoom — at moderate scales the translation an off-centre
  // anchor needs exceeds the coverage range (it is 0 while the
  // scaled image still fits the viewport), so clamping stole the
  // anchor and the focus visibly jumped toward centre on every
  // wheel notch. While zooming, only keep a sliver of the image on
  // screen; the coverage clamp still applies where a gesture ENDS
  // framed (double-tap toggle, pinch/pan release settle).
  const clampZoomLoose = useCallback(
    (z: ViewerZoom): ViewerZoom => {
      const el = currentEl();
      const root = rootRef.current;
      if (!el || !root) return z;
      const maxTx = Math.max(0, (el.offsetWidth * z.s + root.clientWidth) / 2 - 48);
      const maxTy = Math.max(0, (el.offsetHeight * z.s + root.clientHeight) / 2 - 48);
      return {
        s: z.s,
        tx: Math.max(-maxTx, Math.min(maxTx, z.tx)),
        ty: Math.max(-maxTy, Math.min(maxTy, z.ty)),
      };
    },
    [currentEl],
  );
  // Zoom keeping the content point under (clientX, clientY) fixed.
  // The layout centre comes from renderedLayoutCenter (the rendered
  // frame's own rect + transform pair), never from liveRef zoom:
  // gesture events outrun React renders (120Hz touch, trackpad
  // wheel), and pairing a stale rect with the newest tx/ty shifts
  // the derived centre by the render lag — the anchor formula then
  // amplifies that shift by the scale ratio on every event, which
  // is the drift the CEO's screen recording showed.
  const zoomAt = useCallback(
    (clientX: number, clientY: number, nextS: number, animate: boolean) => {
      const el = currentEl();
      if (!el) return;
      const z = liveRef.current.zoom;
      const { cx: layoutCx, cy: layoutCy } = renderedLayoutCenter(el);
      const px = clientX - layoutCx;
      const py = clientY - layoutCy;
      const s = Math.max(1, Math.min(maxScale(), nextS));
      const raw: ViewerZoom = {
        s,
        tx: px - (px - z.tx) * (s / z.s),
        ty: py - (py - z.ty) * (s / z.s),
      };
      const next =
        s <= 1.001
          ? VIEWER_ZOOM_IDENTITY
          : animate
            ? clampPan(raw)
            : clampZoomLoose(raw);
      setZoomAnim(animate);
      setZoom(next);
      liveRef.current.zoom = next;
    },
    [clampPan, clampZoomLoose, currentEl, maxScale],
  );

  // Wheel = zoom around the cursor for images (task 189, replacing
  // wheel-switch); over video/audio it still steps the carousel.
  useEffect(() => {
    const el = rootRef.current;
    if (!el) return;
    let lastSwitchAt = 0;
    let settleTimer = 0;
    const onWheel = (e: WheelEvent) => {
      if (liveRef.current.closing) return;
      const m = liveRef.current.current;
      if (m.kind === "image") {
        e.preventDefault();
        const unit = e.deltaMode === 1 ? 33 : e.deltaMode === 2 ? 400 : 1;
        const delta = e.deltaY * unit;
        if (delta === 0) return;
        const factor = Math.exp(-delta * (e.ctrlKey ? 0.01 : 0.0016));
        zoomAt(e.clientX, e.clientY, liveRef.current.zoom.s * factor, false);
        window.clearTimeout(settleTimer);
        settleTimer = window.setTimeout(() => {
          if (liveRef.current.zoom.s < 1.05) {
            setZoomAnim(true);
            setZoom(VIEWER_ZOOM_IDENTITY);
            liveRef.current.zoom = VIEWER_ZOOM_IDENTITY;
          }
        }, 160);
      } else if (liveRef.current.carousel) {
        const delta =
          Math.abs(e.deltaX) >= Math.abs(e.deltaY) ? e.deltaX : e.deltaY;
        if (delta === 0) return;
        e.preventDefault();
        const now = Date.now();
        if (now - lastSwitchAt < 350) return;
        lastSwitchAt = now;
        navigate(delta > 0 ? 1 : -1);
      }
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => {
      el.removeEventListener("wheel", onWheel);
      window.clearTimeout(settleTimer);
    };
  }, [navigate, zoomAt]);

  /* ------------------------------ gestures ------------------------------ */
  type Gesture = {
    pointers: Map<number, { x: number; y: number }>;
    mode: "undecided" | "carousel" | "pan" | "pinch" | "dismiss" | "none";
    startX: number;
    startY: number;
    startAt: number;
    startZoom: ViewerZoom;
    pinchDist: number;
    pinchCx: number;
    pinchCy: number;
    samples: { x: number; y: number; t: number }[];
    moved: boolean;
  };
  const gestureRef = useRef<Gesture | null>(null);
  const lastTapRef = useRef<{ at: number; x: number; y: number } | null>(null);
  const tapTimerRef = useRef(0);

  const onPointerDown = (e: React.PointerEvent) => {
    if (closing) return;
    const target = e.target as Element;
    if (target.closest("button, a, iframe, audio")) return;
    if (current.kind === "file") return;
    const video = target.closest("video");
    if (video) {
      const r = video.getBoundingClientRect();
      if (e.clientY > r.bottom - 56) return; // controls strip
    }
    if (e.pointerType === "mouse" && e.button !== 0) return;
    window.clearTimeout(tapTimerRef.current);
    let g = gestureRef.current;
    if (!g) {
      g = {
        pointers: new Map(),
        mode: "undecided",
        startX: e.clientX,
        startY: e.clientY,
        startAt: Date.now(),
        startZoom: liveRef.current.zoom,
        pinchDist: 0,
        pinchCx: 0,
        pinchCy: 0,
        samples: [{ x: e.clientX, y: e.clientY, t: performance.now() }],
        moved: false,
      };
      gestureRef.current = g;
    }
    g.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (g.pointers.size === 2 && current.kind === "image") {
      const [a, b] = [...g.pointers.values()];
      g.mode = "pinch";
      g.startZoom = liveRef.current.zoom;
      g.pinchDist = Math.hypot(a!.x - b!.x, a!.y - b!.y) || 1;
      g.pinchCx = (a!.x + b!.x) / 2;
      g.pinchCy = (a!.y + b!.y) / 2;
      setTrackAnim(false);
      setDrag({ x: 0, y: 0 });
      setZoomAnim(false);
    }
  };

  useEffect(() => {
    const rubber = (v: number, limit: number) =>
      Math.abs(v) <= limit ? v : Math.sign(v) * (limit + (Math.abs(v) - limit) * 0.35);
    const onMove = (e: PointerEvent) => {
      const g = gestureRef.current;
      if (!g || !g.pointers.has(e.pointerId)) return;
      g.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      const now = performance.now();
      g.samples.push({ x: e.clientX, y: e.clientY, t: now });
      g.samples = g.samples.filter((s) => now - s.t < 120);
      const live = liveRef.current;

      if (g.mode === "pinch" && g.pointers.size >= 2) {
        const [a, b] = [...g.pointers.values()];
        const dist = Math.hypot(a!.x - b!.x, a!.y - b!.y) || 1;
        const cx = (a!.x + b!.x) / 2;
        const cy = (a!.y + b!.y) / 2;
        const el = currentEl();
        if (!el) return;
        // Rubber-band past both zoom limits; release settles.
        let s = g.startZoom.s * (dist / g.pinchDist);
        const max = maxScale();
        if (s < 1) s = 1 - (1 - s) * 0.35;
        if (s > max) s = max + (s - max) * 0.2;
        // Anchor = the content point that sat under the pinch
        // midpoint when the gesture began; it must render under
        // the CURRENT midpoint at the new scale (midpoint travel
        // pans 1:1). The layout centre comes from the rendered
        // frame's own rect + transform pair — pairing the rect
        // with live.zoom here mixed two different frames whenever
        // a pointermove landed before React rendered the previous
        // zoom, and the error compounded move after move.
        const { cx: layoutCx, cy: layoutCy } = renderedLayoutCenter(el);
        const qx = (g.pinchCx - layoutCx - g.startZoom.tx) / g.startZoom.s;
        const qy = (g.pinchCy - layoutCy - g.startZoom.ty) / g.startZoom.s;
        const next: ViewerZoom = {
          s,
          tx: cx - layoutCx - qx * s,
          ty: cy - layoutCy - qy * s,
        };
        setZoom(next);
        live.zoom = next;
        g.moved = true;
        return;
      }
      if (g.pointers.size !== 1) return;
      const dx = e.clientX - g.startX;
      const dy = e.clientY - g.startY;
      if (g.mode === "undecided") {
        if (Math.hypot(dx, dy) < 7) return;
        g.moved = true;
        if (live.current.kind === "image" && live.zoom.s > 1.01) {
          g.mode = "pan";
          setZoomAnim(false);
        } else if (Math.abs(dx) >= Math.abs(dy)) {
          g.mode = live.carousel ? "carousel" : "none";
          setTrackAnim(false);
        } else {
          g.mode = "dismiss";
          setTrackAnim(false);
        }
      }
      if (g.mode === "carousel") {
        const atEdge =
          (dx > 0 && live.index === 0) ||
          (dx < 0 && live.index === items.length - 1);
        setDrag({ x: atEdge ? dx * 0.35 : dx, y: 0 });
      } else if (g.mode === "dismiss") {
        setDrag({ x: 0, y: dy * (dy > 0 ? 1 : 0.35) });
      } else if (g.mode === "pan") {
        const el = currentEl();
        const root = rootRef.current;
        if (!el || !root) return;
        const s = g.startZoom.s;
        // The grab may start beyond the coverage range (a wheel
        // zoom resting on its anchor): rubber-band around the
        // farther of the coverage limit and the grabbed position,
        // so the first move never snaps the image back.
        const maxTx = Math.max(
          Math.max(0, (el.offsetWidth * s - root.clientWidth) / 2),
          Math.abs(g.startZoom.tx),
        );
        const maxTy = Math.max(
          Math.max(0, (el.offsetHeight * s - root.clientHeight) / 2),
          Math.abs(g.startZoom.ty),
        );
        const next: ViewerZoom = {
          s,
          tx: rubber(g.startZoom.tx + dx, maxTx),
          ty: rubber(g.startZoom.ty + dy, maxTy),
        };
        setZoom(next);
        live.zoom = next;
      }
    };
    const onUp = (e: PointerEvent) => {
      const g = gestureRef.current;
      if (!g || !g.pointers.has(e.pointerId)) return;
      g.pointers.delete(e.pointerId);
      const live = liveRef.current;
      const velocity = () => {
        const s = g.samples;
        if (s.length < 2) return { vx: 0, vy: 0 };
        const first = s[0]!;
        const last = s[s.length - 1]!;
        const dt = Math.max(1, last.t - first.t);
        return { vx: (last.x - first.x) / dt, vy: (last.y - first.y) / dt };
      };
      if (g.mode === "pinch") {
        if (g.pointers.size > 0) {
          // One finger remains: re-anchor as a pan/undecided drag.
          const [p] = [...g.pointers.values()];
          g.mode = "undecided";
          g.startX = p!.x;
          g.startY = p!.y;
          g.startZoom = live.zoom;
          g.samples = [{ x: p!.x, y: p!.y, t: performance.now() }];
          return;
        }
        gestureRef.current = null;
        if (live.zoom.s < 1.02) {
          setZoomAnim(true);
          setZoom(VIEWER_ZOOM_IDENTITY);
          live.zoom = VIEWER_ZOOM_IDENTITY;
        } else {
          const settled = clampPan({
            ...live.zoom,
            s: Math.min(maxScale(), live.zoom.s),
          });
          setZoomAnim(true);
          setZoom(settled);
          live.zoom = settled;
        }
        return;
      }
      if (g.pointers.size > 0) return;
      gestureRef.current = null;
      const dx = e.clientX - g.startX;
      const dy = e.clientY - g.startY;
      const { vx, vy } = velocity();
      if (g.mode === "carousel") {
        const threshold = Math.min(80, (rootRef.current?.clientWidth ?? 360) * 0.18);
        if (dx < -threshold || (vx < -0.45 && dx < -24)) goTo(live.index + 1);
        else if (dx > threshold || (vx > 0.45 && dx > 24)) goTo(live.index - 1);
        else {
          setTrackAnim(true);
          setDrag({ x: 0, y: 0 });
        }
        return;
      }
      if (g.mode === "dismiss") {
        if (dy > 110 || (vy > 0.6 && dy > 40)) {
          onCloseRef.current();
        } else {
          setTrackAnim(true);
          setDrag({ x: 0, y: 0 });
        }
        return;
      }
      if (g.mode === "pan") {
        const target = clampPan({
          s: live.zoom.s,
          tx: live.zoom.tx + vx * 170,
          ty: live.zoom.ty + vy * 170,
        });
        setZoomAnim(true);
        setZoom(target);
        live.zoom = target;
        return;
      }
      // Tap: double-tap toggles 100% (images); a lone single tap
      // toggles the chrome after the double-tap window passes.
      if (!g.moved && Date.now() - g.startAt < 350) {
        const last = lastTapRef.current;
        if (
          last &&
          Date.now() - last.at < 320 &&
          Math.hypot(e.clientX - last.x, e.clientY - last.y) < 44
        ) {
          lastTapRef.current = null;
          window.clearTimeout(tapTimerRef.current);
          if (live.current.kind === "image") {
            if (live.zoom.s > 1.05) {
              setZoomAnim(true);
              setZoom(VIEWER_ZOOM_IDENTITY);
              live.zoom = VIEWER_ZOOM_IDENTITY;
            } else {
              const ns = naturalScale();
              zoomAt(
                e.clientX,
                e.clientY,
                // 100% natural pixels; when fit is already ~100%
                // (small image), zoom 2.5x so the toggle shows.
                ns > 1.05 ? ns : 2.5,
                true,
              );
            }
          }
        } else {
          lastTapRef.current = { at: Date.now(), x: e.clientX, y: e.clientY };
          window.clearTimeout(tapTimerRef.current);
          tapTimerRef.current = window.setTimeout(() => {
            lastTapRef.current = null;
            setChromeVisible((v) => !v);
          }, 330);
        }
      }
    };
    const onCancel = (e: PointerEvent) => {
      const g = gestureRef.current;
      if (!g) return;
      g.pointers.delete(e.pointerId);
      if (g.pointers.size === 0) {
        gestureRef.current = null;
        setTrackAnim(true);
        setDrag({ x: 0, y: 0 });
        if (liveRef.current.zoom.s < 1.02) {
          setZoomAnim(true);
          setZoom(VIEWER_ZOOM_IDENTITY);
          liveRef.current.zoom = VIEWER_ZOOM_IDENTITY;
        }
      }
    };
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
    window.addEventListener("pointercancel", onCancel);
    return () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      window.removeEventListener("pointercancel", onCancel);
    };
  }, [clampPan, currentEl, goTo, items.length, maxScale, naturalScale, zoomAt]);

  /* ------------------------- expand / close ------------------------- */
  const expandable =
    expandOrigin != null &&
    !!current.url &&
    (current.kind === "image" || current.kind === "video" || current.kind === "audio");
  const expandAnimations = useRef<Animation[]>([]);
  const hiddenThumbRef = useRef<{ el: HTMLElement; prev: string } | null>(null);
  const hideThumb = (el: HTMLElement | null) => {
    if (hiddenThumbRef.current?.el === el) return;
    if (hiddenThumbRef.current) {
      hiddenThumbRef.current.el.style.visibility = hiddenThumbRef.current.prev;
      hiddenThumbRef.current = null;
    }
    if (el) {
      hiddenThumbRef.current = { el, prev: el.style.visibility };
      el.style.visibility = "hidden";
    }
  };
  // Hide the opening thumbnail while the preview is open so one
  // image never shows twice; restored on unmount / re-targeted on
  // close to the current item's thumbnail.
  useLayoutEffect(() => {
    if (expandable && expandOrigin?.el) hideThumb(expandOrigin.el);
    return () => hideThumb(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useLayoutEffect(() => {
    if (!expandable || !expandOrigin) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const el = slideEls.current.get(currentKey);
    if (!el) return;
    const frames = mediaExpandFrames(el, expandOrigin);
    if (!frames) return;
    expandAnimations.current = [
      el.animate(frames, { duration: EXPAND_OPEN_MS, easing: EXPAND_EASING }),
      ...Array.from(
        rootRef.current?.querySelectorAll<HTMLElement>("[data-viewer-chrome]") ??
          [],
      ).map((chrome) =>
        chrome.animate([{ opacity: 0 }, { opacity: 1 }], {
          delay: Math.round(150 / 1.5),
          duration: Math.round(200 / 1.5),
          easing: "ease-out",
          fill: "backwards" as FillMode,
        }),
      ),
    ];
    return () => expandAnimations.current.forEach((a) => a.cancel());
    // Mount only: the origin is fixed for this opening.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useLayoutEffect(() => {
    if (!closing) return;
    window.clearTimeout(tapTimerRef.current);
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const el = slideEls.current.get(currentKey);
    if (!el) return;
    // Task 189: shrink into the CURRENT item's thumbnail. Find it
    // in the chat, scroll the strip / chat so it is visible first
    // (it may sit outside the strip's visible range after paging
    // through the carousel), then measure it live.
    const thumbCandidates = Array.from(
      document.querySelectorAll<HTMLElement>("[data-media-thumb]"),
    ).filter((n) => n.dataset.mediaThumb === currentKey);
    const thumb =
      thumbCandidates.find((n) =>
        (n.getAttribute("aria-label") ?? "").includes(current.name),
      ) ?? thumbCandidates[0];
    let origin: ExpandOrigin | null = null;
    if (thumb) {
      const strip = thumb.closest<HTMLElement>(".image-strip");
      if (strip) {
        const er = thumb.getBoundingClientRect();
        const sr = strip.getBoundingClientRect();
        if (er.left < sr.left || er.right > sr.right) {
          strip.scrollLeft +=
            er.left + er.width / 2 - (sr.left + sr.width / 2);
        }
      }
      const scroller = thumb.closest<HTMLElement>(".chat-scrollbar");
      if (scroller) {
        const er = thumb.getBoundingClientRect();
        const sr = scroller.getBoundingClientRect();
        if (er.top < sr.top + 8 || er.bottom > sr.bottom - 8) {
          scroller.scrollTop +=
            er.top + er.height / 2 - (sr.top + sr.height / 2);
        }
      }
      origin = captureExpandOrigin(thumb);
      hideThumb(thumb);
    } else if (expandOrigin?.el) {
      origin = captureExpandOrigin(expandOrigin.el) || expandOrigin;
    }
    expandAnimations.current.forEach((a) => a.cancel());
    const chromeAnims = Array.from(
      rootRef.current?.querySelectorAll<HTMLElement>("[data-viewer-chrome]") ??
        [],
    ).map((chrome) =>
      chrome.animate(
        [{ opacity: getComputedStyle(chrome).opacity }, { opacity: 0 }],
        { duration: Math.round(120 / 1.5), fill: "forwards" as FillMode },
      ),
    );
    if (!origin || !expandable) {
      expandAnimations.current = [
        el.animate(
          [
            { opacity: 1, transform: getComputedStyle(el).transform },
            { opacity: 0, transform: "scale(0.94)" },
          ],
          { duration: EXPAND_CLOSE_MS, easing: EXPAND_EASING, fill: "forwards" },
        ),
        ...chromeAnims,
      ];
      return;
    }
    // Untransformed layout rect of the (possibly zoomed/panned)
    // slide element, so the shrink lands exactly on the thumbnail.
    // Centre from the rendered frame's own rect + transform pair
    // (renderedLayoutCenter), not liveRef zoom — same mixed-frame
    // hazard as the zoom anchors.
    const { cx: layoutCx, cy: layoutCy } = renderedLayoutCenter(el);
    const layoutRect = {
      left: layoutCx - el.offsetWidth / 2,
      top: layoutCy - el.offsetHeight / 2,
      width: el.offsetWidth,
      height: el.offsetHeight,
    };
    const frames = mediaExpandFrames(el, origin, layoutRect);
    if (!frames) return;
    const reverseFrames = [...frames].reverse();
    const cs = getComputedStyle(el);
    reverseFrames[0] = {
      transform: cs.transform,
      clipPath: cs.clipPath,
      borderRadius: cs.borderRadius,
      opacity: cs.opacity,
    };
    expandAnimations.current = [
      el.animate(reverseFrames, {
        duration: EXPAND_CLOSE_MS,
        easing: EXPAND_EASING,
        fill: "forwards",
      }),
      ...chromeAnims,
    ];
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [closing]);

  const chromeStyle: React.CSSProperties = {
    opacity: chromeVisible ? 1 : 0,
    pointerEvents: chromeVisible ? "auto" : "none",
    transition: "opacity 220ms ease",
  };
  const dismissFade = Math.min(0.65, Math.abs(drag.y) / 420);

  return (
    <div ref={rootRef} className="fixed inset-0 z-[80] overflow-hidden">
      <button
        type="button"
        aria-label="关闭预览"
        className={`overlay-backdrop absolute inset-0 ${closing ? "backdrop-out" : "fade-in"}`}
        style={{
          background: "rgba(0,0,0,0.92)",
          backgroundImage: "none",
          opacity: 1 - dismissFade,
        }}
        onClick={onClose}
      />
      <div
        className={`absolute inset-0 select-none overflow-hidden ${expandable ? "" : closing ? "viewer-out" : "viewer-in"}`}
        style={{ touchAction: "none" }}
        onPointerDown={onPointerDown}
      >
        <div
          data-viewer-track=""
          className="flex h-full"
          style={{
            transform: `translate3d(calc(${-index * 100}% + ${drag.x}px), ${drag.y}px, 0)`,
            transition: trackAnim
              ? "transform 420ms cubic-bezier(0.32, 0.72, 0, 1)"
              : "none",
            willChange: "transform",
          }}
          onTransitionEnd={(e) => { if (e.target === e.currentTarget) setTrackAnim(false); }}
        >
          {items.map((m, i) => (
            <ViewerSlide
              key={`${viewerMediaKey(m)}-${i}`}
              media={m}
              active={i === index}
              near={Math.abs(i - index) <= 1}
              zoom={i === index && m.kind === "image" ? zoom : null}
              zoomAnim={zoomAnim}
              registerEl={registerEl}
            />
          ))}
        </div>
      </div>
      <button
        type="button"
        aria-label="关闭"
        data-viewer-chrome=""
        onClick={onClose}
        className="absolute z-10 flex items-center justify-center rounded-full text-white"
        style={{
          top: "calc(env(safe-area-inset-top, 0px) + 16px)",
          right: "calc(env(safe-area-inset-right, 0px) + 16px)",
          width: 36,
          height: 36,
          ...VIEWER_GLASS,
          ...chromeStyle,
        }}
      >
        <X size={18} />
      </button>
      {carousel && (
        <>
          <button
            type="button"
            aria-label="上一张"
            data-viewer-chrome=""
            disabled={index === 0}
            onClick={() => navigate(-1)}
            className="absolute z-10 flex items-center justify-center rounded-full text-white disabled:opacity-30"
            style={{
              top: "50%",
              transform: "translateY(-50%)",
              left: "calc(env(safe-area-inset-left, 0px) + 12px)",
              width: 40,
              height: 40,
              ...VIEWER_GLASS,
              ...chromeStyle,
            }}
          >
            <ChevronLeft size={20} />
          </button>
          <button
            type="button"
            aria-label="下一张"
            data-viewer-chrome=""
            disabled={index === items.length - 1}
            onClick={() => navigate(1)}
            className="absolute z-10 flex items-center justify-center rounded-full text-white disabled:opacity-30"
            style={{
              top: "50%",
              transform: "translateY(-50%)",
              right: "calc(env(safe-area-inset-right, 0px) + 12px)",
              width: 40,
              height: 40,
              ...VIEWER_GLASS,
              ...chromeStyle,
            }}
          >
            <ChevronRight size={20} />
          </button>
        </>
      )}
      <div
        data-viewer-chrome=""
        className="pointer-events-none absolute left-1/2 z-10 flex -translate-x-1/2 flex-col items-center gap-1.5"
        style={{
          bottom: "calc(env(safe-area-inset-bottom, 0px) + 16px)",
          maxWidth: "calc(100vw - 32px)",
          ...chromeStyle,
          pointerEvents: "none",
        }}
      >
        {carousel && (
          <div
            data-viewer-position=""
            aria-label={`第 ${index + 1} 张，共 ${items.length} 张`}
            className="rounded-full px-3 py-1 text-xs font-medium text-white"
            style={VIEWER_GLASS}
          >
            {index + 1} / {items.length}
          </div>
        )}
        {current.kind !== "file" && current.url && (
          <p className="max-w-full truncate text-xs text-white/70">
            {current.name}
          </p>
        )}
      </div>
    </div>
  );
}


/* --------------------------------- sidebar -------------------------------- */
// Sidebar rows are uniform: avatar, name + department/title, and current
// status only. Quotas live in the member's detail sheet, so every member
// card keeps the same height and layout.

// Row content shared by the list row and the drag overlay clone, so
// the floating row looks exactly like the one it lifted from.
function MemberRowContent({ member }: { member: Member }) {
  return (
    <>
      <div className="relative shrink-0">
        <Avatar member={member} size={44} />
        {/* Plain solid status dot — deliberately no ring, border, or halo. */}
        <span className="absolute -bottom-0.5 -right-0.5 flex">
          <StatusDot status={member.status} size={11} />
        </span>
      </div>
      <div className="min-w-0 flex-1">
        <p className="truncate text-[15px] font-semibold leading-snug">
          {member.name}
          <span className="ml-2 text-xs font-normal" style={{ color: "var(--dim)" }}>
            {member.department}
            {member.title ? ` · ${member.title}` : ""}
          </span>
        </p>
        <p className="mt-0.5 truncate text-xs leading-snug" style={{ color: "var(--dim)" }}>
          {statusText(member)}
        </p>
      </div>
      <ChevronRight size={16} style={{ color: "var(--dim)" }} className="shrink-0" />
    </>
  );
}

function MemberRow({
  member,
  onOpen,
  onMenu,
  onPressStart,
}: {
  member: Member;
  onOpen: (m: Member, origin?: ExpandOrigin | null) => void;
  onMenu: (
    e: { clientX: number; clientY: number; preventDefault?: () => void; stopPropagation?: () => void },
    m: Member,
  ) => void;
  // Long-press drag reorder (2026-12-11): Sidebar owns the gesture —
  // press-and-hold ~350ms lifts the row into a drag (mouse or touch);
  // a plain tap still opens the profile, right-click still opens the
  // menu, and a long press released without moving opens the menu
  // too (the old long-press behaviour, preserved).
  onPressStart: (e: RPointerEvent<HTMLButtonElement>, m: Member) => void;
}) {
  return (
    <button
      type="button"
      // Task 159: grow out of the avatar disc, not the whole row.
      onClick={(e) => onOpen(member, captureAvatarExpandOrigin(e.currentTarget))}
      onContextMenu={(e) => onMenu(e, member)}
      onPointerDown={(e) => onPressStart(e, member)}
      aria-label={`${member.name}，点击查看资料，长按拖动调整顺序`}
      className="pressable long-press-target flex w-full select-none items-center gap-3 px-4 py-2.5 text-left"
      style={{ minHeight: 64 }}
    >
      <MemberRowContent member={member} />
    </button>
  );
}

// Task 151 (CEO 2026-12-12): with more than five members the sidebar
// switches to a fixed 3-column grid, left-to-right top-to-bottom; the
// last cell is the add-member entry. Each cell is the Gemini scheme:
// circular avatar with a floating name capsule below it, status dot
// before the name inside the capsule, no department/status text.
function MemberGridContent({ member }: { member: Member }) {
  return (
    <span className="flex flex-col items-center">
      {/* Task 156: hover scales only this avatar wrapper (theme.css
          .member-grid-avatar). Task 159: a click no longer plays the
          shrink-and-recover bounce here — the avatar itself pops out
          into the profile card, which replaces that feedback (the
          add-member cell likewise pops its disc out into its sheet). */}
      <span className="member-grid-avatar">
        <Avatar member={member} size={54} />
      </span>
      <span
        className="relative z-10 -mt-3 flex max-w-full items-center gap-1 rounded-full px-2 py-[3px]"
        style={{
          background: "var(--surface)",
          border: "1px solid var(--border)",
          // Task 172 (CEO 2026-12-13): capsule shadow softened
          // (was 0 2px 8px rgba(0,0,0,0.12)).
          boxShadow: "0 1px 4px rgba(0,0,0,0.06)",
        }}
      >
        <StatusDot status={member.status} size={6} />
        {/* Task 152: capsule name 13px -> 11px at the CEO's order. */}
        <span className="truncate text-[11px] font-medium leading-none">{member.name}</span>
      </span>
    </span>
  );
}

function MemberGridCell({
  member,
  onOpen,
  onMenu,
  onPressStart,
}: {
  member: Member;
  onOpen: (m: Member, origin?: ExpandOrigin | null) => void;
  onMenu: (
    e: { clientX: number; clientY: number; preventDefault?: () => void; stopPropagation?: () => void },
    m: Member,
  ) => void;
  onPressStart: (e: RPointerEvent<HTMLButtonElement>, m: Member) => void;
}) {
  return (
    <button
      type="button"
      // Task 159: the card pops out of the avatar disc (circle),
      // not the whole cell rectangle with its name capsule.
      onClick={(e) => onOpen(member, captureAvatarExpandOrigin(e.currentTarget))}
      onContextMenu={(e) => onMenu(e, member)}
      onPointerDown={(e) => onPressStart(e, member)}
      aria-label={`${member.name}，点击查看资料，长按拖动调整顺序`}
      className="member-grid-cell long-press-target flex w-full select-none flex-col items-center px-1 pb-2 pt-3"
    >
      <MemberGridContent member={member} />
    </button>
  );
}

// Task 156: the grid's last cell (拉入新成员) shares the member
// cells' hover treatment — no grey wash, its dashed disc scales on
// hover. Task 159 follow-up: like a member cell, a click no longer
// bounces the disc — the disc itself pops out into the add-member
// sheet (captureAddMemberExpandOrigin takes the circle, not the
// whole cell rectangle) and the sheet shrinks back into it.
function MemberGridAddCell({
  onAddMember,
}: {
  onAddMember: (origin?: ExpandOrigin | null) => void;
}) {
  return (
    <button
      type="button"
      onClick={(e) => onAddMember(captureAddMemberExpandOrigin(e.currentTarget))}
      aria-label="拉入新成员"
      className="member-grid-cell flex w-full select-none flex-col items-center px-1 pb-2 pt-3"
      style={{ color: "var(--accent)" }}
    >
      <span className="flex flex-col items-center">
        <span className="member-grid-avatar">
          <span
            data-add-member-disc=""
            className="flex items-center justify-center rounded-full"
            style={{
              width: 54,
              height: 54,
              border: "1.5px dashed color-mix(in srgb, var(--accent) 55%, transparent)",
            }}
          >
            <UserPlus size={20} />
          </span>
        </span>
        <span
          className="relative z-10 -mt-3 flex max-w-full items-center rounded-full px-2 py-[3px]"
          style={{
            background: "var(--surface)",
            border: "1px solid var(--border)",
            // Task 172: same softened capsule shadow as member cells.
            boxShadow: "0 1px 4px rgba(0,0,0,0.06)",
          }}
        >
          <span className="truncate text-[11px] font-medium leading-none">拉入新成员</span>
        </span>
      </span>
    </button>
  );
}

/* --------------------- version card + update check --------------------
   Task 179 (CEO 2026-12-13): the current version and the 更新 button
   moved out of the sidebar header into the settings sheet, as its
   first card — same rounded-2xl / surface-2 card, 14px semibold
   title and 12px dim description as every other settings row, with
   the old 34px capsule/button kept as the right-hand control (its
   grey fill flips to --surface so it still reads on the card). The
   sidebar header keeps only the 设置 / 折叠 round buttons. Opening
   settings mounts this card, which asynchronously asks the server
   (checkForUpdate) to read server/src/version.ts from the GitHub
   repo's main branch — the check runs server-side because the space
   iframe's CSP blocks the client fetching raw.githubusercontent.com
   directly (the capsule never turned blue when the client fetched
   it itself). When the remote version is newer the capsule turns
   into a blue 更新 button and the description names both versions,
   so the current version stays visible. Clicking it calls
   requestUpdate, which writes an escalation waking the GM to git
   pull + build/publish — the app itself never pulls. A failed check
   (remoteVersion null) only changes the description line; the grey
   capsule stays. */
function VersionUpdateCard() {
  const [remoteVersion, setRemoteVersion] = useState<string | null>(null);
  const [checkState, setCheckState] = useState<"checking" | "current" | "update" | "failed">(
    "checking",
  );
  const [updateState, setUpdateState] = useState<"idle" | "requesting" | "requested">("idle");
  // 诊断开关入口之二（任务 166）：长按版本号 800ms 切换性能诊断
  // 面板，与设置页开关等价，状态持久化在 diagnostics 模块。
  const versionPressTimer = useRef<number | null>(null);
  const versionLongPressProps = {
    onPointerDown: () => {
      if (versionPressTimer.current != null) window.clearTimeout(versionPressTimer.current);
      versionPressTimer.current = window.setTimeout(() => {
        versionPressTimer.current = null;
        setDiagEnabled(!isDiagEnabled());
      }, 800);
    },
    onPointerUp: () => {
      if (versionPressTimer.current != null) window.clearTimeout(versionPressTimer.current);
      versionPressTimer.current = null;
    },
    onPointerLeave: () => {
      if (versionPressTimer.current != null) window.clearTimeout(versionPressTimer.current);
      versionPressTimer.current = null;
    },
  };

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const r = await api.checkForUpdate({});
        if (cancelled) return;
        if (r.hasUpdate && r.remoteVersion) {
          setRemoteVersion(r.remoteVersion);
          setCheckState("update");
        } else if (r.remoteVersion) {
          setCheckState("current");
        } else {
          setCheckState("failed");
        }
      } catch {
        if (!cancelled) setCheckState("failed");
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const description =
    checkState === "update" && remoteVersion
      ? `当前 v${APP_VERSION}，发现新版本 v${remoteVersion}`
      : checkState === "current"
        ? "已是最新版本"
        : checkState === "failed"
          ? "更新检查暂时没成功，稍后再打开设置重试"
          : "正在检查更新…";

  return (
    <div className="mb-6 rounded-2xl px-3.5 py-3" style={{ background: "var(--surface-2)" }}>
      <div className="flex items-center justify-between gap-3">
        <div className="min-w-0">
          <p className="text-sm font-semibold">当前版本</p>
          <p className="mt-0.5 text-xs leading-relaxed tabular-nums" style={{ color: "var(--dim)" }}>
            {description}
          </p>
        </div>
        {checkState === "update" && remoteVersion ? (
          <button
            type="button"
            disabled={updateState !== "idle"}
            onClick={async () => {
              setUpdateState("requesting");
              try {
                await api.requestUpdate({ remoteVersion });
                setUpdateState("requested");
              } catch {
                setUpdateState("idle");
              }
            }}
            className="pressable flex shrink-0 items-center gap-1.5 rounded-full px-3.5 text-[13px] font-semibold text-white tabular-nums"
            style={{ background: "var(--accent)", height: 34, opacity: updateState === "idle" ? 1 : 0.75 }}
            title={`发现新版本 v${remoteVersion}（当前 v${APP_VERSION}），点击更新，长按切换 debug窗口`}
            aria-label={`更新到新版本 ${remoteVersion}，长按切换 debug窗口`}
            {...versionLongPressProps}
          >
            <RefreshCw size={14} className={updateState === "requesting" ? "animate-spin" : undefined} />
            {updateState === "requested" ? "更新中…" : "更新"}
          </button>
        ) : (
          <span
            className="flex shrink-0 items-center rounded-full px-3.5 text-[13px] font-medium tabular-nums"
            style={{ background: "var(--surface)", color: "var(--dim-2)", height: 34 }}
            title={`当前版本 v${APP_VERSION}（长按开启/关闭 debug窗口）`}
            aria-label={`当前版本 ${APP_VERSION}，长按切换 debug窗口`}
            {...versionLongPressProps}
          >
            v{APP_VERSION}
          </span>
        )}
      </div>
    </div>
  );
}

const Sidebar = memo(function Sidebar({
  state,
  onOpenMember,
  onMemberMenu,
  onAddMember,
  onOpenSettings,
  onCollapse,
  onReworkTask,
  onOpenTask,
  onOpenTaskBoard,
  glass = false,
}: {
  state: Pick<State, "members" | "tasks">;
  // Mobile drawer only (CEO, 2026-12-16): no solid background — the
  // content floats over the full-screen horizontal progressive blur.
  // Desktop keeps the solid window background.
  glass?: boolean;
  onOpenMember: (m: Member, origin?: ExpandOrigin | null) => void;
  onMemberMenu: (
    e: { clientX: number; clientY: number; preventDefault?: () => void; stopPropagation?: () => void },
    m: Member,
  ) => void;
  onAddMember: (origin?: ExpandOrigin | null) => void;
  onOpenSettings: (origin?: ExpandOrigin | null) => void;
  onCollapse?: () => void;
  onReworkTask: (task: Task) => void;
  onOpenTask: (taskId: number, origin?: ExpandOrigin | null) => void;
  onOpenTaskBoard: (origin?: ExpandOrigin | null) => void;
}) {
  const recentTasks = state.tasks.slice(0, 6);
  // Task 151: >5 members -> 3-column grid; <=5 keeps the list rows.
  const gridLayout = state.members.length > 5;

  /* ---------------- member long-press drag reorder ---------------- */
  // CEO 2026-12-11: press-and-hold a sidebar member (mouse or touch,
  // ~350ms) to lift the row and drag it to a new position, with the
  // task board's feel — floating clone under the pointer, dashed
  // placeholder at the insertion point, the other rows gliding out
  // of its way via FLIP. Every member can be reordered, CEO and GM
  // included (display order only). A tap still opens the profile, a
  // scroll/swipe cancels the pending press before it lifts, and a
  // long press released without moving opens the member menu (the
  // previous long-press behaviour). The new order persists through
  // reorderMembers (members.sort_order; getState already sorts by it).
  const queryClient = useQueryClient();
  const [memberDrag, setMemberDrag] = useState<{
    member: Member;
    pointerId: number;
    grabDX: number;
    grabDY: number;
    w: number;
    h: number;
    x: number;
    y: number;
    index: number;
    moved: boolean;
  } | null>(null);
  const memberDragRef = useRef<typeof memberDrag>(null);
  const pressRef = useRef<{
    member: Member;
    pointerId: number;
    startX: number;
    startY: number;
    rect: DOMRect;
    timer: number;
  } | null>(null);
  const suppressClickUntil = useRef(0);
  const memberRowEls = useRef(new Map<number, HTMLDivElement>());
  const memberListRef = useRef<HTMLDivElement>(null);
  const sidebarScrollRef = useRef<HTMLDivElement>(null);
  const memberOverlayRef = useRef<HTMLDivElement>(null);
  const prevMemberLayout = useRef(new Map<number, { x: number; y: number }>());
  const lastMemberAutoScrollAt = useRef(0);
  const [reorderError, setReorderError] = useState("");

  const reorder = useMutation({
    mutationFn: async (orderedIds: number[]) => await api.reorderMembers({ orderedIds }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["state"] }),
    onError: () => {
      queryClient.invalidateQueries({ queryKey: ["state"] });
      setReorderError("成员顺序保存失败，已恢复为最新状态，请重试");
    },
  });

  const clearMemberTransforms = useCallback(() => {
    for (const el of memberRowEls.current.values()) {
      el.style.transition = "";
      el.style.transform = "";
    }
    prevMemberLayout.current.clear();
  }, []);

  // Insertion index among the OTHER members, from layout positions
  // only (offsetTop ignores FLIP transforms; rows below the
  // placeholder are discounted by its height so the index doesn't
  // oscillate at the placeholder's own boundary — same guard as the
  // task board's hitTest).
  const memberHitIndex = useCallback(
    (clientX: number, clientY: number): number => {
      const list = memberListRef.current;
      if (!list) return 0;
      const listRect = list.getBoundingClientRect();
      const x = clientX - listRect.left;
      const y = clientY - listRect.top;
      const rows = Array.from(list.querySelectorAll<HTMLElement>("[data-member-row]"));
      if (gridLayout) {
        // Reading order: a cell counts as "before" the pointer when
        // its centre is in an earlier row band, or in the same band
        // and left of the pointer.
        let index = 0;
        for (const el of rows) {
          const cx = el.offsetLeft + el.offsetWidth / 2;
          const cy = el.offsetTop + el.offsetHeight / 2;
          if (cy < y - el.offsetHeight / 2 || (Math.abs(cy - y) <= el.offsetHeight / 2 && cx < x)) {
            index += 1;
          }
        }
        return index;
      }
      const ph = list.querySelector<HTMLElement>("[data-member-placeholder]");
      const phTop = ph ? ph.offsetTop : Number.POSITIVE_INFINITY;
      const phShift = ph ? ph.offsetHeight : 0;
      for (let i = 0; i < rows.length; i++) {
        const el = rows[i]!;
        const layoutTop = el.offsetTop - (el.offsetTop > phTop ? phShift : 0);
        if (y < layoutTop + el.offsetHeight / 2) return i;
      }
      return rows.length;
    },
    [gridLayout],
  );

  const memberAutoScroll = useCallback((clientY: number) => {
    const el = sidebarScrollRef.current;
    if (!el || el.scrollHeight <= el.clientHeight + 4) return;
    const now = performance.now();
    const dt = Math.min(50, now - lastMemberAutoScrollAt.current);
    lastMemberAutoScrollAt.current = now;
    if (dt <= 0) return;
    const r = el.getBoundingClientRect();
    const edge = 48;
    const maxStep = (dt / 1000) * 420;
    if (clientY < r.top + edge) el.scrollTop -= maxStep * (1 - (clientY - r.top) / edge);
    else if (clientY > r.bottom - edge) {
      el.scrollTop += maxStep * (1 - (r.bottom - clientY) / edge);
    }
  }, []);

  const endMemberDrag = useCallback(
    (commit: boolean) => {
      const active = memberDragRef.current;
      memberDragRef.current = null;
      setMemberDrag(null);
      clearMemberTransforms();
      if (!active) return;
      suppressClickUntil.current = Date.now() + 500;
      if (!commit) return;
      if (!active.moved) {
        // Long press without a drag: the member menu, as before.
        onMemberMenu({ clientX: active.x, clientY: active.y }, active.member);
        return;
      }
      const siblings = state.members.filter((m) => m.id !== active.member.id);
      const index = Math.max(0, Math.min(active.index, siblings.length));
      const originIndex = state.members.findIndex((m) => m.id === active.member.id);
      if (index === originIndex) return;
      const ordered = [...siblings.slice(0, index), active.member, ...siblings.slice(index)];
      setReorderError("");
      queryClient.setQueryData<State>(["state"], (cur) =>
        cur ? { ...cur, members: ordered } : cur,
      );
      reorder.mutate(ordered.map((m) => m.id));
    },
    [clearMemberTransforms, onMemberMenu, queryClient, reorder, state.members],
  );

  useEffect(() => {
    const onMove = (e: PointerEvent) => {
      const press = pressRef.current;
      if (press && e.pointerId === press.pointerId) {
        // Movement before the long press fires = scroll / drawer
        // swipe / mouse drag-select: cancel, never lift.
        if (Math.hypot(e.clientX - press.startX, e.clientY - press.startY) > 10) {
          window.clearTimeout(press.timer);
          pressRef.current = null;
        }
        return;
      }
      const active = memberDragRef.current;
      if (!active || e.pointerId !== active.pointerId) return;
      e.preventDefault();
      const overlay = memberOverlayRef.current;
      if (overlay) {
        overlay.style.left = `${e.clientX - active.grabDX}px`;
        overlay.style.top = `${e.clientY - active.grabDY}px`;
      }
      const index = memberHitIndex(e.clientX, e.clientY);
      const moved =
        active.moved || Math.hypot(e.clientX - active.x, e.clientY - active.y) > 6;
      if (index !== active.index || moved !== active.moved) {
        const next = { ...active, index, moved, x: e.clientX, y: e.clientY };
        memberDragRef.current = next;
        setMemberDrag(next);
      }
      memberAutoScroll(e.clientY);
    };
    const onUp = (e: PointerEvent) => {
      const press = pressRef.current;
      if (press && e.pointerId === press.pointerId) {
        window.clearTimeout(press.timer);
        pressRef.current = null;
        return; // plain tap: the row's click opens the profile
      }
      if (memberDragRef.current?.pointerId === e.pointerId) endMemberDrag(true);
    };
    const onCancel = (e: PointerEvent) => {
      const press = pressRef.current;
      if (press && e.pointerId === press.pointerId) {
        window.clearTimeout(press.timer);
        pressRef.current = null;
      }
      if (memberDragRef.current?.pointerId === e.pointerId) endMemberDrag(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && memberDragRef.current) endMemberDrag(false);
    };
    // While dragging, touch scrolling must not steal the gesture
    // (rows keep touch-action: pan-y so a pre-lift scroll still works).
    const onTouchMove = (e: TouchEvent) => {
      if (memberDragRef.current) e.preventDefault();
    };
    const onContextMenu = (e: Event) => {
      if (memberDragRef.current || pressRef.current) e.preventDefault();
    };
    window.addEventListener("pointermove", onMove, { passive: false });
    window.addEventListener("pointerup", onUp);
    window.addEventListener("pointercancel", onCancel);
    window.addEventListener("keydown", onKey);
    window.addEventListener("touchmove", onTouchMove, { passive: false });
    window.addEventListener("contextmenu", onContextMenu, true);
    return () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      window.removeEventListener("pointercancel", onCancel);
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("touchmove", onTouchMove);
      window.removeEventListener("contextmenu", onContextMenu, true);
    };
  }, [endMemberDrag, memberAutoScroll, memberHitIndex]);

  // FLIP let-way, same recipe as the task board: layout offsetTop
  // only, shift capped at one placeholder height.
  useLayoutEffect(() => {
    if (!memberDrag) return;
    const maxShift = Math.max(memberDrag.w, memberDrag.h) + 24;
    for (const [id, el] of memberRowEls.current) {
      const pos = { x: el.offsetLeft, y: el.offsetTop };
      const prev = prevMemberLayout.current.get(id);
      if (prev != null) {
        const dx = prev.x - pos.x;
        const dy = prev.y - pos.y;
        if (
          (Math.abs(dx) > 1 || Math.abs(dy) > 1) &&
          Math.abs(dx) <= maxShift &&
          Math.abs(dy) <= maxShift
        ) {
          el.style.transition = "none";
          el.style.transform = `translate(${dx}px, ${dy}px)`;
          requestAnimationFrame(() => {
            el.style.transition = "transform 200ms cubic-bezier(0.25, 0.9, 0.3, 1)";
            el.style.transform = "";
          });
        } else if ((Math.abs(dx) > maxShift || Math.abs(dy) > maxShift) && el.style.transform) {
          el.style.transition = "";
          el.style.transform = "";
        }
      }
      prevMemberLayout.current.set(id, pos);
    }
  });

  const onMemberPressStart = (e: RPointerEvent<HTMLButtonElement>, member: Member) => {
    if (e.pointerType === "mouse" && e.button !== 0) return;
    if (pressRef.current || memberDragRef.current) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const { pointerId, clientX: startX, clientY: startY } = e;
    const timer = window.setTimeout(() => {
      pressRef.current = null;
      prevMemberLayout.current = new Map(
        [...memberRowEls.current].map(
          ([id, el]) => [id, { x: el.offsetLeft, y: el.offsetTop }] as const,
        ),
      );
      try {
        navigator.vibrate?.(10);
      } catch {
        /* haptics are best-effort */
      }
      try {
        window.getSelection()?.removeAllRanges();
      } catch {
        /* selection cleanup is best-effort */
      }
      const next = {
        member,
        pointerId,
        grabDX: startX - rect.left,
        grabDY: startY - rect.top,
        w: rect.width,
        h: rect.height,
        x: startX,
        y: startY,
        index: state.members.findIndex((m) => m.id === member.id),
        moved: false,
      };
      memberDragRef.current = next;
      setMemberDrag(next);
    }, 350);
    pressRef.current = { member, pointerId, startX, startY, rect, timer };
  };

  const openMemberGuarded = (m: Member, origin?: ExpandOrigin | null) => {
    if (Date.now() < suppressClickUntil.current) return;
    onOpenMember(m, origin);
  };

  const visibleMembers = memberDrag
    ? state.members.filter((m) => m.id !== memberDrag.member.id)
    : state.members;
  const memberPlaceholder = memberDrag ? (
    <div
      data-member-placeholder
      className="flex-none"
      style={{
        height: memberDrag.h,
        borderRadius: gridLayout ? 16 : undefined,
        border: "1.5px dashed var(--accent)",
        background: "color-mix(in srgb, var(--accent) 7%, transparent)",
      }}
    />
  ) : null;

  return (
    <div
      className="relative flex h-full flex-col"
      style={{ background: glass ? "transparent" : "var(--window-bg)" }}
    >
      <div className="flex items-center justify-between px-4 pb-1 pt-4">
        <h2 className="text-xl font-bold">成员</h2>
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={(e) => onOpenSettings(captureExpandOrigin(e.currentTarget))}
            aria-label="设置"
            title="设置"
            className="pressable flex items-center justify-center rounded-full"
            style={{ background: "var(--surface-2)", color: "var(--dim-2)", width: 34, height: 34 }}
          >
            <Settings size={16} />
          </button>
          {onCollapse && (
            <button
              type="button"
              onClick={onCollapse}
              aria-label="折叠侧边栏"
              title="折叠侧边栏"
              className="pressable hidden items-center justify-center rounded-full lg:flex"
              style={{ background: "var(--surface-2)", color: "var(--dim-2)", width: 34, height: 34 }}
            >
              <PanelLeft size={16} />
            </button>
          )}
        </div>
      </div>
      <div
        ref={sidebarScrollRef}
        className="no-scrollbar min-h-0 flex-1 overflow-x-hidden overflow-y-auto"
        style={memberDrag ? { overflowY: "hidden", overflowAnchor: "none" } : undefined}
      >
        {reorderError && (
          <p className="px-4 pb-1 text-xs" style={{ color: "var(--red)" }} role="alert">
            {reorderError}
          </p>
        )}
        <div
          ref={memberListRef}
          className={gridLayout ? "relative grid grid-cols-3 px-2" : "relative"}
          style={{ overflowAnchor: "none" }}
        >
          {visibleMembers.map((m, i) => (
            <div key={m.id} className="contents">
              {memberDrag && memberDrag.index === i && memberPlaceholder}
              <div
                ref={(el) => {
                  if (el) memberRowEls.current.set(m.id, el);
                  else memberRowEls.current.delete(m.id);
                }}
                data-member-row={m.id}
                style={gridLayout ? undefined : { borderBottom: "1px solid var(--border)" }}
              >
                {gridLayout ? (
                  <MemberGridCell
                    member={m}
                    onOpen={openMemberGuarded}
                    onMenu={onMemberMenu}
                    onPressStart={onMemberPressStart}
                  />
                ) : (
                  <MemberRow
                    member={m}
                    onOpen={openMemberGuarded}
                    onMenu={onMemberMenu}
                    onPressStart={onMemberPressStart}
                  />
                )}
              </div>
            </div>
          ))}
          {memberDrag && memberDrag.index >= visibleMembers.length && memberPlaceholder}
          {/* 添加成员入口 (CEO 2026-12-11): bottom of the member list;
              in grid layout (task 151) it is the last grid cell. */}
          {gridLayout ? <MemberGridAddCell onAddMember={onAddMember} /> : null}
        </div>
        {!gridLayout && (
          <button
            type="button"
            // Task 159 follow-up: grow out of the dashed disc, not
            // the whole row rectangle (same as the grid cell).
            onClick={(e) => onAddMember(captureAddMemberExpandOrigin(e.currentTarget))}
            className="pressable flex w-full items-center gap-3 px-4 py-2.5 text-left"
            style={{ minHeight: 52, color: "var(--accent)" }}
          >
            <span
              data-add-member-disc=""
              className="flex items-center justify-center rounded-full"
              style={{
                width: 44,
                height: 44,
                border: "1.5px dashed color-mix(in srgb, var(--accent) 55%, transparent)",
              }}
            >
              <UserPlus size={17} />
            </span>
            <span className="text-sm font-medium">拉入新成员</span>
          </button>
        )}
        {recentTasks.length > 0 && (
          <div className="px-4 pb-8 pt-5">
            <div className="mb-2 flex items-center justify-between">
              <h3 className="text-sm font-semibold" style={{ color: "var(--dim-2)" }}>
                最近任务
              </h3>
              {/* Task 106: 更多 opens the task management board —
                  every task in status columns, drag to move. */}
              <button
                type="button"
                onClick={(e) => onOpenTaskBoard(captureExpandOrigin(e.currentTarget))}
                aria-label="打开任务管理"
                className="pressable flex items-center gap-1 rounded-full px-2 py-1 text-xs font-medium"
                style={{ background: "var(--surface-2)", color: "var(--dim-2)", minHeight: 24 }}
              >
                <LayoutGrid size={13} />
                更多
              </button>
            </div>
            <div className="space-y-2">
              {recentTasks.map((t) => {
                const assignee = state.members.find((m) => m.id === t.assigneeId);
                return (
                  <div
                    key={t.id}
                    className="relative rounded-2xl px-3 py-2.5"
                    style={
                      glass
                        ? {
                            // Mobile drawer only (CEO, 2026-12-16):
                            // translucent card over the progressive
                            // blur — 50% surface + its own 20px
                            // backdrop blur. Desktop sidebar and
                            // chat task cards keep the solid surface.
                            background:
                              "color-mix(in srgb, var(--surface-2) 50%, transparent)",
                            backdropFilter: "blur(20px)",
                            WebkitBackdropFilter: "blur(20px)",
                            // Same translucent border as the chat
                            // task card (CEO, 2026-12-16).
                            border: "1px solid var(--border)",
                          }
                        : {
                            background: "var(--surface-2)",
                            // Same translucent border as the chat
                            // task card (CEO, 2026-12-16).
                            border: "1px solid var(--border)",
                          }
                    }
                  >
                    {/* Task 101: the whole recent-task card opens the
                        task details window, exactly like the chat
                        card — a card-wide trigger under the content,
                        with the action row lifted above it (z-20) so
                        通过 / 返工 keep their own taps. */}
                    <button
                      type="button"
                      className="task-card-details-trigger overlay-backdrop absolute inset-0 z-10 w-full rounded-2xl"
                      aria-label={`查看任务详情：#${t.id} ${t.title}`}
                      aria-haspopup="dialog"
                      onClick={(e) => {
                        playTaskCardClickSound();
                        // Task 129: capture this card's rect so the
                        // details window grows out of it (the trigger
                        // covers the whole card, same rect/radius).
                        onOpenTask(t.id, captureExpandOrigin(e.currentTarget));
                      }}
                    />
                    <div className="relative">
                      <p className="min-w-0 truncate text-sm font-medium">#{t.id} {t.title}</p>
                      <p className="mt-0.5 text-xs" style={{ color: "var(--dim)" }}>
                        {assignee
                          ? `${assignee.name} 负责`
                          : "待分派"} ·{" "}
                        {new Date(t.createdAt).toLocaleDateString("zh-CN")}
                      </p>
                      {/* Action row (task 100): same strip as the chat
                          card — status pill · 通过 · 返工 below the
                          title, at the shared chip height. */}
                      <div className="relative z-20 mt-1.5">
                        <TaskActionRow task={t} onRework={onReworkTask} />
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </div>
      {memberDrag && (
        <div
          ref={memberOverlayRef}
          className="pointer-events-none fixed z-[70]"
          style={{
            left: memberDrag.x - memberDrag.grabDX,
            top: memberDrag.y - memberDrag.grabDY,
            width: memberDrag.w,
            transform: "scale(1.02)",
            filter: "drop-shadow(0 14px 28px rgba(0,0,0,0.28))",
            opacity: 0.97,
          }}
          aria-hidden="true"
        >
          {gridLayout ? (
            <div className="flex flex-col items-center px-1 pb-2 pt-3">
              <MemberGridContent member={memberDrag.member} />
            </div>
          ) : (
            <div
              className="flex items-center gap-3 px-4 py-2.5"
              style={{
                minHeight: 64,
                background: "var(--surface)",
                border: "1px solid var(--border)",
                borderRadius: 14,
              }}
            >
              <MemberRowContent member={memberDrag.member} />
            </div>
          )}
        </div>
      )}
    </div>
  );
});

/* ------------------------------- task board ------------------------------- */
// Task management board (task 106, CEO 2026-12-11): every task in
// status columns — 准备中 / 进行中 / 待验收 / 已阻塞 / 已完成 /
// 已取消 — opened from the 更多 button beside the sidebar's 最近任务
// header. getState keeps its 60-row detail-rich task cap for the chat
// stream; the board pulls the full slim list from listTaskBoard and
// writes drags back through updateTaskProgress (the server's own
// defaults apply: dropping into 已完成 completes at 100%, entering
// 待验收 starts its countdown, leaving clears it — and the status
// change bumps the card's display time, so the sidebar list and the
// chat card follow on the next state refresh). Dropping within the
// same column reorders instead of changing status (task 121 rework,
// CEO 2026-12-11): the drop position is persisted as the task's
// boardOrder (a fractional rank between its new neighbours), so the
// manual order survives release, refresh and later progress posts —
// it used to snap back because only cross-column drops were saved.
//
// Dragging (mouse + touch, Pointer Events): a mouse/pen press that
// moves past 7px becomes a drag — the card lifts into a fixed overlay
// that follows the pointer, a dashed placeholder opens at the
// insertion point of the column under the pointer, and the real cards
// glide out of its way via FLIP (measure → invert → play), the
// iOS-home-screen let-way feel. A press without movement is a click
// and opens the task details, like every other task card.
//
// Touch is different (task 175, CEO 2026-12-13): on a phone the same
// finger both scrolls the board and would drag the card, and every
// swipe that started on a card used to move the card instead of
// scrolling. So a touch press must HOLD ~350ms to lift the card (the
// sidebar member reorder's gesture); moving first is a scroll swipe.
// Cards keep touch-action: none and the swipe scrolls the board
// manually (1:1 tracking + momentum on release): touch-action: pan-y
// would let the browser claim the gesture for native scrolling at
// press time, and once claimed it fires pointercancel on the first
// drag move after the long press — the lifted card could never be
// dragged (verified in Chromium; changing touch-action mid-press
// does not reclaim the gesture). Once lifted, holding the card near
// the top/bottom edge auto-scrolls continuously — the whole board
// body in the narrow portrait layout (one status section per row,
// so crossing statuses means travelling), the hovered column list
// on wide layouts — even with the finger held still, re-hit-testing
// as the content moves under it.

type BoardStatus = "queued" | "working" | "reviewing" | "blocked" | "done" | "cancelled";
type BoardTask = ApiResponse<typeof api, "listTaskBoard">["tasks"][number];

const BOARD_COLUMNS: { status: BoardStatus; label: string; color: string }[] = [
  { status: "queued", label: "准备中", color: "var(--dim-2)" },
  { status: "working", label: "进行中", color: "var(--amber)" },
  { status: "reviewing", label: "待验收", color: "var(--accent)" },
  { status: "blocked", label: "已阻塞", color: "var(--red)" },
  { status: "done", label: "已完成", color: "var(--green)" },
  { status: "cancelled", label: "已取消", color: "var(--dim)" },
];

function boardColumnOf(status: BoardTask["status"]): BoardStatus {
  // "review" is the legacy pre-two-state value; it reads as 已完成.
  return status === "review" ? "done" : status;
}

// Current FLIP translateY on an element (0 when none). Layout
// positions must be measured WITHOUT this: getBoundingClientRect
// includes transforms, so feeding transformed rects back into the
// FLIP / hit-test math compounds the offset every render and cards
// fly out of their columns (task 121: 拖拽时各个界面乱跳).
function boardTransformTy(el: HTMLElement): number {
  const t = getComputedStyle(el).transform;
  if (!t || t === "none") return 0;
  const m = t.match(/matrix\(([^)]+)\)/);
  if (!m) return 0;
  const parts = m[1]!.split(",").map((s) => Number.parseFloat(s));
  return Number.isFinite(parts[5]) ? parts[5]! : 0;
}

type BoardPending = {
  task: BoardTask;
  pointerId: number;
  pointerType: string;
  startX: number;
  startY: number;
  rect: DOMRect;
  // Touch only: the long-press timer that lifts the card. Moving
  // before it fires turns the press into a manual board scroll
  // (task 175): mode flips to "scroll", the timer is cancelled, and
  // lastY/lastT/velocity track the finger for 1:1 scrolling plus
  // momentum on release. scroller is the element that swipe moves
  // (the column list on wide layouts, else the board body).
  timer: number | null;
  mode: "press" | "scroll";
  scroller: HTMLElement | null;
  lastY: number;
  lastT: number;
  velocity: number;
};

type BoardDrag = {
  task: BoardTask;
  pointerId: number;
  grabDX: number;
  grabDY: number;
  w: number;
  h: number;
  x: number;
  y: number;
  over: BoardStatus | null;
  index: number;
};

function TaskBoardSheet({
  members,
  onClose,
  closing = false,
  onOpenTask,
  expandOrigin = null,
}: {
  members: Member[];
  onClose: () => void;
  closing?: boolean;
  onOpenTask: (taskId: number) => void;
  expandOrigin?: ExpandOrigin | null;
}) {
  const panelRef = useRef<HTMLDivElement>(null);
  const contentRef = useRef<HTMLDivElement>(null);
  // Task 129 rework: on mobile this board is a bottom drawer (flush
  // with the screen bottom, rounded top corners only), so it slides
  // up from the bottom edge like add-member / settings instead of
  // growing out of the 更多 chip; desktop keeps the expand. Decided
  // once at mount so the exit matches the entrance.
  const [slideFromBottom] = useState(() => isBottomSheetViewport());
  // Task 175 hint wording: finger-first devices drag by long press.
  const [coarsePointer] = useState(
    () =>
      typeof window.matchMedia === "function" &&
      window.matchMedia("(pointer: coarse)").matches,
  );
  useExpandAnimation(panelRef, contentRef, expandOrigin, closing, slideFromBottom);
  const queryClient = useQueryClient();
  const board = useQuery({
    queryKey: ["taskBoard"],
    queryFn: async () => await api.listTaskBoard({}),
  });
  // The board is not part of the polled state snapshot: while it is
  // open, ride the change stamp so status moves made elsewhere land
  // here without a close/reopen.
  useRefreshOnChangeStamp(["taskBoard"]);
  const tasks = useMemo(() => board.data?.tasks ?? [], [board.data]);
  const byColumn = useMemo(() => {
    const map = new Map<BoardStatus, BoardTask[]>(BOARD_COLUMNS.map((c) => [c.status, []]));
    for (const t of tasks) map.get(boardColumnOf(t.status))?.push(t);
    // Manual drag order first (boardOrder, task 121 rework); rows
    // without one (pre-migration) fall back to most-recently-updated
    // first, which is the order the board always showed.
    for (const col of map.values()) {
      col.sort((a, b) => {
        if (a.boardOrder != null && b.boardOrder != null && a.boardOrder !== b.boardOrder) {
          return a.boardOrder - b.boardOrder;
        }
        if (a.boardOrder != null && b.boardOrder == null) return -1;
        if (a.boardOrder == null && b.boardOrder != null) return 1;
        return b.updatedAt.localeCompare(a.updatedAt) || b.id - a.id;
      });
    }
    return map;
  }, [tasks]);
  const [moveError, setMoveError] = useState("");

  const move = useMutation({
    mutationFn: async (vars: { taskId: number; status: BoardStatus; boardOrder: number }) =>
      await api.updateTaskProgress({
        taskId: vars.taskId,
        status: vars.status,
        boardOrder: vars.boardOrder,
      }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["taskBoard"] });
      queryClient.invalidateQueries({ queryKey: ["state"] });
    },
    onError: () => {
      queryClient.invalidateQueries({ queryKey: ["taskBoard"] });
      queryClient.invalidateQueries({ queryKey: ["state"] });
      setMoveError("拖拽保存失败，已恢复为最新状态，请重试");
    },
  });

  /* ------------------------------ drag core ------------------------------ */
  const [drag, setDrag] = useState<BoardDrag | null>(null);
  const dragRef = useRef<BoardDrag | null>(null);
  const pendingRef = useRef<BoardPending | null>(null);
  const cardEls = useRef(new Map<number, HTMLDivElement>());
  const listEls = useRef(new Map<BoardStatus, HTMLDivElement>());
  // Previous LAYOUT position per card (offsetTop within its column).
  // offsetTop ignores transforms and column scroll, so only a real
  // placeholder-driven layout shift registers as movement — scroll
  // and in-flight FLIP transforms never feed back into the math.
  const prevLayout = useRef(new Map<number, { status: BoardStatus; top: number }>());

  const clearCardTransforms = useCallback(() => {
    for (const el of cardEls.current.values()) {
      el.style.transition = "";
      el.style.transform = "";
    }
    prevLayout.current.clear();
  }, []);
  const bodyRef = useRef<HTMLDivElement>(null);
  const overlayRef = useRef<HTMLDivElement>(null);

  const hitTest = useCallback((x: number, y: number): { over: BoardStatus | null; index: number } => {
    const hit = document.elementFromPoint(x, y);
    const colEl = hit instanceof Element ? hit.closest<HTMLElement>("[data-board-column]") : null;
    if (!colEl) return { over: null, index: 0 };
    const status = colEl.dataset.boardColumn as BoardStatus;
    const list = listEls.current.get(status);
    if (!list) return { over: status, index: 0 };
    const cards = Array.from(list.querySelectorAll<HTMLElement>("[data-board-card]"));
    // The placeholder already pushes the cards below it down by its
    // own height + gap; discount that shift so the insertion index is
    // computed against the cards' un-shifted positions (otherwise the
    // index oscillates at the placeholder's own boundary).
    const ph = list.querySelector<HTMLElement>("[data-board-placeholder]");
    const phTop = ph ? ph.getBoundingClientRect().top : Number.POSITIVE_INFINITY;
    const phShift = ph ? ph.getBoundingClientRect().height + 8 : 0;
    let index = cards.length;
    for (let i = 0; i < cards.length; i++) {
      const el = cards[i]!;
      const r = el.getBoundingClientRect();
      // Layout top, without any in-flight FLIP transform: a card
      // gliding out of the way must not move its own insertion
      // boundary, or the placeholder oscillates and cards jump.
      const layoutTop = r.top - boardTransformTy(el);
      const shift = layoutTop > phTop ? phShift : 0;
      if (y < layoutTop - shift + r.height / 2) {
        index = i;
        break;
      }
    }
    return { over: status, index };
  }, []);

  // One auto-scroll step for a held drag (task 175): called every
  // animation frame while a drag is live, NOT only on pointermove —
  // holding the card still in the top/bottom edge zone must keep the
  // board scrolling (portrait phones stack one status section per
  // row, so reaching another status is a long travel). Time-based,
  // capped speed (task 121: a fixed step per pointermove scrolled a
  // column to its end merely for crossing its edge). Only one
  // scroller moves: the hovered column's list on wide layouts, else
  // the board body when it is the scroller (narrow layout). The
  // body's edge zone is taller and reaching past its top/bottom
  // (into the header / below the panel) still scrolls at full speed,
  // so the finger never has to leave the card's column to travel.
  // Returns true when the scroll position actually changed, so the
  // caller can re-hit-test the drop target under the still finger.
  const autoScroll = useCallback((x: number, y: number, dtMs: number): boolean => {
    if (dtMs <= 0) return false;
    const scrollable = (el: HTMLElement | null): el is HTMLElement => {
      if (!el || el.scrollHeight <= el.clientHeight + 4) return false;
      const oy = getComputedStyle(el).overflowY;
      return oy === "auto" || oy === "scroll";
    };
    const step = (el: HTMLElement, edge: number, maxSpeed: number): boolean => {
      const r = el.getBoundingClientRect();
      if (x < r.left || x > r.right) return false;
      const maxStep = (dtMs / 1000) * maxSpeed;
      const before = el.scrollTop;
      if (y < r.top + edge) {
        el.scrollTop -= maxStep * Math.min(1, (r.top + edge - y) / edge);
      } else if (y > r.bottom - edge) {
        el.scrollTop += maxStep * Math.min(1, (y - (r.bottom - edge)) / edge);
      }
      return el.scrollTop !== before;
    };
    const hit = document.elementFromPoint(x, y);
    const colEl = hit instanceof Element ? hit.closest<HTMLElement>("[data-board-column]") : null;
    const list = colEl
      ? (listEls.current.get(colEl.dataset.boardColumn as BoardStatus) ?? null)
      : null;
    if (scrollable(list)) return step(list, 48, 420);
    const body = bodyRef.current;
    if (scrollable(body)) {
      const edge = Math.min(88, Math.max(56, body.clientHeight * 0.12));
      return step(body, edge, 560);
    }
    return false;
  }, []);

  // Lift a pending press into a live drag (mouse move past the
  // threshold, or the touch long-press timer firing).
  const startDrag = useCallback(
    (pending: BoardPending, x: number, y: number) => {
      const col = boardColumnOf(pending.task.status);
      prevLayout.current = new Map(
        [...cardEls.current].map(([id, el]) => {
          const colEl = el.closest<HTMLElement>("[data-board-column]");
          return [
            id,
            {
              status: (colEl?.dataset.boardColumn as BoardStatus) ?? col,
              top: el.offsetTop,
            },
          ] as const;
        }),
      );
      // Re-measure at lift time: the press rect can be stale if the
      // board scrolled between press and lift.
      const rect =
        cardEls.current.get(pending.task.id)?.getBoundingClientRect() ?? pending.rect;
      const next: BoardDrag = {
        task: pending.task,
        pointerId: pending.pointerId,
        grabDX: pending.startX - rect.left,
        grabDY: pending.startY - rect.top,
        w: rect.width,
        h: rect.height,
        x,
        y,
        over: col,
        // Insertion index among the OTHER cards = the dragged
        // card's own current position in its column.
        index: (byColumn.get(col) ?? []).indexOf(pending.task),
      };
      dragRef.current = next;
      setDrag(next);
      pendingRef.current = null;
    },
    [byColumn],
  );

  const cancelPending = useCallback(() => {
    const pending = pendingRef.current;
    if (pending?.timer != null) window.clearTimeout(pending.timer);
    pendingRef.current = null;
  }, []);

  // Momentum for a manual touch scroll (task 175): the finger's
  // release velocity keeps the board gliding with exponential decay,
  // like native scrolling. Any new press on the board stops it.
  const momentumRef = useRef(0);
  const cancelMomentum = useCallback(() => {
    if (momentumRef.current) cancelAnimationFrame(momentumRef.current);
    momentumRef.current = 0;
  }, []);
  const startMomentum = useCallback(
    (scroller: HTMLElement | null, velocity: number) => {
      cancelMomentum();
      if (!scroller || Math.abs(velocity) < 0.08) return;
      let v = velocity; // finger velocity, px/ms
      let last = performance.now();
      const tick = (now: number) => {
        const dt = Math.min(50, now - last);
        last = now;
        const before = scroller.scrollTop;
        scroller.scrollTop -= v * dt;
        v *= Math.exp(-dt / 180);
        if (Math.abs(v) < 0.02 || scroller.scrollTop === before) {
          momentumRef.current = 0;
          return;
        }
        momentumRef.current = requestAnimationFrame(tick);
      };
      momentumRef.current = requestAnimationFrame(tick);
    },
    [cancelMomentum],
  );

  useEffect(() => {
    const onMove = (e: PointerEvent) => {
      const pending = pendingRef.current;
      if (pending && e.pointerId === pending.pointerId) {
        const dist = Math.hypot(e.clientX - pending.startX, e.clientY - pending.startY);
        if (pending.pointerType === "touch") {
          // Task 175: a touch press that moves before the long press
          // fires is a scroll swipe — scroll the board manually
          // under the finger; only holding still lifts the card.
          if (pending.mode === "press" && dist > 10) {
            if (Math.abs(e.clientY - pending.startY) < Math.abs(e.clientX - pending.startX)) {
              cancelPending(); // horizontal gesture: not a board scroll
              return;
            }
            if (pending.timer != null) window.clearTimeout(pending.timer);
            pending.timer = null;
            pending.mode = "scroll";
            pending.lastY = pending.startY;
            pending.lastT = e.timeStamp;
            pending.velocity = 0;
          }
          if (pending.mode === "scroll") {
            const dy = e.clientY - pending.lastY;
            const dt = e.timeStamp - pending.lastT;
            if (pending.scroller) pending.scroller.scrollTop -= dy;
            if (dt > 0) {
              const inst = dy / dt;
              pending.velocity =
                pending.velocity === 0 ? inst : pending.velocity * 0.7 + inst * 0.3;
            }
            pending.lastY = e.clientY;
            pending.lastT = e.timeStamp;
          }
        } else if (dist > 7) {
          startDrag(pending, e.clientX, e.clientY);
        }
        return;
      }
      const active = dragRef.current;
      if (active && e.pointerId === active.pointerId) {
        // The floating clone follows the pointer through a ref write
        // (no re-render); React state only changes when the drop
        // target actually moves, which is also what drives the FLIP
        // let-way below.
        const overlay = overlayRef.current;
        if (overlay) {
          overlay.style.left = `${e.clientX - active.grabDX}px`;
          overlay.style.top = `${e.clientY - active.grabDY}px`;
        }
        const { over, index } = hitTest(e.clientX, e.clientY);
        if (over !== active.over || index !== active.index) {
          const next = { ...active, x: e.clientX, y: e.clientY, over, index };
          dragRef.current = next;
          setDrag(next);
        } else {
          dragRef.current = { ...active, x: e.clientX, y: e.clientY };
        }
        // Edge auto-scroll runs on its own rAF loop below, so it
        // keeps scrolling while the finger is held still.
      }
    };
    const onUp = (e: PointerEvent) => {
      const pending = pendingRef.current;
      if (pending && e.pointerId === pending.pointerId) {
        cancelPending();
        if (pending.mode === "scroll") {
          // A swipe that ended: glide on, never open the task. A
          // finger held still before release has no momentum.
          const fresh = e.timeStamp - pending.lastT < 80;
          startMomentum(pending.scroller, fresh ? pending.velocity : 0);
        } else {
          onOpenTask(pending.task.id);
        }
        return;
      }
      const active = dragRef.current;
      if (active && e.pointerId === active.pointerId) {
        dragRef.current = null;
        setDrag(null);
        clearCardTransforms();
        const target = active.over;
        if (target) {
          const from = boardColumnOf(active.task.status);
          // Neighbours in the target column with the dragged card
          // removed — drag.index is an insertion point among these.
          const siblings = (byColumn.get(target) ?? []).filter((t) => t.id !== active.task.id);
          const index = Math.max(0, Math.min(active.index, siblings.length));
          // Same column, dropped back where it started: no write,
          // no updatedAt bump, the card simply settles back.
          const originIndex = (byColumn.get(from) ?? []).findIndex(
            (t) => t.id === active.task.id,
          );
          if (target === from && index === originIndex) return;
          // Fractional rank between the new neighbours (task 121
          // rework): only the dragged card's boardOrder changes, so
          // a same-column reorder persists exactly where it was
          // dropped. Neighbours without a rank yet (pre-migration
          // rows) anchor off their list position.
          const rankOf = (t: BoardTask | undefined, i: number) =>
            t?.boardOrder ?? (i + 1) * 1024;
          const before = siblings[index - 1];
          const after = siblings[index];
          const boardOrder =
            before && after
              ? (rankOf(before, index - 1) + rankOf(after, index)) / 2
              : before
                ? rankOf(before, index - 1) + 1024
                : after
                  ? rankOf(after, index) - 1024
                  : 0;
          setMoveError("");
          queryClient.setQueryData<ApiResponse<typeof api, "listTaskBoard">>(
            ["taskBoard"],
            (cur) =>
              cur && {
                tasks: cur.tasks.map((t) =>
                  t.id === active.task.id
                    ? {
                        ...t,
                        status: target,
                        boardOrder,
                        progress: target === "done" ? 100 : t.progress,
                        updatedAt: new Date().toISOString(),
                      }
                    : t,
                ),
              },
          );
          move.mutate({ taskId: active.task.id, status: target, boardOrder });
        }
      }
    };
    const onCancel = (e: PointerEvent) => {
      // The browser took the gesture over (touch scroll starting on
      // a card, task 175) or the pointer was interrupted: cancel
      // the pending press WITHOUT opening the task, and abort a
      // live drag without committing the drop.
      if (pendingRef.current?.pointerId === e.pointerId) cancelPending();
      if (dragRef.current?.pointerId === e.pointerId) {
        dragRef.current = null;
        setDrag(null);
        clearCardTransforms();
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        cancelPending();
        if (dragRef.current) {
          dragRef.current = null;
          setDrag(null);
          clearCardTransforms();
        }
      }
    };
    // Once a touch long press has lifted the card, the drag owns
    // the finger: block the native scroll the pan-y touch-action
    // would otherwise start (same guard as member reorder).
    const onTouchMove = (e: TouchEvent) => {
      if (dragRef.current || pendingRef.current?.mode === "scroll") e.preventDefault();
    };
    const onContextMenu = (e: Event) => {
      if (dragRef.current || pendingRef.current) e.preventDefault();
    };
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
    window.addEventListener("pointercancel", onCancel);
    window.addEventListener("keydown", onKey);
    window.addEventListener("touchmove", onTouchMove, { passive: false });
    window.addEventListener("contextmenu", onContextMenu, true);
    return () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      window.removeEventListener("pointercancel", onCancel);
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("touchmove", onTouchMove);
      window.removeEventListener("contextmenu", onContextMenu, true);
    };
  }, [byColumn, hitTest, startDrag, cancelPending, startMomentum, move, onOpenTask, queryClient, clearCardTransforms]);

  // Continuous edge auto-scroll while a drag is live (task 175):
  // every frame, scroll if the pointer sits in the scroller's
  // top/bottom edge zone, then re-hit-test — the content moving
  // under a still finger changes the drop column/index, and the
  // placeholder must follow it.
  const dragging = drag != null;
  useEffect(() => {
    if (!dragging) return;
    let raf = 0;
    let last = performance.now();
    const tick = (now: number) => {
      raf = requestAnimationFrame(tick);
      const dt = Math.min(50, now - last);
      last = now;
      const active = dragRef.current;
      if (!active) return;
      if (!autoScroll(active.x, active.y, dt)) return;
      const { over, index } = hitTest(active.x, active.y);
      if (over !== active.over || index !== active.index) {
        const next = { ...active, over, index };
        dragRef.current = next;
        setDrag(next);
      }
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [dragging, autoScroll, hitTest]);

  // Unmount with a press still pending: never leave its timer armed.
  useEffect(
    () => () => {
      cancelPending();
      cancelMomentum();
    },
    [cancelPending, cancelMomentum],
  );

  // FLIP let-way: after any render that moved cards while a drag is
  // live (placeholder inserted/moved/removed), each card starts from
  // its previous position and glides to the new one. Measured on
  // LAYOUT offsetTop within the same column only, and capped at one
  // placeholder shift: the old rect-based version measured cards
  // with their in-flight transforms and across column scrolls, so
  // offsets compounded every render and whole columns of cards were
  // translated out of view (task 121).
  useLayoutEffect(() => {
    if (!drag) return;
    const maxShift = drag.h + 24;
    for (const [id, el] of cardEls.current) {
      const colEl = el.closest<HTMLElement>("[data-board-column]");
      const status = colEl?.dataset.boardColumn as BoardStatus | undefined;
      const top = el.offsetTop;
      const prev = prevLayout.current.get(id);
      if (prev && status && prev.status === status) {
        const dy = prev.top - top;
        if (Math.abs(dy) > 1 && Math.abs(dy) <= maxShift) {
          el.style.transition = "none";
          el.style.transform = `translateY(${dy}px)`;
          requestAnimationFrame(() => {
            el.style.transition = "transform 200ms cubic-bezier(0.25, 0.9, 0.3, 1)";
            el.style.transform = "";
          });
        } else if (Math.abs(dy) > maxShift && el.style.transform) {
          el.style.transition = "";
          el.style.transform = "";
        }
      }
      if (status) prevLayout.current.set(id, { status, top });
    }
  });

  const onCardPointerDown = (e: RPointerEvent<HTMLDivElement>, task: BoardTask) => {
    if (e.pointerType === "mouse" && e.button !== 0) return;
    if (pendingRef.current || dragRef.current) return;
    cancelMomentum();
    // The element a touch swipe starting on this card scrolls: the
    // column list when it is the scroller (wide layout), else the
    // board body (narrow portrait layout).
    const list = listEls.current.get(boardColumnOf(task.status)) ?? null;
    const listScrolls =
      list != null &&
      list.scrollHeight > list.clientHeight + 4 &&
      ["auto", "scroll"].includes(getComputedStyle(list).overflowY);
    const pending: BoardPending = {
      task,
      pointerId: e.pointerId,
      pointerType: e.pointerType,
      startX: e.clientX,
      startY: e.clientY,
      rect: e.currentTarget.getBoundingClientRect(),
      timer: null,
      mode: "press",
      scroller: listScrolls ? list : bodyRef.current,
      lastY: e.clientY,
      lastT: e.timeStamp,
      velocity: 0,
    };
    if (e.pointerType === "touch") {
      // Task 175: touch lifts only on a ~350ms hold (same as member
      // reorder); moving first turns the press into a manual board
      // scroll (see the header comment for why it is manual).
      pending.timer = window.setTimeout(() => {
        if (pendingRef.current !== pending) return;
        try {
          navigator.vibrate?.(10);
        } catch {
          /* haptics are best-effort */
        }
        try {
          window.getSelection()?.removeAllRanges();
        } catch {
          /* selection cleanup is best-effort */
        }
        startDrag(pending, pending.startX, pending.startY);
      }, 350);
    } else {
      e.preventDefault();
    }
    pendingRef.current = pending;
  };

  const renderCard = (t: BoardTask) => {
    const assignee = members.find((m) => m.id === t.assigneeId);
    const who = assignee ? assignee.name : "待分派";
    return (
      <div
        key={t.id}
        ref={(el) => {
          if (el) cardEls.current.set(t.id, el);
          else cardEls.current.delete(t.id);
        }}
        data-board-card={t.id}
        role="button"
        aria-label={`任务 #${t.id}：${t.title}。点击查看详情，${coarsePointer ? "长按后拖动" : "拖动"}可移动到其他状态列或在同列调换顺序`}
        className="pressable flex-none select-none rounded-xl px-3 py-2.5"
        style={{
          background: "var(--surface)",
          border: "1px solid var(--border)",
          // Task 175: touch-action none keeps the whole gesture in
          // JS — a swipe scrolls the board manually, a long press
          // lifts the card (pan-y would let the browser claim the
          // gesture and pointercancel the drag).
          touchAction: "none",
          cursor: "grab",
        }}
        onPointerDown={(e) => onCardPointerDown(e, t)}
      >
        <p className="line-clamp-2 text-sm font-medium leading-snug">#{t.id} {t.title}</p>
        <p className="mt-1 text-xs" style={{ color: "var(--dim)" }}>
          {who} · {new Date(t.createdAt).toLocaleDateString("zh-CN")}
        </p>
        {t.progress > 0 && t.status !== "done" && (
          <div
            className="mt-2 h-1 overflow-hidden rounded-full"
            style={{ background: "var(--surface-2)" }}
            aria-hidden="true"
          >
            <div
              className="h-full rounded-full"
              style={{ width: `${t.progress}%`, background: "var(--accent)" }}
            />
          </div>
        )}
      </div>
    );
  };

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center sm:items-center sm:p-4">
      <button
        type="button"
        aria-label="关闭"
        className={`overlay-backdrop absolute inset-0 ${closing ? "backdrop-out" : "fade-in"}`}
        style={{
          background: "rgba(0,0,0,0.4)",
          backgroundImage: "none",
          // Task 129 rework: the dim rides the bottom slide's full
          // travel instead of finishing ahead of the panel.
          ...(slideFromBottom
            ? {
                animationDuration: `${
                  closing ? SHEET_SLIDE_CLOSE_MS : SHEET_SLIDE_OPEN_MS
                }ms`,
              }
            : null),
        }}
        onClick={onClose}
      />
      <div
        ref={panelRef}
        className={`${expandOrigin || slideFromBottom ? "" : closing ? "sheet-out" : "sheet-up"} relative flex w-full flex-col overflow-hidden rounded-t-3xl sm:rounded-3xl`}
        style={{
          background: "var(--surface)",
          // No max-width cap (CEO, 2026-12-13): on large screens the
          // board fills the available width instead of leaving blank
          // margins on both sides.
          width: "100%",
          height: "min(94dvh, 100%)",
          boxShadow: TASK_PANEL_SHADOW,
        }}
        role="dialog"
        aria-label="任务管理"
      >
        <div ref={contentRef} className="flex min-h-0 flex-1 flex-col">
        <div className="flex items-center justify-between px-5 pb-2 pt-4">
          <div className="flex items-baseline gap-2">
            <h3 className="text-lg font-bold">任务管理</h3>
            <span className="text-xs" style={{ color: "var(--dim)" }}>
              共 {tasks.length} 个任务 · {coarsePointer ? "长按卡片拖动" : "拖动卡片"}移动状态或同列调序
            </span>
          </div>
          <button
            type="button"
            aria-label="关闭面板"
            onClick={onClose}
            className="pressable flex items-center justify-center rounded-full"
            style={{ background: "var(--surface-2)", width: 32, height: 32 }}
          >
            <X size={16} />
          </button>
        </div>
        {moveError && (
          <p className="px-5 pb-1 text-xs" style={{ color: "var(--red)" }} role="alert">
            {moveError}
          </p>
        )}
        <div
          ref={bodyRef}
          className="min-h-0 flex-1 overflow-y-auto lg:overflow-hidden"
          onPointerDown={cancelMomentum}
        >
          {board.isPending ? (
            <p className="px-5 py-10 text-center text-sm" style={{ color: "var(--dim)" }}>
              正在加载任务…
            </p>
          ) : board.isError ? (
            <div className="px-5 py-10 text-center">
              <p className="text-sm" style={{ color: "var(--dim)" }}>
                任务加载失败
              </p>
              <button
                type="button"
                className="pressable mt-3 rounded-full px-4 py-2 text-sm font-semibold text-white"
                style={{ background: "var(--accent)", minHeight: 36 }}
                onClick={() => void board.refetch()}
              >
                重试
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-3 p-4 sm:grid-cols-2 lg:h-full lg:grid-cols-3 lg:grid-rows-[repeat(2,minmax(0,1fr))] 2xl:grid-cols-6 2xl:grid-rows-[minmax(0,1fr)]">
              {BOARD_COLUMNS.map((col) => {
                const colTasks = byColumn.get(col.status) ?? [];
                const visible = drag ? colTasks.filter((t) => t.id !== drag.task.id) : colTasks;
                const showPh = drag != null && drag.over === col.status;
                const highlighted = drag != null && drag.over === col.status;
                return (
                  <section
                    key={col.status}
                    data-board-column={col.status}
                    className="flex min-h-0 flex-col rounded-2xl p-2 transition-colors"
                    style={{
                      background: highlighted
                        ? "color-mix(in srgb, var(--accent) 8%, var(--surface-2))"
                        : "var(--surface-2)",
                      outline: highlighted ? "1.5px solid var(--accent)" : "1.5px solid transparent",
                    }}
                    aria-label={`${col.label}，${colTasks.length} 个任务`}
                  >
                    <header className="flex items-center gap-1.5 px-1.5 pb-2 pt-1">
                      <span
                        className="status-dot-plain"
                        style={{ background: col.color }}
                        aria-hidden="true"
                      />
                      <span className="text-sm font-semibold">{col.label}</span>
                      <span className="text-xs" style={{ color: "var(--dim)" }}>
                        {colTasks.length}
                      </span>
                    </header>
                    <div
                      ref={(el) => {
                        if (el) listEls.current.set(col.status, el);
                        else listEls.current.delete(col.status);
                      }}
                      className="no-scrollbar flex flex-col gap-2 lg:min-h-0 lg:flex-1 lg:overflow-y-auto"
                      // No scroll anchoring: inserting/removing the
                      // drag placeholder must never make the browser
                      // adjust this list's scrollTop on its own —
                      // that read as the whole column jumping.
                      style={{ overflowAnchor: "none" }}
                    >
                      {visible.map((t, i) => (
                        <div key={t.id} className="contents">
                          {showPh && drag.index === i && (
                            <div
                              data-board-placeholder
                              className="flex-none rounded-xl"
                              style={{
                                height: drag.h,
                                border: "1.5px dashed var(--accent)",
                                background: "color-mix(in srgb, var(--accent) 7%, transparent)",
                              }}
                            />
                          )}
                          {renderCard(t)}
                        </div>
                      ))}
                      {showPh && drag.index >= visible.length && (
                        <div
                          data-board-placeholder
                          className="flex-none rounded-xl"
                          style={{
                            height: drag.h,
                            border: "1.5px dashed var(--accent)",
                            background: "color-mix(in srgb, var(--accent) 7%, transparent)",
                          }}
                        />
                      )}
                      {visible.length === 0 && !showPh && (
                        <p className="px-1.5 py-3 text-xs" style={{ color: "var(--dim)" }}>
                          暂无任务
                        </p>
                      )}
                    </div>
                  </section>
                );
              })}
            </div>
          )}
        </div>
        </div>
      </div>
      {drag && (
        <div
          ref={overlayRef}
          className="pointer-events-none fixed z-[70]"
          style={{
            left: drag.x - drag.grabDX,
            top: drag.y - drag.grabDY,
            width: drag.w,
            transform: "scale(1.02)",
            filter: "drop-shadow(0 14px 28px rgba(0,0,0,0.28))",
            opacity: 0.97,
          }}
          aria-hidden="true"
        >
          <div
            className="rounded-xl px-3 py-2.5"
            style={{ background: "var(--surface)", border: "1px solid var(--border)" }}
          >
            <p className="line-clamp-2 text-sm font-medium leading-snug">#{drag.task.id} {drag.task.title}</p>
            <p className="mt-1 text-xs" style={{ color: "var(--dim)" }}>
              {TASK_STATUS[drag.task.status].label}
            </p>
          </div>
        </div>
      )}
    </div>
  );
}

/* ---------------------------------- sheet ---------------------------------- */

function Sheet({
  title,
  onClose,
  closing = false,
  floatingClose = false,
  expandOrigin = null,
  expandMorph = null,
  mobileBottomSlide = false,
  footer = null,
  children,
}: {
  title: string;
  onClose: () => void;
  closing?: boolean;
  // Task 119: grow out of the tapped element (settings / add-member /
  // profile entry points); null keeps the plain sheet-up entrance.
  expandOrigin?: ExpandOrigin | null;
  // Task 159: face shown inside the panel during the expand/shrink
  // morph (the member profile's avatar face), crossfading with the
  // content so the panel is the avatar disc at the small end. Only
  // rendered on the expand path — the mobile bottom slide and the
  // plain entrance never show it, and at rest it is opacity 0.
  expandMorph?: ReactNode;
  // Task 129: on mobile this sheet is a bottom drawer, so it slides
  // up from the bottom edge instead of growing out of the tapped
  // button (add-member / settings / member profile, task 140);
  // desktop keeps the expand.
  mobileBottomSlide?: boolean;
  // floatingClose: no header bar — the sheet's own content provides the
  // title (the member sheet prints it over its cover banner, where it
  // scrolls away with the page), and the close button floats fixed at
  // the sheet's top-right corner above the scrolling content.
  floatingClose?: boolean;
  // Task 122: an action bar fixed floating over the sheet window's
  // bottom edge (the settings 保存设置 button), always visible while
  // the content scrolls beneath it. The scroller reserves exactly the
  // footer's measured height at the end of its content, so scrolling
  // to the very bottom leaves the last item fully above the bar
  // instead of hidden behind it.
  footer?: ReactNode;
  children: ReactNode;
}) {
  // Edge behavior is the platform's own (task 170, CEO 2026-12-13): no
  // hand-written rubber-band anywhere — the sheet scroller uses
  // overscroll-behavior: none contain (below), so dragging past the
  // top/bottom edge shows each system's native overscroll effect
  // (iOS rubber-band, Android stretch/glow, desktop browsers per their
  // own design language) without chaining into the page behind the
  // sheet. The content wrapper clips with overflow: hidden, NOT
  // overflow: clip (task 107): a sheet can hold nested scrollers (the
  // prompt-archive boxes, the settings wheel picker), and WebKit drops
  // touch scrolling on a descendant scroller under an overflow: clip
  // ancestor — the prompt boxes would not scroll by touch at all.
  const panelRef = useRef<HTMLDivElement>(null);
  const contentRef = useRef<HTMLDivElement>(null);
  const morphRef = useRef<HTMLDivElement>(null);
  // Decided once at mount, so the exit matches the entrance even if
  // the viewport crosses the breakpoint while the sheet is open.
  const [slideFromBottom] = useState(
    () => mobileBottomSlide && isBottomSheetViewport(),
  );
  useExpandAnimation(
    panelRef,
    contentRef,
    expandOrigin,
    closing,
    slideFromBottom,
    morphRef,
  );
  // Task 122: measure the floating footer's layout height so the
  // scroller can reserve the same space at its end (see the footer
  // prop). offsetHeight, not getBoundingClientRect: the expand
  // animation scales the whole panel, and a rect measured mid-grow
  // would reserve too little once the window reaches full size. The
  // observer also catches the footer growing (e.g. an error line
  // appearing above the settings save button).
  const footerRef = useRef<HTMLDivElement>(null);
  const [footerHeight, setFooterHeight] = useState(0);
  const hasFooter = footer != null;
  useLayoutEffect(() => {
    const el = footerRef.current;
    if (!el) {
      setFooterHeight(0);
      return;
    }
    const measure = () => setFooterHeight(el.offsetHeight);
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, [hasFooter]);
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center sm:items-center">
      <button
        type="button"
        aria-label="关闭"
        className={`overlay-backdrop absolute inset-0 ${closing ? "backdrop-out" : "fade-in"}`}
        style={{
          background: "rgba(0,0,0,0.4)",
          backgroundImage: "none",
          // Task 129: the dim rides the bottom slide's full travel
          // instead of finishing ahead of the panel.
          ...(slideFromBottom
            ? {
                animationDuration: `${
                  closing ? SHEET_SLIDE_CLOSE_MS : SHEET_SLIDE_OPEN_MS
                }ms`,
              }
            : null),
        }}
        onClick={onClose}
      />
      <div
        ref={panelRef}
        className={`${expandOrigin || slideFromBottom ? "" : closing ? "sheet-out" : "sheet-up"} relative flex max-h-[88dvh] w-full max-w-lg flex-col overflow-hidden rounded-t-3xl sm:rounded-3xl`}
        style={{ background: "var(--surface)", boxShadow: TASK_PANEL_SHADOW }}
        role="dialog"
        aria-label={title}
      >
        <div ref={contentRef} className="flex min-h-0 flex-1 flex-col">
        {floatingClose ? (
          <button
            type="button"
            aria-label="关闭面板"
            onClick={onClose}
            className="pressable absolute flex items-center justify-center rounded-full text-white"
            style={{
              right: 16,
              top: 16,
              width: 32,
              height: 32,
              background: "rgba(0,0,0,0.38)",
              backdropFilter: "blur(6px)",
              WebkitBackdropFilter: "blur(6px)",
              zIndex: 20,
            }}
          >
            <X size={16} />
          </button>
        ) : (
          <div className="flex items-center justify-between px-5 pb-2 pt-4">
            <h3 className="text-lg font-bold">{title}</h3>
            <button
              type="button"
              aria-label="关闭面板"
              onClick={onClose}
              className="pressable flex items-center justify-center rounded-full"
              style={{ background: "var(--surface-2)", width: 32, height: 32 }}
            >
              <X size={16} />
            </button>
          </div>
        )}
        <div
          className="no-scrollbar min-h-0 flex-1 overflow-x-hidden overflow-y-auto pb-6"
          // Native overscroll (task 170): horizontal locked, vertical
          // handed to the system's own edge effect; contain keeps the
          // gesture from chaining into the page behind the sheet.
          style={{ touchAction: "pan-y", overscrollBehavior: "none contain" }}
        >
          {/* Padding wrapper (overflow: hidden, never overflow: clip,
              which kills touch scrolling on nested scrollers inside
              the sheet — task 107, see above). The horizontal padding
              lives here (not on the scroller) so the padding edge is
              the sheet's full width: sheet content keeps its 20px
              inset, and the member cover's -mx-5 bleed reaches exactly
              the padding-box edge and is not clipped. */}
          <div className="overflow-hidden px-5">
            <div className="relative">
              {children}
              {/* Task 122: bottom reserve for the floating footer —
                  exactly its measured height, so at full scroll the
                  last content sits above the bar, never behind it
                  (the scroller's own pb-6 adds the breathing gap). */}
              {hasFooter && (
                <div aria-hidden="true" style={{ height: footerHeight }} />
              )}
            </div>
          </div>
        </div>
        {hasFooter && (
          // Fixed floating over the window's bottom edge: content
          // scrolls beneath and fades into the sheet surface under
          // the gradient; only the bar itself takes pointer events,
          // so drags starting on the faded area still scroll.
          <div
            ref={footerRef}
            className="pointer-events-none absolute inset-x-0 bottom-0 z-20 px-5"
            style={{
              paddingTop: 24,
              paddingBottom: "calc(16px + env(safe-area-inset-bottom))",
              background:
                "linear-gradient(to bottom, transparent, var(--surface) 38%)",
            }}
          >
            <div className="pointer-events-auto">{footer}</div>
          </div>
        )}
        </div>
        {/* Task 159: morph face overlay, above content and footer,
            clipped by the panel's animated border radius (circle at
            the avatar end, popup corners at the card end). Resting
            opacity 0 and pointer-events-none, so it never covers or
            blocks the open card; useExpandAnimation drives it only
            during the expand/shrink. */}
        {expandMorph != null && expandOrigin != null && !slideFromBottom && (
          <div
            ref={morphRef}
            aria-hidden="true"
            className="pointer-events-none absolute inset-0"
            style={{ opacity: 0, zIndex: 30 }}
          >
            {expandMorph}
          </div>
        )}
      </div>
    </div>
  );
}

// Full-text popup for a clamped long bubble (自动折叠长文本): the
// text-preview window's shape — sender name + time as the title, no
// file actions — carrying the message's complete markdown body.
// Animation (CEO, 2026-12-15): exactly the shared expand treatment
// the task cards, avatars and profile cards use — the window grows
// out of the tapped bubble's captured rect on the EXPAND curve and
// shrinks back into it on close (useExpandAnimation); with no
// origin it keeps the plain sheet-up / sheet-out entrance. Its
// corner radii morph per corner between the bubble's and the
// window's own radii along the same curve (see expandFrames —
// the bubble's 4px tail corner must not shrink every corner of
// the flying window). The
// close button is a true circle: 32×32 AND minHeight 0 — the
// @layer base rule gives every <button> min-height: 2rem, which
// silently stretched the old 28px height to 32px while the width
// stayed 28, a vertical capsule (CEO report, 2026-12-15).
function FullTextSheet({
  message,
  senderName,
  names,
  onClose,
  closing = false,
  expandOrigin = null,
}: {
  message: Message;
  senderName: string;
  names: string[];
  onClose: () => void;
  closing?: boolean;
  expandOrigin?: ExpandOrigin | null;
}) {
  const panelRef = useRef<HTMLDivElement>(null);
  const contentRef = useRef<HTMLDivElement>(null);
  useExpandAnimation(panelRef, contentRef, expandOrigin, closing);
  return (
    <div className="fixed inset-0 z-[70] flex items-center justify-center p-4">
      <button
        type="button"
        aria-label="关闭全文"
        onClick={onClose}
        className={`overlay-backdrop absolute inset-0 h-full w-full cursor-default ${closing ? "backdrop-out" : "fade-in"}`}
        style={{ background: "rgba(10, 12, 16, 0.55)", backdropFilter: "blur(3px)", WebkitBackdropFilter: "blur(3px)" }}
      />
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-label="消息全文"
        className={`relative flex max-h-[85dvh] w-full max-w-3xl flex-col overflow-hidden rounded-2xl ${expandOrigin ? "" : closing ? "sheet-out" : "sheet-up"}`}
        style={{ background: "var(--surface)", color: "var(--text)", boxShadow: TASK_PANEL_SHADOW }}
      >
        <div ref={contentRef} className="flex min-h-0 flex-1 flex-col">
          <p className="flex items-center gap-2 border-b px-4 py-3 text-sm font-medium" style={{ borderColor: "var(--border)" }}>
            <span className="min-w-0 truncate">
              {senderName}
              <span className="ml-2 text-xs font-normal" style={{ color: "var(--dim)" }}>
                {timeDividerLabel(message.createdAt)}
              </span>
            </span>
            <button
              type="button"
              aria-label="关闭"
              onClick={onClose}
              className="pressable ml-auto flex shrink-0 items-center justify-center rounded-full"
              style={{ width: 32, height: 32, minHeight: 0, background: "var(--surface-2)", color: "var(--dim)" }}
            >
              <X size={16} />
            </button>
          </p>
          <div className="min-h-0 flex-1 overflow-auto px-4 py-3">
            <MarkdownBody
              body={message.body}
              names={names}
              onAccentBg={false}
              deferInitial={false}
              waitForViewport={false}
            />
          </div>
        </div>
      </div>
    </div>
  );
}

// One body text size across every sheet: field values, textareas and
// inputs all render at the card body size (text-sm) — nothing in a card
// is set larger than the text around it.
const inputCls =
  "w-full rounded-xl px-3 py-2 text-sm outline-none transition-shadow focus:ring-2";
const inputStyle = { background: "var(--surface-2)", color: "var(--text)" } as const;

function FieldLabel({ children }: { children: ReactNode }) {
  return (
    <p className="mb-1 mt-4 text-xs font-medium" style={{ color: "var(--dim)" }}>
      {children}
    </p>
  );
}

/* --------------------- prompt archive sheet (task 98) --------------------- */
// 「查看输入提示词」: the verbatim prompt packages behind one member /
// assistant message, read from the prompt_archives table through
// getMessagePrompt — (1) the full context package the on-duty
// assistant was spawned with, (2) the full input that assistant sent
// into the member's platform. Both render verbatim in monospace,
// scrollable, each with its own copy button. A side with no archive
// says so plainly; a message with neither predates the archive
// feature and the sheet says exactly that.

function PromptArchiveSection({
  title,
  content,
  onNotify,
}: {
  title: string;
  content: string | null;
  onNotify: (text: string) => void;
}) {
  return (
    <section className="mt-5 first:mt-1">
      <div className="mb-1.5 flex items-center justify-between gap-2">
        <h4 className="text-sm font-semibold">{title}</h4>
        {content != null && (
          <button
            type="button"
            className="pressable flex shrink-0 items-center gap-1 rounded-full px-2.5 py-1 text-xs"
            style={{ background: "var(--surface-2)", color: "var(--dim-2)", minHeight: 26 }}
            onClick={() =>
              void copyTextRobust(content).then((ok) =>
                onNotify(ok ? "已复制" : "复制失败，请重试"),
              )
            }
          >
            <Copy size={13} />
            复制
          </button>
        )}
      </div>
      {content != null ? (
        <pre
          // Nested scroller inside the sheet (task 107): touch-pan-y
          // lets vertical touch drags scroll this box itself, and
          // overscroll-contain gives it the system's native edge
          // effect without chaining into the sheet scroller.
          className="max-h-[38dvh] touch-pan-y overflow-auto overscroll-contain whitespace-pre-wrap break-words rounded-xl p-3 font-mono text-xs leading-relaxed"
          style={{ background: "var(--surface-2)", color: "var(--text)" }}
        >
          {content}
        </pre>
      ) : (
        <p className="text-sm" style={{ color: "var(--dim)" }}>
          无存档
        </p>
      )}
    </section>
  );
}

function PromptArchiveSheet({
  messageId,
  onClose,
  closing = false,
  onNotify,
}: {
  messageId: number;
  onClose: () => void;
  closing?: boolean;
  onNotify: (text: string) => void;
}) {
  const prompt = useQuery({
    queryKey: ["message-prompt", messageId],
    queryFn: () => api.getMessagePrompt({ messageId }),
  });
  // A member_dispatch archive can be recorded while this sheet is
  // open (the assistant sends after the CEO peeked). Archive writes
  // deliberately stay out of the change stamp, but the dispatch
  // flow around them (stage events, the member's reply) moves it —
  // ride the stamp so the sheet refetches as that activity lands
  // instead of staying frozen until reopened.
  useRefreshOnChangeStamp(["message-prompt", messageId]);
  const result = prompt.data;
  return (
    <Sheet title="输入提示词" onClose={onClose} closing={closing}>
      {prompt.isPending ? (
        <p className="pt-1 text-sm" style={{ color: "var(--dim)" }}>
          正在读取存档…
        </p>
      ) : prompt.isError || !result ? (
        <div className="pt-1">
          <p className="text-sm" style={{ color: "var(--red)" }}>
            存档读取失败，请重试
          </p>
          <button
            type="button"
            className="pressable mt-3 flex items-center gap-1.5 rounded-full px-4 py-2 text-sm font-medium"
            style={{ background: "var(--surface-2)", color: "var(--text)", minHeight: 36 }}
            onClick={() => void prompt.refetch()}
          >
            <RefreshCw size={14} />
            重试
          </button>
        </div>
      ) : result.assistantInput == null && result.memberDispatch == null ? (
        <p className="pt-1 text-sm leading-relaxed" style={{ color: "var(--dim-2)" }}>
          该消息产生于存档功能上线前，无提示词存档。
        </p>
      ) : (
        <>
          <PromptArchiveSection
            title="处理输入包"
            content={result.assistantInput}
            onNotify={onNotify}
          />
          <PromptArchiveSection
            title="发往成员平台原文"
            content={result.memberDispatch}
            onNotify={onNotify}
          />
        </>
      )}
    </Sheet>
  );
}

/* ------------------------------ member sheet ------------------------------ */
// Every member shares one minimum profile template (employee card +
// credential status + quotas). On top of that, the 个性化资料 block reflects
// how this specific member is actually connected — API key recorded,
// browser login, subscription, official logo attached or still pending.

function MemberSheet({
  member,
  onClose,
  closing = false,
  expandOrigin = null,
}: {
  member: Member;
  onClose: () => void;
  closing?: boolean;
  expandOrigin?: ExpandOrigin | null;
}) {
  const queryClient = useQueryClient();
  const [name, setName] = useState(member.name);
  const [department, setDepartment] = useState(member.department);
  const [title, setTitle] = useState(member.title);
  const [capabilities, setCapabilities] = useState(member.capabilities);
  const [platformUrl, setPlatformUrl] = useState(member.platformUrl ?? "");
  const [error, setError] = useState("");
  const [quotaNote, setQuotaNote] = useState("");
  const [quotaRefreshing, setQuotaRefreshing] = useState(false);
  const quotaStampRef = useRef("");
  const [avatarError, setAvatarError] = useState("");
  const avatarInputRef = useRef<HTMLInputElement>(null);
  const cachedCover = useCachedImageSrc(member.coverBlobKey, member.coverUrl);
  const [coverError, setCoverError] = useState("");
  const coverInputRef = useRef<HTMLInputElement>(null);

  const uploadAvatar = useMutation({
    mutationFn: async (file: File) => {
      // Member-image module (task 131): crop/resize/WebP in-browser to
      // the same spec the team script produces (avatar 160x160).
      const prepared = await prepareMemberImage(file, "avatar");
      const encoded = await fileToBase64(prepared);
      return await api.setCeoAvatar({
        file: {
          dataBase64: encoded.dataBase64,
          mimeType: encoded.mimeType || prepared.type || "application/octet-stream",
          filename: prepared.name,
        },
      });
    },
    onSuccess: () => {
      setAvatarError("");
      queryClient.invalidateQueries({ queryKey: ["state"] });
    },
    onError: (e) => setAvatarError(e instanceof Error ? e.message : "头像上传失败，请重试"),
  });

  // The CEO's own cover upload mirrors his avatar upload; other members'
  // covers are set by the GM and have no control here.
  const uploadCover = useMutation({
    mutationFn: async (file: File) => {
      // Member-image module (task 131): cover spec 1024x416 WebP.
      const prepared = await prepareMemberImage(file, "cover");
      const encoded = await fileToBase64(prepared);
      return await api.setCeoCover({
        file: {
          dataBase64: encoded.dataBase64,
          mimeType: encoded.mimeType || prepared.type || "application/octet-stream",
          filename: prepared.name,
        },
      });
    },
    onSuccess: () => {
      setCoverError("");
      queryClient.invalidateQueries({ queryKey: ["state"] });
    },
    onError: (e) => setCoverError(e instanceof Error ? e.message : "背景图上传失败，请重试"),
  });

  // 额度「更新」(task 92): refreshes ONLY this member's platform quota.
  // The action spawns an assistant that reads the platform by its
  // verified method and writes the real numbers back; this sheet then
  // shows them on its own through the change-stamp refetch. The button
  // stays in its refreshing state (spinner, disabled — no concurrent
  // re-clicks) until the member's quota rows actually change, with a
  // three-minute safety release if the read never lands.
  const quotaStampOf = (m: Member) =>
    m.quotas.map((q) => `${q.id}:${q.updatedAt ?? ""}`).join("|") +
    `#${m.accountStatsUpdatedAt ?? ""}`;
  const refreshQuota = useMutation({
    mutationFn: async () => await api.refreshMemberQuota({ memberId: member.id }),
    onMutate: () => {
      quotaStampRef.current = quotaStampOf(member);
      setQuotaNote("");
    },
    onSuccess: (res) => {
      if (res.spawned) {
        setQuotaRefreshing(true);
        setQuotaNote("正在单独刷新该成员的数据，读到真实数字后自动更新。");
      } else {
        setQuotaNote(res.note);
      }
    },
    onError: (e) => setQuotaNote(e instanceof Error ? e.message : "刷新失败，请重试"),
  });
  useEffect(() => {
    if (!quotaRefreshing) return;
    if (quotaStampOf(member) !== quotaStampRef.current) {
      setQuotaRefreshing(false);
      setQuotaNote("");
      return;
    }
    const t = window.setTimeout(() => setQuotaRefreshing(false), 180_000);
    return () => window.clearTimeout(t);
  }, [quotaRefreshing, member]);

  // Only the identity fields are the CEO's to edit here. 接入情况 /
  // 接入状态 / 登录凭证 / 额度 are maintained by the GM and render
  // read-only below.
  const save = useMutation({
    mutationFn: async () =>
      await api.updateMember({
        id: member.id,
        name: name.trim(),
        department: department.trim(),
        title: title.trim(),
        capabilities: capabilities.trim(),
        // The platform conversation URL is GM-maintained (see the
        // 平台路线 block below); the CEO's own card has no such field.
        ...(member.role !== "ceo"
          ? { platformUrl: platformUrl.trim() ? platformUrl.trim() : null }
          : {}),
      }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["state"] });
      onClose();
    },
    onError: (e) => setError(e instanceof Error ? e.message : "保存失败，请重试"),
  });

  return (
    <Sheet
      title={member.role === "ceo" ? "我的资料" : "成员资料"}
      onClose={onClose}
      closing={closing}
      floatingClose
      expandOrigin={expandOrigin}
      // Task 159 (CEO, 2026-12-13): desktop expand/shrink morphs
      // between the avatar disc and the card — the avatar face rides
      // inside the panel and crossfades with the content, so the
      // card pops out of the avatar circle and shrinks back into it
      // as the avatar, not as a white rectangle. Mobile keeps the
      // task-140 bottom slide (no morph face there).
      expandMorph={<AvatarMorphFace member={member} />}
      // Task 140 (CEO, 2026-12-12): on mobile the profile card is a
      // bottom drawer like settings — it slides up from the bottom
      // edge (and back down on close) instead of growing out of the
      // tapped chat/sidebar avatar; desktop keeps the expand.
      mobileBottomSlide
      // Task 123 (CEO, 2026-12-11): the profile card's 保存 button
      // fixed floating at the window's bottom, same as the settings
      // sheet (task 122) — always in reach while the card scrolls,
      // with the Sheet reserving the footer's height at the end of
      // the scroll content so the last field is never hidden behind
      // it. The save error rides in the footer too. The old
      // 移出群聊 button at the card's end is deleted per the same
      // order (removal stays a GM-handled matter elsewhere).
      footer={
        <>
          {error && (
            <p className="mb-2 text-sm" style={{ color: "var(--red)" }}>
              {error}
            </p>
          )}
          <button
            type="button"
            className="w-full rounded-full py-2.5 text-base font-semibold text-white disabled:opacity-50"
            style={{
              background: "var(--accent)",
              minHeight: 48,
              boxShadow: "0 8px 24px rgba(0, 0, 0, 0.18)",
            }}
            disabled={save.isPending || !name.trim()}
            onClick={() => {
              if (!name.trim()) {
                setError("名称不能为空");
                return;
              }
              save.mutate();
            }}
          >
            {save.isPending ? "保存中…" : "保存"}
          </button>
        </>
      }
    >
      {/* Profile cover: a fixed-height banner, identical on every member
          card. The member's own cover image fills it cover-fit; without
          one, a quiet gradient in the member's color stands in. The
          bottom edge fades into the sheet so the banner melts into the
          card, and the avatar straddles that fade line, name beside it. */}
      <div className="relative -mx-5" style={{ height: 208 }}>
        {member.coverUrl ? (
          <img
            src={cachedCover ?? undefined}
            alt=""
            draggable={false}
            className="absolute inset-0 h-full w-full select-none object-cover"
            style={{ objectPosition: "50% 30%" }}
          />
        ) : (
          <div className="absolute inset-0" aria-hidden>
            <div
              className="absolute inset-0"
              style={{
                background: `radial-gradient(130% 150% at 12% -10%, ${member.color}59 0%, transparent 55%), linear-gradient(155deg, ${member.color}40 0%, ${member.color}14 52%, transparent 100%)`,
              }}
            />
            <span
              className="absolute select-none font-bold leading-none"
              style={{
                right: 6,
                top: "50%",
                transform: "translateY(-58%)",
                fontSize: 190,
                color: member.color,
                opacity: 0.13,
              }}
            >
              {member.initials}
            </span>
          </div>
        )}
        <div
          className="absolute inset-0"
          style={{
            background:
              "linear-gradient(to bottom, rgba(0,0,0,0) 38%, color-mix(in srgb, var(--surface) 46%, transparent) 72%, var(--surface) 99%)",
          }}
        />
        {/* The sheet title lives on the cover itself and scrolls away
            with the page; the black shadow keeps it readable over any
            cover image. The close button is the floating one in Sheet. */}
        <h3
          className="absolute text-lg font-bold text-white"
          style={{
            left: 20,
            top: 16,
            textShadow: "0 1px 10px rgba(0,0,0,0.55), 0 0 3px rgba(0,0,0,0.65)",
          }}
        >
          {member.role === "ceo" ? "我的资料" : "成员资料"}
        </h3>
        {member.role === "ceo" && (
          <>
            <input
              ref={coverInputRef}
              type="file"
              accept="image/*"
              className="hidden"
              aria-label="选择背景图片"
              onChange={(e) => {
                const file = e.target.files?.[0];
                e.target.value = "";
                if (!file) return;
                if (!file.type.startsWith("image/")) {
                  setCoverError("请选择图片文件作为背景图");
                  return;
                }
                if (file.size > 30 * 1024 * 1024) {
                  setCoverError("图片超过 30MB，暂时无法上传");
                  return;
                }
                uploadCover.mutate(file);
              }}
            />
            <button
              type="button"
              className="pressable absolute flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-medium text-white disabled:opacity-50"
              style={{
                right: 16,
                bottom: 54,
                background: "rgba(0,0,0,0.45)",
                backdropFilter: "blur(6px)",
                WebkitBackdropFilter: "blur(6px)",
                minHeight: 30,
              }}
              disabled={uploadCover.isPending}
              onClick={() => coverInputRef.current?.click()}
            >
              <ImagePlus size={13} /> {uploadCover.isPending ? "上传中…" : member.coverUrl ? "更换背景图" : "上传背景图"}
            </button>
          </>
        )}
      </div>
      <div className="relative flex items-end gap-3" style={{ marginTop: -44 }}>
        <div
          className="shrink-0 rounded-full"
          style={{
            border: "3px solid var(--surface)",
            boxShadow: "0 6px 18px rgba(0,0,0,0.18)",
            lineHeight: 0,
          }}
        >
          <Avatar member={member} size={80} />
        </div>
        <div className="min-w-0 pb-1">
          <p className="truncate text-xl font-bold">{member.name}</p>
          <p className="flex items-center gap-1.5 text-sm" style={{ color: "var(--dim)" }}>
            <StatusDot status={member.status} />
            {statusText(member)}
          </p>
        </div>
      </div>
      {coverError && (
        <p className="mt-2 text-sm" style={{ color: "var(--red)" }}>
          {coverError}
        </p>
      )}

      {member.role === "ceo" && (
        <div className="mt-4">
          <input
            ref={avatarInputRef}
            type="file"
            accept="image/*"
            className="hidden"
            aria-label="选择头像图片"
            onChange={(e) => {
              const file = e.target.files?.[0];
              e.target.value = "";
              if (!file) return;
              if (!file.type.startsWith("image/")) {
                setAvatarError("请选择图片文件作为头像");
                return;
              }
              if (file.size > 30 * 1024 * 1024) {
                setAvatarError("图片超过 30MB，暂时无法上传");
                return;
              }
              uploadAvatar.mutate(file);
            }}
          />
          <button
            type="button"
            className="flex items-center gap-1.5 rounded-full px-4 py-2 text-sm font-medium text-white disabled:opacity-50"
            style={{ background: "var(--accent)", minHeight: 38 }}
            disabled={uploadAvatar.isPending}
            onClick={() => avatarInputRef.current?.click()}
          >
            <Upload size={15} /> {uploadAvatar.isPending ? "上传中…" : member.avatarUrl ? "更换头像" : "上传头像"}
          </button>
          {avatarError && (
            <p className="mt-2 text-sm" style={{ color: "var(--red)" }}>
              {avatarError}
            </p>
          )}
        </div>
      )}

      {member.role !== "ceo" && (
        <div className="mt-5 rounded-2xl p-3" style={{ background: "var(--surface-2)" }}>
          <p className="flex items-center gap-1.5 text-sm font-semibold">
            <ScrollText size={14} /> 员工卡
          </p>
          <dl className="mt-2 space-y-1 text-sm">
            <div className="flex gap-2">
              <dt className="w-10 shrink-0" style={{ color: "var(--dim)" }}>名称</dt>
              <dd className="font-medium">{member.name}</dd>
            </div>
            <div className="flex gap-2">
              <dt className="w-10 shrink-0" style={{ color: "var(--dim)" }}>部门</dt>
              <dd>{member.department || "—"}</dd>
            </div>
            <div className="flex gap-2">
              <dt className="w-10 shrink-0" style={{ color: "var(--dim)" }}>职位</dt>
              <dd>{member.title || "—"}</dd>
            </div>
            <div className="flex gap-2">
              <dt className="w-10 shrink-0" style={{ color: "var(--dim)" }}>能力</dt>
              <dd className="leading-relaxed">{member.capabilities || "—"}</dd>
            </div>
          </dl>
        </div>
      )}

      <div className="mt-5 rounded-2xl p-3" style={{ background: "var(--surface-2)" }}>
        <p className="flex items-center gap-1.5 text-sm font-semibold">
          <KeyRound size={14} /> 个性化资料
        </p>
        <dl className="mt-2 space-y-1.5 text-sm">
          <div className="flex gap-2">
            <dt className="w-16 shrink-0" style={{ color: "var(--dim)" }}>接入情况</dt>
            <dd className="leading-relaxed">{member.profileNote || "待完善"}</dd>
          </div>
          <div className="flex gap-2">
            <dt className="w-16 shrink-0" style={{ color: "var(--dim)" }}>接入状态</dt>
            <dd className="flex items-center gap-1.5">
              <StatusDot status={member.status} />
              {statusText(member)}
            </dd>
          </div>
          <div className="flex gap-2">
            <dt className="w-16 shrink-0" style={{ color: "var(--dim)" }}>登录凭证</dt>
            <dd>
              {member.credentialStatus === "saved" ? "已保存至安全凭证库" : "未配置"}
              {member.credentialNote ? (
                <span style={{ color: "var(--dim)" }}> · {member.credentialNote}</span>
              ) : null}
            </dd>
          </div>
          <div className="flex gap-2">
            <dt className="w-16 shrink-0" style={{ color: "var(--dim)" }}>专属头像</dt>
            <dd>
              {member.role === "ceo"
                ? member.avatarUrl
                  ? "已上传本人头像"
                  : "由本人上传设置（当前为占位头像）"
                : member.avatarKey
                  ? "平台官方 logo"
                  : "待接入平台官方 logo（当前为占位头像）"}
            </dd>
          </div>
          <div className="flex gap-2">
            <dt className="w-16 shrink-0" style={{ color: "var(--dim)" }}>背景图</dt>
            <dd>{member.coverUrl ? "已设置" : "默认背景"}</dd>
          </div>
        </dl>
      </div>

      {member.role !== "ceo" && (
        <div className="mt-5 rounded-2xl p-3" style={{ background: "var(--surface-2)" }}>
          <div className="flex items-center justify-between">
            <p className="flex items-center gap-1.5 text-sm font-semibold">
              <Coins size={14} /> {member.platformKind === "bilibili-web" ? "账号数据" : "额度"}
            </p>
            <button
              type="button"
              aria-label={`刷新${member.name}的额度`}
              disabled={quotaRefreshing || refreshQuota.isPending}
              className="flex items-center gap-1 rounded-full px-2.5 py-1 text-sm font-medium"
              style={{
                color: "var(--accent)",
                background: "var(--surface)",
                minHeight: 30,
                opacity: quotaRefreshing || refreshQuota.isPending ? 0.55 : 1,
              }}
              onClick={() => refreshQuota.mutate()}
            >
              <RefreshCw
                size={13}
                className={quotaRefreshing || refreshQuota.isPending ? "animate-spin" : undefined}
              />{" "}
              {quotaRefreshing || refreshQuota.isPending ? "刷新中" : "更新"}
            </button>
          </div>
          {member.platformKind === "bilibili-web" ? (
            <div className="mt-2.5">
              {member.accountStats.length === 0 ? (
                <p className="text-sm" style={{ color: "var(--dim)" }}>
                  还没有账号数据，点「更新」从平台后台读取。
                </p>
              ) : (
                <div className="grid grid-cols-3 gap-2">
                  {member.accountStats.map((st) => (
                    <div key={st.label} className="rounded-xl px-2 py-2 text-center" style={{ background: "var(--surface)" }}>
                      <p className="text-base font-semibold leading-tight">{st.value}</p>
                      <p className="mt-0.5 text-xs" style={{ color: "var(--dim)" }}>{st.label}</p>
                    </div>
                  ))}
                </div>
              )}
              {member.accountStatsUpdatedAt && (
                <p className="mt-2 text-xs" style={{ color: "var(--dim)" }}>
                  {updatedStamp(member.accountStatsUpdatedAt)}
                </p>
              )}
            </div>
          ) : (
          <div className="mt-2.5 space-y-3">
            {member.quotas.length === 0 && (
              <p className="text-sm" style={{ color: "var(--dim)" }}>
                还没有额度记录，由 Muse 维护录入。
              </p>
            )}
            {member.quotas.map((q) => (
              <QuotaBar key={q.id} quota={q} />
            ))}
          </div>
          )}
          {quotaNote && (
            <p className="fade-in mt-2.5 flex items-center gap-1.5 text-sm" style={{ color: "var(--dim-2)" }}>
              <Info size={13} className="shrink-0" /> {quotaNote}
            </p>
          )}
        </div>
      )}

      {member.role !== "ceo" && (
        <div className="mt-5 rounded-2xl p-3" style={{ background: "var(--surface-2)" }}>
          <p className="flex items-center gap-1.5 text-sm font-semibold">
            <Globe size={14} /> 平台路线（Muse 维护）
          </p>
          <dl className="mt-2 space-y-1.5 text-sm">
            <div className="flex gap-2">
              <dt className="w-16 shrink-0" style={{ color: "var(--dim)" }}>接入方式</dt>
              <dd>
                {PLATFORM_KIND_LABELS[member.platformKind ?? ""] ?? "未设置（按员工卡与接入备注联系）"}
              </dd>
            </div>
          </dl>
          <FieldLabel>对话地址（平台对话链接）</FieldLabel>
          <input
            {...FIELDS.updateMember.platformUrl}
            aria-label="平台对话地址"
            className={inputCls}
            style={inputStyle}
            value={platformUrl}
            onChange={(e) => setPlatformUrl(e.target.value)}
            placeholder="留空 = 打开平台首页进入其主对话"
          />
          <p className="mt-1.5 text-xs leading-relaxed" style={{ color: "var(--dim)" }}>
            派发时将直达该对话；修改后点底部「保存」一并生效。
          </p>
        </div>
      )}

      <FieldLabel>名称</FieldLabel>
      <input
        {...FIELDS.updateMember.name}
        aria-label="成员名称"
        className={inputCls}
        style={inputStyle}
        value={name}
        onChange={(e) => setName(e.target.value)}
      />
      {member.role !== "ceo" && (
        <>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <FieldLabel>部门</FieldLabel>
              <input
                {...FIELDS.updateMember.department}
                aria-label="部门"
                className={inputCls}
                style={inputStyle}
                value={department}
                onChange={(e) => setDepartment(e.target.value)}
              />
            </div>
            <div>
              <FieldLabel>职位</FieldLabel>
              <input
                {...FIELDS.updateMember.title}
                aria-label="职位"
                className={inputCls}
                style={inputStyle}
                value={title}
                onChange={(e) => setTitle(e.target.value)}
              />
            </div>
          </div>
          <FieldLabel>能力说明（任务派发按此匹配）</FieldLabel>
          <textarea
            {...FIELDS.updateMember.capabilities}
            aria-label="能力说明"
            className={inputCls}
            style={inputStyle}
            rows={3}
            value={capabilities}
            onChange={(e) => setCapabilities(e.target.value)}
          />
        </>
      )}

    </Sheet>
  );
}

/* ----------------------------- add member sheet ---------------------------- */
// Inviting a member is the GM's job: it configures the platform, fills
// in the employee card, and pulls the member in through the addMember
// action. The in-app sheet therefore only explains that — there is no
// self-service configuration form here anymore. Guidance copy (task 167,
// CEO 2026-12-13): steer people to configure in the Muse App's main
// conversation first — setup usually needs a few back-and-forth rounds,
// which is smoother there than waiting on group replies; @-ing the GM
// in the group still works, just slower, so it stays as the fallback.

function AddMemberSheet({ onClose, closing = false, expandOrigin = null }: { onClose: () => void; closing?: boolean; expandOrigin?: ExpandOrigin | null }) {
  return (
    <Sheet
      title="拉入新成员"
      onClose={onClose}
      closing={closing}
      expandOrigin={expandOrigin}
      // Task 159 follow-up (CEO, 2026-12-13): desktop expand/shrink
      // morphs between the dashed disc and the sheet, exactly like
      // the member profile — the disc face rides inside the panel
      // and crossfades with the content, so the sheet pops out of
      // the circle and shrinks back into it as the icon, not as a
      // white rectangle. Mobile keeps the bottom slide.
      expandMorph={<AddMemberMorphFace />}
      mobileBottomSlide
    >
      {/* Task 168 (CEO, 2026-12-13): the copy used to sit in a
          max-w-xs (320px) centered column inside the max-w-lg sheet,
          leaving large blank margins on both sides with the
          full-width button wider than the text. The text now spans
          the sheet's full content width (the sheet's own px-5 is
          the only inset), left-aligned for readability; only the
          icon stays centered. */}
      <div className="flex flex-col items-center pb-2 pt-2">
        <span
          className="flex items-center justify-center rounded-full"
          style={{ width: 56, height: 56, background: "var(--surface-2)", color: "var(--accent)" }}
        >
          <UserPlus size={26} />
        </span>
        <p className="mt-4 w-full text-left text-sm leading-relaxed" style={{ color: "var(--dim-2)" }}>
          推荐在 Muse App 的主对话里邀请新成员：直接告诉 Muse 想接入的平台或工具，由 Muse 完成配置后拉入群。
        </p>
        <p className="mt-2 w-full text-left text-sm leading-relaxed" style={{ color: "var(--dim)" }}>
          配置可能需要来回确认几轮，在主对话里沟通更顺畅，不用在群里等回复。Muse 会为新成员建好员工卡、接入方式与额度记录；在群里 @Muse 也能办理，只是节奏会慢一些。
        </p>
        <button
          type="button"
          className="mt-6 w-full rounded-full py-2.5 text-sm font-semibold text-white"
          style={{ background: "var(--accent)", minHeight: 44 }}
          onClick={onClose}
        >
          知道了
        </button>
      </div>
    </Sheet>
  );
}

/* ------------------------------ settings sheet ----------------------------- */

/* ------------------------- duration wheel picker ------------------------- */
// Scroll-wheel pickers in the iOS style: 自动验收时长 (task 99, two
// columns — 天 0–30 and 小时 0–23) and 中转上下文条数 (task 122
// rework, one column — 条）. Each column is a plain scrollable list
// with CSS scroll-snap: touch flicks glide and snap to the centered
// row, tapping a row smooth-scrolls it to the center, and the value
// commits once a touch scroll settles (140ms quiet), so a flick
// through many rows picks once. Mouse wheel is different (CEO,
// 2026-12-11): the value moves by the number of wheel notches
// actually rolled — the smallest notch is exactly 1, and a fast
// roll covering many notches moves that many steps, never a flat
// 1 per gesture. The native scroll (which would jump several rows
// per notch) is intercepted and converted notch-by-notch, for
// every wheel column.
// Scrollbars stay hidden (the app-wide .no-scrollbar treatment);
// the centered row is emphasized by the highlight band behind it
// and by the top/bottom fade masks hinting at more rows. Hover
// (CEO, 2026-12-11): no gray rectangle wash over the hovered row —
// only the inner center band's border thickens into the blue
// accent, animated, with no outer frame around the column
// (theme.css .wheel-column-band). Tick sound (CEO, 2026-12-11):
// every step the number moves plays one short gear-like "咔"
// click, iPhone-picker style — synthesized with WebAudio, no
// asset. Wheel rolls and row taps that jump several steps play
// that many clicks in quick succession; touch flicks click as
// each row crosses the center. Mounting and outside value
// changes stay silent.
const WHEEL_ITEM_H = 36;

// One shared noise buffer for the tick's click body, built lazily
// on first use (inside a user gesture, so the context may start).
let wheelTickNoise: AudioBuffer | null = null;

function playWheelTicks(steps: number) {
  const count = Math.abs(Math.trunc(steps));
  if (count === 0) return;
  const ctx = ensureAudio();
  if (!ctx) return;
  try {
    if (!wheelTickNoise || wheelTickNoise.sampleRate !== ctx.sampleRate) {
      const len = Math.ceil(ctx.sampleRate * 0.04);
      wheelTickNoise = ctx.createBuffer(1, len, ctx.sampleRate);
      const data = wheelTickNoise.getChannelData(0);
      for (let i = 0; i < len; i++) {
        // White noise with a fast decay baked in: the raw material
        // of a mechanical click once band-passed below.
        data[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 2.2);
      }
    }
    // Multi-step jumps rattle through their clicks a touch faster
    // so a long jump does not drag; a single step clicks at once.
    const interval = count > 8 ? 0.02 : 0.038;
    const start = ctx.currentTime;
    for (let i = 0; i < count; i++) {
      const t = start + i * interval;
      const src = ctx.createBufferSource();
      src.buffer = wheelTickNoise;
      const band = ctx.createBiquadFilter();
      band.type = "bandpass";
      band.frequency.value = 2600;
      band.Q.value = 1.1;
      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0.32, t);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.035);
      src.connect(band).connect(gain).connect(ctx.destination);
      src.start(t);
      src.stop(t + 0.045);
      // A faint pitched body under the click, like the gear tooth
      // seating — keeps it from sounding like plain static.
      tone(ctx, 1900, 1150, t, 0.03, 0.045);
    }
  } catch {
    // Sound is decoration; never let it break picking a value.
  }
}
// Wheel delta (in CSS pixels) that counts as one notch. A classic
// mouse notch reports ~100px (Chrome/Edge on Windows; Firefox
// reports it as 3 lines, normalized below), so dividing the
// accumulated delta by this gives the notch count: one notch = 1
// step, a fast roll of e.g. 500px = 5 steps. Trackpads and
// smooth/high-resolution wheels split the same distance into many
// small deltas, which accumulate to the same notch count instead
// of each event stepping on its own. The sub-notch remainder is
// kept (not discarded) so split events sum correctly.
const WHEEL_NOTCH_PX = 100;

function WheelColumn({
  ariaLabel,
  count,
  min = 0,
  unit,
  value,
  onPick,
}: {
  ariaLabel: string;
  count: number;
  min?: number;
  unit: string;
  value: number;
  onPick: (v: number) => void;
}) {
  const scrollerRef = useRef<HTMLDivElement>(null);
  const settleRef = useRef(0);
  // The last value this column itself committed. The positioning
  // effect moves the scroller only on mount or when the value
  // arrived from OUTSIDE, never while the user is scrolling or a
  // wheel step is animating toward its row.
  const pickedRef = useRef(value);
  const mountedRef = useRef(false);
  const [centered, setCentered] = useState(value);
  // Tick bookkeeping: the last centered row seen (so a scroll
  // event that jumps several rows clicks once per row crossed),
  // and a deadline until which scroll events are the echo of a
  // wheel/tap jump that already clicked for all its steps — those
  // must not click again row by row as the smooth scroll passes.
  const centeredRef = useRef(value);
  const suppressScrollTickUntilRef = useRef(0);
  // Latest props for the wheel listener, which is attached once.
  const onPickRef = useRef(onPick);
  onPickRef.current = onPick;
  const rangeRef = useRef({ min, count });
  rangeRef.current = { min, count };

  useEffect(() => {
    const el = scrollerRef.current;
    if (!mountedRef.current) {
      mountedRef.current = true;
      if (el) el.scrollTop = (value - min) * WHEEL_ITEM_H;
    } else if (pickedRef.current !== value && el) {
      // Value arrived from outside: reposition silently — the
      // resulting scroll echo must not tick.
      suppressScrollTickUntilRef.current = performance.now() + 400;
      el.scrollTop = (value - min) * WHEEL_ITEM_H;
    }
    pickedRef.current = value;
    centeredRef.current = value;
    setCentered(value);
    // min is fixed per column; only value changes matter here.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value]);

  useEffect(() => () => window.clearTimeout(settleRef.current), []);

  // Mouse wheel: steps = notches actually rolled (task 122
  // rework, CEO 2026-12-11). Attached non-passively so the native
  // scroll — several rows per notch, plus scrolling the settings
  // sheet behind — is fully replaced. Deltas accumulate and every
  // full WHEEL_NOTCH_PX of accumulated delta is one step, applied
  // all at once: a single minimum notch (~100px, or a stream of
  // small deltas summing to it) steps exactly 1, while a fast roll
  // (one big delta, or many notch events in quick succession)
  // steps by however many notches it covered — there is no lock
  // swallowing the tail of a fast gesture and no remainder
  // discarded, only the sub-notch fraction carries over. A pause
  // or a direction change resets that fraction, and hitting either
  // end of the range drops it too, so reversing never has to
  // unwind phantom distance first.
  useEffect(() => {
    const el = scrollerRef.current;
    if (!el) return;
    let accumulated = 0;
    let lastAt = 0;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      e.stopPropagation();
      const now = performance.now();
      if (now - lastAt > 250) accumulated = 0;
      lastAt = now;
      // Normalize to pixels: deltaMode 1 = lines (Firefox mouse
      // notch = 3 lines, so one line = a third of a notch),
      // 2 = pages (one page = the 3 visible rows = 3 notches).
      const delta =
        e.deltaMode === 1
          ? (e.deltaY * WHEEL_NOTCH_PX) / 3
          : e.deltaMode === 2
            ? e.deltaY * WHEEL_NOTCH_PX * 3
            : e.deltaY;
      if (delta === 0) return;
      if (Math.sign(delta) !== Math.sign(accumulated)) accumulated = 0;
      accumulated += delta;
      const steps = Math.trunc(accumulated / WHEEL_NOTCH_PX);
      if (steps === 0) return;
      accumulated -= steps * WHEEL_NOTCH_PX;
      const { min: lo, count: n } = rangeRef.current;
      const next = Math.max(lo, Math.min(lo + n - 1, pickedRef.current + steps));
      if (next !== pickedRef.current + steps) accumulated = 0;
      if (next === pickedRef.current) return;
      // One click per step actually moved (clamped at the ends:
      // rolling against the end stays silent, since the number
      // does not move). The smooth scroll that follows is muted
      // so its passing rows do not click a second time.
      playWheelTicks(next - centeredRef.current);
      suppressScrollTickUntilRef.current = performance.now() + 900;
      pickedRef.current = next;
      centeredRef.current = next;
      setCentered(next);
      el.scrollTo({ top: (next - lo) * WHEEL_ITEM_H, behavior: "smooth" });
      onPickRef.current(next);
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => el.removeEventListener("wheel", onWheel);
  }, []);

  const handleScroll = () => {
    const el = scrollerRef.current;
    if (!el) return;
    const idx = Math.max(0, Math.min(count - 1, Math.round(el.scrollTop / WHEEL_ITEM_H)));
    const nowCentered = min + idx;
    // Touch flicks and drags click once per row crossing the
    // center; a fast flick whose scroll events skip rows clicks
    // for every row skipped. Echoes of wheel/tap jumps (already
    // clicked in full) only update the bookkeeping.
    if (nowCentered !== centeredRef.current) {
      if (performance.now() >= suppressScrollTickUntilRef.current) {
        playWheelTicks(nowCentered - centeredRef.current);
      }
      centeredRef.current = nowCentered;
    }
    setCentered(nowCentered);
    window.clearTimeout(settleRef.current);
    settleRef.current = window.setTimeout(() => {
      const picked = min + idx;
      if (picked !== pickedRef.current) {
        pickedRef.current = picked;
        onPick(picked);
      }
    }, 140);
  };

  return (
    <div className="wheel-column relative w-[104px] shrink-0">
      <div
        aria-hidden="true"
        className="wheel-column-band pointer-events-none absolute inset-x-0 top-1/2 h-9 -translate-y-1/2 rounded-lg"
        style={{ background: "var(--surface)" }}
      />
      <div
        ref={scrollerRef}
        role="listbox"
        aria-label={ariaLabel}
        className="no-scrollbar relative overflow-y-auto"
        style={{ height: WHEEL_ITEM_H * 3, scrollSnapType: "y mandatory" }}
        onScroll={handleScroll}
        onPointerDown={() => {
          // A finger/mouse grab takes over from any wheel/tap
          // jump still animating: its scrolls tick again, and the
          // gesture unlocks audio before the first row crosses.
          suppressScrollTickUntilRef.current = 0;
          ensureAudio();
        }}
      >
        <div aria-hidden="true" style={{ height: WHEEL_ITEM_H }} />
        {Array.from({ length: count }, (_, i) => {
          const rowValue = min + i;
          return (
            <button
              key={rowValue}
              type="button"
              role="option"
              aria-selected={rowValue === value}
              aria-label={`${rowValue}${unit}`}
              className="wheel-row flex w-full items-center justify-center text-sm"
              style={{
                height: WHEEL_ITEM_H,
                minHeight: WHEEL_ITEM_H,
                scrollSnapAlign: "center",
                color: rowValue === centered ? "var(--text)" : "var(--dim)",
                fontWeight: rowValue === centered ? 600 : 400,
              }}
              onClick={() => {
                const el = scrollerRef.current;
                if (rowValue !== pickedRef.current) {
                  // Tapping a row clicks once per step it jumps,
                  // same as rolling there; the smooth scroll's
                  // passing rows stay muted.
                  playWheelTicks(rowValue - centeredRef.current);
                  suppressScrollTickUntilRef.current = performance.now() + 900;
                  pickedRef.current = rowValue;
                  centeredRef.current = rowValue;
                  onPick(rowValue);
                }
                if (el) el.scrollTo({ top: i * WHEEL_ITEM_H, behavior: "smooth" });
              }}
            >
              {rowValue}
              {unit}
            </button>
          );
        })}
        <div aria-hidden="true" style={{ height: WHEEL_ITEM_H }} />
      </div>
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 top-0 h-8"
        style={{ background: "linear-gradient(to bottom, var(--surface-2), transparent)" }}
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 bottom-0 h-8"
        style={{ background: "linear-gradient(to top, var(--surface-2), transparent)" }}
      />
    </div>
  );
}

function DurationWheelPicker({
  totalHours,
  onChange,
}: {
  totalHours: number;
  onChange: (totalHours: number) => void;
}) {
  const days = Math.floor(totalHours / 24);
  const hours = totalHours % 24;
  return (
    <div>
      <div className="flex items-start justify-center gap-3">
        <WheelColumn
          ariaLabel="自动验收时长：天"
          count={31}
          unit=" 天"
          value={days}
          onPick={(d) => onChange(d * 24 + hours)}
        />
        <WheelColumn
          ariaLabel="自动验收时长：小时"
          count={24}
          unit=" 小时"
          value={hours}
          onPick={(h) => onChange(days * 24 + h)}
        />
      </div>
      <p className="mt-2 text-center text-xs" style={{ color: "var(--dim)" }} aria-live="polite">
        {totalHours === 0 ? "当前为 0天0小时：自动验收已关闭" : `当前：${days}天${hours}小时`}
      </p>
    </div>
  );
}

// 中转上下文条数 picker (task 122 rework, CEO 2026-12-11): the same
// scroll wheel as 自动验收时长 instead of a number input — one
// column of 条， mouse wheel stepping by the notches actually
// rolled (minimum notch = 1) like every wheel column. Range
// 1–100 条 (default 20); a stored value above
// 100 (set back when this was a free number input) widens the wheel
// so the current value is always on it.
function RelayContextWheelPicker({
  value,
  onChange,
}: {
  value: number;
  onChange: (count: number) => void;
}) {
  const [max] = useState(() => Math.max(100, value));
  return (
    <div>
      <div className="flex items-start justify-center">
        <WheelColumn
          ariaLabel="中转上下文条数"
          count={max}
          min={1}
          unit=" 条"
          value={value}
          onPick={onChange}
        />
      </div>
      <p className="mt-2 text-center text-xs" style={{ color: "var(--dim)" }} aria-live="polite">
        当前：{value} 条
      </p>
    </div>
  );
}

// 续聊延迟 picker (task 183 rework, CEO 2026-12-13): the same
// scroll wheel as 中转上下文条数 — one column of 秒， tick sound
// included — over the setting's new 5–60 second range.
function InfiniteChatDelayWheelPicker({
  value,
  onChange,
}: {
  value: number;
  onChange: (secs: number) => void;
}) {
  return (
    <div>
      <div className="flex items-start justify-center">
        <WheelColumn
          ariaLabel="续聊延迟"
          count={56}
          min={5}
          unit=" 秒"
          value={value}
          onPick={onChange}
        />
      </div>
      <p className="mt-2 text-center text-xs" style={{ color: "var(--dim)" }} aria-live="polite">
        当前：{value} 秒
      </p>
    </div>
  );
}

/* ---------------- settings save settle guarantee ----------------
   CEO report (2026-12-13): flipping 无限续聊 on and tapping 保存
   left the button on 保存中… forever. The server handler itself is
   a handful of settings-row writes and answers in milliseconds —
   what never arrived was the CONFIRMATION: the action channel has
   no timeout, so when the host stops confirming a write (the same
   outcome-unknown family the send flow reconciles — the write may
   well have landed), the save promise never settles and the button
   spins without end. Every settings write therefore races a
   deadline; a hang or an outcome-unknown result reconciles against
   a fresh server snapshot — if every submitted value is already
   the server's, the save landed and settles as success; otherwise
   it fails with a clear message and the button re-enables. A
   definite refusal (validation, the action's own error) still
   surfaces immediately, unchanged. */
const SETTINGS_SAVE_DEADLINE_MS = 12_000;
const SETTINGS_DEADLINE_NAME = "SettingsSaveDeadline";

function withSettingsDeadline<T>(promise: Promise<T>, ms: number): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = window.setTimeout(() => {
      const err = new Error("settings save deadline exceeded");
      err.name = SETTINGS_DEADLINE_NAME;
      reject(err);
    }, ms);
    promise.then(
      (value) => {
        window.clearTimeout(timer);
        resolve(value);
      },
      (err) => {
        window.clearTimeout(timer);
        reject(err);
      },
    );
  });
}

function isUnconfirmedSettingsSave(e: unknown): boolean {
  if (e instanceof Error && e.name === SETTINGS_DEADLINE_NAME) return true;
  const info = e as { code?: unknown; detail?: unknown } | null;
  if (info?.code === "action_outcome_unknown") return true;
  const text = `${e instanceof Error ? e.message : ""} ${typeof info?.detail === "string" ? info.detail : ""}`;
  return /could not confirm|response validation failed/i.test(text);
}

function SettingsSheet({
  state,
  onClose,
  closing = false,
  expandOrigin = null,
}: {
  state: State;
  // 无限续聊 (task 183): an ordinary archived setting — the switch
  // and its 续聊延迟 are plain form state in this sheet and ride
  // the save button below like everything else; the App no longer
  // mirrors or flips the switch itself.
  onClose: () => void;
  closing?: boolean;
  expandOrigin?: ExpandOrigin | null;
}) {
  const queryClient = useQueryClient();
  // Compact snapshots no longer carry the discipline/commands text
  // (0.2.1211-7 payload slimming); fetch it when the sheet opens.
  // The form stays disabled until it lands so an empty placeholder
  // can never be saved over the real text. A non-compact snapshot
  // (older server) seeds the form immediately as before.
  const [discipline, setDiscipline] = useState(state.discipline);
  const [commands, setCommands] = useState<Command[]>(state.commands);
  const [settingsTextLoaded, setSettingsTextLoaded] = useState(
    () => state.discipline.trim().length > 0,
  );
  const settingsText = useQuery({
    queryKey: ["consoleSettings"],
    queryFn: () => api.getConsoleSettings({}),
    staleTime: 0,
  });
  useEffect(() => {
    if (!settingsText.data) return;
    setDiscipline(settingsText.data.discipline);
    setCommands(settingsText.data.commands);
    setSettingsTextLoaded(true);
  }, [settingsText.data]);
  const [enterToSend, setEnterToSend] = useState(state.enterToSend);
  const [syncAppTasks, setSyncAppTasks] = useState(state.syncAppTasks);
  // 状态条显示开关 (task 109), default on; a pre-109 cached state has
  // no field, which must read as on, not off.
  const [showStageBar, setShowStageBar] = useState(state.showStageBar !== false);
  // 自动折叠长文本开关 (2026-12-15), default on; a cached state from
  // before the field existed must read as on, not off.
  const [collapseLongText, setCollapseLongText] = useState(state.collapseLongText !== false);
  // 预加载原图开关 (2026-12-15), default OFF; a cached state from
  // before the field existed must read as off, not on.
  const [prefetchOriginals, setPrefetchOriginals] = useState(state.prefetchOriginals === true);
  // 性能诊断面板开关（任务 166）：纯客户端开关，持久化在
  // localStorage（diagnostics 模块），不走服务端设置、不需保存。
  const [diagEnabledUi, setDiagEnabledUi] = useState(() => isDiagEnabled());
  useEffect(() => {
    const sync = () => setDiagEnabledUi(isDiagEnabled());
    window.addEventListener(DIAG_TOGGLE_EVENT, sync);
    return () => window.removeEventListener(DIAG_TOGGLE_EVENT, sync);
  }, []);
  const [relayContextCount, setRelayContextCount] = useState(state.relayContextCount);
  const [autoAcceptHours, setAutoAcceptHours] = useState(state.autoAcceptHours);
  const [staleCheckSecs, setStaleCheckSecs] = useState(state.staleCheckSecs);
  // 无限续聊开关 (task 183): an archived setting, local form state
  // like the other switches; a pre-183 cached state has no field,
  // which must read as off.
  const [infiniteChatEnabled, setInfiniteChatEnabled] = useState(
    state.infiniteChatEnabled === true,
  );
  // 续聊延迟 (task 183): saved setting, default 30s, clamped onto
  // the wheel picker's 5–60 range; a pre-183 cached state has no
  // field, which must read as the default.
  const [infiniteChatDelaySecs, setInfiniteChatDelaySecs] = useState(() =>
    Math.min(60, Math.max(5, Math.trunc(state.infiniteChatDelaySecs ?? 30))),
  );
  const [error, setError] = useState("");
  // 状态条开关切换即生效 (task 109 follow-up): flipping the switch
  // refreshes the chat UI immediately — the cached state updates at
  // once so the stage bars under the bubbles appear/disappear behind
  // the sheet — and the choice is persisted right away on its own,
  // without waiting for the 保存设置 button or a manual page reload.
  // If persisting fails, both the switch and the chat revert.
  const toggleShowStageBar = (next: boolean) => {
    setShowStageBar(next);
    queryClient.setQueryData<State>(["state"], (current) =>
      current && { ...current, showStageBar: next },
    );
    void withSettingsDeadline(api.updateSettings({ showStageBar: next }), SETTINGS_SAVE_DEADLINE_MS)
      .then(() => queryClient.invalidateQueries({ queryKey: ["state"] }))
      .catch(async (e) => {
        // Same settle guarantee as the sheet's save: a hang /
        // outcome-unknown write first reconciles — if the server
        // already carries the new value, the flip landed and only
        // the confirmation was lost, so keep it.
        if (isUnconfirmedSettingsSave(e)) {
          const landed = await withSettingsDeadline(
            fetchConsoleState(new AbortController().signal),
            SETTINGS_SAVE_DEADLINE_MS,
          )
            .then((s) => s.showStageBar === next)
            .catch(() => false);
          if (landed) {
            void queryClient.invalidateQueries({ queryKey: ["state"] });
            return;
          }
          setShowStageBar(!next);
          queryClient.setQueryData<State>(["state"], (current) =>
            current && { ...current, showStageBar: !next },
          );
          setError("状态条开关保存未确认，已恢复为服务端状态，请重试");
          return;
        }
        setShowStageBar(!next);
        queryClient.setQueryData<State>(["state"], (current) =>
          current && { ...current, showStageBar: !next },
        );
        setError(e instanceof Error ? e.message : "状态条开关保存失败，请重试");
      });
  };

  // 自动折叠长文本切换即生效 (2026-12-15): same immediate-save
  // pattern as the stage-bar switch — the cached state updates at
  // once so bubbles behind the sheet fold/unfold immediately, the
  // choice persists on its own, and a failed persist reverts both.
  const toggleCollapseLongText = (next: boolean) => {
    setCollapseLongText(next);
    queryClient.setQueryData<State>(["state"], (current) =>
      current && { ...current, collapseLongText: next },
    );
    void withSettingsDeadline(api.updateSettings({ collapseLongText: next }), SETTINGS_SAVE_DEADLINE_MS)
      .then(() => queryClient.invalidateQueries({ queryKey: ["state"] }))
      .catch(async (e) => {
        if (isUnconfirmedSettingsSave(e)) {
          const landed = await withSettingsDeadline(
            fetchConsoleState(new AbortController().signal),
            SETTINGS_SAVE_DEADLINE_MS,
          )
            .then((s) => s.collapseLongText === next)
            .catch(() => false);
          if (landed) {
            void queryClient.invalidateQueries({ queryKey: ["state"] });
            return;
          }
          setCollapseLongText(!next);
          queryClient.setQueryData<State>(["state"], (current) =>
            current && { ...current, collapseLongText: !next },
          );
          setError("自动折叠开关保存未确认，已恢复为服务端状态，请重试");
          return;
        }
        setCollapseLongText(!next);
        queryClient.setQueryData<State>(["state"], (current) =>
          current && { ...current, collapseLongText: !next },
        );
        setError(e instanceof Error ? e.message : "自动折叠开关保存失败，请重试");
      });
  };

  // 预加载原图切换即生效 (2026-12-15): same immediate-save pattern
  // as the collapse switch — the cached state updates at once (the
  // App mirrors it into the image cache's prefetch flag), the
  // choice persists on its own, and a failed persist reverts both.
  const togglePrefetchOriginals = (next: boolean) => {
    setPrefetchOriginals(next);
    queryClient.setQueryData<State>(["state"], (current) =>
      current && { ...current, prefetchOriginals: next },
    );
    void withSettingsDeadline(api.updateSettings({ prefetchOriginals: next }), SETTINGS_SAVE_DEADLINE_MS)
      .then(() => queryClient.invalidateQueries({ queryKey: ["state"] }))
      .catch(async (e) => {
        if (isUnconfirmedSettingsSave(e)) {
          const landed = await withSettingsDeadline(
            fetchConsoleState(new AbortController().signal),
            SETTINGS_SAVE_DEADLINE_MS,
          )
            .then((s) => s.prefetchOriginals === next)
            .catch(() => false);
          if (landed) {
            void queryClient.invalidateQueries({ queryKey: ["state"] });
            return;
          }
          setPrefetchOriginals(!next);
          queryClient.setQueryData<State>(["state"], (current) =>
            current && { ...current, prefetchOriginals: !next },
          );
          setError("预加载原图开关保存未确认，已恢复为服务端状态，请重试");
          return;
        }
        setPrefetchOriginals(!next);
        queryClient.setQueryData<State>(["state"], (current) =>
          current && { ...current, prefetchOriginals: !next },
        );
        setError(e instanceof Error ? e.message : "预加载原图开关保存失败，请重试");
      });
  };

  const save = useMutation({
    mutationFn: async (vars: { enterToSend: boolean; syncAppTasks: boolean; showStageBar: boolean; collapseLongText: boolean; prefetchOriginals: boolean; relayContextCount: number; autoAcceptHours: number; staleCheckSecs: 10 | 30 | 60; infiniteChatEnabled: boolean; infiniteChatDelaySecs: number }) => {
      const payload = {
        discipline: discipline.trim(),
        commands,
        relayContextCount: vars.relayContextCount,
        autoAcceptHours: vars.autoAcceptHours,
        staleCheckSecs: vars.staleCheckSecs,
        infiniteChatEnabled: vars.infiniteChatEnabled,
        infiniteChatDelaySecs: vars.infiniteChatDelaySecs,
        enterToSend: vars.enterToSend,
        syncAppTasks: vars.syncAppTasks,
        showStageBar: vars.showStageBar,
        collapseLongText: vars.collapseLongText,
        prefetchOriginals: vars.prefetchOriginals,
      };
      try {
        await withSettingsDeadline(api.updateSettings(payload), SETTINGS_SAVE_DEADLINE_MS);
        return;
      } catch (e) {
        // A definite refusal (validation, the action's own error)
        // surfaces at once with its own message. Only a hang or an
        // outcome-unknown result goes to reconciliation — the write
        // may have landed without its confirmation ever arriving.
        if (!isUnconfirmedSettingsSave(e)) throw e;
      }
      const landed = await withSettingsDeadline(
        (async () => {
          const [fresh, text] = await Promise.all([
            fetchConsoleState(new AbortController().signal),
            api.getConsoleSettings({}),
          ]);
          return (
            fresh.enterToSend === vars.enterToSend &&
            fresh.syncAppTasks === vars.syncAppTasks &&
            fresh.showStageBar === vars.showStageBar &&
            fresh.collapseLongText === vars.collapseLongText &&
            fresh.prefetchOriginals === vars.prefetchOriginals &&
            fresh.relayContextCount === vars.relayContextCount &&
            fresh.autoAcceptHours === vars.autoAcceptHours &&
            fresh.staleCheckSecs === vars.staleCheckSecs &&
            fresh.infiniteChatEnabled === vars.infiniteChatEnabled &&
            fresh.infiniteChatDelaySecs === vars.infiniteChatDelaySecs &&
            text.discipline === payload.discipline &&
            JSON.stringify(text.commands) === JSON.stringify(payload.commands)
          );
        })(),
        SETTINGS_SAVE_DEADLINE_MS,
      ).catch(() => false);
      if (landed) return;
      throw new Error("保存未确认：服务端未在限定时间内确认，且最新设置与本次修改不一致，请重试");
    },
    onSuccess: (_, vars) => {
      queryClient.setQueryData<State>(["state"], (current) =>
        current && {
          ...current,
          enterToSend: vars.enterToSend,
          syncAppTasks: vars.syncAppTasks,
          showStageBar: vars.showStageBar,
          collapseLongText: vars.collapseLongText,
          prefetchOriginals: vars.prefetchOriginals,
          relayContextCount: vars.relayContextCount,
          autoAcceptHours: vars.autoAcceptHours,
          staleCheckSecs: vars.staleCheckSecs,
          infiniteChatEnabled: vars.infiniteChatEnabled,
          infiniteChatDelaySecs: vars.infiniteChatDelaySecs,
        },
      );
      queryClient.invalidateQueries({ queryKey: ["state"] });
      onClose();
    },
    onError: (e) => setError(e instanceof Error ? e.message : "保存失败，请重试"),
  });

  return (
    <Sheet
      title="设置"
      onClose={onClose}
      closing={closing}
      expandOrigin={expandOrigin}
      mobileBottomSlide
      // Task 122 (CEO, 2026-12-11): 保存设置 fixed floating at the
      // settings window's bottom, always in reach while scrolling —
      // it used to sit at the very end of the list, easy to miss and
      // forget. The Sheet reserves the footer's height at the end of
      // the scroll content, so the last item is never hidden behind
      // the button at full scroll. The save error rides in the
      // footer too, so a failed save is visible wherever the list is
      // scrolled to.
      footer={
        <>
          {error && (
            <p className="mb-2 text-sm" style={{ color: "var(--red)" }}>
              {error}
            </p>
          )}
          <button
            type="button"
            className="w-full rounded-full py-2.5 text-base font-semibold text-white disabled:opacity-50"
            style={{
              background: "var(--accent)",
              minHeight: 48,
              boxShadow: "0 8px 24px rgba(0, 0, 0, 0.18)",
            }}
            disabled={save.isPending || !settingsTextLoaded || !discipline.trim()}
            onClick={() => {
              if (!discipline.trim()) {
                setError("中转纪律不能为空");
                return;
              }
              if (
                !Number.isInteger(infiniteChatDelaySecs) ||
                infiniteChatDelaySecs < 5 ||
                infiniteChatDelaySecs > 60
              ) {
                setError("续聊延迟请选 5–60 秒");
                return;
              }
              save.mutate({
                enterToSend,
                syncAppTasks,
                showStageBar,
                collapseLongText,
                prefetchOriginals,
                relayContextCount,
                autoAcceptHours,
                staleCheckSecs: staleCheckSecs === 10 || staleCheckSecs === 60 ? staleCheckSecs : 30,
                infiniteChatEnabled,
                infiniteChatDelaySecs,
              });
            }}
          >
            {save.isPending ? "保存中…" : settingsTextLoaded ? "保存设置" : "加载纪律与口令…"}
          </button>
        </>
      }
    >
      <VersionUpdateCard />
      <div
        className="mb-6 rounded-2xl px-3.5 py-3"
        style={{ background: "var(--surface-2)" }}
      >
        <label className="flex min-h-6 cursor-pointer items-center justify-between gap-3 text-sm font-semibold">
          回车键发送
          <input
            type="checkbox"
            role="switch"
            className="peer sr-only"
            checked={enterToSend}
            disabled={save.isPending}
            onChange={(e) => setEnterToSend(e.target.checked)}
          />
          <span
            aria-hidden="true"
            className="relative h-6 w-11 shrink-0 rounded-full bg-[var(--dim)] transition-colors after:absolute after:left-0.5 after:top-0.5 after:h-5 after:w-5 after:rounded-full after:bg-white after:transition-transform peer-checked:bg-[var(--accent)] peer-checked:after:translate-x-5 peer-focus-visible:outline peer-focus-visible:outline-offset-2"
          />
        </label>
        <p className="mt-1.5 text-xs leading-relaxed" style={{ color: "var(--dim)" }}>
          开：回车发送，Ctrl+回车换行。关：回车换行，Ctrl+回车发送。
        </p>
      </div>
      <div
        className="mb-6 rounded-2xl px-3.5 py-3"
        style={{ background: "var(--surface-2)" }}
      >
        <label className="flex min-h-6 cursor-pointer items-center justify-between gap-3 text-sm font-semibold">
          同步App私聊任务
          <input
            type="checkbox"
            role="switch"
            className="peer sr-only"
            checked={syncAppTasks}
            disabled={save.isPending}
            onChange={(e) => setSyncAppTasks(e.target.checked)}
          />
          <span
            aria-hidden="true"
            className="relative h-6 w-11 shrink-0 rounded-full bg-[var(--dim)] transition-colors after:absolute after:left-0.5 after:top-0.5 after:h-5 after:w-5 after:rounded-full after:bg-white after:transition-transform peer-checked:bg-[var(--accent)] peer-checked:after:translate-x-5 peer-focus-visible:outline peer-focus-visible:outline-offset-2"
          />
        </label>
        <p className="mt-1.5 text-xs leading-relaxed" style={{ color: "var(--dim)" }}>
          开：App 私聊派的任务同步进群（任务卡、进度、成果）。关：私聊任务不同步。群内任务不受影响。
        </p>
      </div>
      <div
        className="mb-6 rounded-2xl px-3.5 py-3"
        style={{ background: "var(--surface-2)" }}
      >
        <label className="flex min-h-6 cursor-pointer items-center justify-between gap-3 text-sm font-semibold">
          显示状态条
          <input
            type="checkbox"
            role="switch"
            className="peer sr-only"
            checked={showStageBar}
            disabled={save.isPending}
            onChange={(e) => toggleShowStageBar(e.target.checked)}
          />
          <span
            aria-hidden="true"
            className="relative h-6 w-11 shrink-0 rounded-full bg-[var(--dim)] transition-colors after:absolute after:left-0.5 after:top-0.5 after:h-5 after:w-5 after:rounded-full after:bg-white after:transition-transform peer-checked:bg-[var(--accent)] peer-checked:after:translate-x-5 peer-focus-visible:outline peer-focus-visible:outline-offset-2"
          />
        </label>
        <p className="mt-1.5 text-xs leading-relaxed" style={{ color: "var(--dim)" }}>
          开：气泡下方显示处理进度（分诊、派发、等待回复）。切换立即生效，无需保存。
        </p>
      </div>
      <div
        className="mb-6 rounded-2xl px-3.5 py-3"
        style={{ background: "var(--surface-2)" }}
      >
        <label className="flex min-h-6 cursor-pointer items-center justify-between gap-3 text-sm font-semibold">
          自动折叠长文本
          <input
            type="checkbox"
            role="switch"
            aria-label="自动折叠长文本"
            className="peer sr-only"
            checked={collapseLongText}
            disabled={save.isPending}
            onChange={(e) => toggleCollapseLongText(e.target.checked)}
          />
          <span
            aria-hidden="true"
            className="relative h-6 w-11 shrink-0 rounded-full bg-[var(--dim)] transition-colors after:absolute after:left-0.5 after:top-0.5 after:h-5 after:w-5 after:rounded-full after:bg-white after:transition-transform peer-checked:bg-[var(--accent)] peer-checked:after:translate-x-5 peer-focus-visible:outline peer-focus-visible:outline-offset-2"
          />
        </label>
        <p className="mt-1.5 text-xs leading-relaxed" style={{ color: "var(--dim)" }}>
          开：超过 8 行的气泡只显示 8 行，点气泡右下角的放大图标弹窗看全文。切换立即生效，无需保存。
        </p>
      </div>
      <div
        className="mb-6 rounded-2xl px-3.5 py-3"
        style={{ background: "var(--surface-2)" }}
      >
        <label className="flex min-h-6 cursor-pointer items-center justify-between gap-3 text-sm font-semibold">
          预加载原图
          <input
            type="checkbox"
            role="switch"
            aria-label="预加载原图"
            className="peer sr-only"
            checked={prefetchOriginals}
            disabled={save.isPending}
            onChange={(e) => togglePrefetchOriginals(e.target.checked)}
          />
          <span
            aria-hidden="true"
            className="relative h-6 w-11 shrink-0 rounded-full bg-[var(--dim)] transition-colors after:absolute after:left-0.5 after:top-0.5 after:h-5 after:w-5 after:rounded-full after:bg-white after:transition-transform peer-checked:bg-[var(--accent)] peer-checked:after:translate-x-5 peer-focus-visible:outline peer-focus-visible:outline-offset-2"
          />
        </label>
        <p className="mt-1.5 text-xs leading-relaxed" style={{ color: "var(--dim)" }}>
          开：当前界面显示到图片时，后台在空闲时提前下载它的原图，打开预览立即显示；会多用一些流量。默认关。切换立即生效，无需保存。
        </p>
      </div>
      <div
        className="mb-6 rounded-2xl px-3.5 py-3"
        style={{ background: "var(--surface-2)" }}
      >
        <label className="flex min-h-6 cursor-pointer items-center justify-between gap-3 text-sm font-semibold">
          无限续聊
          <input
            type="checkbox"
            role="switch"
            aria-label="无限续聊"
            className="peer sr-only"
            checked={infiniteChatEnabled}
            disabled={save.isPending}
            onChange={(e) => setInfiniteChatEnabled(e.target.checked)}
          />
          <span
            aria-hidden="true"
            className="relative h-6 w-11 shrink-0 rounded-full bg-[var(--dim)] transition-colors after:absolute after:left-0.5 after:top-0.5 after:h-5 after:w-5 after:rounded-full after:bg-white after:transition-transform peer-checked:bg-[var(--red)] peer-checked:after:translate-x-5 peer-focus-visible:outline peer-focus-visible:outline-offset-2"
          />
        </label>
        <p className="mt-1.5 text-xs leading-relaxed" style={{ color: "var(--dim)" }}>
          不建议保持开启。开启后你发非任务类消息，相关成员会一轮接一轮续聊，持续耗额度、刷屏。只有当成员选择不回复、你发新消息引导大家停止对话、或你关掉开关才停，关掉时已生成的回复照常上屏。任务消息不会续聊。
        </p>
        <div
          className="mt-3 pt-3"
          style={{ borderTop: "1px solid var(--border)", opacity: infiniteChatEnabled ? 1 : 0.55 }}
        >
          <p className="text-sm font-semibold">续聊延迟</p>
          <p className="mt-1.5 text-xs leading-relaxed" style={{ color: "var(--dim)" }}>
            成员回复后等这么久，再把新增消息送去续聊。越短刷屏越快。仅开启时生效。
          </p>
          <div className="mt-2">
            <InfiniteChatDelayWheelPicker value={infiniteChatDelaySecs} onChange={setInfiniteChatDelaySecs} />
          </div>
        </div>
      </div>
      <div
        className="mb-6 rounded-2xl px-3.5 py-3"
        style={{ background: "var(--surface-2)" }}
      >
        <label className="flex min-h-6 cursor-pointer items-center justify-between gap-3 text-sm font-semibold">
          debug窗口
          <input
            type="checkbox"
            role="switch"
            className="peer sr-only"
            checked={diagEnabledUi}
            onChange={(e) => setDiagEnabled(e.target.checked)}
          />
          <span
            aria-hidden="true"
            className="relative h-6 w-11 shrink-0 rounded-full bg-[var(--dim)] transition-colors after:absolute after:left-0.5 after:top-0.5 after:h-5 after:w-5 after:rounded-full after:bg-white after:transition-transform peer-checked:bg-[var(--accent)] peer-checked:after:translate-x-5 peer-focus-visible:outline peer-focus-visible:outline-offset-2"
          />
        </label>
        <p className="mt-1.5 text-xs leading-relaxed" style={{ color: "var(--dim)" }}>
          开：聊天区右下角显示性能与调试数据（挂载、抓取耗时、事件日志）。切换立即存档生效，无需保存。
        </p>
      </div>
      <div
        className="mb-6 rounded-2xl px-3.5 py-3"
        style={{ background: "var(--surface-2)" }}
      >
        <p className="text-sm font-semibold">中转上下文条数</p>
        <p className="mt-1.5 text-xs leading-relaxed" style={{ color: "var(--dim)" }}>
          派发时附带最近多少条群消息。越多上下文越完整。保存后下次派发生效。
        </p>
        <div className="mt-2">
          <RelayContextWheelPicker value={relayContextCount} onChange={setRelayContextCount} />
        </div>
      </div>
      <div
        className="mb-6 rounded-2xl px-3.5 py-3"
        style={{ background: "var(--surface-2)" }}
      >
        <p className="flex items-center gap-1.5 text-sm font-semibold">
          <Timer size={14} /> 自动验收时长
        </p>
        <p className="mt-1.5 text-xs leading-relaxed" style={{ color: "var(--dim)" }}>
          任务进「待验收」后超时未验收，自动转「已完成」；对计时中的任务立即生效。0天0小时＝关闭。
        </p>
        <div className="mt-2">
          <DurationWheelPicker totalHours={autoAcceptHours} onChange={setAutoAcceptHours} />
        </div>
      </div>
      <div
        className="mb-6 rounded-2xl px-3.5 py-3"
        style={{ background: "var(--surface-2)" }}
      >
        <p className="flex items-center gap-1.5 text-sm font-semibold">
          <Timer size={14} /> 子进程无响应判定
        </p>
        <p className="mt-1.5 text-xs leading-relaxed" style={{ color: "var(--dim)" }}>
          你发消息后超过此时长无任何动态，看守判定处理无响应并通知 Muse。保存后即时生效。
        </p>
        <div
          className="mt-2.5 flex rounded-full p-0.5"
          style={{ background: "var(--surface)" }}
          role="radiogroup"
          aria-label="子进程无响应判定"
        >
          {([
            { secs: 10, label: "10秒" },
            { secs: 30, label: "30秒" },
            { secs: 60, label: "1分钟" },
          ] as const).map((opt) => {
            const selected = staleCheckSecs === opt.secs;
            return (
              <button
                key={opt.secs}
                type="button"
                role="radio"
                aria-checked={selected}
                aria-label={`子进程无响应判定：${opt.label}`}
                disabled={save.isPending}
                onClick={() => setStaleCheckSecs(opt.secs)}
                className="pressable flex-1 rounded-full py-1.5 text-sm font-medium"
                style={
                  selected
                    ? { background: "var(--accent)", color: "var(--on-accent)" }
                    : { color: "var(--dim-2)" }
                }
              >
                {opt.label}
              </button>
            );
          })}
        </div>
      </div>
      <p className="flex items-center gap-1.5 text-sm font-semibold">
        <ScrollText size={14} /> 中转纪律
      </p>
      <textarea
        {...FIELDS.updateSettings.discipline}
        aria-label="中转纪律"
        className={`${inputCls} mt-2 leading-relaxed`}
        style={inputStyle}
        rows={11}
        disabled={!settingsTextLoaded}
        value={discipline}
        onChange={(e) => setDiscipline(e.target.value)}
      />
      <p className="mb-1 mt-6 flex items-center gap-1.5 text-sm font-semibold">
        <MessagesSquare size={14} /> 成员口令集
      </p>
      {/* One quiet card, hairline-divided rows: an icon, the command
          token and its name on one line, the editable description as
          secondary gray text below — no white blocks inside the card. */}
      <div className="rounded-2xl px-3.5" style={{ background: "var(--surface-2)" }}>
        {commands.map((c, i) => {
          const Icon =
            c.kind === "question"
              ? CircleHelp
              : c.kind === "progress"
                ? TrendingUp
                : c.kind === "result"
                  ? CircleCheck
                  : c.kind === "blocked"
                    ? Ban
                    : c.token.includes("@")
                      ? AtSign
                      : MessageCircle;
          return (
            <div
              key={c.token}
              className="py-3"
              style={i > 0 ? { borderTop: "1px solid var(--border)" } : undefined}
            >
              <div className="flex items-center gap-2">
                <Icon size={15} style={{ color: "var(--accent)" }} className="shrink-0" />
                <span className="text-sm font-semibold" style={{ color: "var(--accent)" }}>
                  {c.token}
                </span>
                <span className="text-sm font-medium">{c.name}</span>
              </div>
              <input
                aria-label={`${c.name}口令说明`}
                className="mt-1 w-full bg-transparent text-sm outline-none"
                style={{ color: "var(--dim-2)", paddingLeft: 23 }}
                value={c.description}
                onChange={(e) =>
                  setCommands((prev) =>
                    prev.map((p, j) => (j === i ? { ...p, description: e.target.value } : p)),
                  )
                }
              />
            </div>
          );
        })}
      </div>
    </Sheet>
  );
}

/* ---------------------------------- app ----------------------------------- */

type PendingFile = {
  // The bytes that will actually be sent: for images this is the
  // PREPARED file (prepareImageForSend — re-encoded at pick time:
  // short side capped at 2048px, WebP quality 0.80, HDR gain map
  // dropped; PNG/GIF keep their original bytes), not the phone's
  // raw original.
  file: File;
  previewUrl: string;
  kind: Media["kind"];
  // Bubble thumbnail generated at pick time for images (rides along
  // in the same request). null = none worth storing (tiny original /
  // encode failure); undefined = not an image.
  thumb?: File | null;
  // The prepared file's bytes PLUS its thumbnail's — exactly what
  // travels on the wire (the server counts both base64 payloads).
  // Charging the raw original instead is what refused ordinary
  // iPhone photos whose originals (full resolution + embedded HDR
  // gain map) are ~4–5MB apiece.
  wireBytes: number;
};

// Attachment limits (2026-12-14 rework). The ONLY hard ceiling is
// the host's: one action request body is capped at 12 MiB by the
// space runtime, and attachments travel base64-in-JSON (+33%). The
// old app-level rule — a send's attachments totalling at most
// 8 MiB — was the app's own caution, not a platform limit, and it
// refused ordinary batches of phone photos. Now a send's TOTAL is
// effectively unbounded: the composer splits the batch into
// sequential sendMessage requests, each under
// REQUEST_ATTACH_B64_BUDGET base64 chars (≈10.5M chars ≈ 10.5MB of
// JSON, safely inside the 12 MiB request body), all sharing one
// batch key so the stream renders them as the single multi-image
// batch the CEO picked — order preserved, text/quote/@ sent once
// with the final request, dispatch fired once. What remains capped:
// a SINGLE file must fit inside one request (it cannot be split),
// and the batch count/total guards below only stop absurd staging.
// Note the host's "could not confirm" error means "outcome
// unknown", not "too big": it also fires when the host stops
// confirming a slow action whose rows already landed (sendMessage
// awaits the assistant spawn) — the send mutation's onError
// reconciles that case against the server snapshot instead of
// reporting an attachment problem. Sizes are charged on WIRE bytes
// (PendingFile.wireBytes): images are compressed at pick time (see
// sendImage.ts) and charged at their prepared size plus their
// thumbnail, so the totals shown to the CEO are the real sent
// sizes — never the raw phone originals.
const MAX_ATTACH_FILE_BYTES = 8 * 1024 * 1024;
const MAX_ATTACH_TOTAL_BYTES = 96 * 1024 * 1024;
const MAX_ATTACH_COUNT = 30;
const REQUEST_ATTACH_B64_BUDGET = 10_500_000;
const fmtMB = (bytes: number) => `${(bytes / 1024 / 1024).toFixed(1)}MB`;
// The single-file cap is charged on the PREPARED bytes — pick-time
// compression has already run by the time this hint can fire (see
// sendImage.ts) — so the hint reports the post-compression size,
// never a raw original's. Three honest shapes (CEO, 2026-12-14: a
// "9.0MB, compress it yourself" hint on an already-compressed
// panorama read as if compression had never happened): a compressed
// image that is STILL over the cap says exactly that (no extra
// downscale / quality pass is attempted — the CEO declined one), a
// PNG states it is sent uncompressed by rule, and anything else
// (video / file / an image the encoder could not shrink) just
// states its size.
const attachTooBigMsg = (
  name: string,
  size: number,
  form: "compressed" | "png" | "plain",
) =>
  form === "compressed"
    ? `「${name}」已自动压缩，压缩后 ${fmtMB(size)}，仍超过单个附件上限 8MB，暂时无法发送。文字可以先单独发送。`
    : form === "png"
      ? `「${name}」${fmtMB(size)}，超过单个附件上限 8MB。PNG 按规则不压缩、原图发送，请换一张更小的图；文字可以先单独发送。`
      : `「${name}」${fmtMB(size)}，超过单个附件上限 8MB，暂时无法发送。文字可以先单独发送。`;

type SendVars = {
  body: string;
  replyToId?: number;
  // Rework send (task 100): quote the task's card by task id; the
  // server resolves the card message and treats the send as a rework
  // continuation of that task.
  replyToTaskId?: number;
  reworkTask?: Task | null;
  files?: PendingFile[];
  // Batched send (2026-12-14): set by submit for EVERY multi-file
  // send — every chunk call shares this key (a one-request send
  // passes it as an immediately-final batch) and the optimistic
  // rows carry it, so the whole batch renders as one multi-image
  // strip and reconciles atomically. Null/absent = a text-only or
  // single-file send.
  batchKey?: string | null;
  quoteSnapshot?: Message | null;
  // Composer staging cleared optimistically at submit (task 162);
  // carried here so a failed send can restore it exactly.
  atPicks?: { id: number | null; token: string }[];
  mentions?: { all: boolean; ids: number[] };
};

/** One row of the composer's @ picker: a member, or 所有人 (id null). */
type AtCandidate = { id: number | null; name: string; member: Member | null };

/**
 * Finds an in-progress @ mention at the cursor: the nearest "@" behind
 * the cursor with no whitespace between it and the cursor, at ANY
 * position in the text (CEO fix, 2026-12-14: the picker used to require
 * the "@" at the very start of the text or right after whitespace, so
 * typing "@" mid-sentence — the normal case in Chinese, where no space
 * precedes it — never opened the picker). Scanning stops at whitespace
 * or at an earlier "@", so each "@" opens its own token and several
 * mentions can be typed in one message. Deleting the "@" (or typing a
 * space) ends the mention, which is what closes the picker — the
 * mature-IM convention.
 */
function detectMention(text: string, cursor: number): { start: number; query: string } | null {
  let i = cursor - 1;
  while (i >= 0) {
    const ch = text.charAt(i);
    if (ch === "@") {
      return { start: i, query: text.slice(i + 1, cursor) };
    }
    if (/\s/.test(ch)) return null;
    i -= 1;
  }
  return null;
}

const noStageEvents: StageEvent[] = [];
// The wrapper fills the stream width. Keep a bubble's intrinsic width
// and internal layout from remeasuring older rows when a sibling changes.
const timelineRowStyle = { contain: "layout inline-size" };

/* --------------------- new-message entrance (task 166) --------------------
   CEO order 2026-12-13: a new message pops in with an animation —
   the interface first slides to make room, then the message appears
   with the existing receive sound. The shell is the timeline row
   itself (the element TimelineViewport observes): for a genuinely
   new tail row it animates its own height from 0 to its natural
   height with the Web Animations API (a CSS grid-rows transition
   does not animate in the phone WebView — the stage fold learned
   that), so while following the bottom the viewport's rAF glide
   (timeline/viewport.ts pinBottom, same easing and duration
   formula) rolls the stream up as the space opens; while reading history the
   anchor reconcile holds the reading position instead. The inner
   wrapper carries the pop (theme.css .message-enter-inner), delayed
   by MESSAGE_POP_DELAY_MS so the bubble appears after the slide has
   begun, and the receive chime is scheduled for that same beat.
   The entering verdict is captured at mount: TimelineRows stops
   calling the row new on the very next render, and that must not
   cancel an entrance already playing. The class drops itself once
   the entrance lands; the shell/inner structure is identical for
   every row, so nothing remounts when it does. */
function MessageRowShell({
  rowId,
  messageId,
  order,
  entering,
  enterDelayMs,
  fromEnd,
  children,
}: {
  rowId: number;
  messageId: number;
  order?: string;
  entering: boolean;
  enterDelayMs: number;
  fromEnd: boolean;
  children: ReactNode;
}) {
  const [entrance] = useState(() =>
    entering ? { delayMs: enterDelayMs, fromEnd } : null,
  );
  const [entranceDone, setEntranceDone] = useState(false);
  const shellRef = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    if (!entrance) return;
    const el = shellRef.current;
    let animation: Animation | null = null;
    if (el && !prefersReducedMotion() && typeof el.animate === "function") {
      const height = el.getBoundingClientRect().height;
      if (height > 0) {
        // Task 171: hold the shell at 0 synchronously (see the
        // StageBar entrance) — the WAAPI fill alone only bites a
        // frame later, after the viewport has pinned to the row's
        // natural height, and the late shrink's scroll clamp then
        // reads as the reader scrolling away from the bottom.
        el.style.overflow = "hidden";
        el.style.height = "0px";
        animation = el.animate(
          [{ height: "0px" }, { height: `${height}px` }],
          {
            duration: Math.round(Math.min(520, Math.max(300, 260 + height * 0.35))),
            delay: entrance.delayMs,
            easing: "cubic-bezier(0.32, 0.72, 0.24, 1)",
            fill: "backwards",
          },
        );
        animation.onfinish = () => {
          el.style.overflow = "";
          el.style.height = "";
        };
      }
    }
    const timer = window.setTimeout(
      () => setEntranceDone(true),
      entrance.delayMs + MESSAGE_POP_DELAY_MS + 500,
    );
    return () => {
      window.clearTimeout(timer);
      animation?.cancel();
      if (el) {
        el.style.overflow = "";
        el.style.height = "";
      }
    };
    // Mount only: the entrance plays once, whatever later renders say.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return (
    <div
      ref={shellRef}
      data-row-id={rowId}
      style={timelineRowStyle}
      data-message-id={messageId}
      data-message-order={order}
      className={entrance && !entranceDone ? "message-enter" : undefined}
    >
      <div
        className="message-enter-inner"
        style={
          entrance
            ? {
                animationDelay: `${entrance.delayMs + MESSAGE_POP_DELAY_MS}ms`,
                transformOrigin: entrance.fromEnd ? "100% 100%" : "0% 100%",
              }
            : undefined
        }
      >
        {children}
      </div>
    </div>
  );
}

const TimelineRows = memo(function TimelineRows({
  messages, members, tasks, stageEvents, typing, ceoId, rowKeys, flashId,
  onOpenMember, onAvatarMenu, onMessageMenu, onOpenMedia,
  onOpenTask, onReworkTask, onJumpTo, onShowFullText, collapseLongText,
}: Pick<React.ComponentProps<typeof MessageRow>,
  "onOpenMember" | "onAvatarMenu" | "onMessageMenu" | "onOpenMedia" |
  "onOpenTask" | "onReworkTask" | "onJumpTo" | "onShowFullText"
> & {
  messages: Message[];
  members: Member[];
  tasks: Task[];
  stageEvents: StageEvent[];
  typing: TypingSignal[];
  ceoId?: number;
  rowKeys: ReadonlyMap<number, number>;
  flashId: number | null;
  collapseLongText: boolean;
}) {
  // The stream opens at the bottom. Keep the newest bubbles formatted
  // on the first paint. Format older long text as it nears the viewport.
  // Short messages and attachments keep their normal render path.
  const initialMarkdown = useRef<ReadonlySet<number> | null>(null);
  // Only the newest few long bubbles parse synchronously on first
  // paint (they are the ones on screen at the bottom); older long
  // text waits for the viewport queue. Eight synchronous heavy
  // parses were a measurable slice of the cold-load long task.
  const startupMarkdown = useMemo(() => initialMarkdown.current ?? new Set(
    messages.slice(0, -4).filter(message => message.body.length >= 1024).map(message => message.id),
  ), [messages]);
  useLayoutEffect(() => {
    if (messages.length) initialMarkdown.current ??= startupMarkdown;
  }, [messages, startupMarkdown]);
  const committedNewestId = useRef(0);
  const catchUpFloor = useMemo(() => {
    const previous = committedNewestId.current;
    return previous > 0 && messages.filter(row => row.id > previous && row.body).length > 1
      ? previous : Infinity;
  }, [messages]);
  useLayoutEffect(() => {
    committedNewestId.current = messages.reduce((latest, row) => Math.max(latest, row.id), 0);
  }, [messages]);
  const memberById = useMemo(() => new Map(members.map((member) => [member.id, member])), [members]);
  const taskById = useMemo(() => new Map(tasks.map((task) => [task.id, task])), [tasks]);
  const namesKey = members.map((member) => member.name).join("\u0000");
  const mentionNames = useMemo(() => ["所有人", ...namesKey.split("\u0000")]
    .filter(Boolean).sort((a, b) => b.length - a.length), [namesKey]);
  const committedStages = useRef<Record<number, StageEvent[]>>({});
  const stageEventsByMessage = useMemo(() => {
    const next: Record<number, StageEvent[]> = {};
    for (const event of stageEvents) (next[event.messageId] ??= []).push(event);
    return replaceEqualDeep(committedStages.current, next);
  }, [stageEvents]);
  useLayoutEffect(() => { committedStages.current = stageEventsByMessage; }, [stageEventsByMessage]);

  // Task-card move animation (task 169, CEO 2026-12-13): a status
  // change bumps the card to the newest position of the stream; the
  // card used to vanish from its old bubble spot and reappear at the
  // bottom in one jump. Now the move is a FLIP in stream space: each
  // commit records every row's layout offset (offsetTop/Left ignore
  // transforms, so a running flight never pollutes the record), and
  // when an assignment row's order stamp changes, the card travels
  // from its old offset to its new one along a gentle curve (a
  // slight sideways bow and lift mid-flight, soft landing), while
  // the rows it jumped over glide up to close the gap instead of
  // snapping. Working in stream space keeps the flight coherent
  // with whatever the viewport does next — pinning to the bottom or
  // holding the reading anchor shifts card and stream together.
  //
  // Where the old/new spots sit relative to the viewport decides
  // the treatment (CEO asked for exactly this analysis):
  // - old visible (new visible or below the fold): the full curve
  //   flight. Below the fold is the common following-the-bottom
  //   case — the pin brings the landing spot into view, so the
  //   whole flight is seen; reading history, the card simply
  //   glides down out of sight and the gap closes smoothly.
  // - old above the fold, new visible: no swoop across screens of
  //   messages the reader never saw it leave — the card arrives at
  //   its new spot with the new-message pop, and the visible rows
  //   it jumped over still glide up to close the gap.
  // - both off-screen: nothing animates. The viewport anchor holds
  //   the reading position, so the visible stream does not jump,
  //   and there is no replay waiting when the reader scrolls there.
  // A catch-up burst (several cards bumped in one poll, returning
  // to a busy group) animates at most three flights; the rest land
  // settled rather than piling up. Reduced motion and a hidden
  // page skip animation entirely. First paint and history pages
  // have no previous offset record, so they never animate.
  const rowLayoutRef = useRef<Map<string, { order?: string; top: number; left: number; height: number }>>(new Map());
  const rowFlightRef = useRef<Map<string, Animation>>(new Map());
  useLayoutEffect(() => {
    const content = document.querySelector<HTMLElement>("[data-message-scroll-content]");
    if (!content) return;
    const shells = Array.from(content.children).filter(
      (row): row is HTMLElement => row instanceof HTMLElement && row.dataset.rowId != null,
    );
    const current = new Map<string, { order?: string; top: number; left: number; height: number }>();
    // A row still playing its task-166 entrance has an animated
    // (near-zero) layout height at capture time; rows below it
    // would record tops short by its natural height, and a card
    // landing below a just-arrived progress message would start
    // its flight that much too high. Correct by the entering
    // row's inner (natural) height as we walk down the stream.
    let entranceCorrection = 0;
    for (const shell of shells) {
      const inner = shell.querySelector<HTMLElement>(".message-enter-inner");
      const naturalHeight = inner ? inner.offsetHeight : shell.offsetHeight;
      current.set(shell.dataset.rowId!, {
        order: shell.dataset.messageOrder,
        top: shell.offsetTop + entranceCorrection,
        left: shell.offsetLeft,
        height: naturalHeight,
      });
      if (shell.classList.contains("message-enter")) {
        entranceCorrection += Math.max(0, naturalHeight - shell.offsetHeight);
      }
    }
    const previous = rowLayoutRef.current;
    rowLayoutRef.current = current;
    if (previous.size === 0 || prefersReducedMotion()) return;
    if (typeof document !== "undefined" && document.visibilityState !== "visible") return;
    const scroller = content.parentElement?.parentElement;
    if (!scroller) return;
    const contentRect = content.getBoundingClientRect();
    const scrollerRect = scroller.getBoundingClientRect();
    const viewTop = scrollerRect.top;
    const viewBottom = scrollerRect.top + scroller.clientHeight;
    // A layout offset's on-screen top right now (before the viewport
    // reconcile pins/anchors — close enough to judge visibility,
    // and the flight itself is transform-based so it stays correct
    // through that reconcile).
    const screenTop = (top: number) => contentRect.top + top;
    const intersectsView = (top: number, height: number) =>
      screenTop(top) + height > viewTop && screenTop(top) < viewBottom;
    const moved = shells.filter((shell) => {
      const before = previous.get(shell.dataset.rowId!);
      const now = current.get(shell.dataset.rowId!)!;
      return before?.order != null && now.order != null && before.order !== now.order;
    });
    let flights = 0;
    const glided = new Set<string>();
    for (const shell of moved) {
      if (flights >= 3) break;
      const id = shell.dataset.rowId!;
      const before = previous.get(id)!;
      const now = current.get(id)!;
      const dx = before.left - now.left;
      const dy = before.top - now.top;
      if (Math.abs(dy) < 8 && Math.abs(dx) < 8) continue;
      const oldVisible = intersectsView(before.top, before.height);
      const newVisible = intersectsView(now.top, now.height);
      if (!oldVisible && !newVisible) continue;
      flights++;
      const duration = Math.round(Math.min(780, Math.max(520, 460 + Math.abs(dy) * 0.45)));
      const easing = "cubic-bezier(0.65, 0, 0.25, 1)";
      rowFlightRef.current.get(id)?.cancel();
      if (oldVisible) {
        // Curve flight: bow a few pixels into the stream and lift
        // (scale + shadow) mid-flight, then settle exactly on the
        // new spot — simple, not showy.
        const bow = dy < 0 ? 16 : -16;
        shell.style.position = "relative";
        shell.style.zIndex = "5";
        shell.style.willChange = "transform";
        const flight = shell.animate(
          [
            { transform: `translate(${dx}px, ${dy}px) scale(1)`, offset: 0 },
            {
              transform: `translate(${dx * 0.28 + bow}px, ${dy * 0.42}px) scale(1.02)`,
              offset: 0.55,
            },
            { transform: "translate(0px, 0px) scale(1)", offset: 1 },
          ],
          { duration, easing, fill: "backwards" },
        );
        rowFlightRef.current.set(id, flight);
        const card = shell.querySelector<HTMLElement>("[data-task-card]");
        const lift = card?.animate(
          [
            { boxShadow: "0 0 0 rgba(0,0,0,0)" },
            { boxShadow: "0 14px 34px rgba(0,0,0,0.16)", offset: 0.55 },
            { boxShadow: "0 0 0 rgba(0,0,0,0)" },
          ],
          { duration, easing, fill: "backwards" },
        );
        const settle = () => {
          shell.style.position = "";
          shell.style.zIndex = "";
          shell.style.willChange = "";
          if (rowFlightRef.current.get(id) === flight) rowFlightRef.current.delete(id);
        };
        flight.onfinish = settle;
        flight.oncancel = () => {
          lift?.cancel();
          settle();
        };
      } else {
        // Arriving from above the fold: pop in at the new spot,
        // the same entrance a new message gets (task 166).
        const inner = shell.querySelector<HTMLElement>(".message-enter-inner");
        if (inner && typeof inner.animate === "function") {
          const pop = inner.animate(
            [
              { opacity: 0, transform: "translateY(14px) scale(0.94)" },
              { opacity: 1, transform: "translateY(-2px) scale(1.015)", offset: 0.55 },
              { transform: "translateY(0px) scale(0.995)", offset: 0.75 },
              { opacity: 1, transform: "translateY(0px) scale(1)" },
            ],
            { duration: 420, easing: "cubic-bezier(0.22, 1, 0.36, 1)", fill: "backwards" },
          );
          rowFlightRef.current.set(id, pop);
          pop.onfinish = () => {
            if (rowFlightRef.current.get(id) === pop) rowFlightRef.current.delete(id);
          };
        }
      }
      // Rows the card jumped over glide to close the gap. Only rows
      // strictly between the old and new spots whose own shift
      // matches the card's height (within tolerance for grouping /
      // stage-bar changes in the same poll), and only ones the
      // reader can see — capped so a long jump never animates the
      // whole stream.
      const lo = Math.min(before.top, now.top);
      const hi = Math.max(before.top, now.top);
      let glideCount = 0;
      for (const other of shells) {
        if (glideCount >= 16) break;
        const otherId = other.dataset.rowId!;
        if (otherId === id || glided.has(otherId)) continue;
        const otherBefore = previous.get(otherId);
        const otherNow = current.get(otherId)!;
        if (!otherBefore) continue;
        if (otherNow.top <= lo || otherNow.top >= hi) continue;
        const shift = otherBefore.top - otherNow.top;
        if (Math.abs(Math.abs(shift) - before.height) > Math.max(48, before.height * 0.6)) continue;
        if (!intersectsView(otherBefore.top, otherBefore.height) &&
            !intersectsView(otherNow.top, otherNow.height)) continue;
        glided.add(otherId);
        glideCount++;
        rowFlightRef.current.get(otherId)?.cancel();
        const glide = other.animate(
          [
            { transform: `translateY(${shift}px)` },
            { transform: "translateY(0px)" },
          ],
          { duration, easing, fill: "backwards" },
        );
        rowFlightRef.current.set(otherId, glide);
        glide.onfinish = () => {
          if (rowFlightRef.current.get(otherId) === glide) rowFlightRef.current.delete(otherId);
        };
      }
    }
    // Message commits only: a card's order stamp changes with the
    // messages array, and recording layout on every stage/typing
    // render would force layout for nothing (task 166 performance).
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [messages]);
  const items = useMemo(() => {
    const grouped = messages.map((msg, i) => {
      const prev = messages[i - 1];
      // WeChat-style timestamp divider: the first message always gets one,
      // and a new one appears whenever more than 5 minutes pass between
      // consecutive messages; bursts within 5 minutes share the previous
      // timestamp. The divider is a standalone centered line — it belongs
      // to no member and does not count as part of a sender's run (it only
      // breaks the run, like a system notice does).
      const showDivider =
        !prev ||
        new Date(msg.createdAt).getTime() - new Date(prev.createdAt).getTime() > 5 * 60 * 1000;
      // WeChat-style rows: the sender name and avatar head the first
      // message of a sender's run — the name sits above that message's
      // bubble and the avatar is pinned beside the name line. Later
      // messages in the run keep the empty avatar gutter for alignment.
      // This applies to the CEO too (mirrored on the right side).
      const firstOfRun =
        msg.kind !== "system" &&
        (!prev ||
          prev.senderId !== msg.senderId ||
          prev.assistantNo !== msg.assistantNo ||
          prev.kind === "system" ||
          showDivider);
      return { msg, showDivider, showName: firstOfRun, showAvatar: firstOfRun };
    });

    // Image-grid grouping (task 90): a run of 2+ consecutive image-only
    // messages from the same sender, sent as one batch (a send's
    // attachment rows are consecutive in the stream and land within
    // moments of each other), renders as one square-thumbnail grid row
    // instead of a stack of large image cards. A divider, a different
    // sender/assistant, or a >10s gap breaks the run; a lone image
    // stays a single row with the large card. Task-bound media rows
    // join runs since 2026-12-15 (see isGridImage below).
    // Batched sends (2026-12-14): rows sharing a batchKey are one
    // batch by definition — a dozen full-size photos upload in
    // several sequential requests and can land more than 10s apart,
    // so the gap rule is waived inside a batch; the strip still
    // breaks on a divider or a different sender/assistant.
    type GroupedRow = (typeof grouped)[number];
    // Task-linked images group too (CEO, 2026-12-15): member task
    // deliverables are exactly the multi-image sends he wants in
    // one strip — the old taskId exclusion kept every deliverable
    // image a separate full-size bubble no matter how they were
    // posted. The cells keep their own message ids, so quote-jumps
    // and menus still land on the exact image.
    const isGridImage = (m: Message) =>
      m.media?.kind === "image" && !m.body;
    const renderItems: { first: GroupedRow; grid?: Message[] }[] = [];
    for (let i = 0; i < grouped.length; i++) {
      const g = grouped[i]!;
      if (isGridImage(g.msg)) {
        const run: GroupedRow[] = [g];
        let j = i + 1;
        while (j < grouped.length) {
          const n = grouped[j]!;
          const prevInRun = run[run.length - 1]!;
          const sameBatch =
            g.msg.batchKey != null && n.msg.batchKey === g.msg.batchKey;
          if (
            !isGridImage(n.msg) ||
            n.showDivider ||
            n.msg.senderId !== g.msg.senderId ||
            n.msg.assistantNo !== g.msg.assistantNo ||
            (!sameBatch &&
              new Date(n.msg.createdAt).getTime() - new Date(prevInRun.msg.createdAt).getTime() > 10_000)
          ) {
            break;
          }
          run.push(n);
          j++;
        }
        if (run.length >= 2) {
          renderItems.push({ first: g, grid: run.map((item) => item.msg) });
          i = j - 1;
          continue;
        }
      }
      renderItems.push({ first: g });
    }
    return renderItems;
  }, [messages]);

  // Task 166 entrance verdicts: a row is new only when its message
  // id is past everything committed before this render (or it is one
  // of the CEO's optimistic temp rows, which exist only because he
  // just sent). The first paint (nothing committed yet), history
  // pages prepended above, and a catch-up burst of more than eight
  // rows at once (returning to a busy group) render settled — no
  // replay, no pile-up. A small burst staggers by 80ms a row so the
  // pops land one after another instead of in one block.
  const previousNewestId = committedNewestId.current;
  const enteringDelays = new Map<number, number>();
  {
    const fresh = items.filter(
      ({ first }) =>
        first.msg.id < 0 ||
        (previousNewestId > 0 && first.msg.id > previousNewestId),
    );
    if (fresh.length <= 8) {
      fresh.forEach(({ first }, index) =>
        enteringDelays.set(first.msg.id, Math.min(index, 4) * 80),
      );
    }
  }

  // Typing exit (task 171): a signal the parent stops passing
  // (reply landed, terminal stage) stays mounted here as exiting
  // until its collapse finishes, instead of vanishing at full
  // height in one commit. Detection runs in a layout effect so
  // the exiting row is in place before paint — no flicker frame
  // where the row is simply gone. A signal that comes back active
  // wins over its exiting copy.
  const [exitingTyping, setExitingTyping] = useState<TypingSignal[]>([]);
  const prevTypingRef = useRef<TypingSignal[]>([]);
  useLayoutEffect(() => {
    const activeIds = new Set(typing.map((s) => s.id));
    const removed = prevTypingRef.current.filter((s) => !activeIds.has(s.id));
    prevTypingRef.current = typing;
    if (removed.length) {
      setExitingTyping((prev) => [
        ...prev.filter((s) => !activeIds.has(s.id) && !removed.some((r) => r.id === s.id)),
        ...removed,
      ]);
    }
  }, [typing]);
  const dropExitingTyping = useCallback((id: number) => {
    setExitingTyping((prev) => prev.filter((s) => s.id !== id));
  }, []);

  return <>
    {items.map(({ first, grid }) => {
      const { msg, showDivider, showName, showAvatar } = first;
      // Rows render under their stable key (the temp id
      // for a message the CEO sent this session), so the
      // optimistic → confirmed swap reconciles in place.
      // A grid row keys off its first message the same
      // way, and the wrapper spans the whole grid.
      const rowKey = rowKeys.get(msg.id) ?? msg.id;
      const enterDelayMs = enteringDelays.get(msg.id);
      return (
        <MessageRowShell
          key={rowKey}
          rowId={rowKey}
          messageId={msg.id}
          order={msg.kind === "assignment" ? msg.createdAt : undefined}
          entering={enterDelayMs != null}
          enterDelayMs={enterDelayMs ?? 0}
          fromEnd={msg.senderId != null && msg.senderId === ceoId}
        >
          {showDivider && (
            <p className="py-2 text-center text-xs" style={{ color: "var(--dim)" }}>
              {timeDividerLabel(msg.createdAt)}
            </p>
          )}
          {grid ? (
            <ImageGridRow
              messages={grid}
              rowKeys={rowKeys}
              sender={msg.senderId != null ? memberById.get(msg.senderId) : undefined}
              isCeo={msg.senderId != null && msg.senderId === ceoId}
              showName={showName}
              showAvatar={showAvatar}
              flashId={flashId}
              onOpenMember={onOpenMember}
              onAvatarMenu={onAvatarMenu}
              onMessageMenu={onMessageMenu}
              onOpenMedia={onOpenMedia}
              onJumpTo={onJumpTo}
              stageEvents={stageEventsByMessage[msg.id] ?? noStageEvents}
            />
          ) : (
            <MessageRow
              message={msg}
              sender={msg.senderId != null ? memberById.get(msg.senderId) : undefined}
              isCeo={msg.senderId != null && msg.senderId === ceoId}
              showName={showName}
              showAvatar={showAvatar}
              task={msg.taskId != null ? taskById.get(msg.taskId) : undefined}
              taskAssignee={msg.taskId != null ? memberById.get(taskById.get(msg.taskId)?.assigneeId ?? -1) : undefined}
              mentionNames={mentionNames}
              deferMarkdown={msg.id > catchUpFloor}
              lazyStartupMarkdown={startupMarkdown.has(msg.id)}
              flash={flashId === msg.id}
              onOpenMember={onOpenMember}
              onAvatarMenu={onAvatarMenu}
              onMessageMenu={onMessageMenu}
              onOpenMedia={onOpenMedia}
              onOpenTask={onOpenTask}
              onReworkTask={onReworkTask}
              onJumpTo={onJumpTo}
              collapseLongText={collapseLongText}
              onShowFullText={onShowFullText}
              stageEvents={stageEventsByMessage[msg.id] ?? noStageEvents}
            />
          )}
        </MessageRowShell>
      );
    })}
    {typing.map((s) => {
      const m = memberById.get(s.memberId);
      return m ? (
        <TypingIndicator key={s.id} signal={s} member={m} />
      ) : null;
    })}
    {exitingTyping
      .filter((s) => !typing.some((t) => t.id === s.id))
      .map((s) => {
        const m = memberById.get(s.memberId);
        return m ? (
          <TypingIndicator
            key={s.id}
            signal={s}
            member={m}
            exiting
            onExited={dropExitingTyping}
          />
        ) : null;
      })}
  </>;
});

export function App() {
  const queryClient = useQueryClient();
  // 性能诊断（任务 166）：挂载计数只在根组件真正挂载时递增一次
  // （sessionStorage 持久，整页重载/宿主重挂载才涨，局部刷新不变）；
  // 渲染提交计数走无依赖 effect，只写全局整数、不触发任何渲染；
  // 长任务观察者仅面板开启时运行。
  const diagMountRecorded = useRef(false);
  useEffect(() => {
    if (diagMountRecorded.current) return;
    diagMountRecorded.current = true;
    recordDiagMount();
  }, []);
  useEffect(() => {
    recordDiagRender();
  });
  const [diagEnabled, setDiagEnabledState] = useState(() => isDiagEnabled());
  useEffect(() => {
    const sync = () => setDiagEnabledState(isDiagEnabled());
    window.addEventListener(DIAG_TOGGLE_EVENT, sync);
    window.addEventListener("storage", sync);
    return () => {
      window.removeEventListener(DIAG_TOGGLE_EVENT, sync);
      window.removeEventListener("storage", sync);
    };
  }, []);
  useEffect(() => {
    if (diagEnabled) startDiagLongTaskObserver();
    else stopDiagLongTaskObserver();
  }, [diagEnabled]);
  // Keep the snapshot mounted while hidden, but defer bridge-triggered
  // refetches and both polls until the page has settled after resuming.
  const [pageActive, setPageActive] = useState(
    () => document.visibilityState === "visible",
  );
  const state = useQuery({
    queryKey: ["state"],
    queryFn: ({ signal }) => fetchConsoleState(signal),
    structuralSharing: (previous: unknown, next: unknown) =>
      shareConsoleState(previous as State | undefined, next as State),
    // Never `enabled: pageActive`: a disabled query is inactive, and
    // the host SDK deletes inactive+invalidated queries on mutation
    // success — backgrounding during a send deleted ["state"] and
    // the next foreground rebuilt it into the loading screen.
    refetchInterval: pageActive ? 120_000 : 120_000,
    gcTime: Infinity,
    // A cached seed still refreshes immediately. After the first real
    // snapshot a brief background switch only needs a change-stamp check
    // unless a bridge notification marked the snapshot stale.
    staleTime: (query) => query.state.dataUpdateCount > 0 ? 120_000 : 0,
    // Cache-first open (task 102): seed from the last persisted state
    // so the chat renders on the first frame; the seed is stamped
    // with its real save time, so the query is immediately stale and
    // the background refresh starts at once.
    initialData: () => seedState(),
    initialDataUpdatedAt: () => lastKnownState ? Date.now() - 120_001 : readStateCache()?.savedAt,
    placeholderData: () => seedState(),
  });
  // Persist every genuinely new state for the next open. React
  // Query's structural sharing keeps the data reference identical
  // when a refetch changes nothing, so this effect fires only on
  // real content changes — never per poll tick.
  const stateData = state.data;
  useEffect(() => {
    if (!stateData || !state.isFetchedAfterMount || !state.isSuccess) return;
    // Debounced + idle: stringify+localStorage is synchronous main-
    // thread work; doing it on every poll update (stage events land
    // every few seconds while members work) competed with typing
    // and scrolling. The cache only seeds the next open, so writing
    // it a beat later loses nothing.
    let idle: number | undefined;
    const timer = window.setTimeout(() => {
      if (typeof window.requestIdleCallback === "function") {
        idle = window.requestIdleCallback(() => writeStateCache(stateData), { timeout: 2000 });
      } else writeStateCache(stateData);
    }, 1500);
    return () => {
      window.clearTimeout(timer);
      if (idle != null) window.cancelIdleCallback(idle);
    };
  }, [stateData, state.isFetchedAfterMount, state.isSuccess]);
  const changeStamp = useQuery({
    queryKey: ["changeStamp"],
    queryFn: () => fetchChangeStamp(),
    refetchInterval: pageActive ? 1500 : 12_000,
  });
  const lastStampRef = useRef<string | null>(null);
  useEffect(() => {
    const stamp = changeStamp.data?.stamp;
    if (stamp == null) return;
    noteChangeStamp(stamp);
    // Double-trigger fix (0.2.1211-7): the host bridge already
    // refetched state for this change the moment it was written,
    // and that snapshot carries the stamp it was read at. If the
    // applied snapshot is already at this stamp, the poll has
    // nothing new to fetch — previously it invalidated anyway and
    // every change cost two full getState + two render passes.
    const appliedStamp = stateData?.changeStamp;
    if (appliedStamp && stamp === appliedStamp) {
      lastStampRef.current = stamp;
      return;
    }
    if (lastStampRef.current == null && !appliedStamp) {
      // First successful check before any stamped snapshot only
      // sets the baseline — the state query is loading alongside.
      lastStampRef.current = stamp;
      return;
    }
    if (stamp === lastStampRef.current) return;
    lastStampRef.current = stamp;
    // A state fetch is already in flight: it either includes this
    // change (its snapshot stamp will match) or the fetcher's
    // trailing-fetch logic runs exactly one more. Invalidating
    // here would only queue the duplicate this fix removes.
    if (queryClient.getQueryState(["state"])?.fetchStatus === "fetching") return;
    recordDiagPush("戳变化触发 state 失效 → 即将抓取 getState");
    void queryClient.invalidateQueries({ queryKey: ["state"] });
  }, [changeStamp.data, queryClient, stateData]);
  useEffect(() => {
    let active = document.visibilityState === "visible";
    let timer: number | undefined;
    const scheduleCheck = () => {
      window.clearTimeout(timer);
      if (document.visibilityState !== "visible") {
        active = false;
        setPageActive(false);
        return;
      }
      // WebViews can emit visibilitychange, pageshow and focus together.
      // Keep the queries disabled until that burst and the first paint pass.
      timer = window.setTimeout(() => {
        if (document.visibilityState !== "visible") return;
        if (!active) {
          active = true;
          setPageActive(true);
          return;
        }
        void queryClient.refetchQueries({ queryKey: ["changeStamp"] }, { cancelRefetch: false });
      }, 500);
    };
    const onPageShow = (event: PageTransitionEvent) => {
      if (event.persisted) scheduleCheck();
    };
    document.addEventListener("visibilitychange", scheduleCheck);
    window.addEventListener("focus", scheduleCheck);
    window.addEventListener("pageshow", onPageShow);
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener("visibilitychange", scheduleCheck);
      window.removeEventListener("focus", scheduleCheck);
      window.removeEventListener("pageshow", onPageShow);
    };
  }, [queryClient]);

  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [draftStore] = useState(createDraft);
  const setDraft = draftStore.set;
  const [quote, setQuote] = useState<Message | null>(null);
  // Rework quote (task 100): the task whose card the 返工 button
  // quoted into the composer. Mutually exclusive with `quote` — the
  // strip shows 「返工任务 #编号 标题」 and the send carries
  // replyToTaskId, which sendMessage resolves to the card message.
  const [quoteTask, setQuoteTask] = useState<Task | null>(null);
  const [pendings, setPendings] = useState<PendingFile[]>([]);
  // File drag-and-drop onto the chat column (CEO, 2026-12-15): while
  // a file drag hovers anywhere over the column, the composer wears
  // the drop overlay; releasing stages the files through the exact
  // pickFiles path the attachment button and paste use. dragenter /
  // dragleave fire per element boundary crossed, so a depth counter
  // (not the boolean) decides when the drag truly left.
  const [fileDragActive, setFileDragActive] = useState(false);
  const fileDragDepthRef = useRef(0);
  const [menu, setMenu] = useState<MenuState>(null);
  const [detailTaskId, setDetailTaskId] = useState<number | null>(null);
  const [viewer, setViewer] = useState<Media | null>(null);
  // The batch a gallery preview was opened from (multi-image strip):
  // the viewer switches inside it. Null = single-media preview.
  const [viewerGallery, setViewerGallery] = useState<Media[] | null>(null);
  // 自动折叠长文本's full-text popup (2026-12-15): the message whose
  // complete body the preview-style popup is showing. The message
  // object is snapshotted at tap time, so a poll landing mid-read
  // never swaps the text under the reader.
  const [fullTextMessage, setFullTextMessage] = useState<Message | null>(null);
  // Task 189: showViewer (defined above visibleMessages) reads the
  // current stream through this ref to derive a mixed-attachment
  // carousel from the clicked item's batch / run.
  const visibleMessagesRef = useRef<Message[]>([]);
  // 「查看输入提示词」 (task 98): the message whose archived prompt
  // packages the prompt sheet is showing, by message id.
  const [promptMessageId, setPromptMessageId] = useState<number | null>(null);
  const [flashId, setFlashId] = useState<number | null>(null);
  const flashTimer = useRef(0);
  useEffect(() => () => window.clearTimeout(flashTimer.current), []);
  const [memberSheet, setMemberSheet] = useState<Member | null>(null);
  const [addOpen, setAddOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [taskBoardOpen, setTaskBoardOpen] = useState(false);
  // GM-handled operations the CEO taps in the UI (removing a member)
  // surface as this notice sheet instead of executing — the action
  // itself stays available to the GM.
  const [gmNotice, setGmNotice] = useState<string | null>(null);
  // Brief confirmation pill for clipboard results （已复制 / 复制失败）.
  const [toast, setToast] = useState<string | null>(null);
  const toastTimerRef = useRef<number | null>(null);
  const showToast = useCallback((text: string, ms = 1800) => {
    setToast(text);
    if (toastTimerRef.current != null) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => setToast(null), ms);
  }, []);
  // Upload / send hints (CEO, 2026-12-14 rework): the composer's old
  // red banner line under the attachment tray is gone — every pick
  // and send hint rides this same bottom toast pill, stays readable
  // for a few seconds (longer text stays proportionally longer),
  // then dismisses itself. Nothing about an upload result occupies
  // layout space any more.
  const showSendHint = useCallback(
    (text: string) => {
      showToast(text, Math.min(6000, Math.max(3200, text.length * 90)));
    },
    [showToast],
  );
  // 无限续聊 (task 183) needs nothing at startup: the switch is an
  // archived setting whose saved value simply rides every getState
  // snapshot — no reset request at mount (-40: raced the first
  // getState through the phone shell's request bridge and
  // black-screened the app), none deferred either (-41), and no
  // session claim or heartbeat (-42's model, retired when the
  // switch became a saved preference). Startup's network shape is
  // exactly the pre-switch one: getState first, nothing else.
  // First-frame watchdog (v0.2.1213-41): with no data and no error
  // the app intentionally shows only the plain window background
  // (task 164, no loading screen) — but if the first snapshot
  // neither lands nor fails for 20 seconds, that blank IS the
  // failure the CEO reported (an endless dark screen with no way
  // out). Past the deadline the blank gives way to the retry
  // screen below, so a stuck open is always recoverable by hand.
  const [loadStuck, setLoadStuck] = useState(false);
  useEffect(() => {
    if (stateData) {
      setLoadStuck(false);
      return;
    }
    const timer = window.setTimeout(() => setLoadStuck(true), 20_000);
    return () => window.clearTimeout(timer);
  }, [stateData]);
  /* --------------------------- @ mention picker -------------------------- */
  const [atPopup, setAtPopup] = useState<{ start: number; query: string } | null>(null);
  const [atIndex, setAtIndex] = useState(0);
  // Picker selections, kept so the sent message can record exactly who
  // was mentioned as data (a pick counts only while its "@名称 " token is
  // still present in the final body).
  const [atPicks, setAtPicks] = useState<{ id: number | null; token: string }[]>([]);
  // The @ picker edge fades track the list scroll position (see updateAtFades below).
  const [atFadeTop, setAtFadeTop] = useState(false);
  const [atFadeBottom, setAtFadeBottom] = useState(false);
  const atListRef = useRef<HTMLDivElement>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const [viewport] = useState(() => new TimelineViewport());
  const [streamReady, setStreamReady] = useState(() => state.data != null);
  const [belowFoldCount, setBelowFoldCount] = useState(0);
  const [unreadPillCount, setUnreadPillCount] = useState(0);
  const [awayFromBottom, setAwayFromBottom] = useState(false);
  const measureRafRef = useRef(0);
  const measureBelowFold = useCallback(() => {
    if (measureRafRef.current) return;
    measureRafRef.current = requestAnimationFrame(() => {
      measureRafRef.current = 0;
      setBelowFoldCount(viewport.belowFoldCount());
      setAwayFromBottom(viewport.gap >= 160);
    });
  }, [viewport]);
  useEffect(() => () => cancelAnimationFrame(measureRafRef.current), []);
  const bindMessageScroller = useCallback((element: HTMLDivElement | null) => {
    if (!element) return;
    scrollRef.current = element;
    const detach = viewport.attach(element, () => setStreamReady(true), measureBelowFold);
    return () => {
      detach();
      scrollRef.current = null;
    };
  }, [viewport, measureBelowFold]);
  // An uncached view becomes visible as soon as the first snapshot commits.
  useLayoutEffect(() => {
    if (state.isFetchedAfterMount || state.isError) setStreamReady(true);
  }, [state.isFetchedAfterMount, state.isError]);
  useEffect(() => {
    const timer = window.setTimeout(() => setStreamReady(true), 4000);
    return () => window.clearTimeout(timer);
  }, []);
  // Optimistic rows use negative keys until their server IDs arrive.
  const tempSeqRef = useRef(0);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  // Composer overlap (CEO, 2026-12-16, task 220 follow-up): the
  // message stream extends behind the composer down to the input
  // field's vertical center, so the gradient mask's bottom edge —
  // its last fully opaque row — sits exactly on that center line
  // and messages fade out by the time they reach it, instead of
  // disappearing above the composer. The overlap is the measured
  // distance from the composer's top edge to the textarea's
  // vertical center (30.5px for the single-line field: 8px form
  // padding + half of 45px); it tracks multi-line growth and the
  // quote/attachment rows stacking above the field.
  const [composerOverlap, setComposerOverlap] = useState(30.5);
  // Full composer height (CEO, 2026-12-16, task 220 follow-up): the
  // progressive blur must run all the way to the window's bottom
  // edge, not stop at the input's center, so the message layer
  // extends behind the whole composer. Measured alongside the
  // overlap; ~61px single-line (45px field + 16px form padding).
  const [composerHeight, setComposerHeight] = useState(61);
  const bindComposer = useCallback((element: HTMLDivElement | null) => {
    if (!element) return;
    const measure = () => {
      const ta = textareaRef.current;
      if (!ta) return;
      const overlap =
        ta.getBoundingClientRect().top +
        ta.getBoundingClientRect().height / 2 -
        element.getBoundingClientRect().top;
      if (overlap > 0) {
        setComposerOverlap((prev) =>
          Math.abs(prev - overlap) > 0.5 ? overlap : prev,
        );
      }
      const height = element.getBoundingClientRect().height;
      if (height > 0) {
        setComposerHeight((prev) =>
          Math.abs(prev - height) > 0.5 ? height : prev,
        );
      }
    };
    measure();
    if (typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(measure);
    ro.observe(element);
    return () => ro.disconnect();
  }, []);
  // Off-screen twin used only to measure the composer's content
  // height (see autosizeComposer, task 173).
  const composerMirrorRef = useRef<HTMLTextAreaElement | null>(null);
  useEffect(() => () => {
    composerMirrorRef.current?.remove();
    composerMirrorRef.current = null;
  }, []);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const lastSeenRef = useRef<number | null>(null);
  const receiveSoundTimerRef = useRef<number | null>(null);
  const [olderMessages, setOlderMessages] = useState<Message[]>([]);
  const [loadingOlder, setLoadingOlder] = useState(false);
  const hasMoreOlderRef = useRef<boolean | null>(null);
  const olderRequest = useRef<Promise<Message[]> | null>(null);
  const oldestLoadedIdRef = useRef<number | null>(null);
  const loadOlderMessages = useCallback((): Promise<Message[]> => {
    if (olderRequest.current) return olderRequest.current;
    const beforeId = oldestLoadedIdRef.current;
    if (beforeId == null || hasMoreOlderRef.current === false) return Promise.resolve([]);
    setLoadingOlder(true);
    const request = api.getMessagesBefore({ beforeId, limit: 50 }).then((page) => {
      hasMoreOlderRef.current = page.hasMore;
      if (page.messages.length) {
        oldestLoadedIdRef.current = page.messages.reduce((min, row) => Math.min(min, row.id), beforeId);
        setOlderMessages((previous) => [...page.messages, ...previous]);
      }
      return page.messages;
    }).catch(() => []).finally(() => {
      olderRequest.current = null;
      setLoadingOlder(false);
    });
    olderRequest.current = request;
    return request;
  }, []);
  const onMessageScroll = useCallback(() => {
    viewport.onScroll();
    const away = viewport.gap >= 160;
    if (!away) setUnreadPillCount(0);
    measureBelowFold();
    if (streamReady && viewport.mode === "reading" && away &&
        (scrollRef.current?.scrollTop ?? Infinity) < 600) {
      void loadOlderMessages();
    }
  }, [viewport, streamReady, measureBelowFold, loadOlderMessages]);
  // smooth=true only for the 最新消息 capsule tap (task 178):
  // fast-smooth-scroll to the bottom. Sending your own message
  // keeps the instant jump.
  const jumpToLatest = useCallback((smooth = false) => {
    viewport.latest(smooth);
    setUnreadPillCount(0);
  }, [viewport]);
  /* ---------------------- overlay close-with-fade ---------------------- */
  // Every popup (context menu, sheets, media viewer) closes through
  // beginClose: the overlay enters the closing set — its backdrop and
  // panel switch to their fade-out animations — and only unmounts
  // ~200ms later, so every close path (backdrop click, item select,
  // ESC) fades out just like it faded in. Opening an overlay bumps its
  // generation and cancels any in-flight close, so a reopened overlay is
  // never unmounted by a stale timer.
  // 220ms: covers the 213ms shrink-back of expand-animated sheets
  // (task 119) so they land in their origin before unmounting; the
  // 200ms CSS fades simply hold their final frame for the extra 20ms.
  const CLOSE_FADE_MS = 220;
  const [closingOverlays, setClosingOverlays] = useState<ReadonlySet<string>>(new Set());
  const overlayGenRef = useRef(new Map<string, number>());
  const overlayTimerRef = useRef(new Map<string, number>());

  const bumpOverlay = useCallback((key: string) => {
    overlayGenRef.current.set(key, (overlayGenRef.current.get(key) ?? 0) + 1);
    const t = overlayTimerRef.current.get(key);
    if (t != null) {
      window.clearTimeout(t);
      overlayTimerRef.current.delete(key);
    }
    setClosingOverlays((prev) => {
      if (!prev.has(key)) return prev;
      const next = new Set(prev);
      next.delete(key);
      return next;
    });
  }, []);

  const beginClose = useCallback((key: string, close: () => void, durationMs = CLOSE_FADE_MS) => {
    const gen = overlayGenRef.current.get(key) ?? 0;
    setClosingOverlays((prev) => {
      const next = new Set(prev);
      next.add(key);
      return next;
    });
    const old = overlayTimerRef.current.get(key);
    if (old != null) window.clearTimeout(old);
    overlayTimerRef.current.set(
      key,
      window.setTimeout(() => {
        overlayTimerRef.current.delete(key);
        if ((overlayGenRef.current.get(key) ?? 0) === gen) close();
        setClosingOverlays((prev) => {
          if (!prev.has(key)) return prev;
          const next = new Set(prev);
          next.delete(key);
          return next;
        });
      }, durationMs),
    );
  }, []);

  const closeMenu = useCallback(() => {
    // Task 142: whichever way the menu closes — backdrop, item
    // select, ESC, right-click on the backdrop — the bubble it was
    // opened from springs back to full size with the same
    // shrink-and-rebound character, in reverse.
    restoreActiveMenuBubble();
    beginClose("menu", () => setMenu(null));
  }, [beginClose]);
  const closeViewer = useCallback(
    () =>
      beginClose("viewer", () => {
        setViewer(null);
        setViewerGallery(null);
      }),
    [beginClose],
  );
  // Task 140: on mobile the profile card slides back down over
  // SHEET_SLIDE_CLOSE_MS like settings, so keep it mounted until it
  // lands; desktop's shrink-back fits the usual CLOSE_FADE_MS.
  const closeMemberSheet = useCallback(
    () =>
      beginClose(
        "member",
        () => setMemberSheet(null),
        isBottomSheetViewport() ? SHEET_SLIDE_CLOSE_MS + 20 : CLOSE_FADE_MS,
      ),
    [beginClose],
  );
  // Task 129: on mobile these two slide back down over
  // SHEET_SLIDE_CLOSE_MS, so keep them mounted until it lands;
  // desktop's shrink-back fits the usual CLOSE_FADE_MS.
  const closeAddSheet = useCallback(
    () =>
      beginClose(
        "add",
        () => setAddOpen(false),
        isBottomSheetViewport() ? SHEET_SLIDE_CLOSE_MS + 20 : CLOSE_FADE_MS,
      ),
    [beginClose],
  );
  const closeSettingsSheet = useCallback(
    () =>
      beginClose(
        "settings",
        () => setSettingsOpen(false),
        isBottomSheetViewport() ? SHEET_SLIDE_CLOSE_MS + 20 : CLOSE_FADE_MS,
      ),
    [beginClose],
  );
  // Task 129 rework: on mobile the task board slides back down over
  // SHEET_SLIDE_CLOSE_MS, so keep it mounted until it lands;
  // desktop's shrink-back fits the usual CLOSE_FADE_MS.
  const closeTaskBoard = useCallback(
    () =>
      beginClose(
        "taskboard",
        () => setTaskBoardOpen(false),
        isBottomSheetViewport() ? SHEET_SLIDE_CLOSE_MS + 20 : CLOSE_FADE_MS,
      ),
    [beginClose],
  );
  const closeGmNotice = useCallback(
    () => beginClose("gmnotice", () => setGmNotice(null)),
    [beginClose],
  );
  const closePromptArchive = useCallback(
    () => beginClose("prompt", () => setPromptMessageId(null)),
    [beginClose],
  );

  const showMenu = useCallback(
    (m: NonNullable<MenuState>) => {
      bumpOverlay("menu");
      setMenu(m);
    },
    [bumpOverlay],
  );
  // Task 119: rect of the element each expand-animated sheet grows
  // out of, captured at its opening click (null = plain entrance).
  const [expandOrigins, setExpandOrigins] = useState<
    Record<string, ExpandOrigin | null>
  >({});
  const rememberExpandOrigin = useCallback(
    (key: string, origin?: ExpandOrigin | null) =>
      setExpandOrigins((prev) => ({ ...prev, [key]: origin ?? null })),
    [],
  );
  const showViewer = useCallback(
    (media: Media, origin?: ExpandOrigin | null, gallery?: Media[]) => {
      bumpOverlay("viewer");
      // Task 137: the tapped chat image/video's rect, so the
      // preview grows out of it (null = no thumbnail, plain entrance).
      rememberExpandOrigin("viewer", origin);
      // Gallery (2026-12-14): a multi-image strip passes its whole
      // batch so the viewer can switch inside it.
      // Task 189 (mixed attachments): with no explicit gallery,
      // derive one from the stream — the clicked item's batch
      // (same batchKey), or a consecutive same-sender run of
      // carousel-eligible media (image/video/audio) within 10s
      // steps, mirroring the image-strip grouping. Documents and
      // other files never join the carousel: they open their own
      // independent preview, and are skipped inside a batch.
      let derived: Media[] | null = null;
      if ((!gallery || gallery.length < 2) && media.kind !== "file") {
        const rows = visibleMessagesRef.current;
        const at = rows.findIndex(
          (m) =>
            m.media != null &&
            ((media.blobKey != null && m.media.blobKey === media.blobKey) ||
              (m.media.url === media.url && m.media.name === media.name)),
        );
        if (at >= 0) {
          const eligible = (m: Message) =>
            m.media != null &&
            m.media.kind !== "file" &&
            !!m.media.url &&
            !m.body;
          const clicked = rows[at]!;
          let run: Message[];
          if (clicked.batchKey != null) {
            run = rows.filter(
              (m) => m.batchKey === clicked.batchKey && eligible(m),
            );
          } else {
            let lo = at;
            let hi = at;
            const joins = (a: Message, b: Message) =>
              eligible(b) &&
              b.senderId === clicked.senderId &&
              b.assistantNo === clicked.assistantNo &&
              Math.abs(
                new Date(b.createdAt).getTime() -
                  new Date(a.createdAt).getTime(),
              ) <= 10_000;
            while (lo > 0 && joins(rows[lo]!, rows[lo - 1]!)) lo--;
            while (hi < rows.length - 1 && joins(rows[hi]!, rows[hi + 1]!)) hi++;
            run = rows.slice(lo, hi + 1).filter(eligible);
          }
          if (run.length > 1) {
            derived = run.map((m) => m.media!);
          }
        }
      }
      setViewerGallery(
        gallery && gallery.length > 1 ? gallery : derived,
      );
      setViewer(media);
    },
    [bumpOverlay, rememberExpandOrigin],
  );
  // 自动折叠长文本's expand tap: open the full-text popup. The
  // tapped bubble's rect rides along as the expand origin, so the
  // popup grows out of the bubble and shrinks back into it, with
  // the same curve as the task cards / profile cards (CEO,
  // 2026-12-15).
  const showFullText = useCallback(
    (m: Message, origin?: ExpandOrigin | null) => {
      bumpOverlay("fulltext");
      rememberExpandOrigin("fulltext", origin ?? null);
      setFullTextMessage(m);
    },
    [bumpOverlay, rememberExpandOrigin],
  );
  const closeFullText = useCallback(() => {
    beginClose("fulltext", () => setFullTextMessage(null));
  }, [beginClose]);
  // Card clicks open their popup synchronously (the task-174
  // preload wait was reverted, CEO 2026-12-14): the panel grows out
  // of the tapped element's captured position at once, and any
  // content still loading fills in inside the open popup through
  // its own query / image-cache logic, as before task 174.
  const showMemberSheet = useCallback(
    (m: Member, origin?: ExpandOrigin | null) => {
      bumpOverlay("member");
      rememberExpandOrigin("member", origin ?? null);
      setMemberSheet(m);
    },
    [bumpOverlay, rememberExpandOrigin],
  );
  // Task 129: opening task details records where the tapped card sat
  // (sidebar recent-task cards pass their rect; chat/board cards pass
  // none and keep their existing paths — clearing any stale origin).
  // The detail + dispatch text loads inside the open window through
  // TaskDetails' own query (「正在加载…」 until it lands).
  const openTaskDetails = useCallback(
    (taskId: number, origin?: ExpandOrigin | null) => {
      rememberExpandOrigin("task", origin ?? null);
      setDetailTaskId(taskId);
    },
    [rememberExpandOrigin],
  );
  const showGmNotice = useCallback(
    (text: string) => {
      bumpOverlay("gmnotice");
      setGmNotice(text);
    },
    [bumpOverlay],
  );
  const showPromptArchive = useCallback(
    (messageId: number) => {
      bumpOverlay("prompt");
      setPromptMessageId(messageId);
    },
    [bumpOverlay],
  );
  /* ------------------------- mobile sidebar drawer ------------------------ */
  // Below lg the sidebar lives in a right-side drawer. A left swipe from the
  // right edge drags it in behind the finger; releasing past the travel
  // threshold opens it, otherwise it springs back. A right swipe on the
  // drawer or its backdrop — or a tap on the backdrop — closes it. Desktop
  // keeps the pinned, collapsible sidebar and never sees the drawer.
  const drawerW = Math.min(
    320,
    Math.round((typeof window !== "undefined" ? window.innerWidth : 390) * 0.86),
  );
  // Full viewport width: the drawer's progressive blur spans the whole
  // screen (CEO, 2026-12-16), so its bands are laid out over this width,
  // not over the drawer's own 320px.
  const viewportW = typeof window !== "undefined" ? window.innerWidth : 390;
  const [drawerOpen, setDrawerOpen] = useState(false);
  // Stays true for one slide-out transition after the drawer closes, so
  // the backdrop/panel fade-and-slide-out is actually visible instead of
  // being cut off by the container's visibility switch.
  const [drawerClosing, setDrawerClosing] = useState(false);
  const drawerTimerRef = useRef<number | null>(null);
  const [drawerDrag, setDrawerDrag] = useState<number | null>(null);
  const drawerOffset = drawerDrag ?? (drawerOpen ? 0 : drawerW);
  // Open progress 0 (closed) → 1 (fully open): drives the fixed
  // full-screen progressive blur's radii and colour-overlay opacity,
  // so blur strength always matches the drawer's actual position —
  // under the finger while dragging (drawerDrag feeds this in the
  // same render) and frame-by-frame through the slide animation
  // (the blur layers transition with the drawer's own timing).
  const drawerProgress = Math.max(0, Math.min(1, 1 - drawerOffset / drawerW));
  const drawerSlideTiming = "0.3s cubic-bezier(0.32, 0.72, 0.24, 1)";
  // Background zoom-out (CEO, 2026-12-16): while the mobile drawer
  // opens, the whole background interface (chat column, header,
  // composer) scales down around the centre of the visible area,
  // driven by the same drawerProgress — 1 at closed, 0.93 at fully
  // open (picked inside the CEO's 0.92–0.95 range as the value that
  // reads clearly without crowding the shrunken UI). Dragging feeds
  // it in the same render as the finger; on release it transitions
  // with the drawer's own timing. At progress 0 no transform is set
  // at all, so the closed state keeps no containing-block side
  // effects for fixed descendants. The drawer content and the fixed
  // full-screen blur layer live OUTSIDE the scaled container and
  // never scale; desktop never opens the drawer, so it is untouched.
  const DRAWER_BG_MIN_SCALE = 0.93;
  const drawerBgScale = 1 - (1 - DRAWER_BG_MIN_SCALE) * drawerProgress;
  const drawerGestureThreshold = 10;
  const backdropPressRef = useRef<{ x: number; y: number; moved: boolean } | null>(null);

  const trackBackdropPress = (e: RPointerEvent<HTMLButtonElement>) => {
    const press = backdropPressRef.current;
    if (!e.isPrimary || !press) return;
    if (Math.max(Math.abs(e.clientX - press.x), Math.abs(e.clientY - press.y)) >= drawerGestureThreshold) {
      press.moved = true;
    }
  };

  const openDrawer = useCallback(() => {
    if (drawerTimerRef.current != null) {
      window.clearTimeout(drawerTimerRef.current);
      drawerTimerRef.current = null;
    }
    setDrawerClosing(false);
    setDrawerOpen(true);
  }, []);

  const closeDrawer = useCallback(() => {
    setDrawerOpen(false);
    setDrawerClosing(true);
    if (drawerTimerRef.current != null) window.clearTimeout(drawerTimerRef.current);
    drawerTimerRef.current = window.setTimeout(() => {
      drawerTimerRef.current = null;
      setDrawerClosing(false);
    }, 300);
  }, []);
  const gestureRef = useRef<{
    startX: number;
    startY: number;
    closing: boolean;
    active: boolean;
  } | null>(null);
  const dragRef = useRef<number | null>(null);

  const setDrag = (v: number | null) => {
    dragRef.current = v;
    setDrawerDrag(v);
  };

  const onSwipeCancel = () => {
    gestureRef.current = null;
    setDrag(null);
  };

  const onSwipeStart = (e: RTouchEvent) => {
    if (e.touches.length !== 1) {
      onSwipeCancel();
      return;
    }
    if (window.innerWidth >= 1024) return;
    const t = e.touches[0];
    if (!t || (!drawerOpen && t.clientX < window.innerWidth - 32)) return;
    gestureRef.current = {
      startX: t.clientX,
      startY: t.clientY,
      closing: drawerOpen,
      active: false,
    };
  };
  const onSwipeMove = (e: RTouchEvent) => {
    const g = gestureRef.current;
    const t = e.touches[0];
    if (!g || !t) return;
    const dx = t.clientX - g.startX;
    const dy = t.clientY - g.startY;
    if (!g.active) {
      const horizontal = Math.abs(dx);
      const vertical = Math.abs(dy);
      if (Math.max(horizontal, vertical) < drawerGestureThreshold) return;
      // Decide once, so a vertical pan can't turn into a drawer drag.
      if (horizontal <= vertical * 1.2 || (g.closing ? dx < 0 : dx > 0)) {
        gestureRef.current = null;
        return;
      }
      g.active = true;
    }
    const next = g.closing ? dx : drawerW + dx;
    setDrag(Math.max(0, Math.min(drawerW, next)));
  };
  const onSwipeEnd = () => {
    const g = gestureRef.current;
    gestureRef.current = null;
    const drag = dragRef.current;
    setDrag(null);
    if (!g || !g.active || drag == null) return;
    // Release threshold: 70px of travel decides open vs. spring-back.
    const shouldOpen = g.closing ? drag <= 70 : drag <= drawerW - 70;
    if (shouldOpen) openDrawer();
    else closeDrawer();
  };


  if (state.data) lastKnownState = state.data;
  const data = state.data ?? lastKnownState ?? readStateCache()?.state;
  const ceo = data?.members.find((m) => m.role === "ceo");
  const { rows: allMessages, keys: rowKeys, setLocal, setSendFloor } =
    useMessages(data, olderMessages, ceo?.id);
  // Task 141: ids deleted from a bubble's menu this session. The row
  // leaves the stream at once (optimistic) and stays out even while
  // older history pages / retained rows still hold a copy; quote
  // chips pointing at a deleted message drop with it. A failed
  // delete removes the id again and the bubble comes back.
  const [deletedMessageIds, setDeletedMessageIds] = useState<ReadonlySet<number>>(
    () => new Set(),
  );
  const visibleMessages = useMemo(() => {
    if (deletedMessageIds.size === 0) return allMessages;
    return allMessages
      .filter((message) => !deletedMessageIds.has(message.id))
      .map((message) =>
        message.replyTo && deletedMessageIds.has(message.replyTo.id)
          ? { ...message, replyTo: null }
          : message,
      );
  }, [allMessages, deletedMessageIds]);
  visibleMessagesRef.current = visibleMessages;
  // Preserve the gallery order from open time, but allow renewed signatures
  // and newly available size metadata to reach live downloads and retries.
  const liveViewer = useMemo(() => {
    if (!viewer) return null;
    const byKey = new Map<string, Media>();
    for (const { media } of visibleMessages) {
      if (media?.blobKey && media.url) byKey.set(media.blobKey, media);
    }
    const refresh = (media: Media) => media.blobKey ? byKey.get(media.blobKey) ?? media : media;
    return { media: refresh(viewer), gallery: viewerGallery?.map(refresh) };
  }, [viewer, viewerGallery, visibleMessages]);
  useLayoutEffect(() => {
    let oldest = Infinity;
    for (const message of allMessages) if (message.id > 0) oldest = Math.min(oldest, message.id);
    if (Number.isFinite(oldest)) {
      // Normally the anchor only moves down as older pages load. It
      // rises when the retained-row cap drops the oldest rows; then
      // re-anchor at the new oldest and re-arm hasMore so scrolling
      // up re-fetches the dropped stretch instead of leaving a gap.
      if (oldestLoadedIdRef.current != null && oldest > oldestLoadedIdRef.current) {
        hasMoreOlderRef.current = true;
      }
      oldestLoadedIdRef.current = oldest;
    }
    if (hasMoreOlderRef.current === null && data) hasMoreOlderRef.current = data.hasMoreMessages;
  }, [allMessages, data?.hasMoreMessages]);
  /* ---------------------------- @ mention picker ---------------------------- */

  const atCandidates: AtCandidate[] = (() => {
    if (!atPopup) return [];
    const q = atPopup.query.trim().toLowerCase();
    const list: AtCandidate[] = [];
    if (q === "" || "所有人".includes(q)) list.push({ id: null, name: "所有人", member: null });
    for (const m of data?.members ?? []) {
      if (q === "" || m.name.toLowerCase().includes(q)) {
        list.push({ id: m.id, name: m.name, member: m });
      }
    }
    return list;
  })();
  const atOpen = atPopup != null && atCandidates.length > 0;

  // Recomputes the @ picker's top/bottom gradient masks from the list's
  // live scroll position: a mask shows only while more rows are hidden
  // on that side, and disappears at the very top / bottom edge.
  const updateAtFades = useCallback(() => {
    const el = atListRef.current;
    if (!el) return;
    setAtFadeTop(el.scrollTop > 4);
    setAtFadeBottom(el.scrollHeight - el.scrollTop - el.clientHeight > 4);
  }, []);

  // Refresh the masks whenever the picker (re)opens or the filtered
  // candidate set changes size — the list remounts at scrollTop 0, but
  // whether a bottom mask is needed depends on the new content height.
  useEffect(() => {
    if (!atOpen) return;
    const raf = requestAnimationFrame(updateAtFades);
    return () => cancelAnimationFrame(raf);
  }, [atOpen, atCandidates.length, updateAtFades]);

  // Keyboard ↑↓ moves the highlight; scroll the highlighted row into
  // view inside the list (without scrolling the page) and refresh the
  // masks for the new position.
  useEffect(() => {
    if (!atOpen) return;
    const list = atListRef.current;
    const row = list?.querySelector<HTMLElement>(`[data-at-index="${atIndex}"]`);
    if (list && row) {
      const listRect = list.getBoundingClientRect();
      const rowRect = row.getBoundingClientRect();
      if (rowRect.top < listRect.top) {
        list.scrollTop -= listRect.top - rowRect.top;
      } else if (rowRect.bottom > listRect.bottom) {
        list.scrollTop += rowRect.bottom - listRect.bottom;
      }
    }
    updateAtFades();
  }, [atIndex, atOpen, updateAtFades]);

  const autosizeComposer = useCallback(() => {
    const el = textareaRef.current;
    if (!el) return;
    // Task 173: never measure by collapsing the real composer to
    // height:auto. With a multi-line draft that shrinks it to one
    // line for the measurement instant; the chat viewport above it
    // grows by the freed lines, the browser clamps scrollTop to
    // that taller viewport's bottom, and restoring the height
    // leaves the stream sitting the extra lines above the bottom,
    // gliding back down — once per keystroke, which read on the
    // phone as the whole interface bouncing up and down while
    // typing. Measure on an off-screen mirror with the same wrap
    // geometry instead, and only write the height when it actually
    // changes, so typing within the same lines touches no layout
    // outside the textarea itself.
    let mirror = composerMirrorRef.current;
    if (!mirror) {
      mirror = document.createElement("textarea");
      mirror.setAttribute("aria-hidden", "true");
      mirror.tabIndex = -1;
      mirror.rows = 1;
      Object.assign(mirror.style, {
        position: "fixed",
        left: "-9999px",
        top: "0",
        visibility: "hidden",
        pointerEvents: "none",
        resize: "none",
        overflow: "hidden",
      });
      document.body.appendChild(mirror);
      composerMirrorRef.current = mirror;
    }
    const cs = getComputedStyle(el);
    const borderX = parseFloat(cs.borderLeftWidth) + parseFloat(cs.borderRightWidth);
    const borderY = parseFloat(cs.borderTopWidth) + parseFloat(cs.borderBottomWidth);
    // clientWidth already excludes any internal scrollbar, so the
    // mirror wraps at exactly the real composer's content width.
    mirror.style.width = `${el.clientWidth + borderX}px`;
    mirror.style.boxSizing = cs.boxSizing;
    mirror.style.fontFamily = cs.fontFamily;
    mirror.style.fontSize = cs.fontSize;
    mirror.style.fontWeight = cs.fontWeight;
    mirror.style.fontStyle = cs.fontStyle;
    mirror.style.lineHeight = cs.lineHeight;
    mirror.style.letterSpacing = cs.letterSpacing;
    mirror.style.wordSpacing = cs.wordSpacing;
    mirror.style.textIndent = cs.textIndent;
    mirror.style.whiteSpace = cs.whiteSpace;
    mirror.style.overflowWrap = cs.overflowWrap;
    mirror.style.wordBreak = cs.wordBreak;
    mirror.style.direction = cs.direction;
    mirror.style.padding = cs.padding;
    mirror.style.borderWidth = cs.borderWidth;
    mirror.style.borderStyle = cs.borderStyle;
    mirror.value = el.value;
    const next = Math.min(
      Math.max(mirror.scrollHeight + borderY, parseFloat(cs.minHeight) || 0),
      300,
    );
    if (Math.abs(next - el.offsetHeight) >= 1) {
      el.style.height = `${next}px`;
    }
  }, []);

  const syncAtPopup = (text: string, cursor: number | null) => {
    if (cursor == null) {
      setAtPopup(null);
      return;
    }
    const found = detectMention(text, cursor);
    setAtPopup((previous) => previous?.start === found?.start && previous?.query === found?.query ? previous : found);
    if (found) setAtIndex(0);
  };

  const selectAtCandidate = (c: AtCandidate) => {
    if (!atPopup) return;
    const draft = draftStore.get();
    const cursor = textareaRef.current?.selectionStart ?? draft.length;
    const token = `@${c.name} `;
    const next = draft.slice(0, atPopup.start) + token + draft.slice(cursor);
    const pos = atPopup.start + token.length;
    setDraft(next);
    setAtPicks((prev) => [...prev, { id: c.id, token }]);
    setAtPopup(null);
    setAtIndex(0);
    textareaRef.current?.focus({ preventScroll: true });
    requestAnimationFrame(() => {
      const ta = textareaRef.current;
      if (!ta) return;
      ta.focus({ preventScroll: true });
      ta.setSelectionRange(pos, pos);
      autosizeComposer();
    });
  };

  /* ------------------------------- send flow ------------------------------- */

  // Settles a send whose rows are confirmed on the server: the
  // composer was already cleared optimistically at submit (task 162),
  // so this only settles leftovers (a draft retyped to the same text,
  // preview URLs of the sent files) and maps the optimistic rows onto
  // their confirmed ids. Used by onSuccess directly and by the
  // outcome-unknown reconciliation in onError below.
  const settleConfirmedSend = (messageIds: number[], vars: SendVars, tempIds: number[]) => {
    setDraft((d) => (d.trim() === vars.body ? "" : d));
    setQuote(null);
    setQuoteTask(null);
    setAtPicks([]);
    setAtPopup(null);
    if (vars.files?.length) {
      const sent = new Set(vars.files);
      setPendings((prev) => prev.filter((p) => !sent.has(p)));
      for (const file of sent) URL.revokeObjectURL(file.previewUrl);
    }
    // Re-measure rather than height:auto — a draft retyped while
    // the send was in flight must not collapse (task 173).
    requestAnimationFrame(() => autosizeComposer());
    if (tempIds.length) {
      const ids = new Map(tempIds.map((tempId, i) => [tempId, messageIds[i]]));
      const tempSet = new Set(tempIds);
      setLocal((rows) =>
        rows.flatMap((entry) => {
          if (!tempSet.has(entry.row.id)) return [entry];
          const confirmedId = ids.get(entry.row.id);
          // A temp row the confirmed ids do not cover is dropped,
          // never left local: an unconfirmed batch row would hold
          // its batch's server rows out of the stream forever (the
          // mergeMessages batch hold), wedging the strip on its
          // local previews. Both callers only settle sends whose
          // rows are all accounted for, so this is a safety net.
          return confirmedId == null ? [] : [{ ...entry, confirmedId }];
        }),
      );
    }
  };

  const send = useMutation({
    mutationFn: async (vars: SendVars) => {
      type AttachmentArg = {
        dataBase64: string;
        mimeType: string;
        filename: string;
        thumbnail?: { dataBase64: string; mimeType: string; filename: string };
      };
      // Task 162: each image attachment also carries its compressed
      // WebP bubble thumbnail (640px longest side, high compression);
      // the original is untouched and loads only in the preview.
      // Generation failure or an already-tiny image simply sends no
      // thumbnail — its bubble renders the (already small) original.
      // No backfill ever runs on open (CEO 2026-12-13, performance).
      // Since 2026-12-14 the thumbnail is made at PICK time (pickFiles)
      // so its bytes are part of the charged wire total; the send-time
      // generation below remains only as the fallback for a pending
      // that somehow carries none.
      const pendings = vars.files ?? [];
      const attachments: AttachmentArg[] = await Promise.all(
        pendings.map(async (p): Promise<AttachmentArg> => {
          const [encoded, thumb] = await Promise.all([
            fileToBase64(p.file),
            p.kind === "image"
              ? p.thumb !== undefined
                ? Promise.resolve(p.thumb)
                : makeChatThumbnail(p.file, p.file.name).catch(() => null)
              : Promise.resolve(null),
          ]);
          const attachment: AttachmentArg = {
            dataBase64: encoded.dataBase64,
            mimeType: encoded.mimeType || p.file.type || "application/octet-stream",
            filename: p.file.name,
          };
          if (thumb) {
            const encodedThumb = await fileToBase64(thumb);
            attachment.thumbnail = {
              dataBase64: encodedThumb.dataBase64,
              mimeType: encodedThumb.mimeType || thumb.type || "image/webp",
              filename: thumb.name,
            };
          }
          return attachment;
        }),
      );
      // Batched send (2026-12-14): when the encoded attachments
      // exceed one request's budget, split them IN ORDER into
      // chunks under the budget and send them as sequential
      // sendMessage calls sharing one batch key. Non-final chunks
      // carry attachments only (the server stores them without
      // dispatching); the final chunk carries the remaining
      // attachments plus the body / quote / mentions, and its
      // response covers the whole batch. A failure mid-batch is
      // rethrown with `partial` attached — the files already stored
      // and how many leading files they cover — so onError restores
      // only what never landed and a retry never duplicates the
      // part already in the group.
      const chargeOf = (a: AttachmentArg) =>
        a.dataBase64.length + (a.thumbnail?.dataBase64.length ?? 0);
      const chunks: AttachmentArg[][] = [];
      {
        let current: AttachmentArg[] = [];
        let charge = 0;
        for (const a of attachments) {
          const c = chargeOf(a);
          if (current.length > 0 && charge + c > REQUEST_ATTACH_B64_BUDGET) {
            chunks.push(current);
            current = [];
            charge = 0;
          }
          current.push(a);
          charge += c;
        }
        if (current.length > 0 || chunks.length === 0) chunks.push(current);
      }
      if (chunks.length <= 1) {
        return await api.sendMessage({
          body: vars.body,
          ...(vars.replyToId ? { replyToId: vars.replyToId } : {}),
          ...(vars.replyToTaskId ? { replyToTaskId: vars.replyToTaskId } : {}),
          ...(attachments.length > 0 ? { attachments } : {}),
          ...(vars.mentions ? { mentions: vars.mentions } : {}),
          // A multi-file send that fits in ONE request still
          // travels under its batch key (final immediately): the
          // rows group by key in the stream and the in-flight batch
          // hold reconciles them exactly like a split batch.
          ...(vars.batchKey ? { batch: { key: vars.batchKey, final: true } } : {}),
        });
      }
      const batchKey =
        vars.batchKey ??
        `b-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
      const sentIds: number[] = [];
      let sentFiles = 0;
      try {
        for (let i = 0; i < chunks.length; i++) {
          const chunk = chunks[i]!;
          const isFirst = i === 0;
          const isLast = i === chunks.length - 1;
          // The quote rides the batch's FIRST row (first chunk);
          // the final chunk repeats the quote ids only so the
          // server can resolve the rework flip / context from them —
          // it stores no second quote (batch rows already exist, so
          // its rowReplyToId is null server-side).
          const result = await api.sendMessage({
            body: isLast ? vars.body : "",
            ...((isFirst || isLast) && vars.replyToId
              ? { replyToId: vars.replyToId }
              : {}),
            ...((isFirst || isLast) && vars.replyToTaskId
              ? { replyToTaskId: vars.replyToTaskId }
              : {}),
            ...(chunk.length > 0 ? { attachments: chunk } : {}),
            ...(isLast && vars.mentions ? { mentions: vars.mentions } : {}),
            batch: { key: batchKey, final: isLast },
          });
          if (isLast) return result;
          sentIds.push(...result.messageIds);
          sentFiles += chunk.length;
        }
        // Unreachable (the loop returns on the last chunk); kept so
        // the function has a total return path.
        return { ok: true as const, messageIds: sentIds };
      } catch (e) {
        (e as { partial?: { sentIds: number[]; sentFiles: number } }).partial = {
          sentIds,
          sentFiles,
        };
        throw e;
      }
    },
    onMutate: (vars) => {
      const prev = queryClient.getQueryData<State>(["state"]);
      if (prev && ceo) {
        const files = vars.files ?? [];
        // Rework sends and quotes of a task card name the task in the
        // optimistic quote chip (「#编号 标题」), matching what the
        // server composes for the confirmed row — a card's own body
        // is empty, so the plain body/media fallback would show
        // nothing meaningful.
        const rework = vars.reworkTask ?? null;
        const reworkCard = rework
          ? prev.messages.find((m) => m.kind === "assignment" && m.taskId === rework.id)
          : undefined;
        const snapshotTask =
          vars.quoteSnapshot?.taskId != null
            ? prev.tasks.find((t) => t.id === vars.quoteSnapshot!.taskId) ?? null
            : null;
        const replyTo: Message["replyTo"] = rework
          ? {
              id: reworkCard?.id ?? -rework.id,
              senderName:
                (reworkCard &&
                  prev.members.find((m) => m.id === reworkCard.senderId)?.name) ||
                "任务",
              snippet: `#${rework.id} ${rework.title}`,
            }
          : vars.quoteSnapshot?.replyTo ??
            (vars.quoteSnapshot
              ? {
                  id: vars.quoteSnapshot.id,
                  senderName:
                    prev.members.find((m) => m.id === vars.quoteSnapshot!.senderId)?.name ?? "成员",
                  snippet: snapshotTask
                    ? `#${snapshotTask.id} ${snapshotTask.title}`
                    : vars.quoteSnapshot.body.slice(0, 60) || vars.quoteSnapshot.media?.name || "",
                }
              : null);
        // The optimistic rows mirror the server's storage shape exactly
        // — one media row per attachment first, then the text as its
        // own row (task 90: attachments render above the text) — so
        // the confirmed data swaps in without the layout reshaping.
        // The quote rides the batch's first row, whichever kind it is.
        const tempIds: number[] = [];
        const optimistic: Message[] = [];
        const pushTemp = (row: Omit<Message, "id" | "createdAt">) => {
          tempSeqRef.current -= 1;
          tempIds.push(tempSeqRef.current);
          optimistic.push({
            ...row,
            id: tempSeqRef.current,
            createdAt: new Date().toISOString(),
          });
        };
        files.forEach((p, i) => {
          pushTemp({
            senderId: ceo.id,
            assistantNo: null,
            kind: "chat",
            body: "",
            mentions: { all: false, ids: [] },
            taskId: null,
            batchKey: vars.batchKey ?? null,
            media: { kind: p.kind, name: p.file.name, mime: p.file.type, url: URL.createObjectURL(p.file) },
            replyTo: i === 0 ? replyTo : null,
          });
        });
        if (vars.body) {
          pushTemp({
            senderId: ceo.id,
            assistantNo: null,
            kind: "chat",
            body: vars.body,
            mentions: vars.mentions ?? { all: false, ids: [] },
            taskId: null,
            batchKey: vars.batchKey ?? null,
            media: null,
            replyTo: files.length === 0 ? replyTo : null,
          });
        }
        const floor = prev.messages.reduce((max, row) => Math.max(max, row.id), 0);
        setSendFloor(floor);
        setLocal((rows) => [...rows, ...optimistic.map((row) => ({ row }))]);
        return { tempIds, floor };
      }
      return { tempIds: [] as number[], floor: 0 };
    },
    onSuccess: (result, vars, context) => {
      settleConfirmedSend(result.messageIds, vars, context?.tempIds ?? []);
    },
    onError: (e, vars, context) => {
      const raw = e instanceof Error ? e.message : "";
      // Outcome-unknown detection must not hinge on the friendly
      // message wording: with readable failures the message is the
      // "could not confirm" sentence, but the error's structured
      // code says the same thing in every build, and a
      // response-validation failure (handler ran, response rejected)
      // only shows up inside the detail text.
      const errInfo = e as { code?: unknown; detail?: unknown } | null;
      const outcomeUnknown =
        errInfo?.code === "action_outcome_unknown" ||
        /could not confirm|response validation failed/i.test(
          `${raw} ${typeof errInfo?.detail === "string" ? errInfo.detail : ""}`,
        );
      // Batched send (2026-12-14): a mid-batch failure carries how
      // many leading files already landed (mutationFn's `partial`).
      // Those are never restored — a retry must not duplicate them —
      // only the unsent tail goes back to the composer, together
      // with the body (it rides the final chunk, so it was not sent
      // either when a chunk failed).
      const partial = (
        e as { partial?: { sentIds: number[]; sentFiles: number } } | null
      )?.partial;
      const restoreVars: SendVars =
        partial && partial.sentFiles > 0
          ? { ...vars, files: (vars.files ?? []).slice(partial.sentFiles) }
          : vars;
      // Restore the optimistically cleared composer for retry: draft,
      // staged attachments (preview URLs were never revoked), quote
      // and @ picks — unless the CEO already staged something new
      // while the send was in flight, which is never overwritten.
      const restoreForRetry = (message: string, source: SendVars = restoreVars) => {
        setDraft((d) => (d.trim() ? d : source.body));
        if (source.files?.length) {
          const restored = source.files;
          setPendings((prev) => [...restored, ...prev].slice(0, MAX_ATTACH_COUNT));
        }
        if (vars.quoteSnapshot) {
          setQuote((q) => q ?? vars.quoteSnapshot ?? null);
        }
        if (vars.reworkTask) {
          setQuoteTask((t) => t ?? vars.reworkTask ?? null);
        }
        if (vars.atPicks?.length) {
          const picks = vars.atPicks;
          setAtPicks((prev) => (prev.length > 0 ? prev : picks));
        }
        setLocal((rows) => rows.filter(({ row }) => !context?.tempIds.includes(row.id)));
        // The restored draft gets its multi-line height back.
        requestAnimationFrame(() => autosizeComposer());
        showSendHint(message);
      };
      // "Could not confirm the result" (the host's outcome-unknown)
      // is NOT an attachment-size failure: sendMessage stores its
      // rows BEFORE the slow assistant spawn it then awaits, so when
      // the host gives up confirming, the message has usually landed
      // already. The old mapping cried 「附件太大了」 at a plain text
      // send whose bubble was already in the stream, and restoring
      // the draft invited a duplicate send. Reconcile against the
      // server snapshot instead: if the rows this send created are
      // there, settle exactly like a success (composer stays
      // cleared, no banner, exactly one copy); only a send that
      // truly never landed restores the composer, under honest
      // "unconfirmed" wording.
      if (outcomeUnknown && context?.tempIds.length && ceo) {
        const floor = context.floor;
        const ceoId = ceo.id;
        const expected: { body?: string; mediaName?: string }[] = [
          ...(vars.files ?? []).map((p) => ({ mediaName: p.file.name })),
          ...(vars.body ? [{ body: vars.body }] : []),
        ];
        const findDeliveredIds = (): number[] | null => {
          const snapshot = queryClient.getQueryData<State>(["state"]);
          if (!snapshot) return null;
          // Batched sends reconcile by batch key, not by name: the
          // batch's stored rows in creation order ARE the optimistic
          // order (attachments in send order, text last), so a full
          // set in the snapshot settles the whole send at once.
          if (vars.batchKey) {
            const rows = snapshot.messages
              .filter((m) => m.batchKey === vars.batchKey)
              .sort((a, b) => a.id - b.id);
            const expectedCount = (vars.files?.length ?? 0) + (vars.body ? 1 : 0);
            if (rows.length === expectedCount) return rows.map((m) => m.id);
          }
          const candidates = snapshot.messages
            .filter((m) => m.senderId === ceoId && m.id > floor)
            .sort((a, b) => a.id - b.id);
          const used = new Set<number>();
          const ids: number[] = [];
          for (const want of expected) {
            const hit = candidates.find(
              (m) =>
                !used.has(m.id) &&
                (want.body != null
                  ? m.body === want.body && !m.media
                  : (m.media?.name ?? "") === want.mediaName),
            );
            if (!hit) return null;
            used.add(hit.id);
            ids.push(hit.id);
          }
          return ids;
        };
        void (async () => {
          for (let attempt = 0; attempt < 6; attempt++) {
            if (attempt > 0) {
              await queryClient.invalidateQueries({ queryKey: ["state"] });
              await new Promise((r) => setTimeout(r, 600));
            }
            const ids = findDeliveredIds();
            if (ids) {
              settleConfirmedSend(ids, vars, context.tempIds);
              return;
            }
          }
          // A mid-batch chunk whose confirmation was lost: the
          // chunks before it DID land — their rows carry the batch
          // key in the snapshot. Settle like a partial batch failure:
          // the landed prefix stays in the stream (its temp rows
          // leave with the rest and the server rows take their place
          // under the same batch key), and only the unsent tail goes
          // back to the composer, so a retry never duplicates it.
          if (vars.batchKey && (vars.files?.length ?? 0) > 0) {
            const snapshot = queryClient.getQueryData<State>(["state"]);
            const landedMedia = (snapshot?.messages ?? []).filter(
              (m) => m.batchKey === vars.batchKey && m.media,
            ).length;
            const sentFiles = Math.min(landedMedia, vars.files?.length ?? 0);
            if (sentFiles > 0) {
              restoreForRetry(
                `发送结果未能确认：其中 ${sentFiles} 个附件已经发出去了，不用重发；未发出的已放回输入框，确认后可重试。`,
                { ...vars, files: (vars.files ?? []).slice(sentFiles) },
              );
              return;
            }
          }
          restoreForRetry(
            "发送结果未能确认：这条消息可能已经发出去了。先看一眼上面有没有这条，有就不用重发；没有再重试。输入框里的内容已保留。",
          );
        })();
        return;
      }
      // Genuine failures. The attachment copy is earned only by an
      // actual attachment rejection — the server's own size error,
      // or the host's request-size error on a send that carried
      // files. A text-only send never reports an attachment problem.
      // A partially landed batch says so plainly: the part already
      // in the group is named, and only the unsent tail was restored
      // to the composer (restoreVars above), so a retry sends just
      // the remainder.
      const partialNote =
        partial && partial.sentFiles > 0
          ? `（其中 ${partial.sentFiles} 个附件已发送成功，不用重发；未发出的已放回输入框。）`
          : "";
      restoreForRetry(
        (raw.includes("附件太大了")
          ? raw
          : /exceeds 12 MiB/i.test(raw) && vars.files?.length
            ? "附件太大了：单个附件超过了单次上传上限。请压缩后再发；输入框里的文字还在，可以先单独发送。"
            : outcomeUnknown
              ? "发送结果未能确认：这条消息可能已经发出去了。先看一眼上面有没有这条，有就不用重发；没有再重试。输入框里的内容已保留。"
              : raw || "发送失败，请重试（文字和附件都还在输入框里）") + partialNote,
      );
    },
    onSettled: () => {
      queryClient.invalidateQueries({ queryKey: ["state"] });
    },
  });

  const submit = (e?: FormEvent) => {
    e?.preventDefault();
    const body = draftStore.get().trim();
    if ((!body && pendings.length === 0) || send.isPending) return;
    const attachTotal = pendings.reduce((n, p) => n + p.wireBytes, 0);
    const biggest = [...pendings].sort((a, b) => b.wireBytes - a.wireBytes)[0];
    if (biggest && biggest.wireBytes > MAX_ATTACH_FILE_BYTES) {
      showSendHint(
        attachTooBigMsg(
          biggest.file.name,
          biggest.wireBytes,
          biggest.file.type === "image/png"
            ? "png"
            : biggest.file.type === "image/webp"
              ? "compressed"
              : "plain",
        ),
      );
      return;
    }
    if (attachTotal > MAX_ATTACH_TOTAL_BYTES) {
      showSendHint(
        `附件合计 ${fmtMB(attachTotal)}，超过上限 ${fmtMB(MAX_ATTACH_TOTAL_BYTES)}。请删减后再发；文字可以先单独发送。`,
      );
      return;
    }
    jumpToLatest();
    playSendSound();
    // Mentions go out as data, not just "@名称" text: picker selections
    // whose token survived editing, merged with a plain body scan (which
    // also catches mentions typed fully by hand and @所有人).
    const mentionIds = new Set<number>();
    let mentionAll = body.includes("@所有人");
    for (const p of atPicks) {
      if (!body.includes(p.token.trim())) continue;
      if (p.id == null) mentionAll = true;
      else mentionIds.add(p.id);
    }
    if (data) {
      for (const m of data.members) {
        // Exact roster name only (task 127 rework) — prose lookalikes
        // like @哔哩哔哩 are discussion, not a mention of him.
        if (body.includes(`@${m.name}`)) mentionIds.add(m.id);
      }
    }
    const mentions = { all: mentionAll, ids: [...mentionIds] };
    // Batched send (2026-12-14, reworked the same day): EVERY
    // multi-file send pre-mints its batch key here, so the
    // optimistic rows carry it from the first paint. mutationFn
    // plans the request chunks from the encoded payloads — one
    // request when everything fits (the key still rides along,
    // final at once), several when it does not — and reuses this
    // key for every chunk call; the mergeMessages batch hold keys
    // off it to keep the local previews up, whole and in order,
    // until the batch settles.
    const batchKey =
      pendings.length >= 2
        ? `b-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`
        : null;
    const vars: SendVars = {
      body,
      ...(quote ? { replyToId: quote.id, quoteSnapshot: quote } : {}),
      ...(quoteTask ? { replyToTaskId: quoteTask.id, reworkTask: quoteTask } : {}),
      ...(pendings.length > 0 ? { files: pendings } : {}),
      ...(batchKey ? { batchKey } : {}),
      ...(atPicks.length > 0 ? { atPicks } : {}),
      ...(mentions.all || mentions.ids.length > 0 ? { mentions } : {}),
    };
    // Clear the composer optimistically — draft AND staged
    // attachments/quote/@ picks together: sendMessage returns only
    // after context packing + assistant spawn (~2s), and the
    // optimistic rows are already in the chat, so anything left
    // staged above the input reads as a leftover duplicate (task
    // 162: attachments lingered until the server confirmed).
    // onError restores everything for retry; preview URLs are only
    // revoked on success, so restored attachments still preview.
    setDraft("");
    setPendings([]);
    setQuote(null);
    setQuoteTask(null);
    setAtPicks([]);
    if (textareaRef.current) textareaRef.current.style.height = "auto";
    // The mention picker shields the timeline while open. Dismiss it
    // now, including when Ctrl+Enter sends from inside a mention token.
    setAtPopup(null);
    send.mutate(vars);
  };

  // Picking is async since 2026-12-14: images are prepared first
  // (short side capped at 2048px, WebP q0.80 — JPEG q0.80 at the
  // same dimensions where WebP cannot encode, e.g. iOS Safari —
  // HDR gain map dropped; PNG/GIF untouched — see sendImage.ts)
  // and their bubble
  // thumbnail is generated in the same pass, so the size charged
  // below is the real wire size
  // of what will be sent. The old synchronous check charged raw
  // original bytes and refused a second ordinary iPhone photo whose
  // original alone was ~4–5MB.
  const pickFiles = (files: File[]) => {
    void (async () => {
      const accepted: PendingFile[] = [];
      let total = pendings.reduce((n, p) => n + p.wireBytes, 0);
      let rejection = "";
      for (const raw of files) {
        const kind = mediaKindOf(raw);
        let file = raw;
        let thumb: File | null = null;
        if (kind === "image") {
          file = await prepareImageForSend(raw);
          thumb = await makeChatThumbnail(file, file.name).catch(() => null);
        }
        const wireBytes = file.size + (thumb?.size ?? 0);
        // Per-FILE cap only (2026-12-14): a single file must fit
        // inside one upload request, so it alone is capped. The
        // batch TOTAL no longer refuses ordinary picks — sending
        // splits into sequential requests automatically — the
        // generous total/count guards below only stop absurd
        // staging (dozens of files / ~100MB).
        if (wireBytes > MAX_ATTACH_FILE_BYTES) {
          // Charged on the prepared bytes and reported as such:
          // the name shown is the file the CEO picked, the size is
          // its post-compression wire size whenever preparation
          // re-encoded it; the original's own size appears only
          // when preparation returned it untouched (PNG rule, GIF,
          // or an encode that could not shrink it).
          rejection = attachTooBigMsg(
            raw.name,
            wireBytes,
            raw.type === "image/png"
              ? "png"
              : file !== raw
                ? "compressed"
                : "plain",
          );
          continue;
        }
        if (total + wireBytes > MAX_ATTACH_TOTAL_BYTES) {
          rejection =
            `附件合计将超过上限 ${fmtMB(MAX_ATTACH_TOTAL_BYTES)}：已选 ${fmtMB(total)}，这张 ${fmtMB(wireBytes)}，合计 ${fmtMB(total + wireBytes)}。「${file.name}」未添加。请删减后再发。`;
          continue;
        }
        total += wireBytes;
        accepted.push({
          file,
          thumb,
          wireBytes,
          previewUrl: URL.createObjectURL(file),
          kind,
        });
      }
      if (accepted.length > 0) {
        setPendings((prev) => {
          const next = [...prev, ...accepted].slice(0, MAX_ATTACH_COUNT);
          // Files cut by the count cap lose their preview URLs.
          const kept = new Set(next);
          for (const p of accepted) {
            if (!kept.has(p)) URL.revokeObjectURL(p.previewUrl);
          }
          return next;
        });
      }
      if (rejection) showSendHint(rejection);
      textareaRef.current?.focus({ preventScroll: true });
    })();
  };

  const removePending = (index: number) => {
    setPendings((prev) => {
      const target = prev[index];
      if (target) URL.revokeObjectURL(target.previewUrl);
      return prev.filter((_, i) => i !== index);
    });
  };

  /* ------------------------- file drag-and-drop -------------------------- */
  // Only real file drags arm the overlay: text selections, dragged
  // links and in-page drags carry no "Files" type and pass through
  // untouched. dropEffect "copy" is what makes the OS cursor show
  // the attach affordance instead of the no-drop slash.
  const dragHasFiles = (e: RDragEvent) =>
    Array.from(e.dataTransfer?.types ?? []).includes("Files");
  const onFileDragEnter = (e: RDragEvent) => {
    if (!dragHasFiles(e)) return;
    e.preventDefault();
    fileDragDepthRef.current += 1;
    setFileDragActive(true);
  };
  const onFileDragOver = (e: RDragEvent) => {
    if (!dragHasFiles(e)) return;
    // dragover must be cancelled continuously or the drop never fires.
    e.preventDefault();
    e.dataTransfer.dropEffect = "copy";
    if (!fileDragActive) setFileDragActive(true);
  };
  const onFileDragLeave = (e: RDragEvent) => {
    if (!dragHasFiles(e)) return;
    fileDragDepthRef.current = Math.max(0, fileDragDepthRef.current - 1);
    if (fileDragDepthRef.current === 0) setFileDragActive(false);
  };
  const onFileDrop = (e: RDragEvent) => {
    if (!dragHasFiles(e)) return;
    e.preventDefault();
    fileDragDepthRef.current = 0;
    setFileDragActive(false);
    // Same single-view extraction as paste (clipboardFiles): the
    // files list and the file items are two views of one payload.
    const files = clipboardFiles(e.dataTransfer);
    if (files.length > 0) pickFiles(files);
  };
  // A file dropped anywhere OUTSIDE the chat column must never make
  // the browser navigate away to open it, and a drag that leaves the
  // window without dropping (or ends over another app) must not
  // strand the overlay: window-level guards reset both.
  useEffect(() => {
    const swallow = (e: DragEvent) => {
      if (Array.from(e.dataTransfer?.types ?? []).includes("Files")) e.preventDefault();
    };
    const resetOnLeave = (e: DragEvent) => {
      if (e.clientX <= 0 && e.clientY <= 0) {
        fileDragDepthRef.current = 0;
        setFileDragActive(false);
      }
    };
    const reset = () => {
      fileDragDepthRef.current = 0;
      setFileDragActive(false);
    };
    window.addEventListener("dragover", swallow);
    window.addEventListener("drop", swallow);
    window.addEventListener("dragleave", resetOnLeave);
    window.addEventListener("dragend", reset);
    window.addEventListener("blur", reset);
    return () => {
      window.removeEventListener("dragover", swallow);
      window.removeEventListener("drop", swallow);
      window.removeEventListener("dragleave", resetOnLeave);
      window.removeEventListener("dragend", reset);
      window.removeEventListener("blur", reset);
    };
  }, []);

  /* ------------------------------ side effects ----------------------------- */

  // Unlock the audio context on the first gesture so message sounds can play.
  useEffect(() => {
    const unlock = () => ensureAudio();
    window.addEventListener("pointerdown", unlock, { once: true });
    return () => window.removeEventListener("pointerdown", unlock);
  }, []);

  // Count arrivals once per latest window. History pages never change this count.
  const lastArrivalId = useRef<number | null>(null);
  useLayoutEffect(() => {
    if (!data) return;
    const latest = data.messages.reduce((max, message) => Math.max(max, message.id), 0);
    const previous = lastArrivalId.current;
    lastArrivalId.current = Math.max(previous ?? 0, latest);
    if (streamReady && previous != null && viewport.mode !== "following") {
      const count = data.messages.filter((m) => m.id > previous && m.senderId !== ceo?.id).length;
      if (count) setUnreadPillCount((value) => value + count);
    }
  }, [data?.messages, ceo?.id, streamReady, viewport]);
  // Receive sound: a genuinely new message from someone else. Task
  // 166: the chime waits for the bubble's pop (the row first slides
  // the stream up to make room), so sound and appearance land
  // together; under reduced motion there is no pop to wait for and
  // it plays at once, as before. Arrivals are judged by the newest
  // id in the stream, not the last row — a bumped task card can sit
  // below a newer message — and a burst coalesces into one chime.
  useEffect(() => {
    if (!data || visibleMessages.length === 0) return;
    const newestId = visibleMessages.reduce(
      (max, message) => Math.max(max, message.id),
      0,
    );
    const previous = lastSeenRef.current;
    lastSeenRef.current = Math.max(previous ?? 0, newestId);
    if (previous === null || newestId <= previous) return;
    const arrivedFromOthers = visibleMessages.some(
      (message) =>
        message.id > previous && ceo != null && message.senderId !== ceo.id,
    );
    if (!arrivedFromOthers) return;
    if (receiveSoundTimerRef.current != null) {
      window.clearTimeout(receiveSoundTimerRef.current);
    }
    receiveSoundTimerRef.current = window.setTimeout(
      () => {
        receiveSoundTimerRef.current = null;
        playReceiveSound();
      },
      prefersReducedMotion() ? 0 : MESSAGE_POP_DELAY_MS,
    );
  }, [data, ceo, visibleMessages]);
  useEffect(
    () => () => {
      if (receiveSoundTimerRef.current != null) {
        window.clearTimeout(receiveSoundTimerRef.current);
      }
    },
    [],
  );
  // 预加载原图 setting mirror (CEO, 2026-12-15): the image cache
  // module reads this flag when a thumbnail scrolls into view;
  // default off — a state snapshot without the field (older server)
  // reads as off.
  useEffect(() => {
    setOriginalPrefetchEnabled(data?.prefetchOriginals === true);
  }, [data?.prefetchOriginals]);

  // Bottom-pinning rule (task 171): commit synchronously in the
  // layout effect for every change that can alter stream height —
  // not just messages, but stage bars appearing/updating, typing
  // signals, and task cards changing height/status — so a reader
  // at the bottom is re-pinned before paint instead of relying on
  // the ResizeObserver landing a frame later. The observer still
  // covers pure geometry changes (animations, image loads,
  // composer/window resizes) between commits.
  useLayoutEffect(() => {
    viewport.commit();
    measureBelowFold();
  }, [
    viewport,
    visibleMessages,
    rowKeys,
    measureBelowFold,
    data?.stageEvents,
    data?.typingSignals,
    data?.tasks,
    data?.members,
    data?.showStageBar,
  ]);
  const detailTask = data?.tasks.find((task) => task.id === detailTaskId);

  /* --------------------------- typing presence --------------------------- */
  // A typing signal is displayable only when it arrived within 15s of
  // its triggering message and the member's real message has not
  // landed yet (that removes it instantly). It persists until the
  // reply lands, with a 10-minute safety cap (CEO rule, 2026-12-10).
  const typingActive = useCallback(
    (s: TypingSignal, messages: Message[]): boolean => {
      const signalAt = new Date(s.signalAt).getTime();
      if (signalAt - new Date(s.triggerAt).getTime() > 15_000) return false;
      if (Date.now() - signalAt > 600_000) return false;
      return !messages.some(
        (m) =>
          m.senderId === s.memberId &&
          // An assistant's signal is retired by that same assistant's
          // reply (same number); a member signal keeps the plain
          // member rule.
          (s.assistantNo == null || m.assistantNo === s.assistantNo) &&
          new Date(m.createdAt).getTime() > signalAt,
      );
    },
    [],
  );

  // Double insurance (task 101 follow-up): an assistant confirmed
  // unresponsive never shows as typing, even if its signal row is
  // still in this fetch (the server deletes the row in the same sweep
  // that writes the verdict, but a client holding an older state must
  // not render a corpse as 正在输入中）. A signal is dead when a
  // no_response stage event names its assistant number, or when the
  // event's message is the signal's own triggering message.
  const activeTypingSignals = useMemo(() => {
    const noResponseAssistantNos = new Set<number>();
    const noResponseTriggerTimes = new Set<number>();
    if (data) {
      const msgById = new Map(data.messages.map((m) => [m.id, m]));
      for (const ev of data.stageEvents ?? []) {
        if (ev.stage !== "no_response") continue;
        if (ev.assistantNo != null) noResponseAssistantNos.add(ev.assistantNo);
        const trigger = msgById.get(ev.messageId);
        if (trigger) noResponseTriggerTimes.add(new Date(trigger.createdAt).getTime());
      }
    }
    const typingDead = (s: TypingSignal): boolean =>
      (s.assistantNo != null && noResponseAssistantNos.has(s.assistantNo)) ||
      noResponseTriggerTimes.has(new Date(s.triggerAt).getTime());

    // One indicator per identity (task 82): however many signals a
    // member has in flight, the stream shows them typing once — and
    // each numbered assistant is its own identity alongside the GM.
    // Filter to active first, then keep the first active signal per
    // identity — deduping before the active check could keep a stale
    // signal and hide a live one behind it.
    return data
      ? data.typingSignals
          .filter((s) => !typingDead(s))
          .filter((s) => typingActive(s, visibleMessages))
          .filter(
            (s, i, rows) =>
              rows.findIndex(
                (r) => r.memberId === s.memberId && r.assistantNo === s.assistantNo,
              ) === i,
          )
      : [];
  }, [data?.messages, data?.stageEvents, data?.typingSignals, typingActive, visibleMessages]);

  // Typing identity (CEO, 2026-12-14 — supersedes the task-180 rule
  // that hid subprocess signals): every typing signal renders as its
  // member himself. A signal carried by a Muse subprocess
  // (assistantNo set, memberId = Muse) IS Muse typing — the
  // subprocesses are Muse's分身 — so it shows with Muse's avatar
  // and name like any member signal. One indicator per member: when
  // Muse's own signal and a subprocess signal are both in flight,
  // the stream shows Muse typing once (first signal per member).
  const streamTypingSignals = useMemo(
    () =>
      activeTypingSignals.filter(
        (s, i, rows) => rows.findIndex((r) => r.memberId === s.memberId) === i,
      ),
    [activeTypingSignals],
  );

  // ESC closes whatever is open, innermost first — popups go through
  // their fade-out close so ESC looks the same as every other close path.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      if (atPopup) setAtPopup(null);
      else if (menu) closeMenu();
      else if (viewer) closeViewer();
      else if (promptMessageId != null) closePromptArchive();
      else if (memberSheet) closeMemberSheet();
      else if (gmNotice) closeGmNotice();
      else if (taskBoardOpen) closeTaskBoard();
      else if (settingsOpen) closeSettingsSheet();
      else if (addOpen) closeAddSheet();
      else if (drawerOpen) closeDrawer();
      else if (quote) setQuote(null);
      else if (quoteTask) setQuoteTask(null);
      else if (pendings.length > 0) {
        for (const p of pendings) URL.revokeObjectURL(p.previewUrl);
        setPendings([]);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [
    atPopup,
    menu,
    viewer,
    promptMessageId,
    closePromptArchive,
    memberSheet,
    gmNotice,
    taskBoardOpen,
    closeTaskBoard,
    settingsOpen,
    addOpen,
    quote,
    quoteTask,
    pendings,
    drawerOpen,
    closeMenu,
    closeViewer,
    closeMemberSheet,
    closeGmNotice,
    closeSettingsSheet,
    closeAddSheet,
    closeDrawer,
  ]);

  /* ------------------------------ menu builders ---------------------------- */

  const focusComposer = useCallback(() => {
    requestAnimationFrame(() => textareaRef.current?.focus({ preventScroll: true }));
  }, []);

  const mention = useCallback(
    (member: Member) => {
      setDraft((d) => (d.trim() ? `${d.replace(/\s*$/, "")} @${member.name} ` : `@${member.name} `));
      setAtPicks((prev) => [...prev, { id: member.id, token: `@${member.name} ` }]);
      focusComposer();
    },
    [focusComposer],
  );

  // 返工 (task 100): quote the task's card into the composer from any
  // of the three surfaces (chat card, sidebar row, task details).
  // Whatever surface it came from closes behind it — details dialog
  // and the mobile drawer — so the CEO lands on the composer with the
  // rework quote strip showing, ready to type the requirements.
  const startRework = useCallback(
    (task: Task) => {
      setQuote(null);
      setQuoteTask(task);
      setDetailTaskId(null);
      if (drawerOpen) closeDrawer();
      focusComposer();
    },
    [focusComposer, drawerOpen, closeDrawer],
  );

  const jumpTo = useCallback(
    async (id: number) => {
      const intent = viewport.beginJump();
      for (let i = 0; i < 40 && !document.getElementById(`msg-${id}`); i++) {
        const page = await loadOlderMessages();
        if (viewport.revision !== intent) return;
        if (page.length === 0) break;
        await new Promise((resolve) => requestAnimationFrame(resolve));
        if (viewport.revision !== intent) return;
      }
      const target = document.getElementById(`msg-${id}`) ?? undefined;
      if (viewport.finishJump(intent, target)) {
        window.clearTimeout(flashTimer.current);
        setFlashId(id);
        flashTimer.current = window.setTimeout(() => setFlashId(null), 1500);
      }
    },
    [loadOlderMessages, viewport],
  );

  const openAvatarMenu = useCallback(
    (
      e: { clientX: number; clientY: number; preventDefault?: () => void; stopPropagation?: () => void },
      member: Member,
    ) => {
      e.preventDefault?.();
      e.stopPropagation?.();
      const items: MenuItem[] = [
        {
          label: "查看资料",
          icon: <Eye size={16} />,
          onSelect: () => showMemberSheet(member),
        },
      ];
      if (member.role !== "ceo") {
        items.push({
          label: `@ ${member.name}`,
          icon: <AtSign size={16} />,
          onSelect: () => mention(member),
        });
      }
      showMenu({ x: e.clientX, y: e.clientY, items });
    },
    [mention, showMenu, showMemberSheet],
  );

  // Task 141: delete the one message whose bubble was right-clicked /
  // long-pressed — never the sender's run, a multi-image batch, or
  // the conversation around it. Optimistic: the bubble leaves at
  // once; a server failure puts it back and says so.
  const deleteMessage = useCallback(
    (message: Message) => {
      if (message.id <= 0) return;
      setDeletedMessageIds((prev) => new Set(prev).add(message.id));
      setQuote((current) => (current?.id === message.id ? null : current));
      void api
        .deleteMessage({ messageId: message.id })
        .then(() => {
          showToast("已删除");
          void queryClient.invalidateQueries({ queryKey: ["state"] });
        })
        .catch(() => {
          setDeletedMessageIds((prev) => {
            const next = new Set(prev);
            next.delete(message.id);
            return next;
          });
          showToast("删除失败，请重试");
        });
    },
    [queryClient, showToast],
  );

  const openMessageMenu = useCallback(
    (
      e: { clientX: number; clientY: number; preventDefault?: () => void; stopPropagation?: () => void },
      message: Message,
      selectWord?: () => void,
    ) => {
      e.preventDefault?.();
      e.stopPropagation?.();
      const items: MenuItem[] = [
        {
          label: "引用",
          icon: <Reply size={16} />,
          onSelect: () => {
            setQuoteTask(null);
            setQuote(message);
            focusComposer();
          },
        },
      ];
      if (message.body) {
        items.push({
          label: "复制",
          icon: <Copy size={16} />,
          onSelect: () => {
            void copyTextRobust(message.body).then((ok) =>
              showToast(ok ? "已复制" : "复制失败，请重试"),
            );
          },
        });
      }
      if (selectWord) {
        items.push({ label: "选词", icon: <TextCursor size={16} />, onSelect: selectWord });
      }
      const media = message.media;
      if (media) {
        if (media.kind === "image" && media.url) {
          items.push({
            label: "复制图片",
            icon: <Copy size={16} />,
            onSelect: () => {
              void copyImageRobust(media.url).then((ok) =>
                showToast(ok ? "图片已复制" : "复制失败，请重试"),
              );
            },
          });
        }
        items.push({
          label: media.kind === "video" ? "播放" : "打开",
          icon: <Maximize2 size={16} />,
          onSelect: () => {
            // Task 137: even menu-opened, the preview grows out of
            // the chat thumbnail when it is on screen (the media
            // element inside this message's row / grid cell).
            const el = document.querySelector(
              `#msg-${message.id} img, #msg-${message.id} video`,
            );
            const host = el?.closest("button") ?? el?.parentElement ?? el;
            showViewer(media, captureExpandOrigin(host));
          },
        });
      }
      // 查看输入提示词 (task 98): member and assistant messages only —
      // the CEO's own messages carry no prompt archive entry in the
      // menu (his send IS the trigger; the archive hangs off the
      // assistant/member messages it produced).
      const senderMember =
        message.senderId != null
          ? queryClient.getQueryData<State>(["state"])?.members.find((m) => m.id === message.senderId)
          : undefined;
      if (senderMember && senderMember.role !== "ceo") {
        items.push({
          label: "查看输入提示词",
          icon: <FileText size={16} />,
          onSelect: () => showPromptArchive(message.id),
        });
      }
      // 删除 (task 141): last item, danger styling — deletes only
      // this one message (this bubble / card / grid cell), nothing
      // around it. Optimistic rows still sending (negative id) have
      // no server row to delete yet.
      if (message.id > 0) {
        items.push({
          label: "删除",
          icon: <Trash2 size={16} />,
          danger: true,
          onSelect: () => deleteMessage(message),
        });
      }
      showMenu({ x: e.clientX, y: e.clientY, items });
    },
    [focusComposer, showMenu, showViewer, showToast, showPromptArchive, queryClient, deleteMessage],
  );

  const openMemberMenu = useCallback(
    (
      e: { clientX: number; clientY: number; preventDefault?: () => void; stopPropagation?: () => void },
      member: Member,
    ) => {
      e.preventDefault?.();
      e.stopPropagation?.();
      const items: MenuItem[] = [
        {
          label: "查看资料",
          icon: <Eye size={16} />,
          onSelect: () => showMemberSheet(member),
        },
      ];
      if (member.role !== "ceo") {
        items.push({
          label: `@ ${member.name}`,
          icon: <AtSign size={16} />,
          onSelect: () => mention(member),
        });
      }
      if (member.role === "tool") {
        items.push({
          label: "移出群聊",
          icon: <Trash2 size={16} />,
          danger: true,
          onSelect: () => showGmNotice("移除成员请联系 Muse 办理"),
        });
      }
      showMenu({ x: e.clientX, y: e.clientY, items });
    },
    [mention, showMenu, showMemberSheet, showGmNotice],
  );

  /* --------------------------------- render -------------------------------- */

  const sidebarState = useMemo(() => data && { members: data.members, tasks: data.tasks },
    [data?.members, data?.tasks]);
  const onAddMember = useCallback((origin?: ExpandOrigin | null) => {
    bumpOverlay("add");
    rememberExpandOrigin("add", origin);
    setAddOpen(true);
  }, [bumpOverlay, rememberExpandOrigin]);
  const onOpenSettings = useCallback((origin?: ExpandOrigin | null) => {
    bumpOverlay("settings");
    rememberExpandOrigin("settings", origin);
    setSettingsOpen(true);
  }, [bumpOverlay, rememberExpandOrigin]);
  const onOpenTaskBoard = useCallback((origin?: ExpandOrigin | null) => {
    bumpOverlay("taskboard");
    rememberExpandOrigin("taskboard", origin);
    setTaskBoardOpen(true);
  }, [bumpOverlay, rememberExpandOrigin]);
  const collapseSidebar = useCallback(() => setSidebarCollapsed(true), []);

  // No entering/loading screen (task 164, CEO 2026-12-13): the old
  // 「正在进入群聊…」 interstitial is deleted. With a persisted last
  // state the query is seeded synchronously and the chat paints from
  // cache on the first frame; on a cold open with no seed yet, only
  // the plain window background shows until the first snapshot lands
  // and the chat appears directly — no waiting interface in between.
  if (!data && !state.isError && !loadStuck) {
    return <div className="h-dvh" style={{ background: "var(--window-bg)" }} aria-hidden="true" />;
  }
  // The error screen shows only when there is no data to display. A
  // transient background-refetch failure must NOT swap the whole chat
  // for this screen: that unmounted the stream (scroll position lost),
  // and when the next poll recovered, the remounted stream sat at
  // scrollTop 0 and the scroll-to-bottom effect swept it from the very
  // top to the newest message — the reported "jump to top, then scroll
  // down" artifact. With data on hand, the stream stays mounted and
  // the change-stamp poll quietly retries.
  if (!data) {
    return (
      <div className="flex h-dvh flex-col items-center justify-center gap-3 px-6 text-center" style={{ background: "var(--bg)" }}>
        <p className="text-base font-medium">群聊加载失败</p>
        <p className="text-sm" style={{ color: "var(--dim)" }}>
          {state.error instanceof Error ? state.error.message : loadStuck ? "加载超时，请重试" : "网络异常"}
        </p>
        <button
          type="button"
          className="rounded-full px-5 py-2 text-sm font-semibold text-white"
          style={{ background: "var(--accent)", minHeight: 40 }}
          onClick={() => state.refetch()}
        >
          重新加载
        </button>
      </div>
    );
  }

  const liveMember = memberSheet
    ? (data.members.find((m) => m.id === memberSheet.id) ?? null)
    : null;
  const quoteSender = quote ? data.members.find((member) => member.id === quote.senderId) : undefined;
  // A quoted task card (task 100) names the task in the quote strip —
  // the card message's own body is empty.
  const quotedTask = quote?.taskId != null ? data.tasks.find((task) => task.id === quote.taskId) : undefined;

  const sidebar = sidebarState && (
    <Sidebar
      state={sidebarState}
      onOpenMember={showMemberSheet}
      onMemberMenu={openMemberMenu}
      onAddMember={onAddMember}
      onOpenSettings={onOpenSettings}
      onCollapse={collapseSidebar}
      onReworkTask={startRework}
      onOpenTask={openTaskDetails}
      onOpenTaskBoard={onOpenTaskBoard}
    />
  );
  // Mobile drawer instance: same content, no solid background (glass).
  const mobileSidebar = sidebarState && (
    <Sidebar
      state={sidebarState}
      onOpenMember={showMemberSheet}
      onMemberMenu={openMemberMenu}
      onAddMember={onAddMember}
      onOpenSettings={onOpenSettings}
      onCollapse={collapseSidebar}
      onReworkTask={startRework}
      onOpenTask={openTaskDetails}
      onOpenTaskBoard={onOpenTaskBoard}
      glass
    />
  );

  return (
    <div
      className="muse-app fixed inset-0 flex overflow-hidden"
      // The window background lives on this fixed, never-scaled root
      // (CEO, 2026-12-16): only the content layer below scales with
      // the mobile drawer, so the ring it exposes while shrinking
      // shows this same --window-bg instead of the black --bg edge.
      style={{ background: "var(--window-bg)", color: "var(--text)" }}
      onPointerDownCapture={(e) => {
        // Pointer type follows the current gesture on devices with both touch and a mouse.
        document.documentElement.dataset.musePointer = e.pointerType;
      }}
      onContextMenuCapture={(e) => {
        if (e.target instanceof Element &&
            !e.target.closest("input, textarea, select, :read-write, [data-selecting-message], [data-native-context-menu]")) {
          e.preventDefault();
        }
      }}
    >
      <SafeAreaTopScrim backgroundColor="var(--window-bg)" />
      {/* Full-window layout: sidebar pinned left, chat column fills the
          rest, composer pinned to the chat column's bottom. */}
      <div
        className="flex w-full min-w-0"
        style={{
          // No background here: the window background is painted by
          // the fixed root above and never scales (CEO, 2026-12-16 —
          // scaling the background left a black ring around the
          // shrunken interface); only this content layer scales.
          // Mobile drawer background zoom (see DRAWER_BG_MIN_SCALE):
          // the content scales around the visible area's centre,
          // following drawerProgress frame-for-frame — no transform
          // at all while closed (progress 0), so layout, scroll
          // position, composer focus and fixed descendants behave
          // exactly as before. The exposed edge ring shows the
          // root's fixed --window-bg under the fixed progressive
          // blur layer, which the drawer container paints above
          // this element — same colour, no black edge, either theme.
          transform: drawerProgress > 0 ? `scale(${drawerBgScale})` : undefined,
          transformOrigin: "center",
          transition: drawerDrag != null ? "none" : `transform ${drawerSlideTiming}`,
          willChange: drawerProgress > 0 ? "transform" : undefined,
        }}
      >
        {/* Desktop sidebar (collapsible) */}
        <aside
          className="panel-slide hidden shrink-0 overflow-hidden lg:block"
          style={{
            width: sidebarCollapsed ? 0 : 320,
            opacity: sidebarCollapsed ? 0 : 1,
            borderRight: sidebarCollapsed ? "none" : "1px solid var(--border)",
          }}
          aria-hidden={sidebarCollapsed}
        >
          <div style={{ width: 320 }} className="h-full">
            {sidebar}
          </div>
        </aside>

        <div
          className="flex min-w-0 flex-1 flex-col"
          onDragEnter={onFileDragEnter}
          onDragOver={onFileDragOver}
          onDragLeave={onFileDragLeave}
          onDrop={onFileDrop}
        >
          <>
              {/* Keep the picker and message scroller in separate layers.
                  The negative bottom margin extends this layer behind
                  the whole composer down to the window's bottom edge
                  (composerHeight) without moving the composer: the
                  stream renders under the input and the progressive
                  blur below covers it all the way down (CEO,
                  2026-12-16: stopping at the input's center left the
                  lower half unblurred). */}
              <div
                className="relative isolate min-h-0 flex-1"
                style={{ marginBottom: -composerHeight }}
              >
                {sidebarCollapsed && (
                  <button
                    type="button"
                    aria-label="展开侧边栏"
                    title="展开侧边栏"
                    onClick={() => setSidebarCollapsed(false)}
                    className="pressable absolute left-3 top-3 z-20 hidden items-center justify-center rounded-full shadow-md lg:flex"
                    style={{
                      width: 36,
                      height: 36,
                      background: "var(--header-bg)",
                      backdropFilter: "blur(14px)",
                      WebkitBackdropFilter: "blur(14px)",
                      border: "1px solid var(--border)",
                      color: "var(--dim-2)",
                    }}
                  >
                    <PanelLeft size={17} />
                  </button>
                )}
                {/* Native panning and scrollbar dragging share the timeline viewport. */}
                <div
                  ref={bindMessageScroller}
                  className={`chat-scrollbar h-full overflow-x-hidden overflow-y-auto py-2 pt-safe${!streamReady ? " chat-initial" : ""}`}
                  style={{
                    touchAction: "pan-y",
                    // Native overscroll (task 170, CEO 2026-12-13): no
                    // hand-written rubber-band — horizontal stays
                    // locked, vertical is each system's own edge
                    // effect (iOS rubber-band, Android stretch/glow,
                    // desktop per browser), and contain keeps it from
                    // chaining into the host page (no pull-to-refresh
                    // or whole-page bounce).
                    overscrollBehavior: "none contain",
                    scrollBehavior: "auto",
                    visibility: streamReady ? "visible" : "hidden",
                  }}
                  tabIndex={0}
                  inert={atOpen}
                  onScroll={onMessageScroll}
                  onTouchStart={onSwipeStart}
                  onTouchMove={onSwipeMove}
                  onTouchEnd={onSwipeEnd}
                  onTouchCancel={onSwipeCancel}
                >
                  <div className="overflow-clip">
                    <div className="relative" data-message-scroll-content>
                      <TimelineRows
                        messages={visibleMessages}
                        members={data.members}
                        tasks={data.tasks}
                        stageEvents={data.showStageBar === false ? noStageEvents : data.stageEvents}
                        typing={streamTypingSignals}
                        ceoId={ceo?.id}
                        rowKeys={rowKeys}
                        flashId={flashId}
                        onOpenMember={showMemberSheet}
                        onAvatarMenu={openAvatarMenu}
                        onMessageMenu={openMessageMenu}
                        onOpenMedia={showViewer}
                        onOpenTask={openTaskDetails}
                        onReworkTask={startRework}
                        onJumpTo={jumpTo}
                        onShowFullText={showFullText}
                        collapseLongText={data.collapseLongText !== false}
                      />
                      {/* Bottom clearance for the composer's blur
                          (CEO, 2026-12-16): the stream's bottom edge
                          is the window's bottom, so the clearance is
                          the full composer height plus a 13px gap —
                          scrolled to the bottom, the last row rests
                          13px above the composer's top edge, clear
                          of the blur. */}
                      <div style={{ height: composerHeight + 13 }} />
                    </div>
                  </div>
                </div>
                {/* Progressive blur over the composer (CEO,
                    2026-12-16, task 220): iOS 26 scroll-edge style —
                    messages blur more and more as they pass behind
                    the input, with a low-opacity color scrim (the
                    pre-blur gradient, brought back at reduced
                    strength: 0 at the top to ~30% at the bottom)
                    layered over the blur. Eight stacked
                    backdrop-filter layers, each masked to one band
                    of the 56px ramp with feathered edges, radii
                    stepping down from strongest (anchored at the
                    input's vertical center — see composerOverlap)
                    to near-zero at the top, so the blur fades out
                    continuously with no visible seams. Below the
                    center line the strongest layer holds all the
                    way to the window's bottom edge (CEO follow-up:
                    the blur must reach the bottom, not stop at the
                    center), so the zone is 56px plus the tail from
                    the center to the bottom. Fixed 8 layers (not
                    per-row) for performance; purely visual —
                    pointer-events none, below the pills (z-10/20),
                    the @ picker (z-30) and the drawer toggle; the
                    composer itself paints above it. */}
                <div
                  aria-hidden
                  className="pointer-events-none absolute inset-x-0 bottom-0 z-[5]"
                  style={{
                    height: 56 + Math.max(0, composerHeight - composerOverlap),
                  }}
                >
                  {[12.8, 6.4, 3.2, 1.6, 0.8, 0.4, 0.2, 0.1].map((radius, i) => {
                    // i=0 is the bottom band (strongest blur), i=7 the
                    // top band (0.1px). Band heights (CEO, 2026-12-16):
                    // the top band is 15px tall and the other seven
                    // share the remaining 41px of the SAME 56px ramp
                    // equally (41/7 ≈ 5.86px each), so the near-clear
                    // zone at the top stretches while the total height
                    // is unchanged. Band 0 is anchored at the input's
                    // center line (tail px above the bottom edge) and
                    // extends down to the bottom edge at full strength;
                    // each higher band feathers out over the band above
                    // it. Nominal radii double layer by layer
                    // (CEO, 2026-12-16): top-to-bottom 0.1/0.2/0.4/
                    // 0.8/1.6/3.2/6.4/12.8px — each band is twice as
                    // strong as the one above it. Layers stack (each
                    // blurs the result below it), so the effective
                    // bottom radius is roughly the root-sum-square
                    // of all eight ≈14.7px, not the nominal 12.8px.
                    // Masks feather over 10.5px each side (CEO,
                    // 2026-12-16) for the hand-off between layers.
                    const tail = Math.max(0, composerHeight - composerOverlap);
                    const bandHeights = [
                      ...Array(7).fill(41 / 7),
                      15,
                    ];
                    const bandStart = bandHeights
                      .slice(0, i)
                      .reduce((sum, h) => sum + h, 0);
                    const bandEnd = bandStart + bandHeights[i];
                    const feather = 10.5;
                    const mask =
                      i === 0
                        ? `linear-gradient(to top, black 0px, black ${tail + bandEnd}px, transparent ${tail + bandEnd + feather}px)`
                        : `linear-gradient(to top, transparent ${tail + bandStart - feather}px, black ${tail + bandStart}px, black ${tail + bandEnd}px, transparent ${tail + bandEnd + feather}px)`;
                    return (
                      <div
                        key={radius}
                        className="absolute inset-0"
                        style={{
                          backdropFilter: `blur(${radius}px)`,
                          WebkitBackdropFilter: `blur(${radius}px)`,
                          maskImage: mask,
                          WebkitMaskImage: mask,
                        }}
                      />
                    );
                  })}
                  {/* Color scrim over the blur (CEO, 2026-12-16):
                      the gradient removed in -3, restored at lower
                      opacity — 0 at the top of the 56px ramp rising
                      smoothly to ~30% var(--window-bg) at the
                      input's center line, then holding 30% through
                      the tail to the bottom edge. Same footprint as
                      the blur zone; theme-adaptive via the window
                      background variable. */}
                  <div
                    className="absolute inset-0"
                    style={{
                      background: `linear-gradient(to top, color-mix(in srgb, var(--window-bg) 30%, transparent) 0px, color-mix(in srgb, var(--window-bg) 30%, transparent) ${Math.max(0, composerHeight - composerOverlap)}px, transparent ${Math.max(0, composerHeight - composerOverlap) + 56}px)`,
                    }}
                  />
                </div>
                {/* New-message pill (task 66): floats at the message
                    area's lower right, above the composer, below every
                    popup and the drawer. Shown while the reader is
                    away from the bottom and off-screen arrivals were
                    counted; tapping fast-smooth-scrolls to the
                    newest message (task 178) and clears the count.
                    A quiet fade-in only.
                    Task 104: the same pill, same style and spot, also
                    serves as the way back from history — once the
                    reader has scrolled up past more than 10 messages
                    it shows 最新消息 (no count), and hides itself
                    when they glide back to within 10 of the bottom.
                    The unread count keeps precedence when both apply:
                    it is the more specific label. */}
                {loadingOlder && (
                  <p
                    className="absolute left-1/2 top-3 z-20 -translate-x-1/2 rounded-full px-3 py-1 text-xs shadow-md"
                    style={{ background: "var(--header-bg)", color: "var(--dim-2)" }}
                  >
                    正在加载更早的消息…
                  </p>
                )}
                {((unreadPillCount > 0 && awayFromBottom) || belowFoldCount > 10) && (
                  <button
                    type="button"
                    aria-label={
                      unreadPillCount > 0 && awayFromBottom
                        ? `${unreadPillCount} 条新消息，点按查看最新消息`
                        : "最新消息，点按回到底部"
                    }
                    onClick={() => jumpToLatest(true)}
                    className="fade-in pressable absolute right-3 z-10 flex items-center gap-1.5 rounded-full py-2 pl-3 pr-3.5 text-sm font-medium shadow-lg"
                    style={{
                      // This layer's bottom is the window's bottom;
                      // lift the pill back above the composer top.
                      bottom: composerHeight + 12,
                      background: "var(--accent)",
                      color: "var(--on-accent)",
                    }}
                  >
                    <ArrowDown size={15} strokeWidth={2.5} />
                    {unreadPillCount > 0 && awayFromBottom
                      ? `${unreadPillCount} 条新消息`
                      : "最新消息"}
                  </button>
                )}
                {atOpen && (
                  <div
                    className="pointer-events-none absolute inset-0 z-30 flex items-end px-3"
                    // Bottom padding lifts the picker above the
                    // composer top (this layer ends at the window's
                    // bottom edge).
                    style={{ paddingBottom: composerHeight + 8 }}
                  >
                    {/* Dismiss on click so the shield owns the whole tap. */}
                    <div
                      aria-hidden
                      className="pointer-events-auto absolute inset-0 touch-none"
                      onMouseDown={(e) => e.preventDefault()}
                      onClick={() => setAtPopup(null)}
                    />
                    <div
                      className="relative z-10 flex max-h-full min-w-0 flex-col rounded-2xl"
                      style={{
                        background: "var(--surface)",
                        border: "1px solid var(--border)",
                        boxShadow: "0 12px 40px rgba(0,0,0,0.22)",
                        width: "fit-content",
                        maxWidth: "min(360px, 100%)",
                      }}
                    >
                      {/* Clip the native scroller and both fades together, inside the border. */}
                      <div
                        role="listbox"
                        aria-label="选择要提及的成员"
                        className="pointer-events-auto relative flex min-h-0 flex-col"
                        style={{ clipPath: "inset(0 round calc(var(--radius-2xl) - 1px))" }}
                        onMouseDown={(e) => e.preventDefault()}
                      >
                        <div
                          ref={atListRef}
                          className="no-scrollbar min-h-0 max-h-[264px] touch-pan-y overflow-x-hidden overflow-y-auto overscroll-contain py-1.5"
                          onScroll={updateAtFades}
                        >
                          {atCandidates.map((c, i) => (
                            <button
                              key={c.id ?? "all"}
                              type="button"
                              role="option"
                              data-at-index={i}
                              aria-selected={i === atIndex}
                              aria-label={c.id == null ? "提及所有人" : `提及 ${c.name}`}
                              className="flex w-full items-center gap-2.5 px-3.5 text-left"
                              style={{
                                minHeight: 48,
                                background: i === atIndex ? "var(--surface-2)" : undefined,
                              }}
                              onPointerEnter={(e) => {
                                if (e.pointerType === "mouse") setAtIndex(i);
                              }}
                              onClick={() => selectAtCandidate(c)}
                            >
                              {c.member ? (
                                <Avatar member={c.member} size={30} />
                              ) : (
                                <span
                                  className="flex shrink-0 items-center justify-center rounded-full text-white"
                                  style={{ width: 30, height: 30, background: "var(--accent)" }}
                                >
                                  <Users size={15} />
                                </span>
                              )}
                              <span className="min-w-0">
                                <span className="block truncate text-sm font-medium">{c.name}</span>
                                <span className="block truncate text-xs" style={{ color: "var(--dim)" }}>
                                  {c.member
                                    ? `${c.member.department}${c.member.title ? ` · ${c.member.title}` : ""}`
                                    : "提醒全体成员"}
                                </span>
                              </span>
                            </button>
                          ))}
                        </div>
                        <div
                          aria-hidden
                          className="pointer-events-none absolute inset-x-0 top-0 h-10 transition-opacity duration-300"
                          style={{
                            background: "linear-gradient(to bottom, var(--surface) 15%, transparent)",
                            opacity: atFadeTop ? 1 : 0,
                          }}
                        />
                        <div
                          aria-hidden
                          className="pointer-events-none absolute inset-x-0 bottom-0 h-10 transition-opacity duration-300"
                          style={{
                            background: "linear-gradient(to top, var(--surface) 15%, transparent)",
                            opacity: atFadeBottom ? 1 : 0,
                          }}
                        />
                      </div>
                    </div>
                  </div>
                )}
              </div>

              {/* Composer. No background bar (CEO, 2026-12-16): the
                  old tinted, blurred frame with its top border is
                  cancelled — the input floats directly on the window
                  background, and the gradient mask (above) fades
                  messages into it, completing at the input's
                  vertical center. bindComposer measures that center
                  for the message layer's overlap. */}
              <div ref={bindComposer} className="relative shrink-0 pb-safe">
                {/* Drop overlay (CEO, 2026-12-15): while a file drag
                    hovers the chat column, the composer itself becomes
                    the drop target. The veil covers the composer box
                    EXACTLY (inset-0 — the composer never resizes) and
                    the accent dashed border runs along that outer
                    edge, flush with the input box on all four sides:
                    no floating card, no side margins (CEO correction,
                    same day — the first version's centered card was
                    narrower than the composer and read as a stray
                    sticker). The medallion + copy lay out as one
                    centered row inside that frame. pointer-events:
                    none so the drop lands on the column's handlers
                    beneath; it never intercepts the gesture it
                    advertises. */}
                {fileDragActive && (
                  <div
                    aria-hidden
                    className="composer-drop-overlay pointer-events-none absolute inset-0 z-30 flex items-center justify-center px-4"
                    style={{
                      border: "1.5px dashed color-mix(in srgb, var(--accent) 60%, transparent)",
                      background:
                        "color-mix(in srgb, var(--accent) 10%, var(--header-bg))",
                      backdropFilter: "blur(3px)",
                      WebkitBackdropFilter: "blur(3px)",
                    }}
                  >
                    <div className="composer-drop-frame flex items-center gap-3">
                      <span
                        className="composer-drop-icon flex shrink-0 items-center justify-center rounded-full text-white"
                        style={{ width: 40, height: 40, background: "var(--accent)" }}
                      >
                        <CloudUpload size={20} strokeWidth={2.2} />
                      </span>
                      <span className="min-w-0">
                        <span className="block text-[15px] font-semibold leading-snug" style={{ color: "var(--text)" }}>
                          拖放到这里以添加附件
                        </span>
                        <span className="mt-0.5 block text-xs leading-snug" style={{ color: "var(--dim-2)" }}>
                          松开后文件会加入待发送区，可继续编辑再发送
                        </span>
                      </span>
                    </div>
                  </div>
                )}
                {(quote || quoteTask) && (
                  <div
                    className="fade-in mx-3 mt-2 flex items-center gap-2 rounded-xl px-3 py-2 text-[13px]"
                    style={{ background: "var(--surface-2)", color: "var(--dim-2)" }}
                  >
                    {quoteTask ? (
                      <RotateCcw size={14} className="shrink-0" style={{ color: "var(--accent)" }} />
                    ) : (
                      <Reply size={14} className="shrink-0" style={{ color: "var(--accent)" }} />
                    )}
                    <p className="min-w-0 flex-1 truncate">
                      {quoteTask ? (
                        <>
                          返工任务 #{quoteTask.id} {quoteTask.title}
                        </>
                      ) : quotedTask ? (
                        <>
                          引用 任务 #{quotedTask.id} {quotedTask.title}
                        </>
                      ) : (
                        <>
                          引用 {quoteSender?.name ?? "成员"}：
                          {quote?.body || quote?.media?.name || ""}
                        </>
                      )}
                    </p>
                    {/* minHeight/minWidth are load-bearing: the base
                        layer gives every <button> min-height: 2rem,
                        which stretched this 24px disc to 24×32 — a
                        vertical capsule instead of a circle. Pinning
                        both minima keeps it a true 24px circle. */}
                    <button
                      type="button"
                      aria-label={quoteTask ? "取消返工" : "取消引用"}
                      className="pressable flex shrink-0 items-center justify-center rounded-full"
                      style={{
                        width: 24,
                        height: 24,
                        minWidth: 24,
                        minHeight: 24,
                        padding: 0,
                        background: "var(--surface)",
                        color: "var(--dim)",
                      }}
                      onClick={() => {
                        setQuote(null);
                        setQuoteTask(null);
                      }}
                    >
                      <X size={13} />
                    </button>
                  </div>
                )}
                {pendings.length > 0 && (
                  <div className="fade-in mx-3 mt-2 pt-1.5">
                    {/* Staged attachments (2026-12-14 rework): one
                        horizontal strip above the input — every
                        picked file is there at once, and when the
                        row overflows it scrolls sideways (touch /
                        wheel / drag, no visible scrollbar, the same
                        HStrip as the chat multi-image row) instead
                        of wrapping into a growing stack. */}
                    <HStrip className="flex gap-2.5">
                    {pendings.map((p, i) => (
                      <div key={p.previewUrl} className="relative shrink-0">
                        {p.kind === "image" ? (
                          // Task 119: tap the staged attachment to see
                          // it large in the same viewer sent images use.
                          <button
                            type="button"
                            aria-label={`查看大图 ${p.file.name}`}
                            data-media-thumb={p.previewUrl}
                            className="pressable block rounded-xl"
                            onClick={(e) =>
                              showViewer(
                                {
                                  kind: "image",
                                  name: p.file.name,
                                  mime: p.file.type,
                                  url: p.previewUrl,
                                },
                                captureExpandOrigin(e.currentTarget),
                              )
                            }
                          >
                            <img
                              src={p.previewUrl}
                              alt=""
                              className="h-14 w-14 rounded-xl object-cover"
                              style={{ border: "1px solid var(--border)" }}
                            />
                          </button>
                        ) : p.kind === "video" ? (
                          <video
                            src={p.previewUrl}
                            muted
                            preload="metadata"
                            className="h-14 w-14 rounded-xl object-cover"
                            style={{ border: "1px solid var(--border)", background: "#000" }}
                          />
                        ) : (
                          <span
                            className="flex h-14 max-w-[180px] items-center gap-2 rounded-xl px-3 text-sm"
                            style={{ background: "var(--surface-2)", border: "1px solid var(--border)" }}
                          >
                            <FileText size={16} className="shrink-0" style={{ color: "var(--accent)" }} />
                            <span className="truncate">{p.file.name}</span>
                          </span>
                        )}
                        <button
                          type="button"
                          aria-label={`移除附件 ${p.file.name}`}
                          className="pressable absolute -right-1.5 -top-1.5 flex items-center justify-center rounded-full text-white shadow"
                          style={{ width: 20, height: 20, minHeight: 20, background: "rgba(60,60,67,0.85)" }}
                          onClick={() => removePending(i)}
                        >
                          <X size={12} strokeWidth={2.6} />
                        </button>
                      </div>
                    ))}
                    </HStrip>
                    {/* No count/total summary line under the tray
                        (CEO, 2026-12-14): the thumbnails alone
                        stage the batch; the text line is gone. */}
                  </div>
                )}
                <DraftFields store={draftStore}>{(draft) => (
                <form onSubmit={submit} className="flex items-end gap-2 px-4 pb-2 pt-2">
                  <input
                    ref={fileInputRef}
                    type="file"
                    multiple
                    className="hidden"
                    aria-label="选择要发送的文件"
                    onChange={(e) => {
                      pickFiles(Array.from(e.target.files ?? []));
                      e.target.value = "";
                    }}
                  />
                  {/* The attachment button lives inside the input
                      field, at its left edge: its left edge shares the
                      field's own left inset instead of hugging the
                      screen edge, and the text starts after it. */}
                  <label htmlFor="composer" className="sr-only">
                    给群里发消息
                  </label>
                  <div className="relative min-w-0 flex-1">
                    <button
                      type="button"
                      aria-label="添加附件"
                      title="添加附件"
                      className="pressable absolute bottom-[6.5px] left-[6.5px] z-10 flex items-center justify-center rounded-full"
                      style={{
                        width: 32,
                        height: 32,
                        color: "var(--dim-2)",
                      }}
                      onClick={() => fileInputRef.current?.click()}
                    >
                      <Paperclip size={17} />
                    </button>
                    <textarea
                    {...FIELDS.sendMessage.body}
                    id="composer"
                    ref={textareaRef}
                    rows={1}
                    value={draft}
                    placeholder="发消息…"
                    className="no-scrollbar block max-h-[300px] min-h-[45px] w-full resize-none rounded-[22.5px] py-[11.5px] pl-11 pr-3.5 text-sm outline-none"
                    style={{ background: "var(--surface)", border: "1px solid var(--border)", color: "var(--text)" }}
                    onChange={(e) => {
                      setDraft(e.target.value);
                      // Grows/shrinks one line at a time, capped at
                      // 300px, measured off-screen (task 173 — see
                      // autosizeComposer for why the composer itself
                      // must never collapse to measure).
                      autosizeComposer();
                      const el = e.target;
                      // Opens/updates the @ picker as the token is typed;
                      // deleting the "@" or typing a space closes it.
                      syncAtPopup(e.target.value, el.selectionStart);
                    }}
                    onSelect={(e) => {
                      // Cursor moved without text changing (arrows, tap):
                      // keep the picker in sync with the token at the
                      // cursor — but never reopen it right after a pick
                      // inserted its trailing space (detectMention already
                      // returns null there).
                      if (document.activeElement === e.currentTarget) {
                        syncAtPopup(e.currentTarget.value, e.currentTarget.selectionStart);
                      }
                    }}
                    onBlur={() => {
                      window.setTimeout(() => {
                        if (document.activeElement !== textareaRef.current) setAtPopup(null);
                      }, 150);
                    }}
                    onPaste={(e) => {
                      // clipboardFiles takes ONE view of the payload:
                      // files and items expose the same image as two
                      // distinct File objects, so merging both lists
                      // attached every paste twice (task 119). This
                      // single handler serves desktop and phone alike.
                      const files = clipboardFiles(e.clipboardData);
                      if (files.length > 0) {
                        e.preventDefault();
                        pickFiles(files);
                      }
                    }}
                    onKeyDown={(e) => {
                      // Ctrl+Enter is the complement of plain Enter:
                      // enter-to-send on -> Ctrl+Enter inserts a newline;
                      // off -> Ctrl+Enter sends (plain Enter newlines).
                      if (
                        e.key === "Enter" &&
                        e.ctrlKey &&
                        !e.nativeEvent.isComposing
                      ) {
                        e.preventDefault();
                        if (data.enterToSend) {
                          const el = e.currentTarget;
                          const start = el.selectionStart ?? draft.length;
                          const end = el.selectionEnd ?? start;
                          const next =
                            draft.slice(0, start) + "\n" + draft.slice(end);
                          setDraft(next);
                          syncAtPopup(next, start + 1);
                          requestAnimationFrame(() => {
                            const ta = textareaRef.current;
                            if (!ta) return;
                            ta.focus({ preventScroll: true });
                            ta.setSelectionRange(start + 1, start + 1);
                            autosizeComposer();
                          });
                        } else {
                          submit();
                        }
                        return;
                      }
                      if (atOpen && !e.nativeEvent.isComposing) {
                        if (e.key === "ArrowDown") {
                          e.preventDefault();
                          setAtIndex((i) => Math.min(i + 1, atCandidates.length - 1));
                          return;
                        }
                        if (e.key === "ArrowUp") {
                          e.preventDefault();
                          setAtIndex((i) => Math.max(i - 1, 0));
                          return;
                        }
                        if (e.key === "Enter" || e.key === "Tab") {
                          const c = atCandidates[atIndex] ?? atCandidates[0];
                          if (c) {
                            e.preventDefault();
                            selectAtCandidate(c);
                            return;
                          }
                        }
                        // Escape falls through to the window handler,
                        // which closes the picker first.
                      }
                      if (
                        data.enterToSend &&
                        e.key === "Enter" &&
                        !e.shiftKey &&
                        !e.ctrlKey &&
                        !e.metaKey &&
                        !e.nativeEvent.isComposing
                      ) {
                        e.preventDefault();
                        submit();
                      }
                    }}
                  />
                  </div>
                  <button
                    type="submit"
                    aria-label="发送消息"
                    disabled={(!draft.trim() && pendings.length === 0) || send.isPending}
                    className="pressable flex shrink-0 items-center justify-center rounded-full text-white disabled:opacity-30"
                    style={{ width: 45, height: 45, background: "var(--accent)" }}
                  >
                    <ArrowUp size={19} strokeWidth={2.6} />
                  </button>
                </form>
                )}</DraftFields>
              </div>
            </>
        </div>
      </div>

      {/* Mobile sidebar drawer (CEO, 2026-12-16): no solid panel
          background and no uniform backdrop blur. A FIXED full-screen
          layer carries the same 8-layer progressive blur as the
          composer bottom, rotated horizontal — weakest at the left
          edge, strongest at the right — plus the 0→30% colour
          gradient, with every radius scaled by the drawer's open
          progress (see the layer's own comment). The aside itself
          keeps its 320px width and position and slides over the
          blur. Fully removed from layout on lg; desktop sidebar is
          untouched. */}
      <div
        className="fixed inset-0 z-40 lg:hidden"
        style={{
          visibility: drawerOpen || drawerDrag != null || drawerClosing ? "visible" : "hidden",
          pointerEvents: drawerOpen ? "auto" : "none",
        }}
        aria-hidden={!drawerOpen && drawerDrag == null && !drawerClosing}
      >
        <button
          type="button"
          aria-label="关闭侧边栏"
          className="overlay-backdrop absolute inset-0 h-full w-full cursor-default"
          style={{
            backgroundColor: "transparent",
            touchAction: "pan-y",
          }}
          onPointerDown={(e) => {
            if (e.isPrimary) backdropPressRef.current = { x: e.clientX, y: e.clientY, moved: false };
          }}
          onPointerMove={trackBackdropPress}
          onPointerUp={trackBackdropPress}
          onClick={(e) => {
            // A browser can synthesize a click after a short drag.
            if (e.detail === 0 || !backdropPressRef.current?.moved) closeDrawer();
          }}
          onTouchStart={onSwipeStart}
          onTouchMove={onSwipeMove}
          onTouchEnd={onSwipeEnd}
          onTouchCancel={onSwipeCancel}
        />
        {/* Full-screen horizontal progressive blur (CEO spec,
            2026-12-16): the layer is FIXED over the whole screen —
            it never translates with the drawer. Its strength is
            driven by the drawer's open progress (progress =
            1 − drawerOffset/drawerW, computed from the same state
            that positions the aside): closed → every radius is 0
            (no blur at all); fully open → the nominal curve 5 …
            30px left→right (ease-in curve 5/7/10/13.5/17.5/21.5/
            25.5/30 — CEO raised the floor 0.5 → 5px 2026-12-16 so
            even the left edge reads blurred; layers stack, so the
            effective right-edge radius is roughly the
            root-sum-square ≈52px, not the nominal 30px).
            While dragging, drawerDrag feeds drawerOffset directly,
            so the radii track the finger in the same render. On
            release / programmatic open-close the aside animates via
            its CSS transition and each layer's backdrop-filter (and
            the colour overlay's opacity) transitions with the SAME
            duration and easing — both are linear in the same eased
            parameter, so radius = nominal × (1 − offset/drawerW)
            holds on every frame of the animation. Eight equal bands
            span the FULL screen width; masks feather across
            neighbouring bands so no seams show. pointer-events-none
            throughout, and the wrapping container hides the layer
            once the drawer is fully closed. */}
        <div aria-hidden className="pointer-events-none absolute inset-0">
          {[5, 7, 10, 13.5, 17.5, 21.5, 25.5, 30].map((radius, i) => {
            const band = viewportW / 8;
            const feather = band * 1.5;
            const start = i * band;
            const end = (i + 1) * band;
            const mask =
              i === 7
                ? `linear-gradient(to right, transparent ${start - feather}px, black ${start}px, black 100%)`
                : `linear-gradient(to right, transparent ${start - feather}px, black ${start}px, black ${end}px, transparent ${end + feather}px)`;
            const scaled = radius * drawerProgress;
            return (
              <div
                key={radius}
                className="absolute inset-0"
                style={{
                  backdropFilter: `blur(${scaled}px)`,
                  WebkitBackdropFilter: `blur(${scaled}px)`,
                  transition:
                    drawerDrag != null
                      ? "none"
                      : `backdrop-filter ${drawerSlideTiming}, -webkit-backdrop-filter ${drawerSlideTiming}`,
                  maskImage: mask,
                  WebkitMaskImage: mask,
                }}
              />
            );
          })}
          {/* Colour gradient over the blur: 0% at the weak edge →
              ~50% window-bg at the strong edge across the full
              screen width (CEO raised the sidebar cap 30% → 50%
              2026-12-16; the composer bottom overlay stays ~30%);
              its opacity scales with the same progress, so closed
              means no tint either. */}
          <div
            className="absolute inset-0"
            style={{
              background:
                "linear-gradient(to right, transparent 0%, color-mix(in srgb, var(--window-bg) 50%, transparent) 100%)",
              opacity: drawerProgress,
              transition: drawerDrag != null ? "none" : `opacity ${drawerSlideTiming}`,
            }}
          />
        </div>
        <aside
          className="absolute right-0 top-0 h-full"
          style={{
            width: drawerW,
            transform: `translateX(${drawerOffset}px)`,
            transition: drawerDrag != null ? "none" : `transform ${drawerSlideTiming}`,
            touchAction: "pan-y",
          }}
          onTouchStart={onSwipeStart}
          onTouchMove={onSwipeMove}
          onTouchEnd={onSwipeEnd}
          onTouchCancel={onSwipeCancel}
        >
          {/* The progressive blur itself is the fixed full-screen
              layer just before this aside (strength driven by the
              drawer's open progress); the aside carries only the
              content, floating over it. */}
          <div className="relative h-full">{mobileSidebar}</div>
        </aside>
      </div>

      {/* Overlays — every close goes through the fade-out path and every
          backdrop carries .overlay-backdrop, so the dim is bound to the
          open state only and never to pointer position. */}
      {menu && (
        <ContextMenu menu={menu} onClose={closeMenu} closing={closingOverlays.has("menu")} />
      )}
      {detailTask && (
        <TaskDetails
          key={detailTask.id}
          task={detailTask}
          members={data.members}
          messages={visibleMessages}
          onClose={() => setDetailTaskId(null)}
          onRework={startRework}
          expandOrigin={expandOrigins.task ?? null}
        />
      )}
      {liveViewer && (
        <MediaViewer
          media={liveViewer.media}
          galleryItems={liveViewer.gallery}
          onClose={closeViewer}
          closing={closingOverlays.has("viewer")}
          expandOrigin={expandOrigins.viewer ?? null}
        />
      )}
      {fullTextMessage && (
        <FullTextSheet
          message={fullTextMessage}
          senderName={
            (fullTextMessage.senderId != null
              ? data.members.find((m) => m.id === fullTextMessage.senderId)?.name
              : undefined) ?? "消息全文"
          }
          names={data.members.map((m) => m.name)}
          onClose={closeFullText}
          closing={closingOverlays.has("fulltext")}
          expandOrigin={expandOrigins.fulltext ?? null}
        />
      )}
      {promptMessageId != null && (
        <PromptArchiveSheet
          key={promptMessageId}
          messageId={promptMessageId}
          onClose={closePromptArchive}
          closing={closingOverlays.has("prompt")}
          onNotify={showToast}
        />
      )}
      {liveMember && (
        <MemberSheet
          key={liveMember.id}
          member={liveMember}
          onClose={closeMemberSheet}
          closing={closingOverlays.has("member")}
          expandOrigin={expandOrigins.member ?? null}
        />
      )}
      {addOpen && (
        <AddMemberSheet
          onClose={closeAddSheet}
          closing={closingOverlays.has("add")}
          expandOrigin={expandOrigins.add ?? null}
        />
      )}
      {settingsOpen && (
        <SettingsSheet
          state={data}
          onClose={closeSettingsSheet}
          closing={closingOverlays.has("settings")}
          expandOrigin={expandOrigins.settings ?? null}
        />
      )}
      {taskBoardOpen && (
        <TaskBoardSheet
          members={data.members}
          onClose={closeTaskBoard}
          closing={closingOverlays.has("taskboard")}
          expandOrigin={expandOrigins.taskboard ?? null}
          onOpenTask={openTaskDetails}
        />
      )}
      {gmNotice && (
        <Sheet title="提示" onClose={closeGmNotice} closing={closingOverlays.has("gmnotice")}>
          <p className="flex items-start gap-2 pt-1 text-sm leading-relaxed">
            <Info size={16} className="mt-0.5 shrink-0" style={{ color: "var(--accent)" }} />
            {gmNotice}
          </p>
          <button
            type="button"
            className="mt-5 w-full rounded-full py-2.5 text-sm font-semibold text-white"
            style={{ background: "var(--accent)", minHeight: 44 }}
            onClick={closeGmNotice}
          >
            知道了
          </button>
        </Sheet>
      )}
      {toast && (
        <div
          className="fade-in pointer-events-none fixed inset-x-0 bottom-24 z-[90] flex justify-center"
          role="status"
        >
          {/* Frosted glass (CEO, 2026-12-14): a translucent
              surface-tinted pill over a strong backdrop blur, so
              the pill reads clearly over chat content in BOTH
              colour schemes — light scheme gets a milky white
              glass with dark text, dark scheme a dark glass with
              light text, via the theme tokens. Corner radius is
              FIXED at 18px — exactly half the single-line height
              (7px padding + 20px line + 7px padding + 2px border
              = 36px) — so a one-line toast renders as a capsule
              while a multi-line one grows into a rounded
              rectangle with the same corners (CEO, 2026-12-14);
              never rounded-full, which would stretch the radius
              with the height. */}
          <span
            className="max-w-[92vw] text-center text-sm font-medium"
            style={{
              background: "color-mix(in srgb, var(--surface) 62%, transparent)",
              color: "var(--text)",
              border: "1px solid var(--border)",
              borderRadius: 18,
              padding: "7px 16px",
              lineHeight: "20px",
              backdropFilter: "blur(18px) saturate(1.6)",
              WebkitBackdropFilter: "blur(18px) saturate(1.6)",
              boxShadow: "0 8px 28px rgba(0, 0, 0, 0.22)",
            }}
          >
            {toast}
          </span>
        </div>
      )}
      {diagEnabled && <DiagnosticsPanel />}
    </div>
  );
}
