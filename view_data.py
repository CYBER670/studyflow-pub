# Prints what StudyFlow has saved. Run it in the same folder as studyflow.db:
#     py view_data.py
# It only reads the database - it never changes anything.
import json
import sqlite3
import time
from pathlib import Path

DB = Path(__file__).resolve().parent / "studyflow.db"
if not DB.exists():
    raise SystemExit("studyflow.db not found. Start the server once and sign in first.")

conn = sqlite3.connect(DB)
conn.row_factory = sqlite3.Row


def when(ts):
    return time.strftime("%d %b %Y %H:%M", time.localtime(ts)) if ts else "-"


print("=" * 60)
print("ACCOUNTS")
print("=" * 60)
users = conn.execute(
    "SELECT id, email, name, age, class_name, target_percentage, weak_subjects, created_at FROM users WHERE email IS NOT NULL ORDER BY id"
).fetchall()
if not users:
    print("(no accounts yet)")
for u in users:
    print(f"#{u['id']}  {u['email']}")
    print(f"     name: {u['name'] or '-'} | age: {u['age'] or '-'} | class: {u['class_name'] or '-'} | target: {u['target_percentage'] or '-'}% | created: {when(u['created_at'])}")
    print(f"     weak subjects: {u['weak_subjects'] or '-'}")

    state = conn.execute("SELECT data FROM user_state WHERE user_id = ?", (u["id"],)).fetchone()
    if state:
        data = json.loads(state["data"])
        print(f"     streak: {data.get('streak', '-')} days")
        for sub, d in (data.get("auditData") or {}).items():
            score = d.get("scorePercent")
            score_txt = "not given" if score is None else f"{round(score)}%"
            print(f"     audit - {sub}: last exam {score_txt}, confidence {d.get('confidence')}/5, "
                  f"{len(d.get('chapters', []))} chapters done")

    print("     quiz results:")
    results = conn.execute(
        "SELECT subject, chapter, score, total, taken_at FROM quiz_results WHERE user_id = ? ORDER BY id",
        (u["id"],),
    ).fetchall()
    if not results:
        print("       (none yet)")
    for r in results:
        pct = round(r["score"] / r["total"] * 100) if r["total"] else 0
        print(f"       {when(r['taken_at'])}  {r['subject']} / {r['chapter']}: {r['score']:g}/{r['total']:g} ({pct}%)")

    docs = conn.execute("SELECT filename FROM documents WHERE user_id = ?", (u["id"],)).fetchall()
    print(f"     uploaded notes: {', '.join(d['filename'] for d in docs) if docs else '(none)'}")
    print()

conn.close()
