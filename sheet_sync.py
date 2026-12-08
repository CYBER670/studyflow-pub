# Live Google Sheet for StudyFlow.
#
# Every time a student signs in, studies, or signs out, the server sends a short update to ONE Google Sheet:
#   Students  - one row per student with their latest numbers (updated in place, never duplicated)
#   Sessions  - one row per visit: when they came, when they left, how long, and what they did
#   Activity  - a running log of what each student did (quiz scores, past papers, study timer, ...)
#   Summary   - totals for the whole app (worked out inside the sheet)
#
# The sheet side is a small Google Apps Script (google_sheet/StudyFlow_Sheet.gs). Its web address and a
# shared password go in google_sheet_settings.json next to this file, or in the environment variables
# STUDYFLOW_SHEET_URL and STUDYFLOW_SHEET_SECRET when StudyFlow is hosted online. With neither, nothing
# is sent and StudyFlow works exactly as before.
#
# The app never waits for Google: requests only drop a note into a queue, and one background thread
# sends the notes in batches. If Google cannot be reached, the notes wait (in the database, so a restart
# does not lose them) and are sent when it comes back.
import json
import os
import queue
import re
import threading
import time
import urllib.error
import urllib.request
from datetime import date, datetime, timedelta
from pathlib import Path
from typing import Any, Dict, List, Optional, Tuple

IDLE_MINUTES = 30          # a visit with no activity for this long counts as ended (they closed the app)
FLUSH_SECONDS = 8          # how often waiting updates are sent
BATCH_ROWS = 150           # rows per request to Google
STUDENT_REFRESH = 10       # a student's numbers are re-sent at most this often while they are active (seconds)

SETTINGS_FILE = "google_sheet_settings.json"

# (method, path pattern) -> (what the student did, kind of detail to look up, show in Activity log?)
ACTIONS: List[Tuple[str, "re.Pattern[str]", str, str, bool]] = [
    (m, re.compile(p), label, detail, log) for m, p, label, detail, log in [
        ("POST", r"^/api/quiz_result$", "Quiz", "quiz", True),
        ("POST", r"^/api/quiz/generate$", "Started a quiz", "", False),
        ("POST", r"^/api/study_time$", "Study timer", "study", True),
        ("POST", r"^/api/streak/log$", "Logged study time", "study", True),
        ("POST", r"^/api/calendar/tasks/[^/]+/complete$", "Finished a plan task", "task", True),
        ("POST", r"^/api/calendar/tasks/[^/]+/skip$", "Skipped a plan task", "task", True),
        ("POST", r"^/api/calendar/tasks/[^/]+/move$", "Moved a plan task", "", False),
        ("POST", r"^/api/calendar/tasks$", "Added a plan task", "", True),
        ("POST", r"^/api/calendar/generate$", "Rebuilt study plan", "", True),
        ("PUT", r"^/api/calendar/settings$", "Changed study times", "", True),
        ("POST", r"^/api/calendar/events$", "Added a calendar event", "", True),
        ("POST", r"^/api/past_papers/[^/]+/attempts$", "Past paper", "paper", True),
        ("GET", r"^/api/past_papers/[^/]+/file$", "Opened a past paper", "paperfile", True),
        ("POST", r"^/api/past_papers/[^/]+/answer_key$", "Opened an answer key", "paperfile", True),
        ("POST", r"^/api/paper/generate$", "Made a practice paper", "", True),
        ("POST", r"^/api/paper/result$", "Practice paper marks", "maker", True),
        ("POST", r"^/api/ai/(generate|stream)$", "Asked the AI tutor", "", False),
        ("POST", r"^/api/mistakes$", "Saved a mistake", "", False),
        ("POST", r"^/api/mistakes/\d+/explain$", "Got a mistake explained", "", True),
        ("POST", r"^/api/mistakes/\d+/resolve$", "Fixed a mistake", "", True),
        ("POST", r"^/api/flashcards/generate$", "Made flashcards", "", True),
        ("POST", r"^/api/flashcards/\d+/review$", "Flashcard", "", False),
        ("POST", r"^/api/upload$", "Uploaded notes", "", True),
        ("PUT", r"^/api/exams$", "Updated exam dates", "", True),
        ("POST", r"^/api/exams/timetable$", "Uploaded exam timetable", "", True),
        ("POST", r"^/api/generate_dashboard$", "Updated Subject Matrix", "", True),
        ("GET", r"^/api/report/weekly$", "Opened parent report", "", True),
        ("PUT", r"^/api/profile$", "Updated profile", "", True),
        ("PUT", r"^/api/streak/goal$", "Changed daily goal", "", True),
    ]
]
# Paths where the student must be looked up BEFORE the request runs (it removes their sign-in).
RESOLVE_FIRST = {"/api/auth/logout", "/api/account/delete"}


