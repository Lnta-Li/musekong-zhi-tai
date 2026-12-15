#!/usr/bin/env python3
"""Muse控制台 typing 看守（inotify 版）。

安装说明：把下方 DB_PATH 中的 <APP_DIR> 替换为本应用的目录
（即包含 app.db 的文件夹，如 ~/workspace/ts-spaces/<slug>）。

旧版每 1.5 秒轮询数据库发现 CEO 新消息再点亮 typing 动画。
新版用 inotify 盯 app.db-wal 写入事件，写入后毫秒级检查：
发现比水位线新的 CEO 消息、且该消息附近没有已存在的 typing 信号时，
补插一条信号（sendMessage 动作本身会同步插信号，本看守是即时兜底，
覆盖动作侧插入失败或消息经其他路径落库的情况）。

修复 typing 重复点亮与总经理信号不熄灭：
1) 补插前先等 2 秒宽限期——sendMessage 是先落消息、后插信号，看守若
   在消息落库的同一瞬间就检查，会抢在动作侧前面补插，随后动作侧再插
   一条，同一条消息就挂两条信号。等宽限期后动作侧信号已在，兜底只在
   动作侧真的没插时才出手（仍在应用 15 秒显示窗内）。
2) 补插用单条 INSERT...WHERE NOT EXISTS 原子语句，检查与插入不可分割。
3) 每次检查顺带清理：同一成员同一 trigger_at 的重复信号只留最早一条；
   已到终局阶段（done/no_action/blocked/attached）的消息，其总经理
   typing 信号立即删除，不再等总经理发言或 10 分钟超时才熄灭。
"""
import ctypes
import os
import select
import sqlite3
import sys
import time

DB_PATH = "<APP_DIR>/app.db"
WAL_PATH = DB_PATH + "-wal"
STATE_FILE = os.path.expanduser("~/hooks/state/console-typing-watcher-watermark")

IN_MODIFY = 0x00000002
IN_ATTRIB = 0x00000004
IN_MOVE_SELF = 0x00000800
IN_DELETE_SELF = 0x00000400


def load_watermark():
    try:
        with open(STATE_FILE) as f:
            return int(f.read().strip())
    except Exception:
        return None


def save_watermark(v):
    try:
        os.makedirs(os.path.dirname(STATE_FILE), exist_ok=True)
        with open(STATE_FILE, "w") as f:
            f.write(str(v))
    except Exception:
        pass


GRACE_MS = 2000
TERMINAL_STAGES = ("done", "no_action", "blocked", "attached")


def cleanup_signals(con):
    """Drop duplicate signals (same member + trigger_at, keep earliest) and
    extinguish the GM's signal for messages whose handling reached a
    terminal stage — it must not hang until the GM speaks or the client's
    10-minute cap expires."""
    cur = con.execute(
        "DELETE FROM typing_signals WHERE id NOT IN "
        "(SELECT MIN(id) FROM typing_signals GROUP BY member_id, trigger_at)"
    )
    if cur.rowcount:
        print(f"cleanup: dropped {cur.rowcount} duplicate signal(s)", flush=True)
    try:
        cur = con.execute(
            "DELETE FROM typing_signals WHERE member_id = 2 AND trigger_at IN "
            "(SELECT m.created_at FROM messages m "
            " JOIN stage_events s ON s.message_id = m.id "
            " WHERE s.stage IN (?, ?, ?, ?))",
            TERMINAL_STAGES,
        )
        if cur.rowcount:
            print(
                f"cleanup: extinguished {cur.rowcount} GM signal(s) "
                "for terminal-stage message(s)",
                flush=True,
            )
    except sqlite3.Error:
        pass  # stage_events not migrated yet; dedupe above still applies


def check_and_light(con, watermark):
    """Return new watermark. Light typing for CEO messages past watermark
    that have no typing signal within +-20s of the message time."""
    rows = con.execute(
        "SELECT id, created_at, mentions FROM messages "
        "WHERE sender_id = 1 AND id > ? ORDER BY id",
        (watermark,),
    ).fetchall()
    if rows:
        # Give sendMessage the first chance to light typing. Wait before
        # cleanup's first DELETE acquires SQLite's write lock.
        wait_ms = max(row[1] for row in rows) + GRACE_MS - int(time.time() * 1000)
        if wait_ms > 0:
            time.sleep(wait_ms / 1000.0)
    cleanup_signals(con)

    import json

    for msg_id, created_at, mentions_raw in rows:
        # Muse typing gate (CEO, 2026-12-15), mirroring sendMessage:
        # the fallback lights ONLY a single explicit mention (that
        # member is about to reply). No mention / @所有人 / multiple
        # mentions light NOTHING here — dispatch handling is a hidden
        # background service and must never surface as Muse typing;
        # Muse's typing is lit only when he is about to post his own
        # reply, which the server-side gate enforces.
        member_id = None
        try:
            mentions = json.loads(mentions_raw or "{}")
            ids = mentions.get("ids") or []
            if len(ids) == 1 and not mentions.get("all"):
                member_id = int(ids[0])
        except Exception:
            pass
        if member_id is None:
            continue
        # Atomic check-and-insert: no signal near this message may exist
        # at insert time, so a concurrent action-side insert cannot
        # produce a duplicate either.
        con.execute(
            "INSERT INTO typing_signals (member_id, trigger_at, created_at) "
            "SELECT ?, ?, ? WHERE NOT EXISTS "
            "(SELECT 1 FROM typing_signals "
            " WHERE trigger_at BETWEEN ? AND ?)",
            (
                member_id,
                created_at,
                int(time.time() * 1000),
                created_at - 20000,
                created_at + 20000,
            ),
        )
    con.commit()
    return rows[-1][0] if rows else watermark


def main():
    con = sqlite3.connect(DB_PATH, timeout=5)
    con.execute("PRAGMA journal_mode=WAL;")
    watermark = load_watermark()
    if watermark is None:
        row = con.execute("SELECT coalesce(max(id),0) FROM messages").fetchone()
        watermark = row[0]
        save_watermark(watermark)
    # catch up once at startup
    watermark = check_and_light(con, watermark)
    save_watermark(watermark)

    libc = ctypes.CDLL("libc.so.6", use_errno=True)
    fd = libc.inotify_init1(os.O_NONBLOCK)
    if fd < 0:
        print("inotify_init failed", file=sys.stderr)
        sys.exit(1)

    def add_watches():
        wds = {}
        for target in (WAL_PATH, DB_PATH):
            if os.path.exists(target):
                wd = libc.inotify_add_watch(
                    fd, target.encode(),
                    IN_MODIFY | IN_ATTRIB | IN_MOVE_SELF | IN_DELETE_SELF,
                )
                if wd >= 0:
                    wds[wd] = target
        return wds

    wds = add_watches()
    print(f"watching {list(wds.values())} watermark={watermark}", flush=True)
    last_periodic = time.time()
    while True:
        # 30s periodic safety check in case an event is ever missed
        r, _, _ = select.select([fd], [], [], 30.0)
        now = time.time()
        if r:
            os.read(fd, 65536)
            # WAL may have been checkpointed/recreated; refresh watches
            if not os.path.exists(WAL_PATH):
                time.sleep(0.05)
            wds = add_watches()
        if r or now - last_periodic >= 30:
            last_periodic = now
            try:
                new_wm = check_and_light(con, watermark)
                if new_wm != watermark:
                    watermark = new_wm
                    save_watermark(watermark)
            except sqlite3.Error as e:
                con.rollback()
                print(f"check failed: {e}", file=sys.stderr, flush=True)
                time.sleep(0.2)


if __name__ == "__main__":
    main()
