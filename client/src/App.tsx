// Muse 控制台 — a turn-based group-chat console in the iOS Messages style.
// The CEO (right side) directs Muse (总经理) and pulled-in AI tools (left
// side). The app is a faithful ledger: it never speaks for anyone — every
// message was posted by the CEO in the composer or relayed verbatim by the
// GM through the member-post actions.

import {
useCallback,
useEffect, useLayoutEffect, useMemo, useRef,
useState,
type FormEvent,
  type PointerEvent as RPointerEvent,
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
ChevronUp,
CircleCheck,
CircleHelp,
Coins,
Copy,
Download,
Eye,
FileText,
ImagePlus,
Info,
KeyRound,
Maximize2,
MessageCircle,
MessagesSquare,
PanelLeft,
Paperclip,
Play,
RefreshCw,
Reply,
ScrollText,
TextCursor,
Settings,
Trash2,
TrendingUp,
Upload,
UserPlus,
Users,
X,
} from "lucide-react";
import { api, type ApiResponse } from "./api";
import { attachChatOverscroll } from "./chatOverscroll";
import type { Actions } from "../../server/src/actions";
import logoMuse from "./assets/logo-muse.svg";
import logoGemini from "./assets/logo-gemini.svg";
import logoFal from "./assets/logo-fal.png";
import logoMinimax from "./assets/logo-minimax.png";
import logoChatgpt from "./assets/logo-chatgpt.svg";
import logoDeepseek from "./assets/logo-deepseek.svg";
import logoDoubao from "./assets/logo-doubao.png";

const FIELDS = actionFields<typeof Actions>();

type State = ApiResponse<typeof api, "getState">;
type Member = State["members"][number];
type Quota = Member["quotas"][number];
type Task = State["tasks"][number];
type Message = State["messages"][number];
type Command = State["commands"][number];
type Media = NonNullable<Message["media"]>;

// Official platform brand logos, keyed by members.avatar_key. The CEO has
// no logo — his avatar is his own uploaded photo (member.avatarUrl).
const AVATAR_IMAGES: Record<string, string> = {
  "logo-muse": logoMuse,
  "logo-gemini": logoGemini,
  "logo-fal": logoFal,
  "logo-minimax": logoMinimax,
  "logo-chatgpt": logoChatgpt,
  "logo-deepseek": logoDeepseek,
  "logo-doubao": logoDoubao,
};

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

// The quota card's update stamp, exactly as Lnta总 prescribed it: full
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
  onOpen: (member: Member) => void;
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
        onOpen(member);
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
  // One figure per entry, nothing repeated (Lnta总's simplification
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

function MarkdownBody({
  body,
  members,
  onAccentBg,
}: {
  body: string;
  members: Member[];
  onAccentBg: boolean;
}): ReactNode {
  const html = useMemo(() => {
    const names = ["所有人", ...members.map((m) => m.name)]
      .filter(Boolean)
      .sort((a, b) => b.length - a.length);
    return buildMarkdownHtml(body, names);
  }, [body, members]);
  // Preserve the text nodes while the menu opens and closes, so stored
  // ranges and active selections survive those renders.
  const markup = useMemo(() => ({ __html: html }), [html]);
  return (
    <div
      className={`md-body${onAccentBg ? " md-on-accent" : ""}`}
      dangerouslySetInnerHTML={markup}
    />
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

// Tasks have exactly three display states, maintained one-way by the GM:
// 准备中 (queued — the card is posted the moment the task is raised;
// renamed from 接收中 at Lnta总's order, 2026-12-10),
// 进行中 (working — the member/platform has actually picked it up), and
// 已完成 (done). There is no acceptance step and no percentage anywhere.
const TASK_STATUS: Record<Task["status"], { label: string; color: string }> = {
  queued: { label: "准备中", color: "var(--dim-2)" },
  working: { label: "进行中", color: "var(--amber)" },
  review: { label: "已完成", color: "var(--green)" },
  done: { label: "已完成", color: "var(--green)" },
  cancelled: { label: "已取消", color: "var(--dim)" },
};

// The single status renderer shared by the chat task card and the
// sidebar recent-task rows, so a task reads identically everywhere:
// every state keeps its colored dot (the unified status symbol —
// 进行中's amber dot breathes, 准备中's dot is quiet and still), and
// 进行中 additionally animates its own three characters in the
// typing dots' wave (see .status-wave-char in theme.css, added at
// Lnta总's order 2026-12-10 — the dot stays, the wave is extra).
// 已完成/已取消 stay plain static text.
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
      <span className="inline-flex items-center gap-1.5" style={{ color: st.color }}>
        <span
          aria-hidden="true"
          className="inline-block rounded-full"
          style={{ width: 6, height: 6, background: "var(--dim)" }}
        />
        准备中
      </span>
    );
  }
  return <span style={{ color: st.color }}>{st.label}</span>;
}

