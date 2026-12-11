// Muse 控制台 — a turn-based group-chat console in the iOS Messages style.
// The CEO (right side) directs Muse (总经理) and pulled-in AI tools (left
// side). The app is a faithful ledger: it never speaks for anyone — every
// message was posted by the CEO in the composer or relayed verbatim by the
// GM through the member-post actions.

import {
memo,
useCallback,
useEffect, useLayoutEffect, useMemo, useRef,
useState,
type FormEvent,
  type PointerEvent as RPointerEvent,
  type RefObject,
  type TouchEvent as RTouchEvent,
type ReactNode
} from "react";
import { createPortal } from "react-dom";
import { marked } from "marked";
import DOMPurify from "dompurify";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { SafeAreaTopScrim, fileToBase64 } from "@hatch/space-sdk/client";
import { actionFields } from "@hatch/space-sdk/fields" with { type: "macro" };
import {
ArrowDown,
ArrowUp,
AtSign,
Ban,
ChevronDown,
ChevronRight,
CircleCheck,
CircleHelp,
Coins,
Copy,
Download,
Eye,
FileText,
Globe,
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
import { attachChatOverscroll } from "./chatOverscroll";
import { clipboardFiles } from "./clipboardFiles";
import { prepareMemberImage } from "./memberImage";
import { APP_VERSION } from "../../server/src/version";
import type { Actions } from "../../server/src/actions";
import logoMuse from "./assets/logo-muse.svg";
import logoGemini from "./assets/logo-gemini.svg";
import logoFal from "./assets/logo-fal.png";
import logoMinimax from "./assets/logo-minimax.png";
import logoChatgpt from "./assets/logo-chatgpt.svg";
import logoDeepseek from "./assets/logo-deepseek.svg";
import logoDoubao from "./assets/logo-doubao.png";
import logoBilibili from "./assets/logo-bilibili.svg";
import avatarAssistantDefault from "./assets/avatar-assistant.webp";

const FIELDS = actionFields<typeof Actions>();

type State = ApiResponse<typeof api, "getState">;

/* --------------------- last-state cache (task 102) -----------------------
   Why 「正在进入群聊…」 used to sit on screen for seconds: the app
   rendered NOTHING until the first getState resolved, and that fetch
   is the heaviest one the console makes (50 messages, 60 tasks,
   every media/avatar/cover blob URL, two lazy server sweeps, ~300KB
   of JSON) — on a phone WebView that round-trip plus the first
   render of the full stream is seconds, all of it behind a bare
   loading line. The fix is cache-first rendering: every successful
   state fetch is persisted to localStorage, and the next open seeds
   the query with it as initialData, so the chat paints immediately
   from the last known state while the real fetch refreshes it in the
   background (the query is stale on arrival, so the refresh starts
   at once and lands like any poll update — new rows stagger in,
   changed cards move, nothing flashes). The loading screen now only
   ever appears on the very first open of an install, before any
   cache exists. The cache is best-effort: quota errors, private
   mode and corrupt JSON all fall back to the plain first fetch. */
const STATE_CACHE_KEY = "muse-console-state-v2";
type StateCacheEntry = { savedAt: number; state: State };
let stateCacheMemo: StateCacheEntry | null | undefined;
function readStateCache(): StateCacheEntry | null {
  if (stateCacheMemo !== undefined) return stateCacheMemo;
  stateCacheMemo = null;
  try {
    const raw = window.localStorage.getItem(STATE_CACHE_KEY);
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
    const entry: StateCacheEntry = { savedAt: Date.now(), state };
    window.localStorage.setItem(STATE_CACHE_KEY, JSON.stringify(entry));
    stateCacheMemo = entry;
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

/* ------------------------- GM assistant identity ------------------------- */
// On-duty assistants (CEO, 2026-12-10) are temporary agents spawned
// per CEO message — not group members: they never join the roster,
// the @ picker, or the profile sheets. A row an assistant carried
// keeps the GM's member id and adds an assistant number; it renders
// under the assistant identity instead — the one shared assistant
// avatar (state.assistantAvatarUrl, falling back to the bundled
// default below) and, since task 90, an English name instead of
// 「Muse总经理助理<号>」: each number maps deterministically to one
// word from the pool below (periodic-table element names and physics
// / chemistry / astronomy terms), and the title is 总经理特助. The
// server (server/src/actions.ts) carries an identical copy of this
// pool and formula — keep the two in sync, or the same assistant
// would show different names in different places. The stride of 31
// over the 72-word pool (coprime) walks every word before repeating,
// so neighbouring numbers never share a name. Rows without a number
// (the GM himself, real members, all history) render exactly as
// before.
const ASSISTANT_DEPARTMENT = "总经办";
const ASSISTANT_TITLE = "总经理特助";

const ASSISTANT_NAME_POOL = [
  "Helium", "Photon", "Lithium", "Nebula", "Carbon", "Quasar",
  "Neon", "Entropy", "Silicon", "Aurora", "Sulfur", "Neutron",
  "Argon", "Proton", "Titanium", "Electron", "Vanadium", "Pulsar",
  "Chromium", "Quantum", "Cobalt", "Plasma", "Nickel", "Corona",
  "Copper", "Eclipse", "Zinc", "Comet", "Krypton", "Meteor",
  "Zirconium", "Orbit", "Silver", "Zenith", "Indium", "Solstice",
  "Xenon", "Equinox", "Osmium", "Galaxy", "Iridium", "Cosmos",
  "Platinum", "Asteroid", "Tungsten", "Supernova", "Radon", "Horizon",
  "Boron", "Meridian", "Aluminum", "Parallax", "Phosphorus", "Spectrum",
  "Prism", "Vortex", "Flux", "Quanta", "Isotope", "Catalyst",
  "Molecule", "Crystal", "Magnet", "Kelvin", "Hertz", "Pascal",
  "Joule", "Ampere", "Vector", "Ion", "Mercury", "Nova",
];

function assistantDisplayName(no: number): string {
  const idx =
    (((no - 1) * 31) % ASSISTANT_NAME_POOL.length + ASSISTANT_NAME_POOL.length) %
    ASSISTANT_NAME_POOL.length;
  return ASSISTANT_NAME_POOL[idx] ?? "Helium";
}

/** The assistant number a row renders under, or null for a plain member/GM row. */
function rowAssistantNo(
  sender: Member | undefined,
  assistantNo: number | null | undefined,
): number | null {
  return sender?.role === "gm" ? (assistantNo ?? null) : null;
}

function AssistantAvatar({
  url,
  size = 36,
}: {
  url: string | null;
  size?: number;
}) {
  return (
    <img
      src={url ?? avatarAssistantDefault}
      alt=""
      draggable={false}
      className="long-press-target shrink-0 select-none rounded-full object-cover"
      style={{
        width: size,
        height: size,
        background: "var(--surface-2)",
        border: "1px solid var(--border)",
      }}
    />
  );
}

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
    ta.focus();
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

function useLongPress(onLongPress: (clientX: number, clientY: number) => void) {
  const timerRef = useRef<number | null>(null);
  const startRef = useRef<{ x: number; y: number } | null>(null);
  const firedAtRef = useRef(0);
  const callbackRef = useRef(onLongPress);
  callbackRef.current = onLongPress;

  const cancel = useCallback(() => {
    if (timerRef.current != null) {
      window.clearTimeout(timerRef.current);
      timerRef.current = null;
    }
    startRef.current = null;
  }, []);

  useEffect(() => cancel, [cancel]);

  const start = useCallback(
    (x: number, y: number, pointerType: string) => {
      if (
        pointerType === "mouse" &&
        typeof window !== "undefined" &&
        window.innerWidth >= 1024
      ) {
        return;
      }
      if (timerRef.current != null) return;
      startRef.current = { x, y };
      timerRef.current = window.setTimeout(() => {
        timerRef.current = null;
        const s = startRef.current;
        startRef.current = null;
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
        callbackRef.current(s.x, s.y);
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
      start(e.clientX, e.clientY, e.pointerType);
    },
    onPointerMove: (e: React.PointerEvent) => {
      move(e.clientX, e.clientY);
    },
    onPointerUp: () => cancel(),
    onPointerCancel: () => cancel(),
    onPointerLeave: () => cancel(),
    onTouchStart: (e: RTouchEvent) => {
      const t = e.touches[0];
      if (t) start(t.clientX, t.clientY, "touch");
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

/* --------------------- viewer image long-press menu ---------------------- */
// In the media viewer — which always shows the complete original, both
// for a plain image tap and for the 「查看原图」 entry — a ~500ms press
// opens the app's context menu at the press point, carrying the
// 「下载图片」 item (see MediaViewer). Gesture arbitration: moving more
// than the tolerance cancels the press (a pan or scroll wins), a
// second finger cancels it outright (pinch zoom wins), and once the
// press has fired, the click the finger lift leaves behind is
// swallowed so it cannot also close the viewer or trigger anything
// underneath. Desktop mice keep their existing behaviour (the native
// right-click menu is untouched); the press is touch-driven, with the
// same phone-width mouse simulation the context-menu long press
// allows.
function useViewerImageLongPress(onFire: (x: number, y: number) => void) {
  const timerRef = useRef<number | null>(null);
  const startRef = useRef<{ x: number; y: number } | null>(null);
  const pointersRef = useRef(new Set<number>());
  const firedAtRef = useRef(0);
  const callbackRef = useRef(onFire);
  callbackRef.current = onFire;

  const cancel = useCallback(() => {
    if (timerRef.current != null) {
      window.clearTimeout(timerRef.current);
      timerRef.current = null;
    }
    startRef.current = null;
  }, []);

  useEffect(() => cancel, [cancel]);

  const start = useCallback((x: number, y: number, pointerType: string) => {
    if (
      pointerType === "mouse" &&
      typeof window !== "undefined" &&
      window.innerWidth >= 1024
    ) {
      return;
    }
    if (timerRef.current != null) return;
    startRef.current = { x, y };
    timerRef.current = window.setTimeout(() => {
      timerRef.current = null;
      const s = startRef.current;
      startRef.current = null;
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
      callbackRef.current(s.x, s.y);
    }, LONG_PRESS_MS);
  }, []);

  const move = useCallback(
    (x: number, y: number) => {
      const s = startRef.current;
      if (!s || timerRef.current == null) return;
      if (Math.hypot(x - s.x, y - s.y) > LONG_PRESS_TOLERANCE) cancel();
    },
    [cancel],
  );

  const pressHandlers = {
    onPointerDown: (e: RPointerEvent) => {
      pointersRef.current.add(e.pointerId);
      // A second finger means a pinch: the zoom gesture wins outright.
      if (pointersRef.current.size > 1) {
        cancel();
        return;
      }
      start(e.clientX, e.clientY, e.pointerType);
    },
    onPointerMove: (e: RPointerEvent) => {
      move(e.clientX, e.clientY);
    },
    onPointerUp: (e: RPointerEvent) => {
      pointersRef.current.delete(e.pointerId);
      cancel();
    },
    onPointerCancel: (e: RPointerEvent) => {
      pointersRef.current.delete(e.pointerId);
      cancel();
    },
    onPointerLeave: (e: RPointerEvent) => {
      pointersRef.current.delete(e.pointerId);
      cancel();
    },
    onTouchStart: (e: RTouchEvent) => {
      if (e.touches.length > 1) {
        cancel();
        return;
      }
      const t = e.touches[0];
      if (t) start(t.clientX, t.clientY, "touch");
    },
    onTouchMove: (e: RTouchEvent) => {
      if (e.touches.length > 1) {
        cancel();
        return;
      }
      const t = e.touches[0];
      if (t) move(t.clientX, t.clientY);
    },
    onTouchEnd: () => cancel(),
    onTouchCancel: () => cancel(),
  };

  // Capture-phase click guard for the whole viewer: when the long
  // press just fired, swallow the click the finger lift produces
  // before it can reach the close button or anything else.
  const guardClickCapture = (e: React.MouseEvent) => {
    if (firedAtRef.current !== 0 && Date.now() - firedAtRef.current < 500) {
      e.preventDefault();
      e.stopPropagation();
      firedAtRef.current = 0;
    }
  };

  return { pressHandlers, guardClickCapture };
}

// Saves the viewer's original image through the browser's own save
// capability. An a[download] click alone does not actually save on
// mobile browsers (iOS Safari ignores it), so the primary path is the
// Web Share API with a File: the system share sheet offers the native
// 「保存图像 / 存储到相册」 entry. navigator.share must be invoked from
// inside the user-gesture task, so MediaViewer prefetches the File
// when the viewer opens and the menu item's onSelect (which runs
// synchronously in the menu button's click handler) hands that ready
// File straight to shareImageFile — no await sits between the tap and
// the share call. Fallbacks, in order: a[download] on the File's
// object URL (the desktop path), then opening the original's direct
// URL. Every outcome is reported honestly through onNotify — a
// cancelled share sheet stays silent, and a failure says so.
type FileShareNavigator = Navigator & {
  canShare?: (data: { files: File[] }) => boolean;
  share?: (data: { files: File[] }) => Promise<void>;
};

async function fetchImageFile(media: Media): Promise<File | null> {
  if (!media.url) return null;
  try {
    const res = await fetch(media.url);
    if (!res.ok) return null;
    const blob = await res.blob();
    return new File([blob], media.name || "image", {
      type: blob.type || media.mime || "image/png",
    });
  } catch {
    return null;
  }
}

function canShareImageFile(file: File): boolean {
  const nav = navigator as FileShareNavigator;
  try {
    return (
      typeof nav.canShare === "function" &&
      typeof nav.share === "function" &&
      nav.canShare({ files: [file] })
    );
  } catch {
    return false;
  }
}

// Invokes the system share sheet for the image file. Returns true when
// the sheet was invoked; a non-abort failure falls back to a plain
// download of the same File.
function shareImageFile(
  file: File,
  onNotify?: (text: string) => void,
): boolean {
  if (!canShareImageFile(file)) return false;
  const nav = navigator as FileShareNavigator;
  void nav.share!({ files: [file] }).then(
    () => onNotify?.("已保存"),
    (err: unknown) => {
      // The user dismissed the sheet — not a failure, stay silent.
      if (err instanceof DOMException && err.name === "AbortError") return;
      downloadImageFile(file, onNotify);
    },
  );
  return true;
}

// a[download] hand-off for a ready File (desktop path, and the
// fallback when file sharing is unavailable or itself fails).
function downloadImageFile(file: File, onNotify?: (text: string) => void) {
  try {
    const objectUrl = URL.createObjectURL(file);
    const a = document.createElement("a");
    a.href = objectUrl;
    a.download = file.name || "image";
    document.body.appendChild(a);
    a.click();
    a.remove();
    window.setTimeout(() => URL.revokeObjectURL(objectUrl), 4000);
    onNotify?.("已开始下载");
  } catch {
    onNotify?.("保存失败，请重试");
  }
}

// The 「下载图片」 menu item's action. With the prefetched File ready,
// the share sheet is invoked synchronously inside the click task,
// keeping the gesture chain the Web Share API requires; if the fetch
// is somehow still in flight, it is awaited first (a same-origin fetch
// lands well inside the browser's transient-activation window).
function saveOriginalImage(
  media: Media,
  readyFile: File | null,
  pendingFile: Promise<File | null> | null,
  onNotify?: (text: string) => void,
) {
  if (readyFile) {
    if (shareImageFile(readyFile, onNotify)) return;
    downloadImageFile(readyFile, onNotify);
    return;
  }
  void (async () => {
    const file =
      (pendingFile ? await pendingFile : null) ?? (await fetchImageFile(media));
    if (!file) {
      if (media.url) {
        window.open(media.url, "_blank", "noopener,noreferrer");
        onNotify?.("已打开原图");
      } else {
        onNotify?.("保存失败，请重试");
      }
      return;
    }
    if (shareImageFile(file, onNotify)) return;
    downloadImageFile(file, onNotify);
  })();
}

/* --------------------------------- avatar --------------------------------- */

function Avatar({
  member,
  size = 36,
}: {
  member: Member;
  size?: number;
}) {
  // The CEO's own uploaded photo.
  if (member.avatarUrl) {
    return (
      <img
        src={member.avatarUrl}
        alt={member.name}
        draggable={false}
        className="long-press-target shrink-0 select-none rounded-full object-cover"
        style={{ width: size, height: size, background: "var(--surface-2)" }}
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
        className="long-press-target flex shrink-0 select-none items-center justify-center overflow-hidden rounded-full"
        style={{
          width: size,
          height: size,
          background: "#ffffff",
          border: "1px solid var(--border)",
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
      className="long-press-target flex shrink-0 select-none items-center justify-center rounded-full font-semibold text-white"
      style={{
        width: size,
        height: size,
        background: `linear-gradient(180deg, ${member.color}, ${member.color}cc)`,
        fontSize: size * 0.42,
      }}
    >
      {member.initials}
    </div>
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
        onOpen(member, captureExpandOrigin(e.currentTarget));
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

function buildMarkdownHtml(body: string, names: string[]): string {
  const parsed = marked.parse(escapeRawHtml(body), { gfm: true, breaks: true });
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
  members,
  onAccentBg,
}: {
  body: string;
  members: Member[];
  onAccentBg: boolean;
}): ReactNode {
  // Depend on the member NAMES only, never the members array identity:
  // every getState that changes any member field (status, active task)
  // ships a fresh array, and keying the parse on it re-ran
  // marked+DOMPurify for every visible bubble on every poll update —
  // a main-thread stall that read as the app freezing, then suddenly
  // refreshing (2026-12-11). Names change only when the roster does.
  const namesKey = members.map((m) => m.name).join("\u0000");
  const html = useMemo(() => {
    const names = ["所有人", ...namesKey.split("\u0000")]
      .filter(Boolean)
      .sort((a, b) => b.length - a.length);
    return buildMarkdownHtml(body, names);
  }, [body, namesKey]);
  // Preserve the text nodes while the menu opens and closes, so stored
  // ranges and active selections survive those renders.
  const markup = useMemo(() => ({ __html: html }), [html]);
  return (
    <div
      className={`md-body${onAccentBg ? " md-on-accent" : ""}`}
      dangerouslySetInnerHTML={markup}
    />
  );
}, (prev, next) =>
  prev.body === next.body &&
  prev.onAccentBg === next.onAccentBg &&
  prev.members.map((m) => m.name).join("\u0000") ===
    next.members.map((m) => m.name).join("\u0000"),
);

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
  onSelect: () => void;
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
        {menu.items.map((item, i) => (
          <button
            key={i}
            type="button"
            role="menuitem"
            className="pressable flex w-full items-center gap-2.5 px-3.5 text-left text-[15px]"
            style={{
              minHeight: 42,
              color: item.danger ? "var(--red)" : "var(--text)",
            }}
            onClick={() => {
              onClose();
              item.onSelect();
            }}
          >
            <span className="flex w-5 shrink-0 items-center justify-center" style={{ color: item.danger ? "var(--red)" : "var(--dim-2)" }}>
              {item.icon}
            </span>
            {item.label}
          </button>
        ))}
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
function TaskCard({ task, members, onOpen, onRework }: {
  task: Task;
  members: Member[];
  onOpen: (taskId: number) => void;
  onRework: (task: Task) => void;
}) {
  const assignee = members.find((m) => m.id === task.assigneeId);
  // A GM-self-run task an assistant carried shows the assistant as its
  // handler; member-run tasks keep the member's own name regardless.
  const assistantNo = rowAssistantNo(assignee, task.assistantNo);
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
          ? assistantNo != null
            ? `${assistantDisplayName(assistantNo)} · ${ASSISTANT_DEPARTMENT}`
            : `${assignee.name} · ${assignee.department}`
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
}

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
// bottom drawer on mobile, so it slides the same way.
const SHEET_SLIDE_OPEN_MS = 360;
const SHEET_SLIDE_CLOSE_MS = 280;
function isBottomSheetViewport(): boolean {
  return (
    typeof window !== "undefined" &&
    window.matchMedia("(max-width: 639.98px)").matches
  );
}

// The tapped element's rect (+ its corner radius), captured at click
// time and handed to the sheet it opens.
type ExpandOrigin = {
  left: number;
  top: number;
  width: number;
  height: number;
  radius: number;
};

function captureExpandOrigin(el: Element | null | undefined): ExpandOrigin | null {
  if (!el) return null;
  const rect = el.getBoundingClientRect();
  if (!rect.width || !rect.height) return null;
  const radius = Number.parseFloat(getComputedStyle(el).borderTopLeftRadius) || 0;
  return {
    left: rect.left,
    top: rect.top,
    width: rect.width,
    height: rect.height,
    // rounded-full computes to a huge radius; the visible corner is
    // capped by half the smaller side.
    radius: Math.min(radius, rect.width / 2, rect.height / 2),
  };
}

function expandFrames(panel: HTMLElement, origin: ExpandOrigin): Keyframe[] | null {
  const target = panel.getBoundingClientRect();
  if (!target.width || !target.height) return null;
  if (origin.top + origin.height <= 0 || origin.top >= window.innerHeight) return null;
  const x = origin.left + (origin.width - target.width) / 2 - target.left;
  const y = origin.top + (origin.height - target.height) / 2 - target.top;
  const sx = origin.width / target.width;
  const sy = origin.height / target.height;
  const cs = getComputedStyle(panel);
  const endRadius =
    `${cs.borderTopLeftRadius} ${cs.borderTopRightRadius} ` +
    `${cs.borderBottomRightRadius} ${cs.borderBottomLeftRadius}`;
  return [
    {
      transform: `translate(${x}px, ${y}px) scale(${sx}, ${sy})`,
      // Counter-scaled so the visible corner matches the tapped
      // element's radius at the start, then morphs to the panel's.
      borderRadius: `${origin.radius / sx}px / ${origin.radius / sy}px`,
      boxShadow: TASK_PANEL_SHADOW_TRANSPARENT,
      opacity: 1,
    },
    { transform: "none", borderRadius: endRadius, boxShadow: TASK_PANEL_SHADOW, opacity: 1 },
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
// task-board bottom drawers) the panel instead slides up from below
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
    animations.current = [
      panel.animate(frames, {
        duration: slideFromBottom ? SHEET_SLIDE_OPEN_MS : EXPAND_OPEN_MS,
        easing: EXPAND_EASING,
      }),
      ...(!slideFromBottom && contentRef.current
        ? [
            contentRef.current.animate([{ opacity: 0 }, { opacity: 1 }], {
              delay: Math.round(150 / 1.5),
              duration: Math.round(200 / 1.5),
              easing: "ease-out",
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
    const frames = slideFromBottom
      ? bottomSlideFrames()
      : expandFrames(panel, origin!);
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
    animations.current.forEach((animation) => animation.cancel());
    const reverseFrames = [...frames].reverse();
    reverseFrames[0] = start;
    animations.current = [
      panel.animate(reverseFrames, {
        duration: slideFromBottom ? SHEET_SLIDE_CLOSE_MS : EXPAND_CLOSE_MS,
        easing: EXPAND_EASING,
        fill: "forwards",
      }),
      ...(!slideFromBottom && contentRef.current
        ? [
            contentRef.current.animate(
              [{ opacity: contentOpacity }, { opacity: 0 }],
              { duration: Math.round(120 / 1.5), fill: "forwards" as FillMode },
            ),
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
  const dialog = useRef<HTMLDialogElement>(null);
  const panel = useRef<HTMLElement>(null);
  const scrim = useRef<HTMLDivElement>(null);
  const content = useRef<HTMLDivElement>(null);
  const animations = useRef<Animation[]>([]);
  const closing = useRef(false);
  const assignee = members.find((member) => member.id === task.assigneeId);
  const assistantNo = rowAssistantNo(assignee, task.assistantNo);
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
          // iOS-like non-linear ease: quick lift-off, long soft settle.
          { duration: EXPAND_OPEN_MS, easing: EXPAND_EASING },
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
      reverseFrames[0] = start;
      animations.current = [
        ...animateTaskPanel(
          surface, modal, reverseFrames,
          [{ backdropFilter }, { backdropFilter: "blur(0px)" }],
          // Same curve family as opening, a touch quicker; the
          // reversed frames fade the shadow alpha back to 0 as the
          // window shrinks into the card.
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
              <div><dt>承接部门</dt><dd>{assistantNo != null ? ASSISTANT_DEPARTMENT : assignee?.department || "暂无记录"}</dd></div>
              <div><dt>承接人</dt><dd>{assistantNo != null ? assistantDisplayName(assistantNo) : assignee?.name ?? (task.assigneeId == null ? "待分派" : "暂无记录")}</dd></div>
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
              <p className="task-details-text">{task.detail.trim() ? task.detail : "暂无任务说明"}</p>
            </section>
            <section className="task-details-section">
              <h3>派发上下文</h3>
              {task.dispatchContext ? (
                <dl className="task-dispatch-context">
                  <div><dt>相关上下文</dt><dd className="task-details-text">{task.dispatchContext.context}</dd></div>
                  <div><dt>员工卡</dt><dd className="task-details-text">{task.dispatchContext.employeeCard}</dd></div>
                  <div><dt>口令集</dt><dd className="task-details-text">{task.dispatchContext.commands}</dd></div>
                  <div><dt>总经理发言</dt><dd className="task-details-text">{task.dispatchContext.gmMessage}</dd></div>
                </dl>
              ) : <p className="task-details-text">暂无记录</p>}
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

type TypingSignal = State["typingSignals"][number];

function TypingIndicator({
  signal,
  member,
  assistantAvatarUrl,
}: {
  signal: TypingSignal;
  member: Member;
  assistantAvatarUrl: string | null;
}) {
  // A signal carrying an assistant number (memberId is the GM's) is
  // the assistant typing, and renders with the shared assistant
  // avatar and name; a member's own signal is unchanged.
  const assistantNo = rowAssistantNo(member, signal.assistantNo);
  const displayName =
    assistantNo != null ? assistantDisplayName(assistantNo) : member.name;
  const displayDeptTitle =
    assistantNo != null
      ? `${ASSISTANT_DEPARTMENT} ${ASSISTANT_TITLE}`
      : `${member.department} ${member.title}`;
  const [phase, setPhase] = useState<"typing" | "paused">("typing");

  useEffect(() => {
    let alive = true;
    let timer = 0;
    // Deterministic per-signal variation: typing stretches land in the
    // 2–4s band, pauses in the 3–4.5s band (never under the 3s floor).
    const typeMs = 2000 + ((signal.id * 733) % 2000);
    const pauseMs = 3000 + ((signal.id * 517) % 1500);
    const cycle = (typing: boolean) => {
      if (!alive) return;
      setPhase(typing ? "typing" : "paused");
      timer = window.setTimeout(
        () => {
          if (!alive) return;
          // No self-retirement: keep alternating until the parent
          // stops rendering this indicator (the member's reply has
          // landed, or the signal hit the safety cap in typingActive).
          cycle(!typing);
        },
        typing ? typeMs : pauseMs,
      );
    };
    cycle(true);
    return () => {
      alive = false;
      window.clearTimeout(timer);
    };
  }, [signal.id]);

  return (
    <div className="fade-in flex justify-start px-3 py-[3px]">
      <div className="mr-2 w-9 shrink-0">
        {assistantNo != null ? (
          <AssistantAvatar url={assistantAvatarUrl} size={36} />
        ) : (
          <Avatar member={member} size={36} />
        )}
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
  );
}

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
try {
  const raw = window.localStorage.getItem(NATURAL_SIZE_STORE_KEY);
  if (raw) {
    for (const [url, size] of Object.entries(JSON.parse(raw) as Record<string, NaturalSize>)) {
      if (size && size.w > 0 && size.h > 0) naturalSizeCache.set(url, size);
    }
  }
} catch { /* storage unavailable: session cache only */ }
function rememberNaturalSize(url: string, size: NaturalSize) {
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

function ImageMedia({ media, onOpen }: { media: Media; onOpen: (media: Media) => void }) {
  const [natural, setNatural] = useState<NaturalSize | null>(() =>
    media.url ? (naturalSizeCache.get(media.url) ?? null) : null,
  );
  const box = mediaBox(natural, 4 / 3);
  return (
    <button
      type="button"
      aria-label={`查看图片 ${media.name}`}
      className="pressable block overflow-hidden rounded-2xl"
      style={{
        border: "1px solid var(--border)",
        lineHeight: 0,
        background: "var(--surface-2)",
        width: box.width,
        maxWidth: "100%",
      }}
      onClick={() => onOpen(media)}
    >
      <span className="relative block w-full" style={{ aspectRatio: String(box.ratio) }}>
        <img
          src={media.url}
          alt={media.name}
          loading="lazy"
          className="absolute inset-0 h-full w-full object-cover"
          onLoad={(e) => {
            const size = {
              w: e.currentTarget.naturalWidth,
              h: e.currentTarget.naturalHeight,
            };
            if (media.url) rememberNaturalSize(media.url, size);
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

function VideoMedia({ media, onOpen }: { media: Media; onOpen: (media: Media) => void }) {
  const [natural, setNatural] = useState<NaturalSize | null>(() =>
    media.url ? (naturalSizeCache.get(media.url) ?? null) : null,
  );
  const box = mediaBox(natural, 16 / 9);
  return (
    <div
      className="relative overflow-hidden rounded-2xl"
      style={{
        border: "1px solid var(--border)",
        lineHeight: 0,
        background: "#000",
        width: box.width,
        maxWidth: "100%",
      }}
    >
      <div className="relative w-full" style={{ aspectRatio: String(box.ratio) }}>
        <video
          src={media.url}
          preload="metadata"
          playsInline
          className="absolute inset-0 h-full w-full object-cover"
          onLoadedMetadata={(e) => {
            const size = {
              w: e.currentTarget.videoWidth,
              h: e.currentTarget.videoHeight,
            };
            if (media.url) rememberNaturalSize(media.url, size);
            setNatural(size);
          }}
        />
      </div>
      <button
        type="button"
        aria-label={`播放视频 ${media.name}`}
        className="absolute inset-0 flex items-center justify-center"
        onClick={() => onOpen(media)}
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

function MediaCard({
  media,
  isCeo,
  onOpen,
}: {
  media: Media;
  isCeo: boolean;
  onOpen: (media: Media) => void;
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
        <audio src={media.url} controls preload="metadata" className="w-full" style={{ height: 36 }} />
      </div>
    ) : (
      <MediaPlaceholder media={media} isCeo={isCeo} />
    );
  }
  return (
    <button
      type="button"
      className="pressable flex items-center gap-2.5 rounded-2xl px-3 py-2.5 text-left"
      style={{
        background: isCeo ? "rgba(10,132,255,0.12)" : "var(--surface)",
        border: "1px solid var(--border)",
        maxWidth: 264,
      }}
      onClick={() => onOpen(media)}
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
}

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
  escalated: "已上报总经理",
  spawn_failed: "派生失败",
  // Written by the program itself (task 100) when a message's spawned
  // assistant reported no stage at all within 3 minutes — the bar
  // shows the failure honestly instead of leaving silent nothing.
  no_response: "特助无响应",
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

// Task 91 + task 111: while a reader's own tap is unfolding/folding a
// stage bar, every AUTOMATIC bottom re-pin in the stream stands down
// until this instant. The one exception is the bar's own expand pin
// (task 111): a reader who was AT the very bottom when they tapped
// expand stays pinned to the bottom through the unfold, so the whole
// stream slides up and the newest message never drops below the fold.
// Tapping a bar near the bottom used to yank the view to the newest
// message through two paths at once: the bar's own pin effect re-ran
// on the `expanded` change, and the task-89 ResizeObserver re-pin
// treated the fold animation's height change as growth to follow.
// The hold covers the fold animation (~520ms) plus the observer's
// debounce (~360ms) with margin; arrival-driven follow behaviour
// outside a toggle is untouched (the stream's main follow positioning
// never consults this — only the re-pin checks do).
let stageToggleHoldUntil = 0;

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
  widthFromChildren = false,
): { tuckPx: number; compact: boolean; bubbleWidth: number } {
  const [size, setSize] = useState({ height: 0, width: 0 });
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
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
  }, [ref, widthFromChildren]);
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

function StageBar({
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
  const sorted = [...events].sort((a, b) => a.id - b.id);
  const first = sorted[0];
  const last = sorted[sorted.length - 1];
  const terminal = last ? STAGE_TERMINAL.has(last.stage) : false;
  const expanded = expandedOverride ?? false;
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
  // Task 111: set by the toggle tap (before the state flips) when the
  // reader is expanding while sitting at the very bottom of the
  // stream; the fold effect then pins scrollTop to the bottom frame
  // by frame for the unfold's duration. Expanding from anywhere else
  // (even near the bottom) keeps the task-91 in-place behaviour.
  const expandPinRef = useRef(false);
  const [detailVisible, setDetailVisible] = useState(expanded);
  useLayoutEffect(() => {
    const region = regionRef.current;
    if (region) region.style.height = expanded ? "auto" : "0px";
    // Mount only: later height changes are the toggle effect's job.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  // The bar itself only grows in when its first stage is fresh (the
  // message was just sent); a historical bar mounting on reload or
  // scroll-back appears settled, with no height animation.
  const [animateMount] = useState(
    () =>
      !terminal &&
      last != null &&
      Date.now() - new Date(last.createdAt).getTime() < 15_000 &&
      // First-open phase: render settled from the start. Latching the
      // animation class here and suppressing it via .chat-initial only
      // postpones it — removing that class releases stage-grow and the
      // bar visibly shrinks then regrows (v0.1.1211-7).
      !(typeof document !== "undefined" && document.querySelector(".chat-initial")),
  );
  useEffect(() => {
    if (terminal) return;
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, [terminal]);
  // Bottom anchoring (CEO 2026-12-10, the key point): when the box
  // extends downward for a NEW ROW, a reader who is at the bottom must
  // stay at the bottom: the whole stream slides up in step with the
  // extension, frame by frame, so the newest content never drops below
  // the fold. The decision is made before the extension gets going
  // (layout effect: the new row is in the DOM but its grid-rows
  // entrance still measures ~0), using the same 160px follow threshold
  // as the rest of the stream; a reader who scrolled up into history
  // is never yanked back. Any real gesture on the scroller cancels
  // the pin at once.
  // Task 91: the pin is for automatic extension ONLY. A run where just
  // `expanded` flipped is the reader's own tap (or the auto-collapse
  // riding an arrival, which the count change already covers): the
  // bar then unfolds/folds in place at the current scroll position —
  // pinning to scrollHeight threw the view to the newest message
  // whenever the bar sat within 160px of the bottom but was not the
  // stream's last element. A toggle moments ago also stands the pin
  // down for a row that lands during the fold (stageToggleHoldUntil).
  const eventCount = sorted.length;
  const prevPinCountRef = useRef(eventCount);
  useLayoutEffect(() => {
    const countChanged = prevPinCountRef.current !== eventCount;
    prevPinCountRef.current = eventCount;
    if (!countChanged) return;
    if (Date.now() < stageToggleHoldUntil) return;
    const root = rootRef.current;
    const scroller = root?.closest("[data-message-scroll-content]")
      ?.parentElement?.parentElement as HTMLElement | null | undefined;
    if (!root || !scroller) return;
    const distance = scroller.scrollHeight - scroller.scrollTop - scroller.clientHeight;
    if (distance >= 160) return;
    let raf = 0;
    let cancelled = false;
    const cancel = () => {
      cancelled = true;
      window.cancelAnimationFrame(raf);
    };
    scroller.addEventListener("touchstart", cancel, { passive: true });
    scroller.addEventListener("wheel", cancel, { passive: true });
    scroller.addEventListener("pointerdown", cancel);
    const until = performance.now() + 640;
    const pin = () => {
      if (cancelled) return;
      scroller.scrollTop = scroller.scrollHeight;
      if (performance.now() < until) raf = window.requestAnimationFrame(pin);
    };
    raf = window.requestAnimationFrame(pin);
    return () => {
      cancel();
      scroller.removeEventListener("touchstart", cancel);
      scroller.removeEventListener("wheel", cancel);
      scroller.removeEventListener("pointerdown", cancel);
    };
  }, [eventCount, expanded]);
  // The fold/unfold itself, in the same pre-paint moment the pin
  // above starts following it, so box, rows, chevron and stream all
  // move as one motion. A mid-animation tap reverses from the
  // height currently on screen, never from an endpoint.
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
      // Task 111, no animation to ride: land straight at the bottom.
      if (expanded && expandPinRef.current) {
        const scroller = rootRef.current?.closest("[data-message-scroll-content]")
          ?.parentElement?.parentElement as HTMLElement | null | undefined;
        if (scroller) scroller.scrollTop = scroller.scrollHeight;
      }
      expandPinRef.current = false;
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
    // Task 111 bottom pin: the reader tapped expand while at the very
    // bottom (newest-message position), so follow the region's growth
    // frame by frame — scrollTop tracks scrollHeight through the
    // whole unfold and the stream slides up as one motion, ending
    // still exactly at the bottom. A real gesture hands the view
    // back at once. Collapse never pins (shrinking content is clamped
    // by the browser and stays at the bottom on its own), and an
    // expand from anywhere above the bottom never reaches here.
    let pinCleanup: (() => void) | null = null;
    if (expanded && expandPinRef.current) {
      const scroller = rootRef.current?.closest("[data-message-scroll-content]")
        ?.parentElement?.parentElement as HTMLElement | null | undefined;
      if (scroller) {
        let raf = 0;
        let cancelled = false;
        const cancel = () => {
          cancelled = true;
          window.cancelAnimationFrame(raf);
        };
        scroller.addEventListener("touchstart", cancel, { passive: true });
        scroller.addEventListener("wheel", cancel, { passive: true });
        scroller.addEventListener("pointerdown", cancel);
        const until = performance.now() + duration + 120;
        const pin = () => {
          if (cancelled) return;
          scroller.scrollTop = scroller.scrollHeight;
          if (performance.now() < until) raf = window.requestAnimationFrame(pin);
        };
        raf = window.requestAnimationFrame(pin);
        pinCleanup = () => {
          cancel();
          scroller.removeEventListener("touchstart", cancel);
          scroller.removeEventListener("wheel", cancel);
          scroller.removeEventListener("pointerdown", cancel);
        };
      }
    }
    expandPinRef.current = false;
    let superseded = false;
    anim.finished
      .then(() => {
        if (superseded) return;
        region.style.height = expanded ? "auto" : "0px";
        anim.cancel();
        innerAnim.cancel();
        if (!expanded) setDetailVisible(false);
      })
      .catch(() => {
        // Cancelled by a reverse tap; that tap's effect owns it now.
      });
    return () => {
      superseded = true;
      pinCleanup?.();
    };
  }, [expanded]);
  if (!first || !last) return null;
  const startMs = new Date(first.createdAt).getTime();
  const endMs = terminal ? new Date(last.createdAt).getTime() : now;
  const totalSecs = Math.max(0, Math.round((endMs - startMs) / 1000));
  // The handling assistant's number, from the newest event that
  // carries one — the bar titles itself with that assistant's name
  // (「Helium · 正在派发」).
  const assistantNo =
    [...sorted].reverse().find((ev) => ev.assistantNo != null)?.assistantNo ?? null;
  const label = STAGE_LABELS[last.stage] ?? last.stage;
  const headerLabel =
    assistantNo != null ? `${assistantDisplayName(assistantNo)} · ${label}` : label;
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
      className={`max-w-full ${animateMount ? "stage-bar-in" : ""}`}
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
              // Task 91: this tap unfolds/folds the bar in place —
              // hold every automatic bottom re-pin (this bar's
              // new-row pin above, the stream's ResizeObserver
              // re-pin and arrival settle check) until the fold
              // animation and the observer's debounce have both run
              // their course.
              stageToggleHoldUntil = Date.now() + 1600;
              // Task 111 (CEO): expanding while the view sits at the
              // very bottom (newest-message position) is the one
              // exception — the interface slides up with the unfold
              // and stays at the bottom. Judged HERE, before the
              // height changes, with the same <=24px "anchored"
              // tolerance the stream uses for bottomAnchored; from
              // anywhere above that, the original in-place logic is
              // untouched.
              if (!expanded) {
                const scroller = rootRef.current?.closest(
                  "[data-message-scroll-content]",
                )?.parentElement?.parentElement as HTMLElement | null | undefined;
                expandPinRef.current =
                  scroller != null &&
                  scroller.scrollHeight - scroller.scrollTop - scroller.clientHeight <= 24;
              } else {
                expandPinRef.current = false;
              }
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
                  className="stage-header-detail mt-0.5 break-words text-xs"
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
                            {ev.detail && stageDetailText(ev.detail) && (
                              <p
                                className="mt-0.5 break-words text-xs"
                                style={{
                                  color:
                                    "color-mix(in srgb, var(--dim) 88%, transparent)",
                                  fontWeight: 300,
                                  lineHeight: 1.45,
                                }}
                              >
                                {stageDetailText(ev.detail)}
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
}

function MessageRow({
  message,
  sender,
  isCeo,
  showName,
  showAvatar,
  task,
  members,
  flash,
  animateIn,
  onOpenMember,
  onAvatarMenu,
  onMessageMenu,
  onOpenMedia,
  onOpenTask,
  onReworkTask,
  onJumpTo,
  stageEvents,
  assistantAvatarUrl,
}: {
  message: Message;
  stageEvents?: StageEvent[];
  assistantAvatarUrl: string | null;
  sender: Member | undefined;
  isCeo: boolean;
  showName: boolean;
  showAvatar: boolean;
  task: Task | undefined;
  members: Member[];
  flash: boolean;
  animateIn: boolean;
  onOpenMember: (member: Member, origin?: ExpandOrigin | null) => void;
  onAvatarMenu: (e: { clientX: number; clientY: number }, member: Member) => void;
  onMessageMenu: (
    e: { clientX: number; clientY: number },
    message: Message,
    selectWord?: () => void,
  ) => void;
  onOpenMedia: (media: Media) => void;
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
    useStageTuck(contentWrapRef, true);
  const touchPressRef = useRef(false);
  const bubbleLongPress = useLongPress((x, y) => {
    const bubble = textBubbleRef.current;
    const range = bubble && messageWordAtPoint(bubble, x, y);
    onMessageMenu(
      { clientX: x, clientY: y },
      message,
      bubble && range ? () => selectMessageWord(bubble, range) : undefined,
    );
  });
  // The entrance animation is latched at mount: this instance plays it
  // only when the row identity is genuinely new (animateIn). The latch
  // keeps the class stable across this instance's re-renders (removing
  // it mid-animation would snap the row), while a remounted instance
  // of an already-entered row latches false and renders settled — the
  // entrance can never replay and flash the row a second time. The
  // animation itself lives on the row root (.msg-in in theme.css), so
  // avatar, name line and content rise and fade as one unit.
  const [animate] = useState(animateIn);
  if (message.kind === "system" || !sender) {
    return (
      <div className={`${animate ? "fade-in " : ""}px-6 py-1.5 text-center`}>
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
  // Assistant-carried rows render under the assistant identity: the
  // shared assistant avatar (a plain image — assistants are not
  // members, so there is no profile to open) and the assistant name
  // line. Everything else about the row is unchanged.
  const assistantNo = rowAssistantNo(sender, message.assistantNo);
  const displayName =
    assistantNo != null ? assistantDisplayName(assistantNo) : sender.name;
  const displayDeptTitle =
    assistantNo != null
      ? `${ASSISTANT_DEPARTMENT} ${ASSISTANT_TITLE}`
      : `${sender.department} ${sender.title}`;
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
      className={`${animate ? "msg-in " : ""}flex px-3 ${isCeo ? "justify-end" : "justify-start"} py-[3px] ${flash ? "flash-ring" : ""}`}
    >
      {!isCeo && (
        <div className="mr-2 w-9 shrink-0">
          {showAvatar ? (
            assistantNo != null ? (
              <AssistantAvatar url={assistantAvatarUrl} size={36} />
            ) : (
              <ChatAvatar member={sender} onOpen={onOpenMember} onMenu={onAvatarMenu} />
            )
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
          className="long-press-target flex w-full min-w-0 flex-col gap-1.5"
          style={{
            alignItems: isCeo ? "flex-end" : "flex-start",
            // Task 96: the bubble layer paints ABOVE the stage bar,
            // whose top edge tucks up under it by half the bubble's
            // height (see useStageTuck / StageBar).
            position: "relative",
            zIndex: 2,
          }}
          {...bubbleLongPress.handlers}
          onPointerDown={(e) => {
            touchPressRef.current = e.pointerType === "touch";
            if (!(e.target as Element).closest("[data-selecting-message]")) {
              bubbleLongPress.handlers.onPointerDown(e);
            }
          }}
          onTouchStart={(e) => {
            touchPressRef.current = true;
            if (!(e.target as Element).closest("[data-selecting-message]")) {
              bubbleLongPress.handlers.onTouchStart(e);
            }
          }}
          onContextMenu={(e) => {
            if (!touchPressRef.current) onMessageMenu(e, message);
          }}
        >
          {isTaskCard ? (
            <TaskCard task={task} members={members} onOpen={onOpenTask} onRework={onReworkTask} />
          ) : (
            <>
              {message.media && (
                <MediaCard media={message.media} isCeo={isCeo} onOpen={onOpenMedia} />
              )}
              {message.body && (
                <div
                  ref={textBubbleRef}
                  className="min-w-0 max-w-full px-3.5 py-2 text-sm leading-snug"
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
                  }}
                >
                  <MarkdownBody body={message.body} members={members} onAccentBg={isCeo} />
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
}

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

function ImageGridCell({
  message,
  flash,
  animateIn,
  onOpenMedia,
  onMessageMenu,
}: {
  message: Message;
  flash: boolean;
  animateIn: boolean;
  onOpenMedia: (media: Media) => void;
  onMessageMenu: (
    e: { clientX: number; clientY: number },
    message: Message,
    selectWord?: () => void,
  ) => void;
}) {
  const media = message.media!;
  const touchPressRef = useRef(false);
  const cellLongPress = useLongPress((x, y) => {
    onMessageMenu({ clientX: x, clientY: y }, message);
  });
  const [animate] = useState(animateIn);
  return (
    <div
      id={`msg-${message.id}`}
      className={`long-press-target relative ${animate ? "msg-in " : ""}${flash ? "flash-ring" : ""}`}
      style={{ aspectRatio: "1", borderRadius: 10 }}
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
        if (!touchPressRef.current) onMessageMenu(e, message);
      }}
    >
      <button
        type="button"
        aria-label={`查看图片 ${media.name}`}
        className="pressable absolute inset-0 block h-full w-full overflow-hidden"
        style={{
          border: "1px solid var(--border)",
          borderRadius: 10,
          background: "var(--surface-2)",
          lineHeight: 0,
          padding: 0,
        }}
        onClick={() => {
          if (media.url) onOpenMedia(media);
        }}
      >
        {media.url ? (
          <img
            src={media.url}
            alt={media.name}
            loading="lazy"
            draggable={false}
            className="absolute inset-0 h-full w-full object-cover"
          />
        ) : (
          <span
            className="flex h-full w-full items-center justify-center px-1.5 text-center text-[11px]"
            style={{ color: "var(--dim)", lineHeight: 1.35 }}
          >
            {media.name}（附件暂不可用）
          </span>
        )}
      </button>
    </div>
  );
}

function ImageGridRow({
  messages,
  sender,
  isCeo,
  showName,
  showAvatar,
  flashId,
  animateIn,
  cellAnimateIn,
  onOpenMember,
  onAvatarMenu,
  onMessageMenu,
  onOpenMedia,
  onJumpTo,
  stageEvents,
  assistantAvatarUrl,
}: {
  messages: Message[];
  sender: Member | undefined;
  isCeo: boolean;
  showName: boolean;
  showAvatar: boolean;
  flashId: number | null;
  animateIn: boolean;
  cellAnimateIn: (message: Message) => boolean;
  onOpenMember: (member: Member, origin?: ExpandOrigin | null) => void;
  onAvatarMenu: (e: { clientX: number; clientY: number }, member: Member) => void;
  onMessageMenu: (
    e: { clientX: number; clientY: number },
    message: Message,
    selectWord?: () => void,
  ) => void;
  onOpenMedia: (media: Media) => void;
  onJumpTo: (id: number) => void;
  stageEvents?: StageEvent[];
  assistantAvatarUrl: string | null;
}) {
  const [animate] = useState(animateIn);
  // Stage-bar tuck (task 96 rework): half the image grid's measured
  // height, same rule as the text-bubble rows.
  const gridWrapRef = useRef<HTMLDivElement>(null);
  const { tuckPx: stageTuck, compact: stageCompact, bubbleWidth: stageBubbleWidth } =
    useStageTuck(gridWrapRef);
  const first = messages[0];
  if (!first || !sender) return null;
  // Same identity chrome as MessageRow: the run's first message heads
  // it (avatar, name line, quote chip); the cells carry the rest.
  const assistantNo = rowAssistantNo(sender, first.assistantNo);
  const displayName =
    assistantNo != null ? assistantDisplayName(assistantNo) : sender.name;
  const displayDeptTitle =
    assistantNo != null
      ? `${ASSISTANT_DEPARTMENT} ${ASSISTANT_TITLE}`
      : `${sender.department} ${sender.title}`;
  const cols = messages.length === 2 || messages.length === 4 ? 2 : 3;
  return (
    <div
      className={`${animate ? "msg-in " : ""}flex px-3 ${isCeo ? "justify-end" : "justify-start"} py-[3px]`}
    >
      {!isCeo && (
        <div className="mr-2 w-9 shrink-0">
          {showAvatar ? (
            assistantNo != null ? (
              <AssistantAvatar url={assistantAvatarUrl} size={36} />
            ) : (
              <ChatAvatar member={sender} onOpen={onOpenMember} onMenu={onAvatarMenu} />
            )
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
        <div
          ref={gridWrapRef}
          className="grid gap-1"
          style={{
            gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))`,
            width: "min(302px, 100%)",
            // Task 96: same upper layer as the text bubble — the
            // stage bar tucks under the image grid too.
            position: "relative",
            zIndex: 2,
          }}
        >
          {messages.map((m) => (
            <ImageGridCell
              key={m.id}
              message={m}
              flash={flashId === m.id}
              animateIn={cellAnimateIn(m)}
              onOpenMedia={onOpenMedia}
              onMessageMenu={onMessageMenu}
            />
          ))}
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
        <div className="ml-2 hidden w-9 shrink-0 lg:block">
          {showAvatar ? (
            <ChatAvatar member={sender} onOpen={onOpenMember} onMenu={onAvatarMenu} />
          ) : null}
        </div>
      )}
    </div>
  );
}

/* ------------------------------- media viewer ------------------------------ */

function MediaViewer({
  media,
  onClose,
  onNotify,
  closing = false,
}: {
  media: Media;
  onClose: () => void;
  onNotify?: (text: string) => void;
  closing?: boolean;
}) {
  // Prefetch the original as a File the moment the viewer opens an
  // image, so the 「下载图片」 menu item can hand it to the system
  // share sheet synchronously inside its click — the gesture chain
  // the Web Share API requires (see saveOriginalImage).
  const fileRef = useRef<File | null>(null);
  const filePromiseRef = useRef<Promise<File | null> | null>(null);
  useEffect(() => {
    fileRef.current = null;
    filePromiseRef.current = null;
    if (media.kind !== "image" || !media.url) return;
    const pending = fetchImageFile(media);
    filePromiseRef.current = pending;
    void pending.then((file) => {
      if (filePromiseRef.current === pending) fileRef.current = file;
    });
  }, [media]);

  // The viewer's own context menu (the same ContextMenu component and
  // styling as the message/member menus), carrying the single
  // 「下载图片」 item. It is rendered inside the viewer's stacking
  // context so it sits above the viewer's backdrop, and it closes
  // through the same ~200ms fade as every other menu. Desktop
  // right-click keeps the native browser menu — no app menu is forced
  // there.
  const [imgMenu, setImgMenu] = useState<MenuState>(null);
  const [imgMenuClosing, setImgMenuClosing] = useState(false);
  const imgMenuTimerRef = useRef<number | null>(null);
  const closeImgMenu = useCallback(() => {
    setImgMenuClosing(true);
    if (imgMenuTimerRef.current != null) {
      window.clearTimeout(imgMenuTimerRef.current);
    }
    imgMenuTimerRef.current = window.setTimeout(() => {
      setImgMenu(null);
      setImgMenuClosing(false);
    }, 200);
  }, []);
  useEffect(
    () => () => {
      if (imgMenuTimerRef.current != null) {
        window.clearTimeout(imgMenuTimerRef.current);
      }
    },
    [],
  );
  const openImgMenu = useCallback(
    (x: number, y: number) => {
      if (imgMenuTimerRef.current != null) {
        window.clearTimeout(imgMenuTimerRef.current);
      }
      setImgMenuClosing(false);
      setImgMenu({
        x,
        y,
        items: [
          {
            label: "下载图片",
            icon: <Download size={16} />,
            onSelect: () =>
              saveOriginalImage(
                media,
                fileRef.current,
                filePromiseRef.current,
                onNotify,
              ),
          },
        ],
      });
    },
    [media, onNotify],
  );
  // Long-pressing the image (~500ms) opens that menu at the press
  // point; see useViewerImageLongPress for the gesture rules.
  const imageLongPress = useViewerImageLongPress(openImgMenu);
  return (
    <div className="fixed inset-0 z-[80] flex items-center justify-center p-4">
      <button
        type="button"
        aria-label="关闭预览"
        className={`overlay-backdrop absolute inset-0 ${closing ? "backdrop-out" : "fade-in"}`}
        style={{ background: "rgba(0,0,0,0.82)", backgroundImage: "none" }}
        onClick={onClose}
      />
      <div
        className={`${closing ? "viewer-out" : "viewer-in"} relative flex max-h-[92dvh] w-full max-w-3xl flex-col items-center`}
        onClickCapture={imageLongPress.guardClickCapture}
      >
        <button
          type="button"
          aria-label="关闭"
          onClick={onClose}
          className="absolute -top-1 right-0 z-10 flex items-center justify-center rounded-full text-white"
          style={{ width: 36, height: 36, background: "rgba(255,255,255,0.18)" }}
        >
          <X size={18} />
        </button>
        {media.kind === "image" && media.url && (
          <img
            src={media.url}
            alt={media.name}
            draggable={false}
            className="long-press-target max-h-[86dvh] w-auto max-w-full select-none rounded-xl object-contain"
            style={{ WebkitTouchCallout: "none" }}
            {...imageLongPress.pressHandlers}
            onContextMenu={(e) => {
              // Touch devices get no system callout/menu here — the
              // long press opens the app's own menu instead. A fine
              // pointer (desktop mouse) keeps its usual right-click
              // menu.
              if (window.matchMedia("(pointer: coarse)").matches) {
                e.preventDefault();
              }
            }}
          />
        )}
        {media.kind === "video" && media.url && (
          <video
            src={media.url}
            controls
            autoPlay
            playsInline
            className="max-h-[86dvh] w-full rounded-xl"
            style={{ background: "#000" }}
          />
        )}
        {media.kind === "audio" && media.url && (
          <div className="w-full max-w-md rounded-2xl p-5" style={{ background: "var(--surface)" }}>
            <p className="mb-3 flex items-center gap-2 text-sm font-medium">
              <FileText size={16} /> {media.name}
            </p>
            <audio src={media.url} controls autoPlay className="w-full" />
          </div>
        )}
        {(media.kind === "file" || !media.url) && (
          <div className="w-full max-w-md rounded-2xl p-5 text-center" style={{ background: "var(--surface)" }}>
            <FileText size={36} className="mx-auto" style={{ color: "var(--accent)" }} />
            <p className="mt-2 break-all text-sm font-medium">{media.name}</p>
            {media.url ? (
              <a
                href={media.url}
                target="_blank"
                rel="noreferrer"
                className="mt-4 inline-block rounded-full px-5 py-2 text-sm font-semibold text-white"
                style={{ background: "var(--accent)", minHeight: 38 }}
              >
                打开文件
              </a>
            ) : (
              <p className="mt-2 text-sm" style={{ color: "var(--dim)" }}>
                附件暂不可用
              </p>
            )}
          </div>
        )}
        {media.kind !== "file" && media.url && (
          <p className="mt-3 max-w-full truncate text-xs text-white/70">{media.name}</p>
        )}
      </div>
      {imgMenu && (
        <ContextMenu menu={imgMenu} onClose={closeImgMenu} closing={imgMenuClosing} />
      )}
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
      onClick={(e) => onOpen(member, captureExpandOrigin(e.currentTarget))}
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

/* --------------------- version capsule + update check --------------------
   CEO 2026-12-11: the sidebar header's old 添加成员 button is gone;
   in its place a grey capsule shows the running app version
   (大.小.月日-当天第几次构建, server/src/version.ts). On every app
   open the capsule asynchronously asks the server (checkForUpdate)
   to read the same file from the GitHub repo's main branch — the
   check runs server-side because the space iframe's CSP blocks the
   client fetching raw.githubusercontent.com directly (the capsule
   never turned blue when the client fetched it itself). When the
   remote version is newer the capsule turns into a blue 更新 button.
   Clicking it calls requestUpdate, which writes an escalation
   waking the GM to git pull + build/publish — the app itself never
   pulls. Any check failure silently keeps the grey capsule.
   Capsule height matches the neighbouring 34px round header
   buttons (CEO, 2026-12-11). */
function VersionCapsule() {
  const [remoteVersion, setRemoteVersion] = useState<string | null>(null);
  const [updateState, setUpdateState] = useState<"idle" | "requesting" | "requested">("idle");

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const r = await api.checkForUpdate({});
        if (!cancelled && r.hasUpdate && r.remoteVersion) {
          setRemoteVersion(r.remoteVersion);
        }
      } catch {
        /* silent: grey capsule stays */
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  if (!remoteVersion) {
    return (
      <span
        className="flex items-center rounded-full px-3.5 text-[13px] font-medium tabular-nums"
        style={{ background: "var(--surface-2)", color: "var(--dim-2)", height: 34 }}
        title={`当前版本 v${APP_VERSION}`}
        aria-label={`当前版本 ${APP_VERSION}`}
      >
        v{APP_VERSION}
      </span>
    );
  }

  return (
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
      className="pressable flex items-center gap-1.5 rounded-full px-3.5 text-[13px] font-semibold text-white tabular-nums"
      style={{ background: "var(--accent)", height: 34, opacity: updateState === "idle" ? 1 : 0.75 }}
      title={`发现新版本 v${remoteVersion}（当前 v${APP_VERSION}），点击更新`}
      aria-label={`更新到新版本 ${remoteVersion}`}
    >
      <RefreshCw size={14} className={updateState === "requesting" ? "animate-spin" : undefined} />
      {updateState === "requested" ? "更新中…" : "更新"}
    </button>
  );
}

function Sidebar({
  state,
  onOpenMember,
  onMemberMenu,
  onAddMember,
  onOpenSettings,
  onCollapse,
  onReworkTask,
  onOpenTask,
  onOpenTaskBoard,
}: {
  state: State;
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
  const prevMemberLayout = useRef(new Map<number, number>());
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
  const memberHitIndex = useCallback((clientY: number): number => {
    const list = memberListRef.current;
    if (!list) return 0;
    const y = clientY - list.getBoundingClientRect().top;
    const ph = list.querySelector<HTMLElement>("[data-member-placeholder]");
    const phTop = ph ? ph.offsetTop : Number.POSITIVE_INFINITY;
    const phShift = ph ? ph.offsetHeight : 0;
    const rows = Array.from(list.querySelectorAll<HTMLElement>("[data-member-row]"));
    for (let i = 0; i < rows.length; i++) {
      const el = rows[i]!;
      const layoutTop = el.offsetTop - (el.offsetTop > phTop ? phShift : 0);
      if (y < layoutTop + el.offsetHeight / 2) return i;
    }
    return rows.length;
  }, []);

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
      const index = memberHitIndex(e.clientY);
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
    const maxShift = memberDrag.h + 24;
    for (const [id, el] of memberRowEls.current) {
      const top = el.offsetTop;
      const prev = prevMemberLayout.current.get(id);
      if (prev != null) {
        const dy = prev - top;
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
      prevMemberLayout.current.set(id, top);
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
        [...memberRowEls.current].map(([id, el]) => [id, el.offsetTop] as const),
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
        border: "1.5px dashed var(--accent)",
        background: "color-mix(in srgb, var(--accent) 7%, transparent)",
      }}
    />
  ) : null;

  return (
    <div className="flex h-full flex-col" style={{ background: "var(--surface)" }}>
      <div className="flex items-center justify-between px-4 pb-1 pt-4">
        <h2 className="text-xl font-bold">成员</h2>
        <div className="flex items-center gap-1.5">
          <VersionCapsule />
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
          className="relative"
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
                style={{ borderBottom: "1px solid var(--border)" }}
              >
                <MemberRow
                  member={m}
                  onOpen={openMemberGuarded}
                  onMenu={onMemberMenu}
                  onPressStart={onMemberPressStart}
                />
              </div>
            </div>
          ))}
          {memberDrag && memberDrag.index >= visibleMembers.length && memberPlaceholder}
        </div>
        {/* 添加成员入口 (CEO 2026-12-11): moved out of the sidebar
            header (version capsule lives there now) to the bottom of
            the member list. */}
        <button
          type="button"
          onClick={(e) => onAddMember(captureExpandOrigin(e.currentTarget))}
          className="pressable flex w-full items-center gap-3 px-4 py-2.5 text-left"
          style={{ minHeight: 52, color: "var(--accent)" }}
        >
          <span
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
                const tAssistantNo = rowAssistantNo(assignee, t.assistantNo);
                return (
                  <div
                    key={t.id}
                    className="relative rounded-2xl px-3 py-2.5"
                    style={{ background: "var(--surface-2)" }}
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
                          ? `${tAssistantNo != null ? assistantDisplayName(tAssistantNo) : assignee.name} 负责`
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
        </div>
      )}
    </div>
  );
}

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
// Dragging (mouse + touch, Pointer Events): a press that moves past
// 7px becomes a drag — the card lifts into a fixed overlay that
// follows the pointer, a dashed placeholder opens at the insertion
// point of the column under the pointer, and the real cards glide out
// of its way via FLIP (measure → invert → play), the iOS-home-screen
// let-way feel. A press without movement is a click and opens the
// task details, like every other task card. Cards carry
// touch-action: none so a touch drag never turns into a column
// scroll; columns still scroll from their headers and gaps, and the
// hovered list auto-scrolls near its edges mid-drag.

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
  useExpandAnimation(panelRef, contentRef, expandOrigin, closing, slideFromBottom);
  const queryClient = useQueryClient();
  const board = useQuery({
    queryKey: ["taskBoard"],
    queryFn: async () => await api.listTaskBoard({}),
  });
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
  const pendingRef = useRef<{
    task: BoardTask;
    pointerId: number;
    startX: number;
    startY: number;
    rect: DOMRect;
  } | null>(null);
  const cardEls = useRef(new Map<number, HTMLDivElement>());
  const listEls = useRef(new Map<BoardStatus, HTMLDivElement>());
  // Previous LAYOUT position per card (offsetTop within its column).
  // offsetTop ignores transforms and column scroll, so only a real
  // placeholder-driven layout shift registers as movement — scroll
  // and in-flight FLIP transforms never feed back into the math.
  const prevLayout = useRef(new Map<number, { status: BoardStatus; top: number }>());
  const lastAutoScrollAt = useRef(0);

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

  const autoScroll = useCallback((x: number, y: number) => {
    // Time-based, capped speed. The old fixed 14px per pointermove
    // fired dozens of times a second, so merely crossing a column's
    // edge zone on the way elsewhere scrolled that column to its end
    // and its cards vanished (task 121). Only the hovered column's
    // list scrolls, and only while the pointer is actually inside
    // it; the board body scrolls only when it is the scroller
    // (narrow layout), never alongside the column lists.
    const now = performance.now();
    const dt = Math.min(50, now - lastAutoScrollAt.current);
    lastAutoScrollAt.current = now;
    if (dt <= 0) return;
    const step = (el: HTMLElement | null) => {
      if (!el || el.scrollHeight <= el.clientHeight + 4) return;
      const r = el.getBoundingClientRect();
      if (x < r.left || x > r.right || y < r.top || y > r.bottom) return;
      const edge = 44;
      const maxStep = (dt / 1000) * 420;
      if (y < r.top + edge) el.scrollTop -= maxStep * (1 - (y - r.top) / edge);
      else if (y > r.bottom - edge) el.scrollTop += maxStep * (1 - (r.bottom - y) / edge);
    };
    const hit = document.elementFromPoint(x, y);
    const colEl = hit instanceof Element ? hit.closest<HTMLElement>("[data-board-column]") : null;
    const list = colEl
      ? (listEls.current.get(colEl.dataset.boardColumn as BoardStatus) ?? null)
      : null;
    if (list && list.scrollHeight > list.clientHeight + 4) step(list);
    else step(bodyRef.current);
  }, []);

  useEffect(() => {
    const onMove = (e: PointerEvent) => {
      const pending = pendingRef.current;
      if (pending && e.pointerId === pending.pointerId) {
        if (Math.hypot(e.clientX - pending.startX, e.clientY - pending.startY) > 7) {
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
          const next: BoardDrag = {
            task: pending.task,
            pointerId: e.pointerId,
            grabDX: pending.startX - pending.rect.left,
            grabDY: pending.startY - pending.rect.top,
            w: pending.rect.width,
            h: pending.rect.height,
            x: e.clientX,
            y: e.clientY,
            over: col,
            // Insertion index among the OTHER cards = the dragged
            // card's own current position in its column.
            index: (byColumn.get(col) ?? []).indexOf(pending.task),
          };
          dragRef.current = next;
          setDrag(next);
          pendingRef.current = null;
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
        autoScroll(e.clientX, e.clientY);
      }
    };
    const onUp = (e: PointerEvent) => {
      const pending = pendingRef.current;
      if (pending && e.pointerId === pending.pointerId) {
        pendingRef.current = null;
        onOpenTask(pending.task.id);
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
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && dragRef.current) {
        dragRef.current = null;
        setDrag(null);
        clearCardTransforms();
      }
    };
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
    window.addEventListener("pointercancel", onUp);
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      window.removeEventListener("pointercancel", onUp);
      window.removeEventListener("keydown", onKey);
    };
  }, [byColumn, hitTest, autoScroll, move, onOpenTask, queryClient, clearCardTransforms]);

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
    e.preventDefault();
    pendingRef.current = {
      task,
      pointerId: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      rect: e.currentTarget.getBoundingClientRect(),
    };
  };

  const renderCard = (t: BoardTask) => {
    const assignee = members.find((m) => m.id === t.assigneeId);
    const aNo = rowAssistantNo(assignee, t.assistantNo);
    const who = assignee ? (aNo != null ? assistantDisplayName(aNo) : assignee.name) : "待分派";
    return (
      <div
        key={t.id}
        ref={(el) => {
          if (el) cardEls.current.set(t.id, el);
          else cardEls.current.delete(t.id);
        }}
        data-board-card={t.id}
        role="button"
        aria-label={`任务 #${t.id}：${t.title}。点击查看详情，拖动可移动到其他状态列或在同列调换顺序`}
        className="pressable flex-none select-none rounded-xl px-3 py-2.5"
        style={{
          background: "var(--surface)",
          border: "1px solid var(--border)",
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
          width: "min(1340px, 100%)",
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
              共 {tasks.length} 个任务 · 拖动卡片移动状态或同列调序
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
        <div ref={bodyRef} className="min-h-0 flex-1 overflow-y-auto lg:overflow-hidden">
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
  // Task 129: on mobile this sheet is a bottom drawer, so it slides
  // up from the bottom edge instead of growing out of the tapped
  // button (add-member / settings); desktop keeps the expand.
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
  // Same edge treatment as the chat stream: with the app-wide overscroll
  // lock, a sheet scroller dragged past its top or bottom edge used to
  // sit dead — no bounce, and later swipes stopped scrolling it at all.
  // The chat bounce helper gives the pull somewhere to go and rebounds.
  // The scroller's inner structure mirrors the chat stream (see the
  // message scroller): the translated content sits inside a clipping
  // wrapper, so a pull never changes the scroller's scrollHeight
  // mid-gesture — with the content as the scroller's direct child, its
  // translated overflow grew/shrank the scrollable area, WebKit clamped
  // scrollTop mid-touch, and the scroller stopped answering later
  // swipes (the profile-card regression). The wrapper clips with
  // overflow: hidden, NOT overflow: clip (task 107): the chat stream's
  // clip wrapper is fine because no scroller lives inside it, but a
  // sheet can hold nested scrollers (the prompt-archive boxes, the
  // settings wheel picker), and WebKit drops touch scrolling on a
  // descendant scroller under an overflow: clip ancestor — the prompt
  // boxes would not scroll by touch at all. overflow: hidden clips the
  // translated overflow at the same padding box without that bug.
  const panelRef = useRef<HTMLDivElement>(null);
  const contentRef = useRef<HTMLDivElement>(null);
  // Decided once at mount, so the exit matches the entrance even if
  // the viewport crosses the breakpoint while the sheet is open.
  const [slideFromBottom] = useState(
    () => mobileBottomSlide && isBottomSheetViewport(),
  );
  useExpandAnimation(panelRef, contentRef, expandOrigin, closing, slideFromBottom);
  const bindSheetScroller = useCallback((scroller: HTMLDivElement | null) => {
    if (!scroller) return;
    const content = scroller.querySelector<HTMLElement>("[data-sheet-scroll-content]");
    const detach = content && attachChatOverscroll(scroller, content);
    return () => {
      detach?.();
    };
  }, []);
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
          ref={bindSheetScroller}
          className="no-scrollbar min-h-0 flex-1 overflow-x-hidden overflow-y-auto pb-6"
          style={{ touchAction: "pan-y", overscrollBehavior: "none" }}
        >
          {/* Clip translated overflow to keep scrollHeight stable, same
              as the chat stream — but with overflow: hidden, never
              overflow: clip, which kills touch scrolling on nested
              scrollers inside the sheet (task 107, see above). The
              horizontal padding lives on this wrapper (not the
              scroller) so the clip box's padding edge is the sheet's
              full width: sheet content keeps its 20px inset, and the
              member cover's -mx-5 bleed reaches exactly the
              padding-box edge and is not clipped. The relative layer
              keeps child offsets stable during rebound. */}
          <div className="overflow-hidden px-5">
            <div className="relative" data-sheet-scroll-content>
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
          // overscroll-contain keeps the gesture (touch or desktop
          // wheel) from chaining into the sheet scroller at the box's
          // edges. data-nested-scroller tells the sheet's overscroll
          // bounce helper to leave gestures starting here alone.
          data-nested-scroller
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
            title="特助输入包"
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
            src={member.coverUrl}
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
                还没有额度记录，由总经理维护录入。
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
            <Globe size={14} /> 平台路线（总经理维护）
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
          <FieldLabel>能力说明（总经理按此分派任务）</FieldLabel>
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
// self-service configuration form here anymore.

function AddMemberSheet({ onClose, closing = false, expandOrigin = null }: { onClose: () => void; closing?: boolean; expandOrigin?: ExpandOrigin | null }) {
  return (
    <Sheet title="拉入新成员" onClose={onClose} closing={closing} expandOrigin={expandOrigin} mobileBottomSlide>
      <div className="flex flex-col items-center px-2 pb-2 pt-4 text-center">
        <span
          className="flex items-center justify-center rounded-full"
          style={{ width: 56, height: 56, background: "var(--surface-2)", color: "var(--accent)" }}
        >
          <UserPlus size={26} />
        </span>
        <p className="mt-4 max-w-xs text-sm leading-relaxed" style={{ color: "var(--dim-2)" }}>
          邀请新成员请与总经理对话，由总经理完成配置后拉入群。
        </p>
        <p className="mt-2 max-w-xs text-sm leading-relaxed" style={{ color: "var(--dim)" }}>
          在群里告诉总经理想接入的平台或工具即可，总经理会为它建好员工卡、接入方式与额度记录，再把它拉进群聊。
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

function SettingsSheet({
  state,
  onClose,
  closing = false,
  expandOrigin = null,
}: {
  state: State;
  onClose: () => void;
  closing?: boolean;
  expandOrigin?: ExpandOrigin | null;
}) {
  const queryClient = useQueryClient();
  const [discipline, setDiscipline] = useState(state.discipline);
  const [commands, setCommands] = useState<Command[]>(state.commands);
  const [enterToSend, setEnterToSend] = useState(state.enterToSend);
  const [syncAppTasks, setSyncAppTasks] = useState(state.syncAppTasks);
  // 状态条显示开关 (task 109), default on; a pre-109 cached state has
  // no field, which must read as on, not off.
  const [showStageBar, setShowStageBar] = useState(state.showStageBar !== false);
  const [relayContextCount, setRelayContextCount] = useState(state.relayContextCount);
  const [autoAcceptHours, setAutoAcceptHours] = useState(state.autoAcceptHours);
  const [staleCheckSecs, setStaleCheckSecs] = useState(state.staleCheckSecs);
  const [error, setError] = useState("");
  const [assistantAvatarError, setAssistantAvatarError] = useState("");
  const assistantAvatarInputRef = useRef<HTMLInputElement>(null);

  // The shared assistant avatar: one image for every numbered
  // assistant, replaceable here; it takes effect immediately and is
  // independent of the settings form's save button below.
  const uploadAssistantAvatar = useMutation({
    mutationFn: async (file: File) => {
      // Member-image module (task 131): avatar spec 160x160 WebP.
      const prepared = await prepareMemberImage(file, "avatar");
      const encoded = await fileToBase64(prepared);
      return await api.setAssistantAvatar({
        file: {
          dataBase64: encoded.dataBase64,
          mimeType: encoded.mimeType || prepared.type || "application/octet-stream",
          filename: prepared.name,
        },
      });
    },
    onSuccess: () => {
      setAssistantAvatarError("");
      queryClient.invalidateQueries({ queryKey: ["state"] });
    },
    onError: (e) =>
      setAssistantAvatarError(e instanceof Error ? e.message : "头像上传失败，请重试"),
  });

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
    void api
      .updateSettings({ showStageBar: next })
      .then(() => queryClient.invalidateQueries({ queryKey: ["state"] }))
      .catch((e) => {
        setShowStageBar(!next);
        queryClient.setQueryData<State>(["state"], (current) =>
          current && { ...current, showStageBar: !next },
        );
        setError(e instanceof Error ? e.message : "状态条开关保存失败，请重试");
      });
  };

  const save = useMutation({
    mutationFn: async (vars: { enterToSend: boolean; syncAppTasks: boolean; showStageBar: boolean; relayContextCount: number; autoAcceptHours: number; staleCheckSecs: 10 | 30 | 60 }) =>
      await api.updateSettings({
        discipline: discipline.trim(),
        commands,
        relayContextCount: vars.relayContextCount,
        autoAcceptHours: vars.autoAcceptHours,
        staleCheckSecs: vars.staleCheckSecs,
        enterToSend: vars.enterToSend,
        syncAppTasks: vars.syncAppTasks,
        showStageBar: vars.showStageBar,
      }),
    onSuccess: (_, vars) => {
      queryClient.setQueryData<State>(["state"], (current) =>
        current && {
          ...current,
          enterToSend: vars.enterToSend,
          syncAppTasks: vars.syncAppTasks,
          showStageBar: vars.showStageBar,
          relayContextCount: vars.relayContextCount,
          autoAcceptHours: vars.autoAcceptHours,
          staleCheckSecs: vars.staleCheckSecs,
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
            disabled={save.isPending || !discipline.trim()}
            onClick={() => {
              if (!discipline.trim()) {
                setError("中转纪律不能为空");
                return;
              }
              save.mutate({
                enterToSend,
                syncAppTasks,
                showStageBar,
                relayContextCount,
                autoAcceptHours,
                staleCheckSecs: staleCheckSecs === 10 || staleCheckSecs === 60 ? staleCheckSecs : 30,
              });
            }}
          >
            {save.isPending ? "保存中…" : "保存设置"}
          </button>
        </>
      }
    >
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
          打开时，回车发送、Ctrl+回车换行；关闭时，回车换行、Ctrl+回车发送。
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
          打开时，App 私聊里派的任务会同步进本群（任务卡、进度、成果）；关闭后，私聊任务不再同步，总经理也不会为私聊任务维护本应用的数据。群内的对话与任务不受影响。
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
          打开时，对话气泡下方显示处理状态条（分诊、派发、等待回复等阶段）；关闭后，气泡下面的状态条不再显示。切换后界面立即刷新生效，无需点保存、不用手动刷新页面。
        </p>
      </div>
      <div
        className="mb-6 rounded-2xl px-3.5 py-3"
        style={{ background: "var(--surface-2)" }}
      >
        <p className="text-sm font-semibold">中转上下文条数</p>
        <p className="mt-1.5 text-xs leading-relaxed" style={{ color: "var(--dim)" }}>
          派发给成员时附带的最近群消息条数，默认 20 条。条数越多，成员看到的上下文越完整；修改后点保存，下一次派发时生效。鼠标滚轮滚一格，数值只加减
          1。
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
          任务进入「待验收」后开始计时，超过该时长仍未验收时，程序自动将其转为「已完成」。修改后对正在计时的任务立即生效（截止时间按进入待验收的时刻加当前时长计算）。设为
          0天0小时 表示关闭自动验收。鼠标滚轮滚一格，数值只加减 1。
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
          你在群里发出消息后，超过该时长仍没有任何处理动态、也无人回复时，看守脚本判定派生的总经理特助无声消失，并立即通知总经理本人检查处理。修改后即时生效。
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
      <div
        className="mb-6 rounded-2xl px-3.5 py-3"
        style={{ background: "var(--surface-2)" }}
      >
        <div className="flex items-center gap-3">
          <AssistantAvatar url={state.assistantAvatarUrl} size={44} />
          <div className="min-w-0 flex-1">
            <p className="text-sm font-semibold">总经理特助头像</p>
            <p className="mt-0.5 text-xs leading-relaxed" style={{ color: "var(--dim)" }}>
              所有总经理特助共用这张头像，只是名字不同。
            </p>
          </div>
          <input
            ref={assistantAvatarInputRef}
            type="file"
            accept="image/*"
            className="hidden"
            aria-label="上传总经理特助头像"
            onChange={(e) => {
              const file = e.target.files?.[0];
              e.target.value = "";
              if (file) uploadAssistantAvatar.mutate(file);
            }}
          />
          <button
            type="button"
            className="pressable flex shrink-0 items-center gap-1.5 rounded-full px-3.5 py-2 text-sm font-medium text-white disabled:opacity-50"
            style={{ background: "var(--accent)", minHeight: 36 }}
            disabled={uploadAssistantAvatar.isPending}
            onClick={() => assistantAvatarInputRef.current?.click()}
          >
            <Upload size={15} /> {uploadAssistantAvatar.isPending ? "上传中…" : "更换头像"}
          </button>
        </div>
        {assistantAvatarError && (
          <p className="mt-2 text-sm" style={{ color: "var(--red)" }}>
            {assistantAvatarError}
          </p>
        )}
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

type PendingFile = { file: File; previewUrl: string; kind: Media["kind"] };

// Host hard limit (2026-12-11): one action request body is capped at
// 12 MiB by the space runtime; attachments travel base64-in-JSON
// (+33%), so a send's attachments must total at most 8 MiB binary.
// The old 30MB/file client cap let a 24.7MB zip through to a generic
// English host error ("The app could not confirm the result...").
const MAX_ATTACH_TOTAL_BYTES = 8 * 1024 * 1024;
const fmtMB = (bytes: number) => `${(bytes / 1024 / 1024).toFixed(1)}MB`;
const attachTooBigMsg = (name: string, size: number) =>
  `「${name}」${fmtMB(size)}，超过附件上限 8MB（单次发送所有附件合计），暂时无法发送。请压缩或拆分到 8MB 以内再发；文字可以先单独发送。`;

type SendVars = {
  body: string;
  replyToId?: number;
  // Rework send (task 100): quote the task's card by task id; the
  // server resolves the card message and treats the send as a rework
  // continuation of that task.
  replyToTaskId?: number;
  reworkTask?: Task | null;
  files?: PendingFile[];
  quoteSnapshot?: Message | null;
  mentions?: { all: boolean; ids: number[] };
};

/** One row of the composer's @ picker: a member, or 所有人 (id null). */
type AtCandidate = { id: number | null; name: string; member: Member | null };

/**
 * Finds an in-progress @ mention at the cursor: an "@" at the very start
 * of the text or right after whitespace, with no whitespace between it
 * and the cursor. Deleting the "@" (or typing a space) ends the mention,
 * which is what closes the picker — the mature-IM convention.
 */
function detectMention(text: string, cursor: number): { start: number; query: string } | null {
  let i = cursor - 1;
  while (i >= 0) {
    const ch = text.charAt(i);
    if (ch === "@") {
      if (i === 0 || /\s/.test(text.charAt(i - 1))) {
        return { start: i, query: text.slice(i + 1, cursor) };
      }
      return null;
    }
    if (/\s/.test(ch)) return null;
    i -= 1;
  }
  return null;
}

export function App() {
  const queryClient = useQueryClient();
  /* ---------------- change-stamp polling (task 68) ----------------------
     The full state is heavy, so the client no longer polls it blindly.
     Instead it polls the cheap getChangeStamp version string — every
     1.5s while the page is visible, every 12s while hidden — and only
     refetches getState when the stamp actually moves (a new message, a
     task change, a quota/member change, or a fresh typing signal). The
     full query keeps a slow 30s refetch as a safety net for anything
     the stamp cannot see (e.g. a member profile edit). Becoming
     visible or regaining window focus checks the stamp immediately
     instead of waiting for the next tick. The stamp query itself never
     invalidates anything while a check is in flight or errored, so the
     two loops cannot double-fetch: a stamp change triggers exactly one
     state refetch, and React Query dedupes overlapping ones. */
  const [pageVisible, setPageVisible] = useState(
    () => document.visibilityState === "visible",
  );
  const state = useQuery({
    queryKey: ["state"],
    queryFn: () => api.getState({}),
    refetchInterval: 120000,
    // Cache-first open (task 102): seed from the last persisted state
    // so the chat renders on the first frame; the seed is stamped
    // with its real save time, so the query is immediately stale and
    // the background refresh starts at once.
    initialData: () => readStateCache()?.state,
    initialDataUpdatedAt: () => readStateCache()?.savedAt,
  });
  // Persist every genuinely new state for the next open. React
  // Query's structural sharing keeps the data reference identical
  // when a refetch changes nothing, so this effect fires only on
  // real content changes — never per poll tick.
  const stateData = state.data;
  useEffect(() => {
    if (!stateData) return;
    // Debounced + idle: stringify+localStorage is synchronous main-
    // thread work; doing it on every poll update (stage events land
    // every few seconds while members work) competed with typing
    // and scrolling. The cache only seeds the next open, so writing
    // it a beat later loses nothing.
    const t = window.setTimeout(() => writeStateCache(stateData), 1500);
    return () => window.clearTimeout(t);
  }, [stateData]);
  const changeStamp = useQuery({
    queryKey: ["changeStamp"],
    queryFn: () => api.getChangeStamp({}),
    refetchInterval: pageVisible ? 1500 : 12000,
  });
  const lastStampRef = useRef<string | null>(null);
  useEffect(() => {
    const stamp = changeStamp.data?.stamp;
    if (stamp == null) return;
    if (lastStampRef.current == null) {
      // First successful check only sets the baseline — the state
      // query is already loading alongside it.
      lastStampRef.current = stamp;
      return;
    }
    if (stamp !== lastStampRef.current) {
      lastStampRef.current = stamp;
      void queryClient.invalidateQueries({ queryKey: ["state"] });
    }
  }, [changeStamp.data, queryClient]);
  useEffect(() => {
    const checkNow = () => {
      void queryClient.refetchQueries({ queryKey: ["changeStamp"] });
    };
    const onVisibility = () => {
      const visible = document.visibilityState === "visible";
      setPageVisible(visible);
      if (visible) checkNow();
    };
    document.addEventListener("visibilitychange", onVisibility);
    window.addEventListener("focus", checkNow);
    return () => {
      document.removeEventListener("visibilitychange", onVisibility);
      window.removeEventListener("focus", checkNow);
    };
  }, [queryClient]);

  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [draft, setDraft] = useState("");
  const [quote, setQuote] = useState<Message | null>(null);
  // Rework quote (task 100): the task whose card the 返工 button
  // quoted into the composer. Mutually exclusive with `quote` — the
  // strip shows 「返工任务 #编号 标题」 and the send carries
  // replyToTaskId, which sendMessage resolves to the card message.
  const [quoteTask, setQuoteTask] = useState<Task | null>(null);
  const [pendings, setPendings] = useState<PendingFile[]>([]);
  const [sendError, setSendError] = useState("");
  const [menu, setMenu] = useState<MenuState>(null);
  const [detailTaskId, setDetailTaskId] = useState<number | null>(null);
  const [viewer, setViewer] = useState<Media | null>(null);
  // 「查看输入提示词」 (task 98): the message whose archived prompt
  // packages the prompt sheet is showing, by message id.
  const [promptMessageId, setPromptMessageId] = useState<number | null>(null);
  const [flashId, setFlashId] = useState<number | null>(null);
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
  const showToast = useCallback((text: string) => {
    setToast(text);
    if (toastTimerRef.current != null) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => setToast(null), 1800);
  }, []);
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
  /* ---------------- follow state & batch positioning (task 69) ------------
     Auto-follow is a persistent STATE, not an instantaneous distance
     measurement. followingRef says whether the reader was in follow
     mode (at / near the bottom) BEFORE a batch of new content arrived;
     it is moved only by the reader's own scrolling — never by the
     scroll events a programmatic follow scroll generates while its
     animation is still catching up with freshly inserted long content
     (that transient distance was what made the new-message pill pop up
     spuriously and hid the top of long messages). Programmatic scrolls
     open a window (programmaticScrollUntilRef) during which scroll
     events do not move the follow state; any real user gesture on the
     scroller (touch, wheel, pointer) closes the window at once, so the
     scrolls that follow a gesture always count as the reader's own.
     Manually scrolling away from the bottom (≥160px) is the one thing
     that ends follow mode; scrolling back re-enters it.
     While following, arrivals are positioned as ONE batch: batchFirstIdRef
     holds the first message of the batch currently arriving (a reveal
     wave, a backlog flush, or a task-card re-sort), and the scroll
     effect positions by the batch's measured cumulative height —
     bottom-anchored while the batch fits one screen, top-aligned to
     the batch's first row (and then locked, batchLockedRef, so later
     items of the same batch never move the view again) once it exceeds
     one screen. The batch closes when the reveal queue has drained. */
  const followingRef = useRef(true);
  const programmaticScrollUntilRef = useRef(0);
  const batchFirstIdRef = useRef<number | null>(null);
  const batchLockedRef = useRef(false);
  // Task 89: true while the stream is anchored to its very bottom
  // (following arrivals positioned bottom-first); false once a
  // taller-than-screen batch is top-aligned or the reader scrolls
  // up into history. The bottom-pin checks below only re-pin while
  // anchored, so they can finish an interrupted follow scroll
  // without dragging a top-aligned long batch or a history reader
  // down to the bottom.
  const bottomAnchoredRef = useRef(true);
  // First-open phase UI gate (see the initial-phase refs below):
  // while true the scroller carries .chat-initial, which kills every
  // entrance/stage animation inside the stream and forces instant
  // (non-smooth) scrolling, so opening the app shows the newest
  // message directly — no entrance motion, no scroll sweep.
  const [initialPhaseUi, setInitialPhaseUi] = useState(true);
  const bindMessageScroller = useCallback((scroller: HTMLDivElement | null) => {
    if (!scroller) return;
    scrollRef.current = scroller;
    const content = scroller.querySelector<HTMLElement>("[data-message-scroll-content]");
    const detach = content && attachChatOverscroll(scroller, content);
    // A genuine user gesture hands scrolling back to the reader: close
    // the programmatic window so the scroll events this gesture causes
    // update the follow state like any other manual scroll.
    const noteUserGesture = () => {
      programmaticScrollUntilRef.current = 0;
      userGesturedRef.current = true;
      setInitialPhaseUi(false);
    };
    scroller.addEventListener("touchstart", noteUserGesture, { passive: true });
    scroller.addEventListener("wheel", noteUserGesture, { passive: true });
    scroller.addEventListener("pointerdown", noteUserGesture);
    return () => {
      detach?.();
      scroller.removeEventListener("touchstart", noteUserGesture);
      scroller.removeEventListener("wheel", noteUserGesture);
      scroller.removeEventListener("pointerdown", noteUserGesture);
      scrollRef.current = null;
    };
  }, []);
  const committedMessagesRef = useRef<Message[]>([]);
  const replacementKeysRef = useRef(new Map<number, string>());
  const taskGlidesRef = useRef(new WeakMap<HTMLElement, Animation>());
  // Stable row identity across the optimistic → confirmed swap: when a
  // send succeeds, each confirmed message id is mapped to the temporary
  // id its optimistic row was rendered with, and the stream keeps using
  // that temporary id as the row's key. The row is therefore reconciled
  // in place — never remounted — so its entrance animation does not
  // replay and its media keeps the size it already measured. Without
  // this, every sent message visibly blinked (unmount at the temp id,
  // remount + bubble-in replay at the real id).
  const rowKeyByIdRef = useRef(new Map<number, number>());
  // Monotonic source of optimistic temp ids (negative, never colliding
  // with real ids or with each other).
  const tempSeqRef = useRef(0);
  // Row keys that have already had their one entrance animation. A row
  // animates in exactly once per identity; any later remount of the
  // same row (list churn, cap changes) renders it settled.
  const enteredKeysRef = useRef(new Set<number>());
  // Row keys whose entrance animation is suppressed by the visibility
  // rule (task 66): when a new row will land outside the visible
  // region — the reader has scrolled up into history, so the bottom of
  // the stream is off screen — the row appears settled, with no
  // animation and no follow-scroll. Since task 69 the decision reads
  // the persistent follow state (followingRef) instead of the
  // instantaneous distance from the bottom, so the animation decision,
  // the pill count and the follow positioning always agree, even while
  // a follow scroll is still animating. The row is still really
  // inserted at the bottom, and the receive sound still plays; when
  // the reader later scrolls down, the row is simply there. Decided at
  // the moment the row is revealed, never earlier.
  const noAnimateKeysRef = useRef(new Set<number>());
  // While a FLIP glide is running, scroll corrections land instantly so
  // the viewport settles first and the glide plays inside a stable
  // viewport, instead of a smooth scroll and the glide fighting.
  const glideUntilRef = useRef(0);
  // False until the stream has been positioned at the bottom once
  // since mount. That first positioning is always instant — a smooth
  // scroll on mount/recovery starts at scrollTop 0 and visibly sweeps
  // the whole history down to the newest message.
  const scrollSettledRef = useRef(false);
  // First-open positioning: the stream stays invisible until the
  // first layout pin lands it at the very bottom, and everything
  // that lands during the initial phase (the cache → fresh-fetch
  // swap and the messages it brings, late media heights, stage
  // bars) is applied instantly with no entrance animation, no
  // stagger and no smooth scroll — opening the app must show the
  // newest message directly, never a top-to-bottom sweep or a
  // trickle of rows pushing the view down (CEO, 2026-12-11: the
  // old fixed 4s-from-mount window expired before a slow first
  // fetch landed, and cache-seeded opens staggered the fresh
  // batch in 340ms apart, which read as the stream sliding down).
  // The phase therefore runs until the first FRESH (non-cache)
  // state has landed plus a settle window for late heights, with
  // a generous cap while that fetch is still in flight; any user
  // gesture on the scroller ends it at once.
  const mountAtRef = useRef(Date.now());
  const userGesturedRef = useRef(false);
  const freshLandedAtRef = useRef<number | null>(null);
  const [streamReady, setStreamReady] = useState(false);
  const streamReadyRef = useRef(false);
  // Last moment anything changed the stream geometry (commit, media
  // load, typing/stage/task height). The reveal gate below waits for
  // a quiet window after the fresh data lands, so cache→fresh swaps
  // and late heights all happen while the stream is still invisible
  // instead of as visible up/down jumps (v0.1.1211-7, Codex review).
  const lastGeometryChangeRef = useRef(Date.now());
  const inInitialPhase = useCallback(() => {
    if (userGesturedRef.current) return false;
    if (!streamReadyRef.current) return true;
    const freshAt = freshLandedAtRef.current;
    if (freshAt == null) return Date.now() - mountAtRef.current < 20000;
    // After reveal, keep instant positioning while geometry is still
    // settling, but never longer than the old 2.5s window.
    return (
      Date.now() - freshAt < 2500 &&
      Date.now() - lastGeometryChangeRef.current < 1200
    );
  }, []);
  // Stamp the first fresh (post-cache) state landing and schedule
  // the end of the initial-phase UI gate to match inInitialPhase.
  const stateFetchedAfterMount = state.isFetchedAfterMount;
  useEffect(() => {
    if (!stateFetchedAfterMount || freshLandedAtRef.current != null) return;
    freshLandedAtRef.current = Date.now();
    lastGeometryChangeRef.current = Date.now();
  }, [stateFetchedAfterMount]);
  // Reveal gate (v0.1.1211-7): the stream stays invisible until the
  // first FRESH state has landed AND geometry has been quiet for
  // 450ms (media sizes, stage/typing rows, task cards all settled),
  // capped so a busy group or a dead network cannot blank the chat:
  // reveal by fresh+2.5s at the latest, or mount+4s on cache-only
  // (offline) opens. A user gesture reveals immediately. Only then
  // does the .chat-initial gate lift (after a short settle), so no
  // held animation is released into a visible jump.
  useEffect(() => {
    if (streamReady) {
      const t = window.setTimeout(() => setInitialPhaseUi(false), 600);
      return () => window.clearTimeout(t);
    }
    let cancelled = false;
    const startedAt = Date.now();
    const tick = () => {
      if (cancelled) return;
      const now = Date.now();
      const freshAt = freshLandedAtRef.current;
      const quietFor = now - lastGeometryChangeRef.current;
      const ready =
        userGesturedRef.current ||
        (freshAt != null && quietFor >= 450) ||
        (freshAt != null && now - freshAt >= 2500) ||
        now - startedAt >= 4000;
      if (ready) {
        const el = scrollRef.current;
        if (el && !userGesturedRef.current) el.scrollTop = el.scrollHeight;
        streamReadyRef.current = true;
        setStreamReady(true);
        return;
      }
      timer = window.setTimeout(tick, 90);
    };
    let timer = window.setTimeout(tick, 90);
    // Fonts settling late rewrap bubbles; count that as geometry.
    try {
      void document.fonts?.ready.then(() => {
        if (!cancelled && !streamReadyRef.current) {
          lastGeometryChangeRef.current = Date.now();
        }
      });
    } catch { /* no Font Loading API: ignore */ }
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [streamReady]);
  const typingKeyRef = useRef("");
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const lastSeenRef = useRef<number | null>(null);
  /* --------------------- staggered message reveal ---------------------- */
  // Messages that land in state in the same poll used to render all at
  // once — a batch posted within the same second visibly "flushed"
  // into the stream together, which no real group chat does (CEO rule,
  // 2026-12-10). New arrivals now reveal one at a time: the first
  // immediately, each next after a 340ms pause — longer than the
  // 250ms entrance animation, so near-simultaneous arrivals pop in
  // strictly one after another: the first row's entrance finishes
  // before the next row appears (CEO, 2026-12-10; at the old
  // 200ms pause the second row inserted mid-animation and mid
  // follow-scroll, and the interrupted scroll could stop short,
  // leaving the new rows cut off below the fold). History present
  // at first load is never staggered, the CEO's own messages never wait
  // (their optimistic rows are already on screen), and a large
  // catch-up backlog flushes at once instead of trickling in.
  const [revealedIds, setRevealedIds] = useState<ReadonlySet<number>>(new Set());
  const revealInitRef = useRef(false);
  const revealQueueRef = useRef<number[]>([]);
  const revealTimerRef = useRef<number | null>(null);
  // New-message pill (task 66): how many messages arrived while their
  // landing spot was outside the visible region — counted at exactly
  // the moments the visibility rule suppresses an entrance animation
  // (each queued row judged not-following in drainRevealQueue, and each
  // row of an off-screen backlog flush). The reveal queue never holds
  // the CEO's own messages (they reveal immediately), so they are
  // never counted. A batch that arrives while following NEVER counts
  // (task 69): follow positioning is state-based, so a long arrival
  // whose follow scroll is still animating can no longer be misjudged
  // as "away" mid-flight. Whether the reader is currently away from
  // the bottom is tracked from the scroller's own scroll events with
  // the same 160px threshold; returning within it clears the count.
  const [unreadPillCount, setUnreadPillCount] = useState(0);
  const [awayFromBottom, setAwayFromBottom] = useState(false);
  /* ----------------- lazy-loaded older history -----------------------
     getState ships only the newest 50 messages; older pages (50 at a
     time) load via getMessagesBefore as the reader scrolls toward
     the top and live here, outside the polled state, so a poll
     refetch of the newest page never drops history already loaded.
     hasMoreOlder is null until the first page lands (the server's
     hasMoreMessages seeds it); oldestLoadedIdRef is the pagination
     cursor — the smallest real message id currently loaded. */
  const [olderMessages, setOlderMessages] = useState<Message[]>([]);
  const [loadingOlder, setLoadingOlder] = useState(false);
  const hasMoreOlderRef = useRef<boolean | null>(null);
  const loadingOlderRef = useRef(false);
  const oldestLoadedIdRef = useRef<number | null>(null);
  // Scroll anchor for a prepend: captured before the page lands,
  // applied in a layout effect after it renders, so the reader's
  // place does not jump when older rows insert above.
  const prependAnchorRef = useRef<{ scrollHeight: number; scrollTop: number } | null>(null);
  const loadOlderMessages = useCallback(async (): Promise<Message[]> => {
    const beforeId = oldestLoadedIdRef.current;
    if (beforeId == null || loadingOlderRef.current || hasMoreOlderRef.current === false) {
      return [];
    }
    loadingOlderRef.current = true;
    setLoadingOlder(true);
    const el = scrollRef.current;
    if (el) {
      prependAnchorRef.current = { scrollHeight: el.scrollHeight, scrollTop: el.scrollTop };
    }
    try {
      const page = await api.getMessagesBefore({ beforeId, limit: 50 });
      hasMoreOlderRef.current = page.hasMore;
      if (page.messages.length > 0) {
        // Older rows render settled: no entrance animation, no
        // stagger — they are history the reader scrolled up to.
        for (const m of page.messages) {
          enteredKeysRef.current.add(m.id);
          noAnimateKeysRef.current.add(m.id);
        }
        setOlderMessages((prev) => {
          const known = new Set(prev.map((m) => m.id));
          return [...page.messages.filter((m) => !known.has(m.id)), ...prev];
        });
      } else {
        prependAnchorRef.current = null;
      }
      return page.messages;
    } catch {
      prependAnchorRef.current = null;
      return [];
    } finally {
      loadingOlderRef.current = false;
      setLoadingOlder(false);
    }
  }, []);
  // Apply the prepend anchor before paint: shift scrollTop by the
  // exact height the older page added above the reader.
  useLayoutEffect(() => {
    const anchor = prependAnchorRef.current;
    const el = scrollRef.current;
    if (!anchor || !el) return;
    prependAnchorRef.current = null;
    el.scrollTop = anchor.scrollTop + (el.scrollHeight - anchor.scrollHeight);
  }, [olderMessages]);
  /* ---------------- own-send hold & confirm matching -------------------
     Two guards keep a message the CEO just sent from ever being drawn
     twice (the reported flicker: the bubble showed, vanished, then
     played its entrance over again):
     · pendingSendRef lists the optimistic rows of in-flight sends
       (temp id + body + media name, in send order). When a state
       refetch lands the confirmed rows BEFORE the send's own response
       is processed (the change-stamp poll races the send), the reveal
       effect matches them against this list and pins each real id to
       its temp row key at once — the row keeps the identity it
       already entered with, so nothing remounts and the entrance
       cannot replay.
     · heldOwnRef holds the temp ids of sends made while the reader
       was scrolled up into history: those rows stay unrendered while
       the view first glides back to the bottom, and release — with
       their one entrance animation — only once the bottom is reached
       (releaseHeldOwn; a timer is the fallback). A release that finds
       the reader has taken the view back over lands them settled,
       under the same no-animation rule as any off-screen arrival. */
  const pendingSendRef = useRef<{ tempId: number; body: string; mediaName: string }[]>([]);
  const heldOwnRef = useRef(new Set<number>());
  const heldTimerRef = useRef<number | null>(null);
  const releaseHeldOwn = useCallback(() => {
    if (heldTimerRef.current != null) {
      window.clearTimeout(heldTimerRef.current);
      heldTimerRef.current = null;
    }
    if (heldOwnRef.current.size === 0) return;
    const ids = [...heldOwnRef.current];
    heldOwnRef.current.clear();
    // Released while following (the normal case: the glide back to
    // the bottom completed) the rows play their entrance as they
    // land; released into a view the reader has taken back over, they
    // land settled like any off-screen arrival (task 66).
    if (!followingRef.current) {
      for (const id of ids) noAnimateKeysRef.current.add(id);
    }
    setRevealedIds((prev) => {
      const copy = new Set(prev);
      for (const id of ids) copy.add(id);
      return copy;
    });
  }, []);
  // Every programmatic scroll goes through here: it opens the window
  // during which scroll events must not move the follow state (the
  // animation is still travelling; its transient distances say nothing
  // about the reader's intent). A user gesture closes the window early
  // (see bindMessageScroller), so taking over mid-animation still
  // counts as manual scrolling immediately.
  const programmaticScroll = useCallback(
    (el: HTMLDivElement, top: number, behavior: ScrollBehavior) => {
      programmaticScrollUntilRef.current = Date.now() + 2000;
      // Initial phase: NO smooth scrolling for any reason — every
      // positioning write lands instantly, so the opening view can
      // never sweep. This one guard covers the follow scroll, the
      // bottom-pin finisher and the pill jump alike.
      el.scrollTo({ top, behavior: inInitialPhase() ? "auto" : behavior });
    },
    [inInitialPhase],
  );
  // 「最新消息」 pill (task 104): how many message rows sit entirely
  // below the visible area. Scrolling up past more than 10 of them
  // raises the same bottom-right pill the new-message count uses
  // (same element, style and spot — see the render below), labelled
  // 最新消息； gliding back to within 10 hides it again. Measured
  // from the rows' own rects against the scroller's viewport, in the
  // scroll handler and again whenever the rendered stream changes
  // (arrivals below an up-scrolled reader grow the count without a
  // scroll event). Only whole rows below the fold count; the typing
  // indicators and spacers carry no data-message-id and never do.
  const [belowFoldCount, setBelowFoldCount] = useState(0);
  const measureRafRef = useRef(0);
  const measureBelowFold = useCallback(() => {
    // Coalesce to one measurement per frame: the scroll handler calls
    // this per scroll event, and each call reads layout for every
    // rendered row — uncoalesced, a fast scroll (or a burst of state
    // updates) forced repeated synchronous layouts, a freeze source.
    if (measureRafRef.current) return;
    measureRafRef.current = requestAnimationFrame(() => {
      measureRafRef.current = 0;
      const el = scrollRef.current;
      if (!el) return;
    const viewportBottom =
      el.getBoundingClientRect().top + el.clientTop + el.clientHeight;
      let count = 0;
      for (const row of Array.from(el.querySelectorAll<HTMLElement>("[data-message-id]"))) {
        if (row.getBoundingClientRect().top >= viewportBottom) count += 1;
      }
      setBelowFoldCount((prev) => (prev === count ? prev : count));
    });
  }, []);
  const onMessageScroll = useCallback(() => {
    const el = scrollRef.current;
    if (!el) return;
    const away = el.scrollHeight - el.scrollTop - el.clientHeight >= 160;
    setAwayFromBottom((prev) => (prev === away ? prev : away));
    if (!away) setUnreadPillCount((prev) => (prev === 0 ? prev : 0));
    measureBelowFold();
    // Follow state (task 69): moved only by the reader's own scrolls.
    // Scroll events raised by a programmatic follow scroll still
    // inside its window leave the state untouched; a manual scroll
    // away from the bottom is what ends follow mode.
    if (Date.now() >= programmaticScrollUntilRef.current) {
      followingRef.current = !away;
      if (away) bottomAnchoredRef.current = false;
      else if (el.scrollHeight - el.scrollTop - el.clientHeight <= 24) {
        bottomAnchoredRef.current = true;
      }
    }
    // A held own-send releases the moment the glide back to the
    // bottom lands: the rows then enter with their animation inside
    // the follow positioning, exactly like a followed arrival.
    if (
      heldOwnRef.current.size > 0 &&
      el.scrollHeight - el.scrollTop - el.clientHeight <= 24
    ) {
      releaseHeldOwn();
    }
    // Lazy history: approaching the top loads the next older page
    // (50 at a time) before the reader reaches the very top.
    if (
      streamReadyRef.current &&
      userGesturedRef.current &&
      el.scrollTop < 600 &&
      el.scrollHeight - el.scrollTop - el.clientHeight > 160
    ) {
      void loadOlderMessages();
    }
  }, [releaseHeldOwn, measureBelowFold, loadOlderMessages]);
  const jumpToLatest = useCallback(() => {
    const el = scrollRef.current;
    if (el) {
      followingRef.current = true;
      bottomAnchoredRef.current = true;
      programmaticScroll(el, el.scrollHeight, "smooth");
    }
    setUnreadPillCount(0);
  }, [programmaticScroll]);
  const drainRevealQueue = useCallback(() => {
    if (revealTimerRef.current != null) return;
    const next = revealQueueRef.current.shift();
    if (next == null) return;
    // Visibility rule (task 66), judged at the moment this row
    // appears, by the persistent follow state (task 69): if the reader
    // is not following — they scrolled up into history, so this row
    // lands off screen — suppress the entrance animation for this row
    // (see noAnimateKeysRef) and count the row on the new-message
    // pill. While following, the row animates in as usual and never
    // counts, however tall it is.
    if (!followingRef.current) {
      noAnimateKeysRef.current.add(rowKeyByIdRef.current.get(next) ?? next);
      setUnreadPillCount((c) => c + 1);
      // The reader took over mid-batch: the follow batch is over, its
      // remaining rows take the plain not-following path.
      batchFirstIdRef.current = null;
      batchLockedRef.current = false;
    }
    setRevealedIds((prev) => {
      if (prev.has(next)) return prev;
      const copy = new Set(prev);
      copy.add(next);
      return copy;
    });
    if (revealQueueRef.current.length > 0) {
      revealTimerRef.current = window.setTimeout(() => {
        revealTimerRef.current = null;
        drainRevealQueue();
      }, 340);
    }
  }, []);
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

  const closeMenu = useCallback(() => beginClose("menu", () => setMenu(null)), [beginClose]);
  const closeViewer = useCallback(() => beginClose("viewer", () => setViewer(null)), [beginClose]);
  const closeMemberSheet = useCallback(
    () => beginClose("member", () => setMemberSheet(null)),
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
  const showViewer = useCallback(
    (media: Media) => {
      bumpOverlay("viewer");
      setViewer(media);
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
  const showMemberSheet = useCallback(
    (m: Member, origin?: ExpandOrigin | null) => {
      bumpOverlay("member");
      rememberExpandOrigin("member", origin);
      setMemberSheet(m);
    },
    [bumpOverlay, rememberExpandOrigin],
  );
  // Task 129: opening task details records where the tapped card sat
  // (sidebar recent-task cards pass their rect; chat/board cards pass
  // none and keep their existing paths — clearing any stale origin).
  const openTaskDetails = useCallback(
    (taskId: number, origin?: ExpandOrigin | null) => {
      rememberExpandOrigin("task", origin);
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
  const [drawerOpen, setDrawerOpen] = useState(false);
  // Stays true for one slide-out transition after the drawer closes, so
  // the backdrop/panel fade-and-slide-out is actually visible instead of
  // being cut off by the container's visibility switch.
  const [drawerClosing, setDrawerClosing] = useState(false);
  const drawerTimerRef = useRef<number | null>(null);
  const [drawerDrag, setDrawerDrag] = useState<number | null>(null);
  const drawerOffset = drawerDrag ?? (drawerOpen ? 0 : drawerW);
  const drawerProgress = drawerW > 0 ? 1 - drawerOffset / drawerW : 0;
  const drawerSlideTiming = "0.3s cubic-bezier(0.32, 0.72, 0.24, 1)";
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


  const data = state.data;
  const ceo = data?.members.find((m) => m.role === "ceo");
  // The stream renders only revealed messages (see the staggered
  // reveal refs above); everything downstream — grouping, dividers,
  // the scroll trigger, the receive sound, typing presence — keys off
  // this visible list, so a queued message behaves exactly as if it
  // had not arrived yet. Until the reveal state is initialized (the
  // first data render), the full list shows, so first paint and the
  // initial scroll-to-bottom see the real history.
  // Visibility follows the row's stable identity, not the raw message
  // id: a confirmed own message counts as revealed when its temp row
  // key is revealed (and vice versa), so the optimistic → confirmed
  // swap can never drop the row out of the stream for a frame — the
  // gap that made a sent bubble vanish and then re-enter.
  // Merge lazy-loaded older pages with the polled newest page:
  // dedupe by id (the newest page's copy wins — card display times
  // and media URLs stay fresh), then stream order (display time,
  // then id), matching the server's ordering on every page.
  // Memoized (2026-12-11 freeze fix): these lists used to be rebuilt
  // as fresh arrays on EVERY App render (each keystroke, each stage
  // tick), which re-fired every effect keyed on them — notably the
  // below-fold recount with its per-row getBoundingClientRect layout
  // reads. Stable references mean those effects run only when the
  // stream actually changes.
  const allMessages = useMemo(() => {
    if (!data) return olderMessages;
    if (olderMessages.length === 0) return data.messages;
    const byId = new Map<number, Message>();
    for (const m of olderMessages) byId.set(m.id, m);
    for (const m of data.messages) byId.set(m.id, m);
    return [...byId.values()].sort(
      (a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime() || a.id - b.id,
    );
  }, [data, olderMessages]);
  // Pagination cursor + hasMore seed, kept in refs for the scroll
  // handler (which is bound before `data` exists in scope order).
  {
    const realIds = allMessages.filter((m) => m.id > 0).map((m) => m.id);
    oldestLoadedIdRef.current = realIds.length > 0 ? Math.min(...realIds) : null;
    if (hasMoreOlderRef.current === null && data) {
      hasMoreOlderRef.current = data.hasMoreMessages;
    }
  }
  const visibleMessages = useMemo(() => {
    if (!data) return [];
    if (!revealInitRef.current) return allMessages;
    const olderIdSet = new Set(olderMessages.map((m) => m.id));
    return allMessages.filter(
      (m) =>
        olderIdSet.has(m.id) ||
        revealedIds.has(m.id) ||
        revealedIds.has(rowKeyByIdRef.current.get(m.id) ?? m.id),
    );
  }, [data, allMessages, olderMessages, revealedIds]);

  // Continuity: as new messages arrive, the newest-50 window slides
  // and its oldest rows fall out of getState. Move those rows into
  // olderMessages so a reader who already paged up never sees a gap
  // between the loaded history and the live page.
  const prevLatestRef = useRef<Message[]>([]);
  useEffect(() => {
    if (!data) return;
    const currentIds = new Set(data.messages.map((m) => m.id));
    const slidOut = prevLatestRef.current.filter((m) => m.id > 0 && !currentIds.has(m.id));
    prevLatestRef.current = data.messages;
    if (slidOut.length > 0) {
      setOlderMessages((prev) => {
        const known = new Set(prev.map((m) => m.id));
        const add = slidOut.filter((m) => !known.has(m.id));
        return add.length > 0 ? [...prev, ...add] : prev;
      });
    }
  }, [data]);

  // 最新消息 pill recount (task 104): the stream changing under an
  // up-scrolled reader (arrivals, reveals, card moves) changes how
  // many rows sit below the fold without any scroll event — recount
  // after each such render. At the bottom this settles back to 0 and
  // the pill hides itself.
  useEffect(() => {
    measureBelowFold();
  }, [visibleMessages, measureBelowFold]);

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
    el.style.height = "auto";
    el.style.height = `${Math.min(el.scrollHeight + 2, 300)}px`;
  }, []);

  const syncAtPopup = (text: string, cursor: number | null) => {
    if (cursor == null) {
      setAtPopup(null);
      return;
    }
    const found = detectMention(text, cursor);
    setAtPopup(found);
    if (found) setAtIndex(0);
  };

  const selectAtCandidate = (c: AtCandidate) => {
    if (!atPopup) return;
    const cursor = textareaRef.current?.selectionStart ?? draft.length;
    const token = `@${c.name} `;
    const next = draft.slice(0, atPopup.start) + token + draft.slice(cursor);
    const pos = atPopup.start + token.length;
    setDraft(next);
    setAtPicks((prev) => [...prev, { id: c.id, token }]);
    setAtPopup(null);
    setAtIndex(0);
    textareaRef.current?.focus();
    requestAnimationFrame(() => {
      const ta = textareaRef.current;
      if (!ta) return;
      ta.focus();
      ta.setSelectionRange(pos, pos);
      autosizeComposer();
    });
  };

  /* ------------------------------- send flow ------------------------------- */

  const send = useMutation({
    mutationFn: async (vars: SendVars) => {
      const attachments: { dataBase64: string; mimeType: string; filename: string }[] = [];
      for (const p of vars.files ?? []) {
        const encoded = await fileToBase64(p.file);
        attachments.push({
          dataBase64: encoded.dataBase64,
          mimeType: encoded.mimeType || p.file.type || "application/octet-stream",
          filename: p.file.name,
        });
      }
      return await api.sendMessage({
        body: vars.body,
        ...(vars.replyToId ? { replyToId: vars.replyToId } : {}),
        ...(vars.replyToTaskId ? { replyToTaskId: vars.replyToTaskId } : {}),
        ...(attachments.length > 0 ? { attachments } : {}),
        ...(vars.mentions ? { mentions: vars.mentions } : {}),
      });
    },
    onMutate: async (vars) => {
      setSendError("");
      await queryClient.cancelQueries({ queryKey: ["state"] });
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
          // Remember what this optimistic row carries (in send order)
          // so a state refetch that lands its confirmed row before
          // this send's response is processed can be matched back to
          // the temp id — see the reveal effect's confirm matching.
          pendingSendRef.current.push({
            tempId: tempSeqRef.current,
            body: row.body,
            mediaName: row.media?.name ?? "",
          });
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
            media: { kind: p.kind, name: p.file.name, mime: p.file.type, url: p.previewUrl },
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
            media: null,
            replyTo: files.length === 0 ? replyTo : null,
          });
        }
        queryClient.setQueryData<State>(["state"], {
          ...prev,
          messages: [...prev.messages, ...optimistic],
        });
        return { prev, tempIds };
      }
      return { prev, tempIds: [] as number[] };
    },
    onSuccess: (result, vars, context) => {
      // Composer clears only once the send is confirmed — a failed
      // send (oversized attachment, network) must not eat the text
      // or the picked files.
      setDraft((d) => (d.trim() === vars.body ? "" : d));
      setQuote(null);
      setQuoteTask(null);
      setAtPicks([]);
      setAtPopup(null);
      if (vars.files?.length) {
        const sent = new Set(vars.files);
        setPendings((prev) => prev.filter((p) => !sent.has(p)));
      }
      if (textareaRef.current) textareaRef.current.style.height = "auto";
      // Map each confirmed id onto the temp id its optimistic row used,
      // so the stream keeps rendering those rows under the temp key and
      // React reconciles them in place (see rowKeyByIdRef).
      if (context?.tempIds) {
        result.messageIds.forEach((realId, i) => {
          const tempId = context.tempIds[i];
          if (tempId != null) rowKeyByIdRef.current.set(realId, tempId);
        });
        // Pre-reveal the confirmed ids in the same breath: the
        // refetch that onSettled triggers then renders them already
        // revealed under their temp keys, so a sent row never leaves
        // the stream for a frame between the optimistic and confirmed
        // data — the vanish half of the flicker. A held send (the
        // reader was up in history) is the exception: its rows stay
        // unrevealed until the hold releases, and its descriptors stay
        // in pendingSendRef so a racing refetch can still match them.
        const revealNow: number[] = [];
        result.messageIds.forEach((realId, i) => {
          const tempId = context.tempIds[i];
          if (tempId == null || heldOwnRef.current.has(tempId)) return;
          pendingSendRef.current = pendingSendRef.current.filter((d) => d.tempId !== tempId);
          revealNow.push(realId);
        });
        if (revealNow.length > 0) {
          setRevealedIds((prev) => {
            const copy = new Set(prev);
            for (const id of revealNow) copy.add(id);
            return copy;
          });
        }
      }
    },
    onError: (e, _vars, context) => {
      if (context?.tempIds) {
        for (const t of context.tempIds) heldOwnRef.current.delete(t);
        pendingSendRef.current = pendingSendRef.current.filter(
          (d) => !context.tempIds.includes(d.tempId),
        );
      }
      if (context?.prev) queryClient.setQueryData(["state"], context.prev);
      const raw = e instanceof Error ? e.message : "";
      setSendError(
        /exceeds 12 MiB|could not confirm/i.test(raw)
          ? "附件太大了：单次发送所有附件合计不能超过 8MB。请压缩或拆分后再发；输入框里的文字还在，可以先单独发送。"
          : raw || "发送失败，请重试（文字和附件都还在输入框里）",
      );
    },
    onSettled: (_res, _err, vars) => {
      for (const p of vars.files ?? []) URL.revokeObjectURL(p.previewUrl);
      queryClient.invalidateQueries({ queryKey: ["state"] });
    },
  });

  const submit = (e?: FormEvent) => {
    e?.preventDefault();
    const body = draft.trim();
    if ((!body && pendings.length === 0) || send.isPending) return;
    const attachTotal = pendings.reduce((n, p) => n + p.file.size, 0);
    if (attachTotal > MAX_ATTACH_TOTAL_BYTES) {
      const biggest = [...pendings].sort((a, b) => b.file.size - a.file.size)[0];
      setSendError(
        biggest && biggest.file.size > MAX_ATTACH_TOTAL_BYTES
          ? attachTooBigMsg(biggest.file.name, biggest.file.size)
          : `附件合计 ${fmtMB(attachTotal)}，超过上限 8MB（单次发送所有附件合计）。请删减、压缩或分几次发送；文字可以先单独发送。`,
      );
      return;
    }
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
    const vars: SendVars = {
      body,
      ...(quote ? { replyToId: quote.id, quoteSnapshot: quote } : {}),
      ...(quoteTask ? { replyToTaskId: quoteTask.id, reworkTask: quoteTask } : {}),
      ...(pendings.length > 0 ? { files: pendings } : {}),
      ...(mentions.all || mentions.ids.length > 0 ? { mentions } : {}),
    };
    // Draft/pendings stay until onSuccess confirms (see send flow):
    // a failed send keeps the text and files for retry.
    send.mutate(vars);
  };

  const pickFiles = (files: File[]) => {
    const accepted: PendingFile[] = [];
    let total = pendings.reduce((n, p) => n + p.file.size, 0);
    for (const file of files) {
      if (file.size > MAX_ATTACH_TOTAL_BYTES) {
        setSendError(attachTooBigMsg(file.name, file.size));
        continue;
      }
      if (total + file.size > MAX_ATTACH_TOTAL_BYTES) {
        setSendError(
          `附件合计将超过上限 8MB（单次发送所有附件合计），「${file.name}」未添加。请删减、压缩或分几次发送。`,
        );
        continue;
      }
      total += file.size;
      accepted.push({ file, previewUrl: URL.createObjectURL(file), kind: mediaKindOf(file) });
    }
    if (accepted.length > 0) {
      if (accepted.length === files.length) setSendError("");
      setPendings((prev) => [...prev, ...accepted].slice(0, 9));
    }
    textareaRef.current?.focus();
  };

  const removePending = (index: number) => {
    setPendings((prev) => {
      const target = prev[index];
      if (target) URL.revokeObjectURL(target.previewUrl);
      return prev.filter((_, i) => i !== index);
    });
  };

  /* ------------------------------ side effects ----------------------------- */

  // Unlock the audio context on the first gesture so message sounds can play.
  useEffect(() => {
    const unlock = () => ensureAudio();
    window.addEventListener("pointerdown", unlock, { once: true });
    return () => window.removeEventListener("pointerdown", unlock);
  }, []);

  // Staggered reveal scheduling: on each state refresh, brand-new
  // message ids either reveal at once (first load, the CEO's own
  // messages, a large catch-up backlog) or join the reveal queue.
  useEffect(() => {
    if (!data) return;
    if (!revealInitRef.current) {
      revealInitRef.current = true;
      // The first batch (the newest 50) renders settled: no
      // entrance animation on any of it, ever.
      for (const m of data.messages) {
        enteredKeysRef.current.add(m.id);
        noAnimateKeysRef.current.add(m.id);
      }
      setRevealedIds(new Set(data.messages.map((m) => m.id)));
      return;
    }
    const queuedIds = new Set(revealQueueRef.current);
    // "Fresh" is judged by the row's stable identity too: a confirmed
    // own message whose temp row key is already revealed (or held) is
    // not a new arrival and must never be processed a second time.
    const fresh = data.messages.filter(
      (m) =>
        !revealedIds.has(m.id) &&
        !revealedIds.has(rowKeyByIdRef.current.get(m.id) ?? m.id) &&
        !queuedIds.has(m.id),
    );
    if (fresh.length === 0) return;
    // Initial phase: the cache → fresh swap (and anything landing
    // in the settle window) appears all at once, settled — never
    // staggered 340ms apart, which pushed the opening view down
    // row by row like a slow slide to the bottom.
    if (inInitialPhase()) {
      for (const m of fresh) {
        enteredKeysRef.current.add(m.id);
        noAnimateKeysRef.current.add(m.id);
      }
      setRevealedIds((prev) => {
        const copy = new Set(prev);
        for (const m of fresh) copy.add(m.id);
        return copy;
      });
      return;
    }
    // Confirm matching: a refetch can land the confirmed rows of a
    // send whose own response this client has not processed yet (the
    // change-stamp poll races the send POST). Those rows are not new
    // arrivals — match them against the in-flight sends' optimistic
    // descriptors (same body / media name, first match in send order)
    // and pin each real id to its temp row key right away, so the row
    // renders under the identity that already entered (or is held)
    // instead of mounting as a stranger and replaying its entrance.
    if (ceo != null && pendingSendRef.current.length > 0) {
      for (const m of fresh) {
        if (m.id < 0 || m.senderId !== ceo.id) continue;
        const idx = pendingSendRef.current.findIndex(
          (d) => d.body === m.body && d.mediaName === (m.media?.name ?? ""),
        );
        if (idx < 0) continue;
        const [matched] = pendingSendRef.current.splice(idx, 1);
        if (matched) rowKeyByIdRef.current.set(m.id, matched.tempId);
      }
    }
    const freshRest = fresh.filter((m) => {
      const key = rowKeyByIdRef.current.get(m.id) ?? m.id;
      if (key === m.id) return true;
      // Matched above: already revealed under its temp key — done.
      // Held under its temp key — stays unrendered until the release.
      if (heldOwnRef.current.has(key)) return false;
      return !revealedIds.has(key);
    });
    const heldNow: number[] = [];
    const immediateIds = new Set<number>();
    for (const m of freshRest) {
      const isCeoMsg = ceo != null && m.senderId === ceo.id;
      if (!isCeoMsg && !rowKeyByIdRef.current.has(m.id)) continue;
      // A send made while the reader was up in history does not pop
      // in off screen: its optimistic rows are held back (below)
      // while the view glides to the bottom, then released with
      // their entrance. Sending re-enters follow mode, as it always
      // has — the glide below is that re-entry, sequenced BEFORE the
      // rows instead of together with them.
      if (isCeoMsg && m.id < 0 && !followingRef.current) heldNow.push(m.id);
      else immediateIds.add(m.id);
    }
    const queued = freshRest.filter((m) => !immediateIds.has(m.id) && !heldNow.includes(m.id));
    if (immediateIds.size > 0) {
      setRevealedIds((prev) => {
        const copy = new Set(prev);
        for (const id of immediateIds) copy.add(id);
        return copy;
      });
    }
    if (heldNow.length > 0) {
      for (const id of heldNow) heldOwnRef.current.add(id);
      followingRef.current = true;
      bottomAnchoredRef.current = true;
      const el = scrollRef.current;
      if (el) programmaticScroll(el, el.scrollHeight, "smooth");
      // Fallback: if the glide never reports a bottom landing (a
      // gesture took the view over mid-flight), release anyway — the
      // release itself decides animate vs. settled by the follow
      // state it finds.
      if (heldTimerRef.current == null) {
        heldTimerRef.current = window.setTimeout(() => {
          heldTimerRef.current = null;
          releaseHeldOwn();
        }, 1200);
      }
    }
    if (queued.length === 0) return;
    // Follow batch (task 69): a wave that arrives while the reader is
    // following opens a batch (or joins the one still arriving); the
    // scroll effect positions the whole batch by its measured height.
    // The first id is the earliest message of the wave — `queued` is
    // in stream order.
    if (followingRef.current && batchFirstIdRef.current == null) {
      batchFirstIdRef.current = queued[0]?.id ?? null;
    }
    if (revealQueueRef.current.length + queued.length > 10) {
      // Catch-up backlog (the app was left open, or a long absence):
      // flush at once rather than trickling in one message at a time.
      // The visibility rule applies to the whole flush: judged once,
      // now, by the follow state — if the reader is not following,
      // none of them animate, and every flushed row counts on the
      // new-message pill; while following, the flush is one batch and
      // the scroll effect positions it as a whole.
      if (!followingRef.current) {
        for (const m of queued) {
          noAnimateKeysRef.current.add(rowKeyByIdRef.current.get(m.id) ?? m.id);
        }
        setUnreadPillCount((c) => c + queued.length);
      }
      setRevealedIds((prev) => {
        const copy = new Set(prev);
        for (const m of queued) copy.add(m.id);
        return copy;
      });
      return;
    }
    for (const m of queued) revealQueueRef.current.push(m.id);
    drainRevealQueue();
  }, [data, ceo, revealedIds, drainRevealQueue, programmaticScroll, releaseHeldOwn, inInitialPhase]);

  // Stop pending reveal / hold timers with the component.
  useEffect(() => () => {
    if (revealTimerRef.current != null) window.clearTimeout(revealTimerRef.current);
    if (heldTimerRef.current != null) window.clearTimeout(heldTimerRef.current);
  }, []);

  // Receive sound: a genuinely new latest message from someone else.
  useEffect(() => {
    if (!data) return;
    const last = visibleMessages[visibleMessages.length - 1];
    if (!last) return;
    if (lastSeenRef.current === null) {
      lastSeenRef.current = last.id;
      return;
    }
    if (last.id > lastSeenRef.current) {
      lastSeenRef.current = last.id;
      if (ceo && last.senderId !== ceo.id) playReceiveSound();
    }
  }, [data, ceo, visibleMessages]);

  // The scroll-to-bottom trigger is the last row's STABLE key: the
  // optimistic → confirmed swap keeps the key, so confirming a sent
  // message does not restart a smooth scroll that is already under way
  // (the old id-based trigger fired twice per send — once for the temp
  // id, once for the real id — and the second scroll visibly stuttered
  // the stream mid-animation).
  const lastMessage = visibleMessages[visibleMessages.length - 1];
  const lastRowKey = lastMessage
    ? (rowKeyByIdRef.current.get(lastMessage.id) ?? lastMessage.id)
    : undefined;
  // Layout effect, not passive: positioning starts before the new
  // row paints, so a fresh arrival is never first drawn cut off
  // below the fold and only then scrolled into view.
  useLayoutEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    if (!scrollSettledRef.current) {
      // First positioning after mount (or after any remount of the
      // stream): land on the newest message instantly, before the
      // stream becomes visible (streamReady), so the first thing
      // painted is already the bottom — no sweep, ever.
      scrollSettledRef.current = true;
      followingRef.current = true;
      bottomAnchoredRef.current = true;
      el.scrollTop = el.scrollHeight;
      // Reveal is the gate effect's job (fresh data + quiet geometry);
      // revealing after two frames showed the cache snapshot and let
      // every later height change land as a visible jump.
      return;
    }
    // Initial phase (cache → fresh swap, late media heights): keep
    // re-pinning instantly while following; a smooth scroll here is
    // the visible top-to-bottom sweep on open.
    if (inInitialPhase() && followingRef.current) {
      bottomAnchoredRef.current = true;
      el.scrollTop = el.scrollHeight;
      return;
    }
    // The CEO's own just-sent message keeps the original stick-to-
    // bottom behavior (task 69, rule 5) and re-enters follow mode.
    const ownLast = lastMessage != null && ceo != null && lastMessage.senderId === ceo.id;
    const gliding = Date.now() < glideUntilRef.current;
    if (ownLast) {
      followingRef.current = true;
      bottomAnchoredRef.current = true;
      batchFirstIdRef.current = null;
      batchLockedRef.current = false;
      programmaticScroll(el, el.scrollHeight, gliding ? "auto" : "smooth");
      return;
    }
    // Not following: a background arrival (poll refresh, a member's
    // post, a card re-sort) never yanks a reader who scrolled up into
    // history; the rows land quietly at the bottom and count on the
    // pill (task 66). Any half-open follow batch is over.
    if (!followingRef.current) {
      bottomAnchoredRef.current = false;
      batchFirstIdRef.current = null;
      batchLockedRef.current = false;
      return;
    }
    // Following: position the arriving batch as a whole (task 69). A
    // tail change with no reveal batch open — a task-card re-sort on
    // its own — is a batch of that one row.
    if (batchFirstIdRef.current == null && lastMessage) {
      batchFirstIdRef.current = lastMessage.id;
    }
    const firstId = batchFirstIdRef.current;
    if (firstId != null && !batchLockedRef.current) {
      // Measure the batch as rendered NOW: from the top of its first
      // row (the avatar / name line) to the bottom of the stream's
      // last row. The measured elements are the row wrappers, which
      // the entrance animation never transforms (it plays on the inner
      // row root), so the measurement is the settled layout height of
      // everything revealed so far. Media that loads later and grows a
      // row does not retrigger this effect, so a positioned batch is
      // never dragged again by late height changes.
      const firstRow = el.querySelector<HTMLElement>(`[data-message-id="${firstId}"]`);
      const rows = el.querySelectorAll<HTMLElement>("[data-message-id]");
      const lastRow = rows[rows.length - 1];
      if (!firstRow || !lastRow) {
        batchFirstIdRef.current = null;
      } else {
        const containerTop = el.getBoundingClientRect().top + el.clientTop;
        const firstTop =
          firstRow.getBoundingClientRect().top - containerTop + el.scrollTop;
        const lastBottom =
          lastRow.getBoundingClientRect().bottom - containerTop + el.scrollTop;
        if (lastBottom - firstTop <= el.clientHeight) {
          // The whole batch fits one screen: shift up by the batch's
          // height so it shows in full, its bottom edge on the
          // window's bottom edge.
          bottomAnchoredRef.current = true;
          programmaticScroll(el, el.scrollHeight, gliding ? "auto" : "smooth");
        } else {
          // Taller than one screen: align the first row's very top
          // (avatar and name line) with the window's top and lock the
          // batch — the rest of the batch flows in below without ever
          // moving the view again, and the reader reads downward.
          bottomAnchoredRef.current = false;
          programmaticScroll(el, firstTop, gliding ? "auto" : "smooth");
          batchLockedRef.current = true;
        }
      }
    }
    // The batch closes once the reveal queue has fully drained; the
    // next wave then starts a fresh batch with its own first row.
    if (revealQueueRef.current.length === 0 && revealTimerRef.current == null) {
      batchFirstIdRef.current = null;
      batchLockedRef.current = false;
    }
    // Bottom-pin guarantee (task 89): a smooth follow scroll can be
    // interrupted — the next row of a near-simultaneous pair
    // inserting mid-flight, a late height change — and stop short
    // of the bottom, leaving the newest rows cut off below the
    // fold until the reader scrolls by hand. Once the motion has
    // had time to land, verify: still following, still anchored,
    // yet not actually at the bottom means the scroll fell short,
    // so finish it. A newer arrival re-runs this effect and
    // replaces the check (cleanup); a reader who took the view
    // over meanwhile has cleared following/anchored via their own
    // scroll, so this never yanks history reading.
    if (!bottomAnchoredRef.current) return;
    const settleTimer = window.setTimeout(() => {
      const scroller = scrollRef.current;
      if (!scroller || !followingRef.current || !bottomAnchoredRef.current) return;
      // Task 91: a stage-bar toggle moments ago owns the view — the
      // fold must land in place, not be finished off with a pin.
      if (Date.now() < stageToggleHoldUntil) return;
      if (batchLockedRef.current) return;
      const distance =
        scroller.scrollHeight - scroller.scrollTop - scroller.clientHeight;
      if (distance > 2) {
        programmaticScroll(scroller, scroller.scrollHeight, "smooth");
      }
    }, 520);
    return () => window.clearTimeout(settleTimer);
  }, [lastRowKey, inInitialPhase]);

  // Initial phase, every commit: pin to the bottom in the layout
  // pass, before paint, whatever just changed (cache → fresh swap,
  // typing indicator, stage bar, task card height). The main
  // scroll effect above only re-runs when the last row changes;
  // this one leaves no commit in which the opening view can sit
  // above the bottom and then visibly travel down to it.
  useLayoutEffect(() => {
    if (!streamReadyRef.current) lastGeometryChangeRef.current = Date.now();
    if (!inInitialPhase() || !followingRef.current) return;
    const el = scrollRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  });

  // Height growth that brings no new last row — media finishing
  // loading, the stage bar extending, a task card changing height,
  // the typing indicator appearing — never re-runs the scroll
  // effect, so while anchored it used to push the newest content
  // below the fold (task 89). Watch the content height; once it
  // has been stable for a beat, re-pin if following and anchored.
  // The debounce keeps this from fighting an arrival's smooth
  // follow scroll (it only finishes one that fell short), and the
  // guards keep it away from top-aligned batches and history.
  const hasData = data != null;
  useEffect(() => {
    if (!hasData) return;
    const el = scrollRef.current;
    const content = el?.querySelector<HTMLElement>("[data-message-scroll-content]");
    if (!el || !content || typeof ResizeObserver === "undefined") return;
    let timer: number | null = null;
    let first = true;
    let lastWidth = el.clientWidth;
    const observer = new ResizeObserver(() => {
      if (!streamReadyRef.current) lastGeometryChangeRef.current = Date.now();
      // Initial phase: compensate synchronously — ResizeObserver
      // callbacks run before paint, so pinning here means a late
      // image/stage-bar height change never shows as movement.
      // The debounced path below waited 360ms and then jumped.
      if (inInitialPhase()) {
        if (followingRef.current && !userGesturedRef.current) {
          el.scrollTop = el.scrollHeight;
        }
        lastWidth = el.clientWidth;
        first = false;
        return;
      }
      // Width change (sidebar collapse/expand, window resize,
      // drawer): the stream reflows to new heights; re-pin
      // instantly in the same pre-paint callback instead of
      // smooth-scrolling to catch up with the reflow.
      if (el.clientWidth !== lastWidth) {
        lastWidth = el.clientWidth;
        if (followingRef.current && bottomAnchoredRef.current && !batchLockedRef.current) {
          el.scrollTop = el.scrollHeight;
        }
        first = false;
        return;
      }
      if (first) { first = false; return; } // mount height, not growth
      if (timer != null) window.clearTimeout(timer);
      timer = window.setTimeout(() => {
        timer = null;
        if (!followingRef.current || !bottomAnchoredRef.current) return;
        if (batchLockedRef.current || !scrollSettledRef.current) return;
        // Task 91: a stage-bar unfold/fold is height growth too, and
        // this re-pin used to drag the view to the bottom ~a second
        // after the reader tapped a bar near the bottom. A toggle
        // holds re-pins off until its animation has fully settled.
        if (Date.now() < stageToggleHoldUntil) return;
        const distance = el.scrollHeight - el.scrollTop - el.clientHeight;
        if (distance > 2) {
          // Instant, always: a delayed smooth catch-up after a height
          // change reads as the stream jumping then sliding.
          el.scrollTop = el.scrollHeight;
        }
      }, 360);
    });
    observer.observe(content);
    // The scroller itself too: composer/keyboard growth shrinks
    // the visible height without changing content height, which
    // likewise leaves the newest rows below the fold.
    observer.observe(el);
    return () => {
      observer.disconnect();
      if (timer != null) window.clearTimeout(timer);
    };
  }, [hasData, programmaticScroll, inInitialPhase]);

  // Record every rendered row key as "entered" after the commit, so its
  // entrance animation can never replay on a later remount.
  useEffect(() => {
    if (!data) return;
    for (const m of visibleMessages) {
      enteredKeysRef.current.add(rowKeyByIdRef.current.get(m.id) ?? m.id);
    }
  }, [data, revealedIds]);

  const messages = data?.messages;
  const detailTask = data?.tasks.find((task) => task.id === detailTaskId);
  // Measure the old rows before React replaces or reorders them.
  const taskMoves = useMemo(() => {
    const container = scrollRef.current;
    const nextById = new Map(messages?.map((message) => [message.id, message]));
    const moved = new Map<number, string>();
    for (const message of committedMessagesRef.current.slice(0, -1)) {
      const next = nextById.get(message.id);
      if (message.kind === "assignment" && message.taskId != null &&
          next && next.createdAt > message.createdAt) {
        moved.set(message.id, next.createdAt);
      }
    }
    const glide = new Map<number, number>();
    const replace = new Map<number, string>();
    let anchor: { id: number; top: number } | undefined;
    if (container && moved.size > 0) {
      const viewportTop = container.getBoundingClientRect().top + container.clientTop;
      const viewportBottom = viewportTop + container.clientHeight;
      for (const row of Array.from(container.querySelectorAll<HTMLElement>("[data-message-id]"))) {
        const id = Number(row.dataset.messageId);
        const rect = row.getBoundingClientRect();
        const visible = rect.bottom > viewportTop && rect.top < viewportBottom;
        const moveTime = moved.get(id);
        if (moveTime) {
          if (visible) glide.set(id, rect.top - viewportTop);
          else replace.set(id, moveTime);
        } else if (visible && !anchor && nextById.has(id)) {
          anchor = { id, top: rect.top - viewportTop };
        }
      }
    }
    return { glide, replace, anchor };
  }, [messages]);

  useLayoutEffect(() => {
    committedMessagesRef.current = messages ?? [];
    for (const [id, key] of taskMoves.replace) {
      replacementKeysRef.current.set(id, key);
    }

    const container = scrollRef.current;
    if (!container) return;
    const { anchor, glide, replace } = taskMoves;
    const rowFor = (id: number) =>
      container.querySelector<HTMLElement>(`[data-message-id="${id}"]`);
    const relativeTop = (row: HTMLElement) =>
      row.getBoundingClientRect().top - container.getBoundingClientRect().top - container.clientTop;
    if (!streamReadyRef.current) return;
    if (replace.size > 0 && anchor) {
      const row = rowFor(anchor.id);
      if (row) {
        // Compensate only for displacement still present after native
        // scroll anchoring, before the browser paints the new order.
        const delta = relativeTop(row) - anchor.top;
        if (Math.abs(delta) >= 1) {
          container.scrollTo({ top: container.scrollTop + delta, behavior: "instant" });
        }
      }
    }

    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    for (const [id, previousTop] of glide) {
      const row = rowFor(id);
      if (!row) continue;
      taskGlidesRef.current.get(row)?.cancel();
      const dy = previousTop - relativeTop(row);
      if (Math.abs(dy) < 2) continue;
      glideUntilRef.current = Date.now() + 620;
      const animation = row.animate(
        [{ transform: `translateY(${dy}px)` }, { transform: "translateY(0)" }],
        { duration: 600, easing: "cubic-bezier(0.22, 0.9, 0.26, 1)" },
      );
      taskGlidesRef.current.set(row, animation);
    }
  }, [messages, taskMoves]);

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
  const activeTypingSignals = data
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

  // Typing row height compensation (2026-12-11 jump fix): the
  // indicator adds ~58px at the stream's end. This used to run in a
  // passive effect AFTER paint and smooth-scroll to catch up, so a
  // reader sitting at the bottom (the just-sent case) saw the stream
  // sit still, then visibly glide/jump down when typing appeared —
  // and the reverse when it vanished. Mature IMs (WeChat/Telegram)
  // compensate in the same frame the row's height lands. Layout
  // effect + instant pin: the row appears and the stream shifts up
  // in one paint, no travel. Only while following AND bottom-
  // anchored; a reader up in history is never moved.
  useLayoutEffect(() => {
    if (!data) return;
    const key = activeTypingSignals.map((s) => s.id).join(",");
    if (key !== typingKeyRef.current && streamReadyRef.current) {
      const el = scrollRef.current;
      if (el && followingRef.current && bottomAnchoredRef.current) {
        programmaticScrollUntilRef.current = Date.now() + 2000;
        el.scrollTop = el.scrollHeight;
      }
    }
    typingKeyRef.current = key;
  }, [data, typingActive, visibleMessages]);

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
    requestAnimationFrame(() => textareaRef.current?.focus());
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
      // The target may sit in history not yet lazy-loaded: page
      // older history in (50 at a time) until it renders, then jump.
      for (let i = 0; i < 40 && !document.getElementById(`msg-${id}`); i++) {
        const page = await loadOlderMessages();
        if (page.length === 0) break;
        await new Promise((r) => requestAnimationFrame(r));
      }
      const el = document.getElementById(`msg-${id}`);
      if (el) {
        followingRef.current = false;
        bottomAnchoredRef.current = false;
        el.scrollIntoView({ behavior: "smooth", block: "center" });
        setFlashId(id);
        window.setTimeout(() => setFlashId((f) => (f === id ? null : f)), 1500);
      }
    },
    [loadOlderMessages],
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
          onSelect: () => showViewer(media),
        });
      }
      // 查看输入提示词 (task 98): member and assistant messages only —
      // the CEO's own messages carry no prompt archive entry in the
      // menu (his send IS the trigger; the archive hangs off the
      // assistant/member messages it produced).
      const senderMember =
        message.senderId != null
          ? data?.members.find((m) => m.id === message.senderId)
          : undefined;
      if (senderMember && senderMember.role !== "ceo") {
        items.push({
          label: "查看输入提示词",
          icon: <FileText size={16} />,
          onSelect: () => showPromptArchive(message.id),
        });
      }
      showMenu({ x: e.clientX, y: e.clientY, items });
    },
    [focusComposer, showMenu, showViewer, showToast, showPromptArchive, data],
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
          onSelect: () => showGmNotice("移除成员请联系总经理办理"),
        });
      }
      showMenu({ x: e.clientX, y: e.clientY, items });
    },
    [mention, showMenu, showMemberSheet, showGmNotice],
  );

  /* --------------------------------- render -------------------------------- */

  // First-open only (task 102): with a persisted last state the query
  // is seeded synchronously and this screen never shows — the chat
  // paints from cache while the refresh runs. It remains for the very
  // first open of an install (no cache yet), where one real fetch is
  // unavoidable.
  if (state.isPending) {
    return (
      <div className="flex h-dvh items-center justify-center" style={{ background: "var(--bg)" }}>
        <p className="text-sm" style={{ color: "var(--dim)" }}>
          正在进入群聊…
        </p>
      </div>
    );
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
          {state.error instanceof Error ? state.error.message : "网络异常"}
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

  const memberById = new Map(data.members.map((m) => [m.id, m]));
  const taskById = new Map(data.tasks.map((t) => [t.id, t]));
  const stageEventsByMessage = new Map<number, StageEvent[]>();
  for (const ev of data.stageEvents ?? []) {
    const list = stageEventsByMessage.get(ev.messageId) ?? [];
    list.push(ev);
    stageEventsByMessage.set(ev.messageId, list);
  }
  const liveMember = memberSheet
    ? (data.members.find((m) => m.id === memberSheet.id) ?? null)
    : null;
  const quoteSender = quote ? memberById.get(quote.senderId ?? -1) : undefined;
  // A quoted task card (task 100) names the task in the quote strip —
  // the card message's own body is empty.
  const quotedTask = quote?.taskId != null ? taskById.get(quote.taskId) : undefined;

  const grouped = visibleMessages.map((msg, i) => {
    const prev = visibleMessages[i - 1];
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
  // sender/assistant, a task-bound media row, or a >10s gap breaks
  // the run; a lone image stays a single row with the large card.
  type GroupedRow = (typeof grouped)[number];
  const isGridImage = (m: Message) =>
    m.media?.kind === "image" && !m.body && m.taskId == null;
  const renderItems: { first: GroupedRow; grid?: GroupedRow[] }[] = [];
  for (let i = 0; i < grouped.length; i++) {
    const g = grouped[i]!;
    if (isGridImage(g.msg)) {
      const run: GroupedRow[] = [g];
      let j = i + 1;
      while (j < grouped.length) {
        const n = grouped[j]!;
        const prevInRun = run[run.length - 1]!;
        if (
          !isGridImage(n.msg) ||
          n.showDivider ||
          n.msg.senderId !== g.msg.senderId ||
          n.msg.assistantNo !== g.msg.assistantNo ||
          new Date(n.msg.createdAt).getTime() - new Date(prevInRun.msg.createdAt).getTime() > 10_000
        ) {
          break;
        }
        run.push(n);
        j++;
      }
      if (run.length >= 2) {
        renderItems.push({ first: g, grid: run });
        i = j - 1;
        continue;
      }
    }
    renderItems.push({ first: g });
  }

  const sidebar = (
    <Sidebar
      state={data}
      onOpenMember={showMemberSheet}
      onMemberMenu={openMemberMenu}
      onAddMember={(origin) => {
        bumpOverlay("add");
        rememberExpandOrigin("add", origin);
        setAddOpen(true);
      }}
      onOpenSettings={(origin) => {
        bumpOverlay("settings");
        rememberExpandOrigin("settings", origin);
        setSettingsOpen(true);
      }}
      onCollapse={() => setSidebarCollapsed(true)}
      onReworkTask={startRework}
      onOpenTask={openTaskDetails}
      onOpenTaskBoard={(origin) => {
        bumpOverlay("taskboard");
        rememberExpandOrigin("taskboard", origin);
        setTaskBoardOpen(true);
      }}
    />
  );

  return (
    <div
      className="muse-app fixed inset-0 flex overflow-hidden"
      style={{ background: "var(--bg)", color: "var(--text)" }}
      onPointerDownCapture={(e) => {
        // Pointer type follows the current gesture on devices with both touch and a mouse.
        document.documentElement.dataset.musePointer = e.pointerType;
      }}
      onContextMenuCapture={(e) => {
        if (e.target instanceof Element &&
            !e.target.closest("input, textarea, select, :read-write, [data-selecting-message]")) {
          e.preventDefault();
        }
      }}
    >
      <SafeAreaTopScrim backgroundColor="var(--surface)" />
      {/* Full-window layout: sidebar pinned left, chat column fills the
          rest, composer pinned to the chat column's bottom. */}
      <div className="flex w-full min-w-0" style={{ background: "var(--surface)" }}>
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

        <div className="flex min-w-0 flex-1 flex-col">
          <>
              {/* Keep the picker and message scroller in separate layers. */}
              <div className="relative isolate min-h-0 flex-1">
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
                {/* The message scroller: the app's single vertical
                    scroll container. overflow-y: auto + touch-action:
                    pan-y keep vertical panning (with momentum) fully
                    native; overflow-x: hidden on the container itself
                    is the horizontal lock for the list. Stop boundary
                    chaining on the scroller and translate only its
                    content for the visual rebound. */}
                <div
                  ref={bindMessageScroller}
                  className={`chat-scrollbar h-full overflow-x-hidden overflow-y-auto py-2 pt-safe${initialPhaseUi ? " chat-initial" : ""}`}
                  style={{
                    touchAction: "pan-y",
                    overscrollBehavior: "none",
                    // Programmatic positioning is always instant
                    // unless a caller explicitly asks for smooth
                    // (scrollTo behavior overrides this); a global
                    // smooth default would animate scrollTop writes.
                    scrollBehavior: "auto",
                    // Invisible until the first layout pin lands at
                    // the bottom (see streamReady) — opening the app
                    // never shows a top-to-bottom sweep.
                    visibility: streamReady ? "visible" : "hidden",
                  }}
                  inert={atOpen}
                  onScroll={onMessageScroll}
                  onTouchStart={onSwipeStart}
                  onTouchMove={onSwipeMove}
                  onTouchEnd={onSwipeEnd}
                  onTouchCancel={onSwipeCancel}
                >
                  {/* Clip translated overflow to keep scrollHeight stable. The
                      relative layer keeps row offsetTop stable during rebound. */}
                  <div className="overflow-clip">
                    <div className="relative" data-message-scroll-content>
                      {renderItems.map(({ first, grid }) => {
                        const { msg, showDivider, showName, showAvatar } = first;
                        // Rows render under their stable key (the temp id
                        // for a message the CEO sent this session), so the
                        // optimistic → confirmed swap reconciles in place.
                        // A grid row keys off its first message the same
                        // way — the wrapper spans the whole grid, which is
                        // what the batch measurement reads.
                        const rowKey = rowKeyByIdRef.current.get(msg.id) ?? msg.id;
                        const replacementKey = taskMoves.replace.get(msg.id) ?? replacementKeysRef.current.get(msg.id);
                        const rowAnimateIn =
                          !initialPhaseUi &&
                          !enteredKeysRef.current.has(rowKey) && !noAnimateKeysRef.current.has(rowKey);
                        return (
                          <div
                            key={replacementKey ? `${rowKey}:${replacementKey}` : rowKey}
                            data-row-id={rowKey}
                            data-message-id={msg.id}
                          >
                            {showDivider && (
                              <p className="py-2 text-center text-xs" style={{ color: "var(--dim)" }}>
                                {timeDividerLabel(msg.createdAt)}
                              </p>
                            )}
                            {grid ? (
                              <ImageGridRow
                                messages={grid.map((g) => g.msg)}
                                sender={msg.senderId != null ? memberById.get(msg.senderId) : undefined}
                                isCeo={msg.senderId != null && msg.senderId === ceo?.id}
                                showName={showName}
                                showAvatar={showAvatar}
                                flashId={flashId}
                                animateIn={rowAnimateIn}
                                cellAnimateIn={(m) => {
                                  const k = rowKeyByIdRef.current.get(m.id) ?? m.id;
                                  return !initialPhaseUi && !enteredKeysRef.current.has(k) && !noAnimateKeysRef.current.has(k);
                                }}
                                onOpenMember={showMemberSheet}
                                onAvatarMenu={openAvatarMenu}
                                onMessageMenu={openMessageMenu}
                                onOpenMedia={showViewer}
                                onJumpTo={jumpTo}
                                stageEvents={data.showStageBar === false ? [] : (stageEventsByMessage.get(msg.id) ?? [])}
                                assistantAvatarUrl={data.assistantAvatarUrl}
                              />
                            ) : (
                              <MessageRow
                                message={msg}
                                sender={msg.senderId != null ? memberById.get(msg.senderId) : undefined}
                                isCeo={msg.senderId != null && msg.senderId === ceo?.id}
                                showName={showName}
                                showAvatar={showAvatar}
                                task={msg.taskId != null ? taskById.get(msg.taskId) : undefined}
                                members={data.members}
                                flash={flashId === msg.id}
                                animateIn={rowAnimateIn}
                                onOpenMember={showMemberSheet}
                                onAvatarMenu={openAvatarMenu}
                                onMessageMenu={openMessageMenu}
                                onOpenMedia={showViewer}
                                onOpenTask={openTaskDetails}
                                onReworkTask={startRework}
                                onJumpTo={jumpTo}
                                stageEvents={data.showStageBar === false ? [] : (stageEventsByMessage.get(msg.id) ?? [])}
                                assistantAvatarUrl={data.assistantAvatarUrl}
                              />
                            )}
                          </div>
                        );
                      })}
                      {activeTypingSignals.map((s) => {
                        const m = memberById.get(s.memberId);
                        return m ? (
                          <TypingIndicator
                            key={s.id}
                            signal={s}
                            member={m}
                            assistantAvatarUrl={data.assistantAvatarUrl}
                          />
                        ) : null;
                      })}
                      <div className="h-2" />
                    </div>
                  </div>
                </div>
                {/* New-message pill (task 66): floats at the message
                    area's lower right, above the composer, below every
                    popup and the drawer. Shown while the reader is
                    away from the bottom and off-screen arrivals were
                    counted; tapping glides to the newest message and
                    clears the count. A quiet fade-in only.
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
                    onClick={jumpToLatest}
                    className="fade-in pressable absolute bottom-3 right-3 z-10 flex items-center gap-1.5 rounded-full py-2 pl-3 pr-3.5 text-sm font-medium shadow-lg"
                    style={{ background: "var(--accent)", color: "var(--on-accent)" }}
                  >
                    <ArrowDown size={15} strokeWidth={2.5} />
                    {unreadPillCount > 0 && awayFromBottom
                      ? `${unreadPillCount} 条新消息`
                      : "最新消息"}
                  </button>
                )}
                {atOpen && (
                  <div className="pointer-events-none absolute inset-0 z-30 flex items-end px-3 pb-2">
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
                          className="no-scrollbar min-h-0 max-h-[264px] touch-pan-y overflow-x-hidden overflow-y-auto overscroll-none py-1.5"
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

              {/* Composer */}
              <div
                className="relative shrink-0 pb-safe"
                style={{
                  background: "var(--header-bg)",
                  backdropFilter: "blur(18px)",
                  WebkitBackdropFilter: "blur(18px)",
                  borderTop: "1px solid var(--border)",
                }}
              >
                {(quote || quoteTask) && (
                  <div
                    className="fade-in mx-3 mt-2 flex items-center gap-2 rounded-xl px-3 py-2 text-sm"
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
                          返工任务{" "}
                          <span className="font-semibold">
                            #{quoteTask.id} {quoteTask.title}
                          </span>
                        </>
                      ) : quotedTask ? (
                        <>
                          引用 任务{" "}
                          <span className="font-semibold">
                            #{quotedTask.id} {quotedTask.title}
                          </span>
                        </>
                      ) : (
                        <>
                          引用 <span className="font-semibold">{quoteSender?.name ?? "成员"}</span>：
                          {quote?.body || quote?.media?.name || ""}
                        </>
                      )}
                    </p>
                    <button
                      type="button"
                      aria-label={quoteTask ? "取消返工" : "取消引用"}
                      className="pressable flex shrink-0 items-center justify-center rounded-full"
                      style={{ width: 24, height: 24, background: "var(--surface)", color: "var(--dim)" }}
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
                  <div className="fade-in mx-3 mt-2 flex flex-wrap gap-2.5 pt-1.5">
                    {pendings.map((p, i) => (
                      <div key={p.previewUrl} className="relative shrink-0">
                        {p.kind === "image" ? (
                          // Task 119: tap the staged attachment to see
                          // it large in the same viewer sent images use.
                          <button
                            type="button"
                            aria-label={`查看大图 ${p.file.name}`}
                            className="pressable block rounded-xl"
                            onClick={() =>
                              showViewer({
                                kind: "image",
                                name: p.file.name,
                                mime: p.file.type,
                                url: p.previewUrl,
                              })
                            }
                          >
                            <img
                              src={p.previewUrl}
                              alt={p.file.name}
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
                  </div>
                )}
                {sendError && (
                  <p className="px-4 pt-2 text-xs" style={{ color: "var(--red)" }}>
                    {sendError}
                  </p>
                )}
                <form onSubmit={submit} className="flex items-end gap-2 px-3 pb-2 pt-2">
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
                      className="pressable absolute bottom-[3px] left-[5px] z-10 flex items-center justify-center rounded-full"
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
                    className="no-scrollbar block max-h-[300px] min-h-[38px] w-full resize-none rounded-[19px] py-2 pl-11 pr-3.5 text-sm outline-none"
                    style={{ background: "var(--surface)", border: "1px solid var(--border)", color: "var(--text)" }}
                    onChange={(e) => {
                      setDraft(e.target.value);
                      // Grows one line at a time (scrollHeight steps per
                      // line), capped at the new top tier of 300px.
                      const el = e.target;
                      el.style.height = "auto";
                      el.style.height = `${Math.min(el.scrollHeight + 2, 300)}px`;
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
                            ta.focus();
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
                    style={{ width: 34, height: 34, background: "var(--accent)", marginBottom: 2 }}
                  >
                    <ArrowUp size={19} strokeWidth={2.6} />
                  </button>
                </form>
              </div>
            </>
        </div>
      </div>

      {/* Mobile sidebar drawer: backdrop blur follows the drag, the panel
          follows the finger, and it is fully removed from layout on lg. */}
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
            backdropFilter: drawerProgress ? `blur(${BACKDROP_BLUR_MAX_PX * drawerProgress}px)` : "none",
            transition: drawerDrag != null ? "none" : `backdrop-filter ${drawerSlideTiming}`,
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
        <aside
          className="absolute right-0 top-0 h-full"
          style={{
            width: drawerW,
            transform: `translateX(${drawerOffset}px)`,
            transition: drawerDrag != null ? "none" : `transform ${drawerSlideTiming}`,
            boxShadow: "-12px 0 32px rgba(0,0,0,0.18)",
            touchAction: "pan-y",
          }}
          onTouchStart={onSwipeStart}
          onTouchMove={onSwipeMove}
          onTouchEnd={onSwipeEnd}
          onTouchCancel={onSwipeCancel}
        >
          {sidebar}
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
          messages={allMessages}
          onClose={() => setDetailTaskId(null)}
          onRework={startRework}
          expandOrigin={expandOrigins.task ?? null}
        />
      )}
      {viewer && (
        <MediaViewer
          media={viewer}
          onClose={closeViewer}
          onNotify={showToast}
          closing={closingOverlays.has("viewer")}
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
          <span
            className="rounded-full px-4 py-1.5 text-sm font-medium text-white shadow-lg"
            style={{ background: "rgba(28,28,30,0.88)" }}
          >
            {toast}
          </span>
        </div>
      )}
    </div>
  );
}
