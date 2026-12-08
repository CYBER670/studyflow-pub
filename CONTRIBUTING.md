# Contributing to StudyFlow

Thanks for helping. StudyFlow is a study planner used by school students, so two rules come first:

1. **No real student data.** Never paste real names, emails, scores or screenshots of real accounts into issues,
   pull requests, test files or commits. Use made-up data such as `student@school.com`.
2. **No keys.** Gemini keys, Backblaze keys and Google Sheet secrets go in environment variables or in files that
   `.gitignore` already skips (`google_sheet_settings.json`, `*_saved_ai_keys.json`, `google_sheet/MY_*.gs`).

## Running it
See "Quick start" in the README. The server is `studyflow_server.py` (FastAPI + SQLite); the front end is plain
HTML, CSS and JavaScript in `static/`, with no build step.

## Pull requests
- Keep each pull request to one change, and say in plain words what it does and how you checked it.
- Keep the app free to run: no paid APIs or paid hosting.
- Keep it board- and class-neutral where you can: chapters and papers live in `syllabus.json` and
  `past_papers/catalog.json`, not in code.
- Do not add board papers or other copyrighted PDFs to the repo.

## Reporting a security problem
Please do not open a public issue for a security problem. Contact the maintainer privately through GitHub instead.