// The task card is its own message template with a fixed structure and a
// small, content-sized footprint: task title, assignee · department, and
// the status chip at the right. It never carries media (deliverables are
// separate messages), and its width hugs its content instead of
// stretching to the bubble cap; only an over-long title truncates, at
// the card's max width.
//
// Below the assignee line sits the report area: the GM's report texts
// for this task （分派 / 进度 / 成果汇报） live here instead of as chat
// bubbles. Collapsed, it is a single line — the latest report, same
// size and color as the assignee line, truncated with an ellipsis —
// with an expand chevron at its right edge. Expanding unfolds the
// earlier reports above it (chronological order, full text) with a
// smooth downward animation, and the latest report unwraps to its full
// text; the chevron flips to collapse and restores the compact card.
function TaskCard({ task, members, onOpen }: {
  task: Task;
  members: Member[];
  onOpen: (taskId: number) => void;
}) {
  const assignee = members.find((m) => m.id === task.assigneeId);
  const st = TASK_STATUS[task.status];
  const [reportsOpen, setReportsOpen] = useState(false);
  const reports = task.reports;
  const latest = reports[reports.length - 1];
  const earlier = reports.slice(0, -1);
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
      <div className="flex items-center gap-2.5">
        <p className="min-w-0 truncate text-sm font-semibold">#{task.id} {task.title}</p>
        <span
          className="shrink-0 rounded-full px-2 py-0.5 text-[11px] font-medium"
          style={{ background: "var(--surface-2)", color: st.color }}
        >
          <TaskStatusLabel status={task.status} />
        </span>
      </div>
      <p className="mt-0.5 truncate text-xs" style={{ color: "var(--dim)" }}>
        {assignee ? `${assignee.name} · ${assignee.department}` : "待分派"}
      </p>
      {latest && (
        <div className="mt-1">
          {earlier.length > 0 && (
            <div
              className={`report-region ${reportsOpen ? "report-region-open" : ""}`}
              aria-hidden={!reportsOpen}
            >
              <div className="report-region-inner">
                <div className="flex flex-col gap-1 pb-1.5">
                  {earlier.map((r) => (
                    <p
                      key={r.id}
                      className="whitespace-pre-wrap break-words text-xs"
                      style={{ color: "var(--dim)" }}
                    >
                      {r.body}
                    </p>
                  ))}
                </div>
              </div>
            </div>
          )}
          <div className="flex items-start gap-1">
            <p
              className={`min-w-0 flex-1 text-xs ${
                reportsOpen ? "whitespace-pre-wrap break-words" : "truncate"
              }`}
              style={{ color: "var(--dim)" }}
            >
              {latest.body}
            </p>
            <button
              type="button"
              aria-label={reportsOpen ? "收起汇报" : "展开全部汇报"}
              aria-expanded={reportsOpen}
              onClick={() => setReportsOpen((v) => !v)}
              className="pressable relative z-20 flex shrink-0 items-center justify-center rounded-full"
              style={{ width: 20, height: 20, minHeight: 20, color: "var(--dim)" }}
            >
              {reportsOpen ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
            </button>
          </div>
        </div>
      )}
      </div>
    </div>
  );
}

const TASK_STEP_LABELS = {
  chat: "任务沟通",
  progress: "进度汇报",
  result: "成果汇报",
  question: "问题",
  blocked: "阻塞汇报",
  assignment: "分派",
  system: "系统记录",
} satisfies Record<Message["kind"], string>;

function taskCardElement(taskId: number) {
  return document.querySelector<HTMLElement>(`[data-task-card="${taskId}"]`);
}

