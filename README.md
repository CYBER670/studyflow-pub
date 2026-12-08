# StudyFlow

A free, open-source study planner for school students preparing for board exams. It is built for ICSE Class 10
today, and the code keeps the board and class in data files (`syllabus.json`, `past_papers/catalog.json`) so other
boards and classes can be added.

StudyFlow is in **public beta**. It runs for free on Render with a SQLite database backed up to Backblaze B2, and
uses Google Gemini for the AI parts, with each student's own free Gemini key.

## What it does
- **Subject audit and study calendar.** The student rates each chapter; the planner books study sessions into their
  own free time, gives weak subjects more time, and moves missed sessions automatically.
- **Quizzes after each session**, a mistake notebook, spaced revision (2, 7, 16, 35 days) and flashcards.
- **Exam countdown.** Upload a photo of the timetable; the plan shifts to revision and timed past papers as each
  exam gets close.
- **Timed board papers and answer keys** with marks per step, and short notes on where students usually lose marks.
- **Board Paper Maker** that builds practice papers in the real exam layout.
- **Formula sheets** for Physics, Chemistry and Maths (PDFs built from `formula_sheets/`).
- **Progress, streaks and a weekly parent report.**
- **AI tutor** (Gemini), Zen focus mode, and an installable phone app (PWA).

## Quick start
```
git clone <this repo>
cd studyflow
pip install -r requirements.txt
python -m uvicorn studyflow_server:app --host 127.0.0.1 --port 8000
```
Open http://127.0.0.1:8000, create an account, and paste a free Gemini key from https://aistudio.google.com
in Settings for the AI features. Everything else works without a key. Python 3.11 or newer.

## Board papers are not in this repo
The ICSE board papers, specimen papers, official marking schemes and toposheet map extracts belong to CISCE and
Survey of India, so they are **not** included here. The app runs without them: a paper appears on the Exam
Countdown page only when its PDF is on disk. To use them locally, download the papers yourself from
https://cisce.org and save each one at the path given in `past_papers/catalog.json` (for example
`past_papers/2025/ICSE_2025_051.pdf`). The answer keys in `past_papers/answer_keys/` and the notes in
`past_papers/examiner_tips.json` are StudyFlow's own writing. StudyFlow is not linked to or endorsed by CISCE.

## Contributing
Issues and pull requests are welcome; see [CONTRIBUTING.md](CONTRIBUTING.md). Good first areas: adding another
board's syllabus, translations, accessibility, and tests. Please never put real student data, emails or API keys
in an issue or commit.

## License
StudyFlow is licensed under the **GNU Affero General Public License v3.0** ([LICENSE](LICENSE)). You can use,
change and host it; if you run a changed version for other people, you must share your changes under the same
license.

## Folder layout
```
StudyFlow/
  studyflow_server.py   backend (FastAPI + SQLite)
  syllabus.json         ICSE chapters (edit each year - no code change needed)
  requirements.txt
  start_studyflow.bat   Windows: double-click to start the server + open the app
  sheet_sync.py         sends sign-ins, sessions, activity and each student's numbers to the Google Sheet
  google_sheet/         the script that goes inside the Google Sheet + setup steps
  view_data.py          prints saved data in the terminal
  reset_data.py         erases everything (asks first, makes a backup)
  reset_password.py     teacher tool: set a new password for a student
  studyflow.db          created automatically; an older studyflow.db is upgraded in place
  uploads/              created automatically (per-student folders)
  static/
    index.html  style.css  app.js
```
Only the `static/` folder is served to the browser.

## Run
```
pip install -r requirements.txt
py -m uvicorn studyflow_server:app --host 127.0.0.1 --port 8000
```
Then open **http://127.0.0.1:8000**. (Use `python` instead of `py` if that is what works on your computer.)

### Open it like an app (Windows)
Double-click **StudyFlow.vbs** (or `start_studyflow.bat`). It closes any old copy, starts the server in the
background with no windows, and opens StudyFlow in its own window. The first run also puts a
**StudyFlow** shortcut (with the StudyFlow icon) on the Desktop and in the Start menu, plus **Stop StudyFlow** in the
Start menu. Right-click the Start menu entry and choose *Pin to taskbar*. Logs: `logs\server.log`.

## Gemini key (pick one)
* Server-wide: set `GEMINI_API_KEY=your_key` before starting (students never see it), or
* each student pastes their own key after signing in; it is kept in server memory only.

