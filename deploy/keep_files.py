"""Keeps small files safe on a host whose disk is wiped on restart.

Covers the AI-written answer keys (past_papers/answer_keys/*.json) and the per-student AI settings
kept next to the database (<db>_saved_ai_keys.json, <db>_ai_settings.json). This copies them into a
small table in the main database, which Litestream already backs up, and writes them back out when
the server starts.

    python deploy/keep_files.py restore   # database -> files (at start-up)
    python deploy/keep_files.py backup    # files -> database (once)
    python deploy/keep_files.py watch     # backup every 20 seconds
"""
import os
import sqlite3
import sys
import time
from pathlib import Path

APP_DIR = Path(__file__).resolve().parent.parent
DB_PATH = os.getenv("STUDYFLOW_DB", str(APP_DIR / "studyflow.db"))
FOLDERS = [APP_DIR / "past_papers" / "answer_keys"]
_DB = Path(DB_PATH)
# Single files next to the database, stored under the key "data:<name>".
DATA_FILES = [_DB.with_name(_DB.stem + "_saved_ai_keys.json"), _DB.with_name(_DB.stem + "_ai_settings.json")]
MAX_FILE_BYTES = 2 * 1024 * 1024


def connect():
    conn = sqlite3.connect(DB_PATH, timeout=30)
    conn.execute(
        "CREATE TABLE IF NOT EXISTS cloud_files (path TEXT PRIMARY KEY, data BLOB NOT NULL, mtime REAL NOT NULL)"
    )
    return conn


def restore():
    conn = connect()
    count = 0
    allowed_data = {f.name: f for f in DATA_FILES}
    for rel, data, mtime in conn.execute("SELECT path, data, mtime FROM cloud_files"):
        if rel.startswith("data:"):
            target = allowed_data.get(rel[5:])
            if target is None:
                continue
        else:
            target = (APP_DIR / rel).resolve()
            if not any(folder.resolve() in target.parents for folder in FOLDERS):
                continue
        if target.exists() and target.stat().st_mtime >= mtime:
            continue
        target.parent.mkdir(parents=True, exist_ok=True)
        target.write_bytes(data)
        os.utime(target, (mtime, mtime))
        count += 1
    conn.close()
    print(f"keep_files: restored {count} file(s)")


def backup():
    conn = connect()
    known = {p: m for p, m in conn.execute("SELECT path, mtime FROM cloud_files")}
    changed = 0
    candidates = [(f, str(f.relative_to(APP_DIR))) for folder in FOLDERS if folder.is_dir() for f in folder.glob("*.json")]
    candidates += [(f, "data:" + f.name) for f in DATA_FILES if f.is_file()]
    for f in DATA_FILES:  # a settings file that was removed (e.g. last saved key deleted) stays removed
        if not f.is_file() and ("data:" + f.name) in known:
            conn.execute("DELETE FROM cloud_files WHERE path = ?", ("data:" + f.name,))
            changed += 1
    for f, rel in candidates:
            st = f.stat()
            if st.st_size > MAX_FILE_BYTES:
                continue
            if known.get(rel, -1) >= st.st_mtime:
                continue
            conn.execute(
                "INSERT INTO cloud_files (path, data, mtime) VALUES (?, ?, ?) "
                "ON CONFLICT(path) DO UPDATE SET data = excluded.data, mtime = excluded.mtime",
                (rel, f.read_bytes(), st.st_mtime),
            )
            changed += 1
    conn.commit()
    conn.close()
    return changed


def watch():
    while True:
        time.sleep(20)
        try:
            n = backup()
            if n:
                print(f"keep_files: saved {n} file(s)", flush=True)
        except Exception as err:  # never stop the loop
            print(f"keep_files: {err}", flush=True)


if __name__ == "__main__":
    cmd = sys.argv[1] if len(sys.argv) > 1 else ""
    if cmd == "restore":
        restore()
    elif cmd == "backup":
        print(f"keep_files: saved {backup()} file(s)")
    elif cmd == "watch":
        watch()
    else:
        sys.exit(__doc__)
