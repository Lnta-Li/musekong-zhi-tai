#!/usr/bin/env python3
"""Event-driven stale-message watchdog for Muse控制台.

Watches app.db-wal via inotify. Each new CEO message schedules a one-shot
check 30 seconds later (pure script, no AI): if the message still has zero
stage events and no non-CEO reply after it, the spawned assistant is deemed
silently gone and an escalation record is inserted, which the existing
console-escalation hook relays to wake the GM.
"""
import ctypes
import ctypes.util
import os
import sqlite3
import struct
import sys
import threading
import time

APP_DIR = "<APP_DIR>"
DB_PATH = os.path.join(APP_DIR, "app.db")
STATE_DIR = "<HOME>/hooks/state"
WM_FILE = os.path.join(STATE_DIR, "console-stale-watcher-watermark")
DEFAULT_DELAY_SECS = 30


def delay_secs():
    """Read stale_check_secs from settings (10/30/60), default 30."""
    try:
        con = connect()
        row = con.execute(
            "SELECT value FROM settings WHERE key='stale_check_secs'"
        ).fetchone()
        con.close()
        v = int(row[0]) if row else DEFAULT_DELAY_SECS
        return v if v in (10, 30, 60) else DEFAULT_DELAY_SECS
    except Exception:
        return DEFAULT_DELAY_SECS

libc = ctypes.CDLL(ctypes.util.find_library("c"), use_errno=True)
IN_MODIFY = 0x00000002


def log(msg):
    print(f"[{time.strftime('%H:%M:%S')}] {msg}", flush=True)


def connect():
    return sqlite3.connect(f"file:{DB_PATH}?mode=ro", uri=True, timeout=5)


def check_message(msg_id, retries=0):
    """30s after send: assistant gone? -> insert escalation.

    Batched sends (2026-12-14): rows sharing a batch_key are ONE send
    that dispatches exactly once, keyed to the batch's anchor (its
    text row, else its first row) — stage events live on the anchor
    only. Non-anchor rows are covered by the anchor's own check and
    never escalate on their own; the anchor's check defers while the
    batch is still arriving (its newest row younger than the delay),
    because the dispatch — and with it any stage event — only
    happens on the final call. Before this, every chunk row of a
    multi-image send collected its own false escalation.
    """
    try:
        con = connect()
        row = con.execute(
            "SELECT body, created_at, reply_to_id, batch_key FROM messages WHERE id=?", (msg_id,)
        ).fetchone()
        if row and row[3]:
            batch = con.execute(
                "SELECT id, body, created_at FROM messages WHERE batch_key=? ORDER BY id",
                (row[3],),
            ).fetchall()
            if batch:
                anchor = next((r for r in batch if (r[1] or "").strip()), batch[0])
                if anchor[0] != msg_id:
                    log(f"msg {msg_id}: covered by batch anchor {anchor[0]}")
                    con.close()
                    return
                newest = max(r[2] for r in batch)
                if time.time() * 1000 - newest < delay_secs() * 1000 and retries < 10:
                    d = delay_secs()
                    log(f"msg {msg_id}: batch still arriving, recheck in {d}s")
                    con.close()
                    t = threading.Timer(d, check_message, args=(msg_id, retries + 1))
                    t.daemon = True
                    t.start()
                    return
        stage = con.execute(
            "SELECT count(*) FROM stage_events WHERE message_id=?", (msg_id,)
        ).fetchone()[0]
        reply = con.execute(
            "SELECT count(*) FROM messages WHERE id>? AND sender_id!=1", (msg_id,)
        ).fetchone()[0]
        quote_note = ""
        if row and row[2]:
            q = con.execute(
                "SELECT m.body, mb.name FROM messages m "
                "LEFT JOIN members mb ON mb.id=m.sender_id WHERE m.id=?", (row[2],)
            ).fetchone()
            if q:
                quote_note = f"本条引用了 {q[1] or '系统'} 的消息：「{(q[0] or '')[:500]}」。"
        con.close()
        if row is None or stage > 0 or reply > 0:
            log(f"msg {msg_id}: ok (stage={stage} reply={reply})")
            return
        body, created_at, _reply_to, _batch_key = row
        # assistant number from prompt archive if present
        con = connect()
        arch = con.execute(
            "SELECT assistant_no FROM prompt_archives WHERE trigger_message_id=? "
            "AND kind='assistant_input' ORDER BY id DESC LIMIT 1", (msg_id,)
        ).fetchone()
        con.close()
        assistant_no = arch[0] if arch else 0
        detail = (
            f"群消息超过30秒无人回复（脚本判定）：消息 id={msg_id}，"
            f"原文「{body[:200]}」。{quote_note}处理子进程无任何阶段事件、无后续回复，"
            f"疑似无声消失。请应用外 Muse 本人检查：正常则静默退出，不正常则介入接手原任务（不创建新任务；无原任务卡时才为原请求建卡）。"
        )
        wcon = sqlite3.connect(DB_PATH, timeout=10)
        wcon.execute(
            "INSERT INTO escalations (task_id, message_id, assistant_no, detail, status, created_at) "
            "VALUES (NULL, ?, ?, ?, 'pending', ?)",
            (msg_id, assistant_no, detail, int(time.time() * 1000)),
        )
        # remove the vanished assistant's typing signal in sync
        if assistant_no:
            wcon.execute(
                "DELETE FROM typing_signals WHERE assistant_no=?", (assistant_no,)
            )
        wcon.commit()
        wcon.close()
        log(f"msg {msg_id}: STALE -> escalation inserted, typing removed (assistant_no={assistant_no})")
    except Exception as e:
        log(f"msg {msg_id}: check error {e!r}")