Optional settings (environment variables): `GEMINI_MODEL` (default model for students who signed up before Flash-Lite became the starting model; each student can pick their own in Settings), `NEW_STUDENT_MODEL` (model a new account starts on, default `gemini-3.5-flash-lite`), `DAILY_AI_LIMIT` (AI requests per student per day,
default 40), `ALLOWED_ORIGINS`, `STUDYFLOW_DB`.

## Accounts
* Students **create an account** (name, age, class, email, password). A one-time **recovery code** is shown;
  with it they can reset a forgotten password on the sign-in page.
* Lost both? A teacher runs `py reset_password.py student@school.com`.
* Settings lets students change their PIN and password, download their data, or delete their account.

## Study calendar
Students pick their own free time windows, session length and (optionally) exam date. The planner schedules
chapters around those times: weak subjects get more sessions, the same subject is never scheduled twice in a row,
chapters that went badly in a quiz come back as "revisit", and finished chapters are revised after 2 and 7 days.
Missed tasks move to the next free slot automatically. Finishing a task starts a 5-question quiz; scoring 60%+
marks it **verified**. "Done, no quiz" counts as self-reported.

The calendar works like Google Calendar: Day, Week, Month and Schedule views, a "Today" button, a mini month and
keyboard shortcuts (T, D, W, M, A, arrows, C). Click or drag on empty time to add your own event (school, tuition,
sport), optionally repeating daily, on weekdays or weekly; the planner never puts study sessions on top of them. Drag a
study session to move it or drag its bottom edge to resize; you can also add a study session by hand. Anything you
place yourself is kept when the plan is rebuilt. The calendar code is in `static/calendar.js` and `static/calendar.css`.

## Exam countdown
Open **Exam Countdown** in the menu. First pick the exam: unit test, school term exam, board exam or other, and the
marks per paper. Then either **upload the timetable** (a photo, screenshot or PDF of the date sheet; Gemini reads the
subjects, dates, times, lengths and marks, and the student checks and fixes them before saving) or type the dates in.
Smaller exams get a shorter run-up: revision starts 7 days before a unit test, 14 before "other", 21 before a term
exam and 30 before a board exam; the final stretch is 2, 4, 5 and 7 days. Timed board past papers show only for
board exams. The details below describe a board exam.

Every subject on the timetable comes in ticked, also second languages (Hindi, Tamil, French, Bengali and more) and
Group II / III electives (Economics, Commercial Studies, Physical Education and more). A row that lists several
languages at once is split into one row per language. The student unticks what they do not take. A subject with an
exam date gets study sessions even if it was not picked in the audit, and "+ Add a subject" on the page adds one by hand.

Enter the date (and optional start time) of each board exam. The dashboard
shows a live countdown to the next exam. The study calendar follows the dates per subject:
* more than 30 days left: normal plan (new chapters plus spaced revision);
* 30 to 8 days: the subject gets more sessions, half of them revision, and every 4th one a past-paper session;
* last 7 days: no new chapters, only revision (weak chapters first) and a timed past paper every other session;
* the day before: most free sessions go to that subject; from exam day on it gets no more tasks.

**Timed board papers.** The same page lists the real ICSE 2025 board papers for the student's subjects
(`past_papers/`, see `past_papers/catalog.json`). "Start timed paper" opens the paper full screen with the real
timing: 15 minutes reading time, then the paper's writing time (2 or 3 hours). When they finish, students mark
their paper, type in their marks and tick the chapters where they lost marks. The planner then gives low-scoring
subjects more sessions (under 40%: much more; 90%+: a little less) and brings those chapters back as revision.
The paper PDFs belong to CISCE and are **not included in the open-source copy**; see "Board papers" above.
To add a year, put its PDFs in `past_papers/<year>/` and add one entry per paper to `catalog.json`.

**Answer keys.** After a paper, the student sees the answer key with the marks for every part, gives themselves
marks part by part (the total adds up by itself) and the chapters where they dropped marks are ticked for them.
Each key is written once by Gemini from the PDF and saved in `past_papers/answer_keys/`, so every later student
gets it instantly. To write all keys in advance: `set GEMINI_API_KEY=...` then `py make_answer_keys.py`.
An official marking scheme can replace a key: save it in the same JSON format with `"source": "official"`.

## Streaks, revision, flashcards and parent report (study_boost.py + static/boost.js)

- **Daily goal and streak** (Dashboard): pick a goal (15 to 180 minutes a day). The streak counts days the goal was met.
  Minutes come from the focus timer, Zen mode, calendar tasks, past papers, quizzes (5 min each) and flashcards
  (half a minute each). "+ Log study time" adds study done away from the screen.
