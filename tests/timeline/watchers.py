#!/usr/bin/env python3
"""Run the Linux console watchers against a disposable WAL database."""
import argparse
import os
from pathlib import Path
import select
import sqlite3
import subprocess
import sys
import tempfile
import time


def start_watcher(root, fixture, name):
    source = (root / "ops" / f"console-{name}-watcher.py").read_text()
    if "<APP_DIR>" not in source:
        raise ValueError(f"{name} watcher must be an unconfigured repository template")
    source = source.replace("<APP_DIR>", str(fixture)).replace("<HOME>", str(fixture))
    source = source.replace(
        'os.path.expanduser("~/hooks/state/console-typing-watcher-watermark")',
        repr(str(fixture / "typing-watermark")),
    )
    script = fixture / f"{name}.py"
    script.write_text(source)
    return subprocess.Popen(
        [sys.executable, str(script)], stdout=subprocess.PIPE, stderr=subprocess.STDOUT,
        text=True,
    )


def cpu_seconds(process):
    fields = Path(f"/proc/{process.pid}/stat").read_text().split()
    return (int(fields[13]) + int(fields[14])) / os.sysconf("SC_CLK_TCK")


def measure(root, fixture):
    db = sqlite3.connect(fixture / "app.db", isolation_level=None)
    db.executescript("""
        PRAGMA journal_mode=WAL;
        CREATE TABLE messages (id INTEGER PRIMARY KEY, sender_id INTEGER,
                               created_at INTEGER, mentions TEXT);
        CREATE TABLE typing_signals (id INTEGER PRIMARY KEY, member_id INTEGER,
                                     trigger_at INTEGER, created_at INTEGER);
        CREATE TABLE stage_events (message_id INTEGER, stage TEXT);
        CREATE TABLE settings (key TEXT, value TEXT);
    """)
    watchers = []
    try:
        for name in ("typing", "stale"):
            process = start_watcher(root, fixture, name)
            watchers.append(process)
            if not select.select([process.stdout], [], [], 5)[0]:
                raise RuntimeError(f"{name} watcher did not start")
            if not process.stdout.readline().startswith(("watching ", "[")):
                raise RuntimeError(f"{name} watcher failed to start")

        # Keep the WAL open for the whole test, as it is with active clients.
        time.sleep(0.25)
        before = [cpu_seconds(process) for process in watchers]
        # A single explicit mention is the one shape the fallback
        # lighter may light (Muse typing gate, CEO 2026-12-15).
        db.execute(
            "INSERT INTO messages VALUES (1, 1, ?, ?)",
            (int(time.time() * 1000), '{"all":false,"ids":[3]}'),
        )
        delays = []
        for _ in range(60):
            started = time.monotonic()
            db.execute("INSERT INTO stage_events VALUES (1, 'triaged')")
            delays.append((time.monotonic() - started) * 1000)
            time.sleep(0.05)
        cpu = [round(cpu_seconds(process) - start, 2)
               for process, start in zip(watchers, before)]
        signals = db.execute("SELECT count(*) FROM typing_signals").fetchone()[0]
        # A no-mention message lights NOTHING: background dispatch
        # must never surface as Muse typing. Give the watcher its
        # full grace period plus margin to (not) act on it.
        db.execute("INSERT INTO messages VALUES (2, 1, ?, NULL)", (int(time.time() * 1000),))
        time.sleep(3.5)
        signals_after_plain = db.execute(
            "SELECT count(*) FROM typing_signals").fetchone()[0]
        assert signals_after_plain == signals, (
            "a no-mention message must not gain a fallback typing signal")
        return max(delays), cpu, signals
    finally:
        for process in watchers:
            process.terminate()
            process.communicate(timeout=5)
        db.close()


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--source", type=Path, default=Path(__file__).resolve().parents[2])
    parser.add_argument("--compare-only", action="store_true")
    args = parser.parse_args()
    with tempfile.TemporaryDirectory(prefix="muse-watchers-") as path:
        write_ms, (typing_cpu, stale_cpu), signals = measure(args.source, Path(path))
    print(f"slowest stage write {write_ms:.1f} ms, CPU seconds typing={typing_cpu:.2f} "
          f"stale={stale_cpu:.2f}, fallback typing signals={signals}")
    assert signals == 1, "exactly one fallback typing signal (for the single-mentioned member) should be inserted"
    if not args.compare_only:
        assert write_ms < 750, "stage writes should proceed during the 2-second typing grace period"
        assert stale_cpu < 0.5, "stale watcher should sleep between database changes"