def scan_new(watermark):
    """Return (new CEO message ids past watermark, new watermark)."""
    con = connect()
    rows = con.execute(
        "SELECT id FROM messages WHERE sender_id=1 AND id>? ORDER BY id", (watermark,)
    ).fetchall()
    con.close()
    ids = [r[0] for r in rows]
    return ids, (ids[-1] if ids else watermark)


def main():
    os.makedirs(STATE_DIR, exist_ok=True)
    if os.path.exists(WM_FILE):
        watermark = int(open(WM_FILE).read().strip() or 0)
    else:
        con = connect()
        watermark = con.execute(
            "SELECT coalesce(max(id),0) FROM messages WHERE sender_id=1"
        ).fetchone()[0]
        con.close()
        open(WM_FILE, "w").write(str(watermark))
    log(f"stale watcher up, watermark={watermark}, default delay={DEFAULT_DELAY_SECS}s (settings stale_check_secs)")

    fd = libc.inotify_init1(os.O_NONBLOCK)
    if fd < 0:
        raise OSError(ctypes.get_errno(), "inotify_init1 failed")
    for path in (DB_PATH + "-wal", DB_PATH):
        if os.path.exists(path):
            # SQLite may open WAL/SHM files with write-capable descriptors
            # even for scans. Closing those descriptors can wake our own
            # watch again without any database changes.
            libc.inotify_add_watch(fd, path.encode(), IN_MODIFY)

    pending = set()
    while True:
        # drain inotify events (blocking with timeout via select)
        import select
        r, _, _ = select.select([fd], [], [], 30)
        if r:
            try:
                os.read(fd, 65536)
            except BlockingIOError:
                pass
        # scan regardless (30s safety sweep shares the loop; checks are per-message timers)
        try:
            ids, watermark = scan_new(watermark)
        except Exception as e:
            log(f"scan error {e!r}")
            continue
        for msg_id in ids:
            if msg_id in pending:
                continue
            pending.add(msg_id)
            open(WM_FILE, "w").write(str(watermark))
            d = delay_secs()
            log(f"msg {msg_id}: scheduled check in {d}s")
            t = threading.Timer(d, check_message, args=(msg_id,))
            t.daemon = True
            t.start()


if __name__ == "__main__":
    main()
