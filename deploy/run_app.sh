#!/bin/sh
# Runs the web app. One worker only: the database has a single writer, which is what Litestream expects.
# On shutdown, the small settings files get one last save into the database before Litestream's final sync.
cd /app
python /app/deploy/keep_files.py watch &
WATCH=$!
python -m uvicorn studyflow_server:app --host 0.0.0.0 --port "${PORT:-10000}" \
     --proxy-headers --forwarded-allow-ips="*" --workers 1 &
APP=$!
trap 'kill -TERM "$APP" 2>/dev/null' TERM INT
wait "$APP" || true
wait "$APP" 2>/dev/null || true
kill "$WATCH" 2>/dev/null || true
python /app/deploy/keep_files.py backup || true
