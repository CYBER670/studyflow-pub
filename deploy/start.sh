#!/bin/sh
# Starts StudyFlow online: restore data from the backup bucket, then run the app with live backup.
set -eu
cd /app

export STUDYFLOW_DB="${STUDYFLOW_DB:-/data/studyflow.db}"
mkdir -p "$(dirname "$STUDYFLOW_DB")"

if [ -z "${LITESTREAM_BUCKET:-}" ]; then
  if [ "${ALLOW_NO_BACKUP:-}" = "1" ]; then
    echo "WARNING: no backup bucket set. Data WILL be lost when the server restarts (test mode only)."
    exec sh /app/deploy/run_app.sh
  fi
  echo "ERROR: LITESTREAM_BUCKET is not set, so student data would be lost on every restart."
  echo "Add the Backblaze settings (see the setup guide), or set ALLOW_NO_BACKUP=1 for a throwaway test."
  exit 1
fi

for v in LITESTREAM_ENDPOINT LITESTREAM_ACCESS_KEY_ID LITESTREAM_SECRET_ACCESS_KEY; do
  eval "val=\${$v:-}"
  if [ -z "$val" ]; then echo "ERROR: $v is not set."; exit 1; fi
done

# Accept the endpoint with or without https://, and work out the region from it
# (s3.us-west-004.backblazeb2.com -> us-west-004).
LITESTREAM_ENDPOINT="$(echo "$LITESTREAM_ENDPOINT" | sed -e 's#^https\?://##' -e 's#/*$##')"
export LITESTREAM_ENDPOINT
# Catch settings pasted into the wrong box before Litestream gives a confusing error.
case "$LITESTREAM_ENDPOINT" in
  *" "*|*/*|"") ok=no ;;
  *.*.*) ok=yes ;;
  *) ok=no ;;
esac
if [ "$ok" != "yes" ]; then
  echo "ERROR: LITESTREAM_ENDPOINT is \"$LITESTREAM_ENDPOINT\", which is not a Backblaze endpoint."
  echo "In Render > Environment, set LITESTREAM_ENDPOINT to the Endpoint shown on your Backblaze bucket"
  echo "(it looks like s3.ca-east-006.backblazeb2.com), and TZ to Asia/Kolkata. Then click Save and deploy."
  sleep 30
  exit 1
fi
case "${TZ:-}" in
  *backblazeb2*) echo "WARNING: TZ looks like a Backblaze endpoint. Set TZ to Asia/Kolkata in Render > Environment." ;;
esac
if [ -z "${LITESTREAM_REGION:-}" ]; then
  LITESTREAM_REGION="$(echo "$LITESTREAM_ENDPOINT" | sed -n 's#^s3\.\([^.]*\)\..*#\1#p')"
  export LITESTREAM_REGION="${LITESTREAM_REGION:-us-east-1}"
fi

CONFIG=/app/deploy/litestream.yml

# Bring back the saved database. If the bucket cannot be reached, stop here (the host retries)
# instead of starting with an empty database.
if [ ! -f "$STUDYFLOW_DB" ]; then
  echo "Restoring the database from the backup bucket..."
  litestream restore -config "$CONFIG" -if-replica-exists "$STUDYFLOW_DB"
fi
if [ -f "$STUDYFLOW_DB" ]; then echo "Database ready ($(wc -c < "$STUDYFLOW_DB") bytes)."; else echo "No backup yet: starting a new database."; fi

# Litestream needs the database to exist and use WAL mode.
python - <<'PY'
import os, sqlite3
c = sqlite3.connect(os.environ["STUDYFLOW_DB"]); c.execute("PRAGMA journal_mode=WAL"); c.close()
PY

python /app/deploy/keep_files.py restore

# Litestream runs the app and keeps copying every change until the app stops.
exec litestream replicate -config "$CONFIG" -exec "sh /app/deploy/run_app.sh"
