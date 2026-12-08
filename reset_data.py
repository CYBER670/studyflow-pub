# Erases everything StudyFlow has saved: accounts, passwords, audit results, quiz scores, calendar tasks,
# study time, mistakes, sign-ins, saved questions and study kits, and the uploaded files themselves.
#
# 1. STOP the server first (click its terminal and press Ctrl+C).
# 2. Run this in the same folder as studyflow.db:
#        py reset_data.py
# 3. Type ERASE when it asks. A backup copy of the database is made first.
import shutil
import sqlite3
import time
from pathlib import Path

BASE = Path(__file__).resolve().parent
DB = BASE / "studyflow.db"
UPLOADS = BASE / "uploads"

TABLES = ["sessions", "user_state", "quiz_results", "documents", "prep_cache",
          "calendar_tasks", "calendar_settings", "study_sessions", "mistakes", "question_seen",
          "question_reports", "question_bank", "ai_usage", "paper_questions_used", "users"]

if not DB.exists():
    raise SystemExit("studyflow.db was not found here, so there is nothing to erase.")

conn = sqlite3.connect(DB)
existing = {r[0] for r in conn.execute("SELECT name FROM sqlite_master WHERE type='table'")}
# Newer features keep more per-student tables (exams, flashcards, streaks, Google Sheet visits...): any table
# with a user_id column is a student's data, so it is erased too. "users" stays last.
for name in sorted(existing):
    if name not in TABLES and not name.startswith("sqlite_") and \
            "user_id" in {r[1] for r in conn.execute(f'PRAGMA table_info("{name}")')}:
        TABLES.insert(-1, name)
if "sheet_outbox" in existing and "sheet_outbox" not in TABLES:
    TABLES.insert(-1, "sheet_outbox")   # Google Sheet updates still waiting to be sent

print("This will permanently delete:")
for table in TABLES:
    if table in existing:
        count = conn.execute(f"SELECT COUNT(*) FROM {table}").fetchone()[0]
        print(f"  - {count} row(s) in '{table}'")
files = [p for p in UPLOADS.rglob("*") if p.is_file()] if UPLOADS.exists() else []
print(f"  - {len(files)} uploaded file(s) in the 'uploads' folder")
print()

if input("Type ERASE (in capital letters) to continue, or anything else to cancel: ").strip() != "ERASE":
    conn.close()
    raise SystemExit("Cancelled. Nothing was deleted.")

conn.close()

# Safety copy first, so this can be undone by copying the backup back over studyflow.db.
backup = BASE / f"studyflow_backup_{time.strftime('%Y%m%d_%H%M%S')}.db"
shutil.copy2(DB, backup)
print(f"Backup saved as {backup.name}")

conn = sqlite3.connect(DB)
for table in TABLES:
    if table in existing:
        conn.execute(f"DELETE FROM {table}")
if "sqlite_sequence" in {r[0] for r in conn.execute("SELECT name FROM sqlite_master")}:
    conn.execute("DELETE FROM sqlite_sequence")  # numbering starts from 1 again
conn.commit()
conn.execute("VACUUM")  # shrinks the file and removes the old data from it
conn.close()

for path in files:
    path.unlink(missing_ok=True)
if UPLOADS.exists():
    for folder in sorted((p for p in UPLOADS.rglob("*") if p.is_dir()), reverse=True):
        try:
            folder.rmdir()
        except OSError:
            pass

print("Done. All saved data has been erased.")
print("Start the server again; sign up with a new account. Delete the backup file if you don't want to keep the old data.")
print()
print("Google Sheet: this does not change the sheet. Open it and delete the rows below the headers in the")
print("Students, Sessions and Activity tabs (keep row 1), so old students do not mix with the new ones.")