- **Spaced revision**: a chapter finished as a "Study" task comes back as "Revise" 2 days later, then 7, 16 and 35 days
  after each revision. The Dashboard lists what is due; "Put them in my calendar" re-plans.
- **Flashcards**: Gemini makes cards from up to 6 chapters at a time. "Knew it" moves a card up a box
  (seen again after 1, 3, 7, 14, 30 days); "Didn't know" sends it back to box 1.
- **Parent Report**: a one-page weekly summary from the database (no AI used). Print it, save it as a PDF,
  or share a text version on WhatsApp.
- **Faster AI**: Gemini "thinking" is kept low (minimal for reading photos and making cards), and the tutor
  chat streams its answer word by word.

## Online (free) and as an installable app
The same code runs online for free on **Render**, with student data kept safe by **Litestream**, which copies
every change to the database to a free **Backblaze B2** bucket within about a second and puts it back whenever the
server restarts. Files: `Dockerfile`, `render.yaml`, `deploy/` (start script, Litestream settings, and
`keep_files.py`, which saves the AI answer keys inside the database so they survive restarts too).
Online settings (Render → Environment): `GEMINI_API_KEY`, `LITESTREAM_BUCKET`, `LITESTREAM_ENDPOINT`,
`LITESTREAM_ACCESS_KEY_ID`, `LITESTREAM_SECRET_ACCESS_KEY`. Without the bucket settings the server refuses to start,
so data is never silently lost (`ALLOW_NO_BACKUP=1` allows a throwaway test).
The free server sleeps after 15 minutes without visitors; the first visit after that takes about a minute.
For the live Google Sheet, also add `STUDYFLOW_SHEET_URL` and `STUDYFLOW_SHEET_SECRET` (same values as in
`google_sheet_settings.json`).

StudyFlow is also an installable app (PWA): `static/manifest.json`, `static/sw.js`, `static/pwa.js` and
`static/icons/`. Chrome/Edge/Android show an "Install StudyFlow app" button; on iPhone use Share → Add to Home Screen.

## Live Google Sheet (replaced the Excel report)
The server sends every sign-in, sign-out and study action to one Google Sheet, which keeps four tabs up to date:
**Summary** (totals, top students, students who went quiet), **Students** (one row per student, latest numbers),
**Sessions** (each visit: when they came and left, how long, what they did) and **Activity** (every quiz, past
paper, study timer and sign-in, newest first). A visit with no activity for 30 minutes counts as "Closed the app".

Setup (once): see `google_sheet/SETUP.md`. The sheet's web address and secret go in `google_sheet_settings.json`
(`{"url": "...", "secret": "..."}`) on the laptop, or `STUDYFLOW_SHEET_URL` / `STUDYFLOW_SHEET_SECRET` online.
Without them StudyFlow works as before and sends nothing. Updates go out from a background thread in batches every
few seconds; if Google cannot be reached they wait in the database and are sent later, so the app never slows down.
Problems show in `logs\server.log` as lines starting `[google sheet]`. When a student deletes their account,
their rows are removed from the sheet too.

## Zen mode
A web page cannot lock a whole computer. Zen mode goes fullscreen, captures keys the browser allows, shows a
"paused" screen and counts distractions if the student leaves, and needs the student's own PIN to exit. A stricter
lock needs Safe Exam Browser or Windows kiosk mode on school-managed PCs.

### Specimen papers
91 CISCE specimen papers (2017 to 2026) are in `past_papers/specimen/` and listed in the same catalog, marked
"Specimen". For 22 of them (2025 and 2026) CISCE published the marking scheme with the paper; it is split off into
`<id>-key.pdf` and shown as the official answer key instead of an AI key. AI-written keys copy the layout of these
official schemes (question by question, marks in [ ] at the end of each step).

### Examiner's red pen (answer keys only)
`past_papers/examiner_tips.json` holds short notes, in our own words, from CISCE's yearly ICSE "Analysis of Pupil
Performance" reports (2018, 2019, 2020, 2023, 2024, 2025; English, Literature, HCG, Physics, Chemistry, Biology,
Maths, Computer Applications). The answer-key endpoint adds them as `examiner`, and `keyHtml` in `static/exams.js`
shows a red "Where students lost marks" note under the matching answer (falling back to the parent question), plus
paper-wide notes at the end for years whose question numbers could not be matched. Each key credits the CISCE report
and says StudyFlow is not linked to CISCE. Nothing appears on the question paper. No AI is used at runtime. Hindi
and the improvement/specimen papers have no notes.