def _local(ts: Optional[float]) -> str:
    """Time as text in the server's time zone, e.g. 2026-12-03 16:35:10 (the sheet reads it as a date)."""
    return datetime.fromtimestamp(ts).strftime("%Y-%m-%d %H:%M:%S") if ts else ""


def install(app, S) -> None:  # noqa: C901  (S is the studyflow_server module)
    base = Path(S.__file__).resolve().parent
    settings: Dict[str, str] = {}
    try:
        settings = json.loads((base / SETTINGS_FILE).read_text(encoding="utf-8"))
    except FileNotFoundError:
        pass
    except Exception as exc:  # a broken settings file must never stop the app
        print(f"[google sheet] could not read {SETTINGS_FILE}: {exc}")
    url = (os.getenv("STUDYFLOW_SHEET_URL") or settings.get("url") or "").strip()
    secret = (os.getenv("STUDYFLOW_SHEET_SECRET") or settings.get("secret") or "").strip()
    db = S.db

    with db() as conn:
        conn.execute("""CREATE TABLE IF NOT EXISTS sheet_visits (
                            id TEXT PRIMARY KEY,
                            user_id INTEGER NOT NULL,
                            token_hash TEXT NOT NULL,
                            name TEXT, email TEXT, class_name TEXT,
                            how TEXT NOT NULL,
                            started REAL NOT NULL,
                            last_seen REAL NOT NULL,
                            ended REAL,
                            end_reason TEXT,
                            actions TEXT NOT NULL DEFAULT '{}',
                            study_minutes REAL NOT NULL DEFAULT 0)""")
        conn.execute("CREATE INDEX IF NOT EXISTS idx_sheet_visits_token ON sheet_visits(token_hash, ended)")
        conn.execute("CREATE INDEX IF NOT EXISTS idx_sheet_visits_user ON sheet_visits(user_id)")
        conn.execute("CREATE TABLE IF NOT EXISTS sheet_meta (key TEXT PRIMARY KEY, value TEXT NOT NULL)")
        conn.execute("""CREATE TABLE IF NOT EXISTS sheet_outbox (
                            id INTEGER PRIMARY KEY AUTOINCREMENT,
                            kind TEXT NOT NULL,
                            data TEXT NOT NULL)""")
    if "sheet_visits" not in S.PERSONAL_TABLES and isinstance(S.PERSONAL_TABLES, (list, tuple)):
        S.PERSONAL_TABLES = type(S.PERSONAL_TABLES)(list(S.PERSONAL_TABLES) + ["sheet_visits"])

    status: Dict[str, Any] = {"enabled": bool(url and secret), "last_ok": None, "last_error": None, "waiting": 0}
    S.SHEET_STATUS = status
    if not status["enabled"]:
        print("[google sheet] not set up yet (no web address in google_sheet_settings.json) - live sheet updates are off")
        return

    events: "queue.Queue[tuple]" = queue.Queue(maxsize=20000)
    token_users: Dict[str, int] = {}

    def put(event: tuple) -> None:
        try:
            events.put_nowait(event)
        except queue.Full:
            pass  # never slow the app down; the next update of that student re-sends their numbers

    # ---------------------------------------------------------------- hooks into the app
    original_create_session = S.create_session

    def create_session(conn, user_id: int) -> str:
        token = original_create_session(conn, user_id)
        put(("login", user_id, S._token_hash(token), time.time()))
        return token

    S.create_session = create_session  # login, register and password reset all call this

    def _uid_for(token_hash: str) -> Optional[int]:
        if token_hash in token_users:
            return token_users[token_hash]
        with db() as conn:
            row = conn.execute("SELECT user_id FROM sessions WHERE token_hash = ? AND expires_at > ?",
                               (token_hash, time.time())).fetchone()
        uid = row["user_id"] if row else None
        if uid is not None:
            if len(token_users) > 50000:
                token_users.clear()
            token_users[token_hash] = uid
        return uid

    @app.middleware("http")
    async def sheet_activity(request, call_next):
        path = request.url.path
        auth = request.headers.get("authorization") or ""
        if not path.startswith("/api/") or not auth.lower().startswith("bearer "):
            return await call_next(request)
        token_hash = S._token_hash(auth[7:].strip())
        if path in RESOLVE_FIRST:
            try:
                import anyio.to_thread
                await anyio.to_thread.run_sync(_uid_for, token_hash)
            except Exception:
                pass
        response = await call_next(request)
        put(("request", token_hash, request.method, path, response.status_code, time.time()))
        return response

    # ---------------------------------------------------------------- turning events into rows
    dirty_visits: set = set()
    dirty_students: set = set()
    student_sent: Dict[int, float] = {}
    removed_students: List[int] = []
    urgent_students: set = set()   # signed in / out: send their row now, not after STUDENT_REFRESH

    def outbox(conn, kind: str, data: Dict[str, Any]) -> None:
        conn.execute("INSERT INTO sheet_outbox (kind, data) VALUES (?, ?)", (kind, json.dumps(data)))

    def user_info(conn, uid: int) -> Optional[Dict[str, Any]]:
        r = conn.execute("SELECT id, name, email, class_name, grade FROM users WHERE id = ?", (uid,)).fetchone()
        if not r:
            return None
        return {"name": r["name"] or "", "email": r["email"] or "", "class": r["class_name"] or r["grade"] or ""}

    def open_visit(conn, uid: int, token_hash: str, how: str, ts: float) -> Optional[str]:
        info = user_info(conn, uid)
        if not info:
            return None
        vid = f"V{int(ts * 1000):x}{uid:x}".upper()
        conn.execute("INSERT INTO sheet_visits (id, user_id, token_hash, name, email, class_name, how, started, last_seen) "
                     "VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)",
                     (vid, uid, token_hash, info["name"], info["email"], info["class"], how, ts, ts))
        outbox(conn, "activity", {"time": _local(ts), "student_id": uid, "name": info["name"], "email": info["email"],
                                  "what": "Signed in" if how != "Opened the app" else "Opened the app",
                                  "detail": how if how not in ("Signed in", "Opened the app") else "", "visit": vid})
        dirty_visits.add(vid)
        dirty_students.add(uid)
        urgent_students.add(uid)
        return vid

    def close_visit(conn, vid: str, when: float, reason: str) -> None:
        conn.execute("UPDATE sheet_visits SET ended = ?, end_reason = ? WHERE id = ? AND ended IS NULL", (when, reason, vid))
        dirty_visits.add(vid)

    def active_visit(conn, token_hash: str):
        return conn.execute("SELECT * FROM sheet_visits WHERE token_hash = ? AND ended IS NULL "
                            "ORDER BY started DESC LIMIT 1", (token_hash,)).fetchone()

    def detail_for(conn, kind: str, uid: int, path: str) -> Tuple[str, float]:
        """A short description of what was just saved, plus any study minutes it adds."""
        try:
            if kind == "quiz":
                r = conn.execute("SELECT subject, chapter, score, total FROM quiz_results WHERE user_id = ? "
                                 "ORDER BY id DESC LIMIT 1", (uid,)).fetchone()
                if r and r["total"]:
                    return (f"{r['subject']} - {r['chapter']}: {r['score']:g}/{r['total']:g} "
                            f"({round(r['score'] / r['total'] * 100)}%)", 0)
            elif kind == "study":
                r = conn.execute("SELECT minutes, source FROM study_sessions WHERE user_id = ? ORDER BY id DESC LIMIT 1",
                                 (uid,)).fetchone()
                if r:
                    return f"{round(r['minutes'])} min ({r['source']})", float(r["minutes"])
            elif kind == "paper":
                r = conn.execute("SELECT paper_id, subject, marks, max_marks, minutes_used FROM paper_attempts "
                                 "WHERE user_id = ? ORDER BY id DESC LIMIT 1", (uid,)).fetchone()
                if r and r["max_marks"]:
                    return (f"{r['subject']} ({r['paper_id']}): {r['marks']:g}/{r['max_marks']:g} "
                            f"({round(r['marks'] / r['max_marks'] * 100)}%)", float(r["minutes_used"] or 0))
            elif kind == "task":
                task_id = path.split("/")[4]
                r = conn.execute("SELECT subject, chapter, kind, minutes, status FROM calendar_tasks WHERE id = ? AND user_id = ?",
                                 (task_id, uid)).fetchone()
                if r:
                    return f"{r['subject']} - {r['chapter']} ({r['kind']}, {r['minutes']} min)", 0
            elif kind == "maker":
                r = conn.execute("SELECT subject, marks, max_marks, minutes_used FROM practice_results "
                                 "WHERE user_id = ? ORDER BY id DESC LIMIT 1", (uid,)).fetchone()
                if r and r["max_marks"]:
                    return (f"{r['subject']} (Board Paper Maker): {r['marks']:g}/{r['max_marks']:g} "
                            f"({round(r['marks'] / r['max_marks'] * 100)}%)", float(r["minutes_used"] or 0))
            elif kind == "paperfile":
                return path.split("/")[3], 0
        except Exception:
            pass
        return "", 0

    def handle(conn, ev: tuple) -> None:
        kind = ev[0]
        if kind == "login":
            _, uid, token_hash, ts = ev
            token_users[token_hash] = uid
            for old in conn.execute("SELECT id FROM sheet_visits WHERE user_id = ? AND token_hash = ? AND ended IS NULL",
                                    (uid, token_hash)).fetchall():
                close_visit(conn, old["id"], ts, "Signed in again")
            open_visit(conn, uid, token_hash, "Signed in", ts)
            return

        _, token_hash, method, path, code, ts = ev
        uid = _uid_for(token_hash)
        if uid is None:
            return
        if path == "/api/account/delete":
            if code < 400:
                conn.execute("DELETE FROM sheet_visits WHERE user_id = ?", (uid,))
                conn.execute("DELETE FROM sheet_outbox WHERE kind = 'activity' AND json_extract(data, '$.student_id') = ?", (uid,))
                removed_students.append(uid)
                dirty_students.discard(uid)
                token_users.pop(token_hash, None)
            return
        if code >= 400:
            return
        visit = active_visit(conn, token_hash)
        if path == "/api/auth/logout":
            if visit:
                conn.execute("UPDATE sheet_visits SET last_seen = ? WHERE id = ?", (ts, visit["id"]))
                close_visit(conn, visit["id"], ts, "Signed out")
                outbox(conn, "activity", {"time": _local(ts), "student_id": uid, "name": visit["name"],
                                          "email": visit["email"], "what": "Signed out", "detail": "", "visit": visit["id"]})
            token_users.pop(token_hash, None)
            dirty_students.add(uid)
            urgent_students.add(uid)
            return
        if visit is None:
            vid = open_visit(conn, uid, token_hash, "Opened the app", ts)
            if not vid:
                return
            visit = conn.execute("SELECT * FROM sheet_visits WHERE id = ?", (vid,)).fetchone()
        conn.execute("UPDATE sheet_visits SET last_seen = ? WHERE id = ?", (max(ts, visit["last_seen"]), visit["id"]))
        dirty_visits.add(visit["id"])
        for m, pattern, label, detail_kind, log in ACTIONS:
            if m == method and pattern.match(path):
                detail, minutes = detail_for(conn, detail_kind, uid, path)
                actions = json.loads(visit["actions"] or "{}")
                actions[label] = actions.get(label, 0) + 1
                conn.execute("UPDATE sheet_visits SET actions = ?, study_minutes = study_minutes + ? WHERE id = ?",
                             (json.dumps(actions), minutes, visit["id"]))
                if log:
                    outbox(conn, "activity", {"time": _local(ts), "student_id": uid, "name": visit["name"],
                                              "email": visit["email"], "what": label, "detail": detail,
                                              "visit": visit["id"]})
                    urgent_students.add(uid)   # the Students row changes with the same update as Activity
                dirty_students.add(uid)
                break

    def sweep_idle(conn) -> None:
        cutoff = time.time() - IDLE_MINUTES * 60
        for r in conn.execute("SELECT id, user_id, last_seen FROM sheet_visits WHERE ended IS NULL AND last_seen < ?",
                              (cutoff,)).fetchall():
            close_visit(conn, r["id"], r["last_seen"], "Closed the app")
            dirty_students.add(r["user_id"])
            urgent_students.add(r["user_id"])

    # ---------------------------------------------------------------- rows sent to the sheet
    def visit_row(r) -> Dict[str, Any]:
        actions = json.loads(r["actions"] or "{}")
        parts = [f"{k} x{v}" if v > 1 else k for k, v in sorted(actions.items(), key=lambda kv: -kv[1])]
        end = r["ended"]
        minutes = max(0.0, ((end or r["last_seen"]) - r["started"]) / 60)
        return {"visit": r["id"], "student_id": r["user_id"], "name": r["name"] or "", "email": r["email"] or "",
                "class": r["class_name"] or "", "how": r["how"], "start": _local(r["started"]),
                "last_seen": _local(r["last_seen"]), "end": _local(end), "minutes": round(minutes, 1),
                "status": "Online now" if end is None else (r["end_reason"] or "Ended"),
                "actions": sum(actions.values()), "study_minutes": round(r["study_minutes"] or 0),
                "did": ", ".join(parts)}

    def _q(conn, sql: str, args: tuple, default=None):
        try:
            return conn.execute(sql, args).fetchone()
        except Exception:  # a table from a newer feature may not exist yet
            return default

    def student_row(conn, uid: int) -> Optional[Dict[str, Any]]:
        u = conn.execute("SELECT * FROM users WHERE id = ?", (uid,)).fetchone()
        if not u:
            return None
        now = time.time()
        today = date.today()
        day0 = datetime.combine(today, datetime.min.time()).timestamp()
        week0 = day0 - 6 * 86400
        study = _q(conn, "SELECT COALESCE(SUM(minutes),0) total, COALESCE(SUM(CASE WHEN taken_at >= ? THEN minutes END),0) week, "
                         "COALESCE(SUM(CASE WHEN taken_at >= ? THEN minutes END),0) today FROM study_sessions WHERE user_id = ?",
                   (week0, day0, uid))
        quiz = _q(conn, "SELECT COUNT(*) n, AVG(score * 100.0 / total) avg FROM quiz_results WHERE user_id = ? AND total > 0", (uid,))
        last_quiz = _q(conn, "SELECT score * 100.0 / total pct FROM quiz_results WHERE user_id = ? AND total > 0 "
                             "ORDER BY taken_at DESC, id DESC LIMIT 1", (uid,))
        subj = conn.execute("SELECT subject, AVG(score * 100.0 / total) avg FROM quiz_results WHERE user_id = ? AND total > 0 "
                            "GROUP BY subject ORDER BY avg", (uid,)).fetchall()
        paper = _q(conn, "SELECT COUNT(*) n, AVG(marks * 100.0 / max_marks) avg FROM paper_attempts WHERE user_id = ? "
                         "AND max_marks > 0", (uid,))
        practice = _q(conn, "SELECT COUNT(*) n, AVG(marks * 100.0 / max_marks) avg FROM practice_results WHERE user_id = ? "
                            "AND max_marks > 0", (uid,))
        latest = latest_score(conn, uid)
        tasks = {r["status"]: r["n"] for r in conn.execute(
            "SELECT status, COUNT(*) n FROM calendar_tasks WHERE user_id = ? GROUP BY status", (uid,)).fetchall()}
        cards = _q(conn, "SELECT COUNT(*) n FROM flashcard_reviews WHERE user_id = ?", (uid,))
        mistakes = _q(conn, "SELECT COUNT(*) n FROM mistakes WHERE user_id = ? AND resolved = 0", (uid,))
        exam = _q(conn, "SELECT subject, exam_date FROM exam_dates WHERE user_id = ? AND exam_date >= ? "
                        "ORDER BY exam_date LIMIT 1", (uid, today.isoformat()))
        visits = conn.execute("SELECT COUNT(*) n, MAX(last_seen) last, SUM(CASE WHEN ended IS NULL THEN 1 ELSE 0 END) online, "
                              "SUM((COALESCE(ended, last_seen) - started) / 60.0) mins FROM sheet_visits WHERE user_id = ?",
                              (uid,)).fetchone()
        # days in a row with some study (timer, logged time, papers, quizzes or flashcards)
        days = set()
        for sql in ("SELECT taken_at t FROM study_sessions WHERE user_id = ? AND taken_at >= ?",
                    "SELECT taken_at t FROM quiz_results WHERE user_id = ? AND taken_at >= ?",
                    "SELECT reviewed_at t FROM flashcard_reviews WHERE user_id = ? AND reviewed_at >= ?"):
            try:
                days.update(date.fromtimestamp(r["t"]) for r in conn.execute(sql, (uid, now - 400 * 86400)))
            except Exception:
                pass
        d = today if today in days else today - timedelta(days=1)
        streak = 0
        while d in days:
            streak += 1
            d -= timedelta(days=1)
        done, missed, skipped = tasks.get("done", 0), tasks.get("missed", 0), tasks.get("skipped", 0)
        finished = done + missed + skipped
        return {
            "student_id": uid, "name": u["name"] or "", "email": u["email"] or "",
            "class": u["class_name"] if "class_name" in u.keys() and u["class_name"] else (u["grade"] or ""),
            "joined": _local(u["created_at"]) if "created_at" in u.keys() else "",
            "status": "Online now" if visits["online"] else "Offline",
            "last_seen": _local(visits["last"]),
            "visits": visits["n"] or 0, "time_in_app": round((visits["mins"] or 0) / 60, 2),
            "study_today": round(study["today"] if study else 0), "study_week": round(study["week"] if study else 0),
            "study_total": round((study["total"] if study else 0) / 60, 2), "streak": streak,
            "quizzes": quiz["n"] if quiz else 0,
            "quiz_avg": round(quiz["avg"] / 100, 3) if quiz and quiz["avg"] is not None else "",
            "quiz_last": round(last_quiz["pct"] / 100, 3) if last_quiz else "",
            "papers": paper["n"] if paper else 0,
            "paper_avg": round(paper["avg"] / 100, 3) if paper and paper["avg"] is not None else "",
            "practice": practice["n"] if practice else 0,
            "practice_avg": round(practice["avg"] / 100, 3) if practice and practice["avg"] is not None else "",
            "latest_score": latest,
            "tasks_done": done, "tasks_missed": missed, "tasks_planned": tasks.get("planned", 0),
            "plan_rate": round(done / finished, 3) if finished else "",
            "flashcards": cards["n"] if cards else 0, "mistakes_open": mistakes["n"] if mistakes else 0,
            "weakest": f"{subj[0]['subject']} ({round(subj[0]['avg'])}%)" if len(subj) > 1 else "",
            "strongest": f"{subj[-1]['subject']} ({round(subj[-1]['avg'])}%)" if len(subj) > 1 else "",
            "next_exam": f"{exam['subject']} on {exam['exam_date']}" if exam else "",
            "updated": _local(now),
        }

    # ---------------------------------------------------------------- scores (read straight from the tables)
    # Every quiz, past paper and Board Paper Maker result becomes one row in the Scores tab. Rows are found
    # by id in the database (not from the web requests), so nothing is missed if the server restarts or a
    # request is lost, and the first run fills in every score saved before the tab existed.
    def _title(paper_id: str) -> str:
        try:
            p = S._paper_by_id(paper_id)
            return p.get("title") or f"{p.get('year', '')} board paper".strip()
        except Exception:
            return paper_id

    SCORE_SOURCES = [
        ("quiz", "Q", "Quiz",
         "SELECT r.id, r.user_id, r.subject, r.chapter what, r.score marks, r.total max_marks, NULL minutes, "
         "r.taken_at, '' note FROM quiz_results r WHERE r.id > ? AND r.total > 0 ORDER BY r.id LIMIT ?"),
        ("paper", "P", "Past paper",
         "SELECT r.id, r.user_id, r.subject, r.paper_id what, r.marks, r.max_marks, r.minutes_used minutes, r.taken_at, "
         "CASE WHEN r.finished_in_time THEN 'Finished in time' ELSE 'Ran out of time' END note "
         "FROM paper_attempts r WHERE r.id > ? AND r.max_marks > 0 ORDER BY r.id LIMIT ?"),
        ("practice", "M", "Practice paper",
         "SELECT r.id, r.user_id, r.subject, 'Board Paper Maker' what, r.marks, r.max_marks, r.minutes_used minutes, "
         "r.taken_at, '' note FROM practice_results r WHERE r.id > ? AND r.max_marks > 0 ORDER BY r.id LIMIT ?"),
    ]

    def _meta(conn, key: str) -> int:
        r = conn.execute("SELECT value FROM sheet_meta WHERE key = ?", (key,)).fetchone()
        return int(r["value"]) if r else 0

    def new_scores(conn) -> Tuple[List[Dict[str, Any]], Dict[str, int]]:
        rows, marks = [], {}
        users: Dict[int, Optional[Dict[str, Any]]] = {}
        for name, prefix, label, sql in SCORE_SOURCES:
            try:
                found = conn.execute(sql, (_meta(conn, "scores2_" + name), BATCH_ROWS)).fetchall()
            except Exception:
                continue  # that table does not exist yet
            for r in found:
                marks[name] = r["id"]
                if r["user_id"] not in users:
                    users[r["user_id"]] = user_info(conn, r["user_id"])
                info = users[r["user_id"]]
                if not info:
                    continue  # account deleted
                what = _title(r["what"]) if name == "paper" else r["what"]
                rows.append({"key": f"{prefix}{r['id']}", "time": _local(r["taken_at"]), "student_id": r["user_id"],
                             "name": info["name"], "email": info["email"], "class": info["class"], "type": label,
                             "subject": r["subject"], "what": what, "marks": r["marks"], "max": r["max_marks"],
                             "pct": round(r["marks"] / r["max_marks"], 3),
                             "minutes": round(r["minutes"]) if r["minutes"] else "", "note": r["note"],
                             "_t": r["taken_at"]})
        rows.sort(key=lambda x: x.pop("_t"))
        return rows, marks

    def latest_score(conn, uid: int) -> str:
        best = None
        for name, prefix, label, sql in SCORE_SOURCES:
            table = {"quiz": "quiz_results", "paper": "paper_attempts", "practice": "practice_results"}[name]
            cols = "subject, score marks, total max_marks, taken_at" if name == "quiz" else "subject, marks, max_marks, taken_at"
            r = _q(conn, f"SELECT {cols} FROM {table} WHERE user_id = ? ORDER BY taken_at DESC LIMIT 1", (uid,))
            if r and r["max_marks"] and (best is None or r["taken_at"] > best[0]):
                best = (r["taken_at"], f"{label}: {r['subject']} {r['marks']:g}/{r['max_marks']:g} "
                                       f"({round(r['marks'] / r['max_marks'] * 100)}%)")
        return best[1] if best else ""

    # ---------------------------------------------------------------- sending
    def post(payload: Dict[str, Any]) -> Dict[str, Any]:
        body = json.dumps({"secret": secret, **payload}).encode("utf-8")
        req = urllib.request.Request(url, data=body, headers={"Content-Type": "application/json"}, method="POST")
        # Apps Script answers a POST with a redirect to the result page; urllib follows it with a GET.
        with urllib.request.urlopen(req, timeout=30) as resp:
            text = resp.read().decode("utf-8", "replace")
        try:
            reply = json.loads(text)
        except ValueError:
            raise RuntimeError("The sheet's web address did not answer like StudyFlow's script "
                               "(check the address, and that access is set to 'Anyone').") from None
        if not reply.get("ok"):
            raise RuntimeError(reply.get("error") or "the sheet refused the update")
        return reply

    def flush(full: bool = False) -> None:
        sessions_changed = set(urgent_students)
        with db() as conn:
            if full:  # after a restart: re-send every student and recent visits so the sheet is complete
                dirty_students.update(r["id"] for r in conn.execute("SELECT id FROM users"))
                dirty_visits.update(r["id"] for r in conn.execute(
                    "SELECT id FROM sheet_visits WHERE ended IS NULL OR last_seen > ?", (time.time() - 3 * 86400,)))
            now = time.time()
            uids = [u for u in dirty_students if full or now - student_sent.get(u, 0) >= STUDENT_REFRESH
                    or u in sessions_changed]
            students = []
            for uid in uids[:BATCH_ROWS]:
                row = student_row(conn, uid)
                if row:
                    students.append(row)
            visit_ids = list(dirty_visits)[:BATCH_ROWS]
            visits = [visit_row(r) for r in conn.execute(
                f"SELECT * FROM sheet_visits WHERE id IN ({','.join('?' * len(visit_ids))})", visit_ids)] if visit_ids else []
            outbox_rows = conn.execute("SELECT id, data FROM sheet_outbox ORDER BY id LIMIT ?", (BATCH_ROWS,)).fetchall()
            scores, score_marks = new_scores(conn)
            if status.get("scores_ok") is False and time.time() < status.get("scores_retry", 0):
                scores, score_marks = [], {}   # old sheet script: try the scores again in a few minutes
            status["waiting"] = conn.execute("SELECT COUNT(*) FROM sheet_outbox").fetchone()[0]
        removed = list(removed_students)
        if not (students or visits or outbox_rows or removed or scores):
            return
        reply = post({"students": students, "sessions": visits, "activity": [json.loads(r["data"]) for r in outbox_rows],
                      "scores": scores, "removed": removed})
        # Only a sheet script that knows the Scores tab answers with "scores". An older script would drop the
        # scores silently, so they are kept and sent again once the new script is deployed.
        scores_ok = "scores" in reply
        if reply.get("resend"):
            # the sheet was just set up again: send every student and every score once more
            # (the sheet updates rows by email / score id, so nothing is doubled)
            status["resend"] = True
            with db() as conn:
                conn.execute("DELETE FROM sheet_meta WHERE key LIKE 'scores2_%'")
        if scores or status.get("scores_ok") is None:
            status["scores_ok"] = scores_ok
        if not scores_ok and scores:
            status["scores_retry"] = time.time() + 300
            print("[google sheet] the sheet's script is an old version (no Scores tab yet): scores will be sent "
                  "again after Deploy > Manage deployments > New version")
        if score_marks and scores_ok:
            with db() as conn:
                for name, last_id in score_marks.items():
                    conn.execute("INSERT INTO sheet_meta (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE "
                                 "SET value = excluded.value", ("scores2_" + name, str(last_id)))
        # sent: forget what went out (anything that changed meanwhile is marked again by the worker)
        for row in students:
            dirty_students.discard(row["student_id"])
            student_sent[row["student_id"]] = now
        for v in visit_ids:
            dirty_visits.discard(v)
        for u in removed:
            removed_students.remove(u)
        urgent_students.difference_update(sessions_changed)
        if outbox_rows:
            with db() as conn:
                conn.execute(f"DELETE FROM sheet_outbox WHERE id IN ({','.join('?' * len(outbox_rows))})",
                             [r["id"] for r in outbox_rows])
        status["last_ok"] = _local(time.time())
        status["last_error"] = None

    def scores_pending() -> bool:
        with db() as conn:
            for name, prefix, label, sql in SCORE_SOURCES:
                try:
                    if conn.execute(sql, (_meta(conn, "scores2_" + name), 1)).fetchone():
                        return True
                except Exception:
                    pass
        return False

    def worker() -> None:
        need_full, next_flush, next_sweep, backoff = True, 0.0, 0.0, FLUSH_SECONDS
        while True:
            try:
                ev = events.get(timeout=1)
            except queue.Empty:
                ev = None
            try:
                batch = [ev] if ev else []
                while len(batch) < 500:
                    try:
                        batch.append(events.get_nowait())
                    except queue.Empty:
                        break
                now = time.time()
                if batch or now >= next_sweep:
                    with db() as conn:
                        for e in batch:
                            try:
                                handle(conn, e)
                            except Exception as exc:
                                print(f"[google sheet] skipped one update: {exc!r}")
                        if now >= next_sweep:
                            sweep_idle(conn)
                            next_sweep = now + 60
                if now >= next_flush:
                    try:
                        again = bool(status.get("resend"))
                        flush(full=need_full or again)
                        if again:
                            status.pop("resend", None)
                            print("[google sheet] the sheet was set up again: sent every student and score once more")
                        need_full, backoff = False, FLUSH_SECONDS
                        # lots still waiting (first start with many students): keep going quickly
                        busy = (status.get("scores_ok") and bool(scores_pending())) or len(dirty_visits) > BATCH_ROWS or status["waiting"] > BATCH_ROWS or len(dirty_students) > BATCH_ROWS
                        next_flush = now + (2 if busy else FLUSH_SECONDS)
                    except Exception as exc:
                        status["last_error"] = f"{_local(time.time())}: {exc}"
                        print(f"[google sheet] could not reach the sheet, will try again in {round(backoff)} s: {exc}")
                        next_flush = now + backoff
                        backoff = min(backoff * 2, 300)
            except Exception as exc:  # never let the thread die
                print(f"[google sheet] worker error: {exc!r}")
                time.sleep(5)

    threading.Thread(target=worker, name="google-sheet-sync", daemon=True).start()
    print("[google sheet] live updates on")