function taskPanelFrames(panel: HTMLElement, taskId: number): Keyframe[] {
  const card = taskCardElement(taskId);
  const source = card?.getBoundingClientRect();
  const viewport = card?.closest("[data-message-scroll-content]")?.parentElement?.parentElement?.getBoundingClientRect();
  const target = panel.getBoundingClientRect();
  if (!source?.width || !source.height ||
    source.bottom <= Math.max(0, viewport?.top ?? 0) ||
    source.top >= Math.min(window.innerHeight, viewport?.bottom ?? window.innerHeight)) {
    return [{ opacity: 0 }, { opacity: 1 }];
  }

  const x = source.left + (source.width - target.width) / 2 - target.left;
  const y = source.top + (source.height - target.height) / 2 - target.top;
  const sx = source.width / target.width;
  const sy = source.height / target.height;
  const skew = Math.max(-9, Math.min(9, x / 22));
  return [
    { transform: `translate(${x}px, ${y}px) scale(${sx}, ${sy})`, borderRadius: `${16 / sx}px / ${16 / sy}px`, opacity: 0.84 },
    {
      offset: 0.36,
      transform: `translate(${x * 0.42}px, ${y * 0.48}px) skewX(${skew}deg) scale(${0.38 + sx * 0.55}, ${0.60 + sy * 0.35})`,
      borderRadius: "32px",
      opacity: 1,
    },
    { transform: "none", borderRadius: "26px", opacity: 1 },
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

function TaskDetails({ task, members, messages, onClose }: {
  task: Task;
  members: Member[];
  messages: Message[];
  onClose: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const panel = useRef<HTMLElement>(null);
  const scrim = useRef<HTMLDivElement>(null);
  const content = useRef<HTMLDivElement>(null);
  const animations = useRef<Animation[]>([]);
  const closing = useRef(false);
  const assignee = members.find((member) => member.id === task.assigneeId);
  const steps = [
    ...task.reports.map((report) => {
      const label = report.body.match(/^\s*【(分派|进度|成果|阻塞)(?:汇报)?】/)?.[1];
      return { ...report, label: label ? `${label}记录` : "任务汇报", sender: "", attachment: "" };
    }),
    ...messages
      .filter((message) => message.taskId === task.id && message.kind !== "assignment" && (message.body.trim() || message.media))
      .map((message) => ({
        ...message,
        label: TASK_STEP_LABELS[message.kind],
        sender: members.find((member) => member.id === message.senderId)?.name,
        attachment: message.media?.name,
      })),
  ].sort((a, b) => Date.parse(a.createdAt) - Date.parse(b.createdAt) || a.id - b.id);

  useLayoutEffect(() => {
    const modal = dialog.current!;
    modal.showModal();
    if (!window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      animations.current = [
        ...animateTaskPanel(
          panel.current!, modal, taskPanelFrames(panel.current!, task.id),
          [{ backdropFilter: "blur(0px)" }, { backdropFilter: `blur(${BACKDROP_BLUR_MAX_PX}px)` }],
          { duration: 360, easing: "cubic-bezier(0.22, 0.70, 0.24, 1)" },
        ),
        content.current!.animate([{ opacity: 0 }, { opacity: 1 }], {
          delay: 70, duration: 150, easing: "ease-out", fill: "backwards",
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
      const start = { transform: current.transform, borderRadius: current.borderRadius, opacity: current.opacity };
      const modal = dialog.current!;
      const backdropFilter = getComputedStyle(modal).backdropFilter;
      const bodyOpacity = getComputedStyle(body).opacity;
      const interrupted = animations.current[0]?.playState === "running";
      animations.current.forEach((animation) => animation.cancel());
      const frames = taskPanelFrames(surface, task.id);
      const reverseFrames: Keyframe[] = frames.map(({ offset, ...frame }) => ({
        ...frame, offset: offset == null ? undefined : 1 - offset,
      })).reverse();
      reverseFrames[0] = start;
      if (interrupted && reverseFrames.length === 3) reverseFrames.splice(1, 1);
      animations.current = [
        ...animateTaskPanel(
          surface, modal, reverseFrames,
          [{ backdropFilter }, { backdropFilter: "blur(0px)" }],
          { duration: 250, easing: "cubic-bezier(0.40, 0, 0.65, 1)", fill: "forwards" },
        ),
        body.animate([{ opacity: bodyOpacity }, { opacity: 0 }], { duration: 120, fill: "forwards" }),
      ];
      try {
        await animations.current[0]!.finished;
      } catch {
        return;
      }
    }
    dialog.current?.close();
    taskCardElement(task.id)?.querySelector<HTMLButtonElement>(".task-card-details-trigger")?.focus({ preventScroll: true });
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
            </dl>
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
            <section className="task-details-section">
              <h3>执行记录</h3>
              {steps.length === 0 ? <p className="task-details-text">暂无执行记录</p> : (
                <ol className="task-details-timeline">
                  {steps.map((step) => (
                    <li key={step.id}>
                      <div className="task-details-step">
                        <strong>{step.label}{step.sender ? ` · ${step.sender}` : ""}</strong>
                        <time dateTime={step.createdAt}>{new Date(step.createdAt).toLocaleString("zh-CN", { hour12: false })}</time>
                      </div>
                      {step.body.trim() && <p className="task-details-text">{step.body}</p>}
                      {step.attachment && <p className="task-details-text">附件：{step.attachment}</p>}
                    </li>
                  ))}
                </ol>
              )}
            </section>
            {task.result.trim() && !steps.some((step) => step.body.trim() === task.result.trim()) && (
              <section className="task-details-section">
                <h3>任务成果</h3>
                <p className="task-details-text">{task.result}</p>
              </section>
            )}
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
}: {
  signal: TypingSignal;
  member: Member;
}) {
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
    <div className="fade-in flex justify-start px-3 py-0.5">
      <div className="mr-2 w-9 shrink-0">
        <Avatar member={member} size={36} />
      </div>
      <div className="flex flex-col items-start">
        <p className="mb-0.5 ml-1 text-xs" style={{ color: "var(--dim)" }}>
          {member.name} · {member.department} {member.title}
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
          aria-label={`${member.name} 正在输入中`}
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
            if (media.url) naturalSizeCache.set(media.url, size);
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
            if (media.url) naturalSizeCache.set(media.url, size);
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
  onJumpTo,
}: {
  message: Message;
  sender: Member | undefined;
  isCeo: boolean;
  showName: boolean;
  showAvatar: boolean;
  task: Task | undefined;
  members: Member[];
  flash: boolean;
  animateIn: boolean;
  onOpenMember: (member: Member) => void;
  onAvatarMenu: (e: { clientX: number; clientY: number }, member: Member) => void;
  onMessageMenu: (
    e: { clientX: number; clientY: number },
    message: Message,
    selectWord?: () => void,
  ) => void;
  onOpenMedia: (media: Media) => void;
  onOpenTask: (taskId: number) => void;
  onJumpTo: (id: number) => void;
}) {
  // Resolve the optional word from the original press before opening the menu.
  const textBubbleRef = useRef<HTMLDivElement>(null);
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
      className={`${animate ? "msg-in " : ""}flex px-3 ${isCeo ? "justify-end" : "justify-start"} py-0.5 ${flash ? "flash-ring" : ""}`}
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
            {sender.name} · {sender.department} {sender.title}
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
          className="long-press-target flex w-full min-w-0 flex-col gap-1.5"
          style={{ alignItems: isCeo ? "flex-end" : "flex-start" }}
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
            <TaskCard task={task} members={members} onOpen={onOpenTask} />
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

function MemberRow({
  member,
  onOpen,
  onMenu,
}: {
  member: Member;
  onOpen: (m: Member) => void;
  onMenu: (
    e: { clientX: number; clientY: number; preventDefault?: () => void; stopPropagation?: () => void },
    m: Member,
  ) => void;
}) {
  // Long press anywhere on the row (the avatar included) opens the same
  // menu as the desktop right-click; the tap that follows a fired long
  // press is swallowed so it doesn't also open the profile sheet.
  const rowLongPress = useLongPress((x, y) =>
    onMenu({ clientX: x, clientY: y }, member),
  );
  const { onClickCapture: _lpClickCapture, ...rowLpHandlers } = rowLongPress.handlers;
  return (
    <button
      type="button"
      onClick={() => {
        if (rowLongPress.consumeLongPressClick()) return;
        onOpen(member);
      }}
      onContextMenu={(e) => onMenu(e, member)}
      {...rowLpHandlers}
      className="pressable long-press-target flex w-full items-center gap-3 px-4 py-2.5 text-left"
      style={{ minHeight: 64 }}
    >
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
}: {
  state: State;
  onOpenMember: (m: Member) => void;
  onMemberMenu: (
    e: { clientX: number; clientY: number; preventDefault?: () => void; stopPropagation?: () => void },
    m: Member,
  ) => void;
  onAddMember: () => void;
  onOpenSettings: () => void;
  onCollapse?: () => void;
}) {
  const recentTasks = state.tasks.slice(0, 6);
  return (
    <div className="flex h-full flex-col" style={{ background: "var(--surface)" }}>
      <div className="flex items-center justify-between px-4 pb-1 pt-4">
        <h2 className="text-xl font-bold">成员</h2>
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={onAddMember}
            aria-label="拉入新成员"
            title="拉入新成员"
            className="pressable flex items-center justify-center rounded-full text-white"
            style={{ background: "var(--accent)", width: 34, height: 34 }}
          >
            <UserPlus size={16} />
          </button>
          <button
            type="button"
            onClick={onOpenSettings}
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
      <div className="no-scrollbar min-h-0 flex-1 overflow-x-hidden overflow-y-auto">
        <div className="divide-y" style={{ borderColor: "var(--border)" }}>
          {state.members.map((m) => (
            <div key={m.id} style={{ borderColor: "var(--border)" }}>
              <MemberRow member={m} onOpen={onOpenMember} onMenu={onMemberMenu} />
            </div>
          ))}
        </div>
        {recentTasks.length > 0 && (
          <div className="px-4 pb-8 pt-5">
            <h3 className="mb-2 text-sm font-semibold" style={{ color: "var(--dim-2)" }}>
              最近任务
            </h3>
            <div className="space-y-2">
              {recentTasks.map((t) => {
                const assignee = state.members.find((m) => m.id === t.assigneeId);
                return (
                  <div
                    key={t.id}
                    className="rounded-2xl px-3 py-2.5"
                    style={{ background: "var(--surface-2)" }}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <p className="min-w-0 flex-1 truncate text-sm font-medium">{t.title}</p>
                      <span className="shrink-0 text-xs font-medium">
                        <TaskStatusLabel status={t.status} />
                      </span>
                    </div>
                    <p className="mt-0.5 text-xs" style={{ color: "var(--dim)" }}>
                      {assignee ? `${assignee.name} 负责` : "待分派"} ·{" "}
                      {new Date(t.createdAt).toLocaleDateString("zh-CN")}
                    </p>
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

/* ---------------------------------- sheet ---------------------------------- */

function Sheet({
  title,
  onClose,
  closing = false,
  floatingClose = false,
  children,
}: {
  title: string;
  onClose: () => void;
  closing?: boolean;
  // floatingClose: no header bar — the sheet's own content provides the
  // title (the member sheet prints it over its cover banner, where it
  // scrolls away with the page), and the close button floats fixed at
  // the sheet's top-right corner above the scrolling content.
  floatingClose?: boolean;
  children: ReactNode;
}) {
  // Same edge treatment as the chat stream: with the app-wide overscroll
  // lock, a sheet scroller dragged past its top or bottom edge used to
  // sit dead — no bounce, and later swipes stopped scrolling it at all.
  // The chat bounce helper gives the pull somewhere to go and rebounds.
  // The scroller's inner structure mirrors the chat stream exactly (see
  // the message scroller): the translated content sits inside an
  // overflow-clip wrapper, so a pull never changes the scroller's
  // scrollHeight mid-gesture — with the content as the scroller's direct
  // child, its translated overflow grew/shrank the scrollable area,
  // WebKit clamped scrollTop mid-touch, and the scroller stopped
  // answering later swipes (the profile-card regression). The clip
  // wrapper is INSIDE the scroller, never an ancestor of one.
  const bindSheetScroller = useCallback((scroller: HTMLDivElement | null) => {
    if (!scroller) return;
    const content = scroller.querySelector<HTMLElement>("[data-sheet-scroll-content]");
    const detach = content && attachChatOverscroll(scroller, content);
    return () => {
      detach?.();
    };
  }, []);
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center sm:items-center">
      <button
        type="button"
        aria-label="关闭"
        className={`overlay-backdrop absolute inset-0 ${closing ? "backdrop-out" : "fade-in"}`}
        style={{ background: "rgba(0,0,0,0.4)", backgroundImage: "none" }}
        onClick={onClose}
      />
      <div
        className={`${closing ? "sheet-out" : "sheet-up"} relative flex max-h-[88dvh] w-full max-w-lg flex-col overflow-hidden rounded-t-3xl sm:rounded-3xl`}
        style={{ background: "var(--surface)" }}
        role="dialog"
        aria-label={title}
      >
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
              as the chat stream. The horizontal padding lives on this
              wrapper (not the scroller) so the clip box's padding edge
              is the sheet's full width: sheet content keeps its 20px
              inset, and the member cover's -mx-5 bleed reaches exactly
              the padding-box edge and is not clipped. The relative
              layer keeps child offsets stable during rebound. */}
          <div className="overflow-clip px-5">
            <div className="relative" data-sheet-scroll-content>
              {children}
            </div>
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

/* ------------------------------ member sheet ------------------------------ */
// Every member shares one minimum profile template (employee card +
// credential status + quotas). On top of that, the 个性化资料 block reflects
// how this specific member is actually connected — API key recorded,
// browser login, subscription, official logo attached or still pending.

function MemberSheet({
  member,
  onClose,
  closing = false,
}: {
  member: Member;
  onClose: () => void;
  closing?: boolean;
}) {
  const queryClient = useQueryClient();
  const [name, setName] = useState(member.name);
  const [department, setDepartment] = useState(member.department);
  const [title, setTitle] = useState(member.title);
  const [capabilities, setCapabilities] = useState(member.capabilities);
  const [error, setError] = useState("");
  const [removeNotice, setRemoveNotice] = useState(false);
  const [quotaNotice, setQuotaNotice] = useState(false);
  const [avatarError, setAvatarError] = useState("");
  const avatarInputRef = useRef<HTMLInputElement>(null);
  const [coverError, setCoverError] = useState("");
  const coverInputRef = useRef<HTMLInputElement>(null);

  const uploadAvatar = useMutation({
    mutationFn: async (file: File) => {
      const encoded = await fileToBase64(file);
      return await api.setCeoAvatar({
        file: {
          dataBase64: encoded.dataBase64,
          mimeType: encoded.mimeType || file.type || "application/octet-stream",
          filename: file.name,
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
      const encoded = await fileToBase64(file);
      return await api.setCeoCover({
        file: {
          dataBase64: encoded.dataBase64,
          mimeType: encoded.mimeType || file.type || "application/octet-stream",
          filename: file.name,
        },
      });
    },
    onSuccess: () => {
      setCoverError("");
      queryClient.invalidateQueries({ queryKey: ["state"] });
    },
    onError: (e) => setCoverError(e instanceof Error ? e.message : "背景图上传失败，请重试"),
  });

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
      }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["state"] });
      onClose();
    },
    onError: (e) => setError(e instanceof Error ? e.message : "保存失败，请重试"),
  });

  return (
    <Sheet title={member.role === "ceo" ? "我的资料" : "成员资料"} onClose={onClose} closing={closing} floatingClose>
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
              <Coins size={14} /> 额度
            </p>
            <button
              type="button"
              className="flex items-center gap-1 rounded-full px-2.5 py-1 text-sm font-medium"
              style={{ color: "var(--accent)", background: "var(--surface)", minHeight: 30 }}
              onClick={() => setQuotaNotice(true)}
            >
              <RefreshCw size={13} /> 更新
            </button>
          </div>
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
          {quotaNotice && (
            <p className="fade-in mt-2.5 flex items-center gap-1.5 text-sm" style={{ color: "var(--dim-2)" }}>
              <Info size={13} className="shrink-0" /> 额度由总经理维护更新
            </p>
          )}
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

      {error && (
        <p className="mt-3 text-sm" style={{ color: "var(--red)" }}>
          {error}
        </p>
      )}
      <button
        type="button"
        className="mt-5 w-full rounded-full py-2.5 text-base font-semibold text-white disabled:opacity-50"
        style={{ background: "var(--accent)", minHeight: 48 }}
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
      {member.role === "tool" && (
        <>
          <button
            type="button"
            className="mt-3 w-full py-2 text-sm font-medium"
            style={{ color: "var(--red)" }}
            onClick={() => setRemoveNotice(true)}
          >
            移出群聊
          </button>
          {removeNotice && (
            <p className="fade-in mt-1 flex items-center justify-center gap-1.5 text-center text-sm" style={{ color: "var(--dim-2)" }}>
              <Info size={13} className="shrink-0" /> 移除成员请联系总经理办理
            </p>
          )}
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

function AddMemberSheet({ onClose, closing = false }: { onClose: () => void; closing?: boolean }) {
  return (
    <Sheet title="拉入新成员" onClose={onClose} closing={closing}>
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

function SettingsSheet({
  state,
  onClose,
  closing = false,
}: {
  state: State;
  onClose: () => void;
  closing?: boolean;
}) {
  const queryClient = useQueryClient();
  const [discipline, setDiscipline] = useState(state.discipline);
  const [commands, setCommands] = useState<Command[]>(state.commands);
  const [enterToSend, setEnterToSend] = useState(state.enterToSend);
  const [syncAppTasks, setSyncAppTasks] = useState(state.syncAppTasks);
  const [patrol, setPatrol] = useState(String(state.patrolIntervalSecs));
  const [relayContextCount, setRelayContextCount] = useState(String(state.relayContextCount));
  const [relayContextError, setRelayContextError] = useState("");
  const [patrolError, setPatrolError] = useState("");
  const [error, setError] = useState("");

  const patrolValue = Number(patrol);
  const patrolValid =
    patrol.trim() !== "" && Number.isInteger(patrolValue) && patrolValue >= 1 && patrolValue <= 86400;

  const save = useMutation({
    mutationFn: async (vars: { enterToSend: boolean; syncAppTasks: boolean }) =>
      await api.updateSettings({
        discipline: discipline.trim(),
        commands,
        patrolIntervalSecs: patrolValue,
        relayContextCount: Number(relayContextCount),
        enterToSend: vars.enterToSend,
        syncAppTasks: vars.syncAppTasks,
      }),
    onSuccess: (_, vars) => {
      queryClient.setQueryData<State>(["state"], (current) =>
        current && { ...current, enterToSend: vars.enterToSend, syncAppTasks: vars.syncAppTasks },
      );
      queryClient.invalidateQueries({ queryKey: ["state"] });
      onClose();
    },
    onError: (e) => setError(e instanceof Error ? e.message : "保存失败，请重试"),
  });

  return (
    <Sheet title="设置" onClose={onClose} closing={closing}>
      <label
        className="mb-6 flex min-h-11 cursor-pointer items-center justify-between gap-3 rounded-2xl px-3.5 text-sm font-semibold"
        style={{ background: "var(--surface-2)" }}
      >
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
      <p className="mb-1 mt-6 flex items-center gap-1.5 text-sm font-semibold">巡查间隔</p>
      <div className="flex items-center gap-2">
        <input
          {...FIELDS.updateSettings.patrolIntervalSecs}
          type="number"
          inputMode="numeric"
          aria-label="巡查间隔（秒）"
          className="w-28 rounded-xl px-3 py-2 text-sm outline-none"
          style={inputStyle}
          value={patrol}
          onChange={(e) => {
            setPatrol(e.target.value);
            setPatrolError("");
          }}
        />
        <span className="text-sm" style={{ color: "var(--dim-2)" }}>
          秒
        </span>
        <div className="ml-1 flex flex-wrap gap-1.5">
          {[5, 10, 30, 60, 300].map((s) => (
            <button
              key={s}
              type="button"
              aria-label={`巡查间隔 ${s} 秒`}
              aria-pressed={patrolValid && patrolValue === s}
              className="pressable rounded-full px-3 py-1.5 text-sm font-medium"
              style={{
                background: patrolValid && patrolValue === s ? "var(--accent)" : "var(--surface-2)",
                color: patrolValid && patrolValue === s ? "#fff" : "var(--text)",
                minHeight: 32,
              }}
              onClick={() => {
                setPatrol(String(s));
                setPatrolError("");
              }}
            >
              {s} 秒
            </button>
          ))}
        </div>
      </div>
      <p className="mt-1.5 text-xs leading-relaxed" style={{ color: "var(--dim)" }}>
        巡查每隔该秒数检查一次群里有没有 CEO 的新消息，有就唤醒总经理处理。间隔可低至 1
        秒（仅在输入框里填写），但尽量不要低于 5 秒——过于频繁的巡查会增加总经理的处理负担。
      </p>
      {patrolError && (
        <p className="mt-2 text-sm" style={{ color: "var(--red)" }}>
          {patrolError}
        </p>
      )}
      <label className="mb-1 mt-6 block text-sm font-semibold">
        中转上下文条数
        <input
          {...FIELDS.updateSettings.relayContextCount}
          type="number"
          inputMode="numeric"
          className="mt-2 block w-28 rounded-xl px-3 py-2 text-sm font-normal outline-none"
          style={inputStyle}
          aria-describedby="relay-context-count-description"
          aria-invalid={Boolean(relayContextError)}
          value={relayContextCount}
          onChange={(e) => {
            setRelayContextCount(e.target.value);
            setRelayContextError("");
          }}
        />
      </label>
      <p id="relay-context-count-description" className="mt-1.5 text-xs" style={{ color: "var(--dim)" }}>
        中转时附带的最近群消息条数，默认 10 条。
      </p>
      {relayContextError && (
        <p className="mt-2 text-sm" style={{ color: "var(--red)" }}>
          {relayContextError}
        </p>
      )}
      {error && (
        <p className="mt-3 text-sm" style={{ color: "var(--red)" }}>
          {error}
        </p>
      )}
      <button
        type="button"
        className="mt-5 w-full rounded-full py-2.5 text-base font-semibold text-white disabled:opacity-50"
        style={{ background: "var(--accent)", minHeight: 48 }}
        disabled={save.isPending || !discipline.trim()}
        onClick={() => {
          if (!discipline.trim()) {
            setError("中转纪律不能为空");
            return;
          }
          if (!patrolValid) {
            setPatrolError("巡查间隔需为不小于 1 秒的整数（秒）");
            return;
          }
          const count = Number(relayContextCount);
          if (!Number.isSafeInteger(count) || count < 1) {
            setRelayContextError("中转上下文条数需为正整数");
            return;
          }
          save.mutate({ enterToSend, syncAppTasks });
        }}
      >
        {save.isPending ? "保存中…" : "保存设置"}
      </button>
    </Sheet>
  );
}

/* ---------------------------------- app ----------------------------------- */

type PendingFile = { file: File; previewUrl: string; kind: Media["kind"] };

type SendVars = {
  body: string;
  replyToId?: number;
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
    refetchInterval: 30000,
  });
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
  const [pendings, setPendings] = useState<PendingFile[]>([]);
  const [sendError, setSendError] = useState("");
  const [menu, setMenu] = useState<MenuState>(null);
  const [detailTaskId, setDetailTaskId] = useState<number | null>(null);
  const [viewer, setViewer] = useState<Media | null>(null);
  const [flashId, setFlashId] = useState<number | null>(null);
  const [memberSheet, setMemberSheet] = useState<Member | null>(null);
  const [addOpen, setAddOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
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
  const typingKeyRef = useRef("");
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const lastSeenRef = useRef<number | null>(null);
  /* --------------------- staggered message reveal ---------------------- */
  // Messages that land in state in the same poll used to render all at
  // once — a batch posted within the same second visibly "flushed"
  // into the stream together, which no real group chat does (CEO rule,
  // 2026-12-10). New arrivals now reveal one at a time: the first
  // immediately, each next after a random 0.2–2s pause. History present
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
      el.scrollTo({ top, behavior });
    },
    [],
  );
  const onMessageScroll = useCallback(() => {
    const el = scrollRef.current;
    if (!el) return;
    const away = el.scrollHeight - el.scrollTop - el.clientHeight >= 160;
    setAwayFromBottom((prev) => (prev === away ? prev : away));
    if (!away) setUnreadPillCount((prev) => (prev === 0 ? prev : 0));
    // Follow state (task 69): moved only by the reader's own scrolls.
    // Scroll events raised by a programmatic follow scroll still
    // inside its window leave the state untouched; a manual scroll
    // away from the bottom is what ends follow mode.
    if (Date.now() >= programmaticScrollUntilRef.current) {
      followingRef.current = !away;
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
  }, [releaseHeldOwn]);
  const jumpToLatest = useCallback(() => {
    const el = scrollRef.current;
    if (el) {
      followingRef.current = true;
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
      }, 200 + Math.random() * 1800);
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
  const CLOSE_FADE_MS = 200;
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

  const beginClose = useCallback((key: string, close: () => void) => {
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
      }, CLOSE_FADE_MS),
    );
  }, []);

  const closeMenu = useCallback(() => beginClose("menu", () => setMenu(null)), [beginClose]);
  const closeViewer = useCallback(() => beginClose("viewer", () => setViewer(null)), [beginClose]);
  const closeMemberSheet = useCallback(
    () => beginClose("member", () => setMemberSheet(null)),
    [beginClose],
  );
  const closeAddSheet = useCallback(() => beginClose("add", () => setAddOpen(false)), [beginClose]);
  const closeSettingsSheet = useCallback(
    () => beginClose("settings", () => setSettingsOpen(false)),
    [beginClose],
  );
  const closeGmNotice = useCallback(
    () => beginClose("gmnotice", () => setGmNotice(null)),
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
  const showMemberSheet = useCallback(
    (m: Member) => {
      bumpOverlay("member");
      setMemberSheet(m);
    },
    [bumpOverlay],
  );
  const showGmNotice = useCallback(
    (text: string) => {
      bumpOverlay("gmnotice");
      setGmNotice(text);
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
  const visibleMessages = data
    ? (revealInitRef.current
        ? data.messages.filter(
            (m) => revealedIds.has(m.id) || revealedIds.has(rowKeyByIdRef.current.get(m.id) ?? m.id),
          )
        : data.messages)
    : [];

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
        const replyTo: Message["replyTo"] =
          vars.quoteSnapshot?.replyTo ??
          (vars.quoteSnapshot
            ? {
                id: vars.quoteSnapshot.id,
                senderName:
                  prev.members.find((m) => m.id === vars.quoteSnapshot!.senderId)?.name ?? "成员",
                snippet: vars.quoteSnapshot.body.slice(0, 60) || vars.quoteSnapshot.media?.name || "",
              }
            : null);
        // The optimistic rows mirror the server's storage shape exactly
        // — the text as its own row first, then one media row per
        // attachment — so the confirmed data swaps in without the layout
        // reshaping (previously the first attachment rode inside the
        // text row and jumped out into its own row on confirmation).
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
        if (vars.body) {
          pushTemp({
            senderId: ceo.id,
            kind: "chat",
            body: vars.body,
            mentions: vars.mentions ?? { all: false, ids: [] },
            taskId: null,
            media: null,
            replyTo,
          });
        }
        files.forEach((p, i) => {
          pushTemp({
            senderId: ceo.id,
            kind: "chat",
            body: "",
            mentions: { all: false, ids: [] },
            taskId: null,
            media: { kind: p.kind, name: p.file.name, mime: p.file.type, url: p.previewUrl },
            replyTo: !vars.body && i === 0 ? replyTo : null,
          });
        });
        queryClient.setQueryData<State>(["state"], {
          ...prev,
          messages: [...prev.messages, ...optimistic],
        });
        return { prev, tempIds };
      }
      return { prev, tempIds: [] as number[] };
    },
    onSuccess: (result, _vars, context) => {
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
      setSendError(e instanceof Error ? e.message : "发送失败，请重试");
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
        if (body.includes(`@${m.name}`)) mentionIds.add(m.id);
      }
    }
    const mentions = { all: mentionAll, ids: [...mentionIds] };
    const vars: SendVars = {
      body,
      ...(quote ? { replyToId: quote.id, quoteSnapshot: quote } : {}),
      ...(pendings.length > 0 ? { files: pendings } : {}),
      ...(mentions.all || mentions.ids.length > 0 ? { mentions } : {}),
    };
    setDraft("");
    setQuote(null);
    setPendings([]);
    setAtPicks([]);
    setAtPopup(null);
    if (textareaRef.current) textareaRef.current.style.height = "auto";
    send.mutate(vars);
  };

  const pickFiles = (files: File[]) => {
    const accepted: PendingFile[] = [];
    for (const file of files) {
      if (file.size > 30 * 1024 * 1024) {
        setSendError(`「${file.name}」超过 30MB，暂时无法发送`);
        continue;
      }
      accepted.push({ file, previewUrl: URL.createObjectURL(file), kind: mediaKindOf(file) });
    }
    if (accepted.length > 0) {
      setSendError("");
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
  }, [data, ceo, revealedIds, drainRevealQueue, programmaticScroll, releaseHeldOwn]);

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
  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    if (!scrollSettledRef.current) {
      // First positioning after mount (or after any remount of the
      // stream): land on the newest message instantly. A smooth scroll
      // here is the visible "jump to top, then scroll all the way
      // down" sweep.
      scrollSettledRef.current = true;
      followingRef.current = true;
      el.scrollTo({ top: el.scrollHeight, behavior: "auto" });
      return;
    }
    // The CEO's own just-sent message keeps the original stick-to-
    // bottom behavior (task 69, rule 5) and re-enters follow mode.
    const ownLast = lastMessage != null && ceo != null && lastMessage.senderId === ceo.id;
    const gliding = Date.now() < glideUntilRef.current;
    if (ownLast) {
      followingRef.current = true;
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
          programmaticScroll(el, el.scrollHeight, gliding ? "auto" : "smooth");
        } else {
          // Taller than one screen: align the first row's very top
          // (avatar and name line) with the window's top and lock the
          // batch — the rest of the batch flows in below without ever
          // moving the view again, and the reader reads downward.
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
  }, [lastRowKey]);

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
        (m) => m.senderId === s.memberId && new Date(m.createdAt).getTime() > signalAt,
      );
    },
    [],
  );

  // Keep the typing indicator in view when a new one appears.
  useEffect(() => {
    if (!data) return;
    const key = data.typingSignals
      .filter((s) => typingActive(s, visibleMessages))
      .map((s) => s.id)
      .join(",");
    if (key && key !== typingKeyRef.current) {
      const el = scrollRef.current;
      // Same anchor rule as the message scroll: follow the typing
      // indicator only while the reader is in follow mode (task 69's
      // persistent state, not an instantaneous distance).
      if (el && followingRef.current) {
        const gliding = Date.now() < glideUntilRef.current;
        programmaticScroll(el, el.scrollHeight, gliding ? "auto" : "smooth");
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
      else if (memberSheet) closeMemberSheet();
      else if (gmNotice) closeGmNotice();
      else if (settingsOpen) closeSettingsSheet();
      else if (addOpen) closeAddSheet();
      else if (drawerOpen) closeDrawer();
      else if (quote) setQuote(null);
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
    memberSheet,
    gmNotice,
    settingsOpen,
    addOpen,
    quote,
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

  const jumpTo = useCallback((id: number) => {
    const el = document.getElementById(`msg-${id}`);
    if (el) {
      el.scrollIntoView({ behavior: "smooth", block: "center" });
      setFlashId(id);
      window.setTimeout(() => setFlashId((f) => (f === id ? null : f)), 1500);
    }
  }, []);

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
      showMenu({ x: e.clientX, y: e.clientY, items });
    },
    [focusComposer, showMenu, showViewer, showToast],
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
  const liveMember = memberSheet
    ? (data.members.find((m) => m.id === memberSheet.id) ?? null)
    : null;
  const quoteSender = quote ? memberById.get(quote.senderId ?? -1) : undefined;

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
      (!prev || prev.senderId !== msg.senderId || prev.kind === "system" || showDivider);
    return { msg, showDivider, showName: firstOfRun, showAvatar: firstOfRun };
  });

  const sidebar = (
    <Sidebar
      state={data}
      onOpenMember={showMemberSheet}
      onMemberMenu={openMemberMenu}
      onAddMember={() => {
        bumpOverlay("add");
        setAddOpen(true);
      }}
      onOpenSettings={() => {
        bumpOverlay("settings");
        setSettingsOpen(true);
      }}
      onCollapse={() => setSidebarCollapsed(true)}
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
                  className="no-scrollbar h-full overflow-x-hidden overflow-y-auto py-2 pt-safe"
                  style={{ touchAction: "pan-y", overscrollBehavior: "none" }}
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
                      {grouped.map(({ msg, showDivider, showName, showAvatar }) => {
                        // Rows render under their stable key (the temp id
                        // for a message the CEO sent this session), so the
                        // optimistic → confirmed swap reconciles in place.
                        const rowKey = rowKeyByIdRef.current.get(msg.id) ?? msg.id;
                        const replacementKey = taskMoves.replace.get(msg.id) ?? replacementKeysRef.current.get(msg.id);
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
                            <MessageRow
                              message={msg}
                              sender={msg.senderId != null ? memberById.get(msg.senderId) : undefined}
                              isCeo={msg.senderId != null && msg.senderId === ceo?.id}
                              showName={showName}
                              showAvatar={showAvatar}
                              task={msg.taskId != null ? taskById.get(msg.taskId) : undefined}
                              members={data.members}
                              flash={flashId === msg.id}
                              animateIn={!enteredKeysRef.current.has(rowKey) && !noAnimateKeysRef.current.has(rowKey)}
                              onOpenMember={showMemberSheet}
                              onAvatarMenu={openAvatarMenu}
                              onMessageMenu={openMessageMenu}
                              onOpenMedia={showViewer}
                              onOpenTask={setDetailTaskId}
                              onJumpTo={jumpTo}
                            />
                          </div>
                        );
                      })}
                      {data.typingSignals
                        .filter((s) => typingActive(s, visibleMessages))
                        .map((s) => {
                          const m = memberById.get(s.memberId);
                          return m ? (
                            <TypingIndicator key={s.id} signal={s} member={m} />
                          ) : null;
                        })}
                      <div className="h-2" />
                    </div>
                  </div>
                </div>
                {/* New-message pill (task 66): floats at the message
                    area's lower right, above the composer, below every
                    popup and the drawer. Shown only while the reader
                    is away from the bottom and off-screen arrivals
                    were counted; tapping glides to the newest message
                    and clears the count. A quiet fade-in only. */}
                {unreadPillCount > 0 && awayFromBottom && (
                  <button
                    type="button"
                    aria-label={`${unreadPillCount} 条新消息，点按查看最新消息`}
                    onClick={jumpToLatest}
                    className="fade-in pressable absolute bottom-3 right-3 z-10 flex items-center gap-1.5 rounded-full py-2 pl-3 pr-3.5 text-sm font-medium shadow-lg"
                    style={{ background: "var(--accent)", color: "var(--on-accent)" }}
                  >
                    <ArrowDown size={15} strokeWidth={2.5} />
                    {unreadPillCount} 条新消息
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
                {quote && (
                  <div
                    className="fade-in mx-3 mt-2 flex items-center gap-2 rounded-xl px-3 py-2 text-sm"
                    style={{ background: "var(--surface-2)", color: "var(--dim-2)" }}
                  >
                    <Reply size={14} className="shrink-0" style={{ color: "var(--accent)" }} />
                    <p className="min-w-0 flex-1 truncate">
                      引用 <span className="font-semibold">{quoteSender?.name ?? "成员"}</span>：
                      {quote.body || quote.media?.name || ""}
                    </p>
                    <button
                      type="button"
                      aria-label="取消引用"
                      className="pressable flex shrink-0 items-center justify-center rounded-full"
                      style={{ width: 24, height: 24, background: "var(--surface)", color: "var(--dim)" }}
                      onClick={() => setQuote(null)}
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
                          <img
                            src={p.previewUrl}
                            alt={p.file.name}
                            className="h-14 w-14 rounded-xl object-cover"
                            style={{ border: "1px solid var(--border)" }}
                          />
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
                      // Pasted files can arrive either as clipboardData
                      // .files or only as items (screenshots and images
                      // copied from other apps often come through items
                      // alone) — read both so a pasted image always
                      // becomes an attachment.
                      const files: File[] = [];
                      const seen = new Set<File>();
                      for (const f of Array.from(e.clipboardData?.files ?? [])) {
                        if (!seen.has(f)) {
                          seen.add(f);
                          files.push(f);
                        }
                      }
                      for (const item of Array.from(e.clipboardData?.items ?? [])) {
                        if (item.kind !== "file") continue;
                        const f = item.getAsFile();
                        if (f && !seen.has(f)) {
                          seen.add(f);
                          files.push(f);
                        }
                      }
                      if (files.length > 0) {
                        e.preventDefault();
                        pickFiles(files);
                      }
                    }}
                    onKeyDown={(e) => {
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
          messages={data.messages}
          onClose={() => setDetailTaskId(null)}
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
      {liveMember && (
        <MemberSheet
          key={liveMember.id}
          member={liveMember}
          onClose={closeMemberSheet}
          closing={closingOverlays.has("member")}
        />
      )}
      {addOpen && <AddMemberSheet onClose={closeAddSheet} closing={closingOverlays.has("add")} />}
      {settingsOpen && (
        <SettingsSheet
          state={data}
          onClose={closeSettingsSheet}
          closing={closingOverlays.has("settings")}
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
