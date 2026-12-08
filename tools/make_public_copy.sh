#!/usr/bin/env bash
# Builds the open-source copy of StudyFlow from this (private) repo.
#
# The private repo keeps everything the live site needs, including the CISCE board papers. The public repo gets
# the same code without content that belongs to someone else or to students:
#   - every PDF under past_papers/ (CISCE board papers, specimen papers and official marking schemes)
#   - the toposheet images in past_papers/topo_maps/ (Survey of India / CISCE map extracts)
# The app still runs without them: a paper only shows up when its PDF is on disk.
#
# Usage:  tools/make_public_copy.sh <empty folder>      (copies the committed HEAD, not uncommitted changes)
# Then commit the folder's contents in the public repo. The script stops if it finds an email address that is
# not a placeholder, or anything that looks like a key, so nothing private goes out by mistake.
set -euo pipefail

out="${1:?usage: tools/make_public_copy.sh <empty folder>}"
repo="$(git -C "$(dirname "$0")" rev-parse --show-toplevel)"
mkdir -p "$out"
if [ -n "$(ls -A "$out" | grep -v '^\.git$' || true)" ]; then
  echo "Folder $out is not empty (apart from .git). Use an empty folder." >&2; exit 1
fi

git -C "$repo" archive --format=tar HEAD | tar -x -C "$out"

# Content that stays private
find "$out/past_papers" -type f -iname '*.pdf' -delete
find "$out/past_papers/topo_maps" -type f -iname '*.jpg' -delete
find "$out/past_papers" -type d -empty -delete

# Safety checks
allowed_emails='^(student@school\.com|test@example\.com|you@example\.com|noreply@anthropic\.com)$'
emails="$(grep -rhoE '[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}' "$out" --exclude-dir=.git \
          --exclude='*.pdf' --exclude='*.png' --exclude='*.jpg' --exclude='*.ico' | sort -u | grep -vE "$allowed_emails" || true)"
# Image file names like icon@2x.png are not emails
emails="$(printf '%s\n' "$emails" | grep -vE '@[0-9]x\.' | grep -v '^$' || true)"
if [ -n "$emails" ]; then
  echo "Stopped: these email addresses are in the code. Replace them with placeholders first:" >&2
  printf '  %s\n' $emails >&2; exit 1
fi
keys='AIza[0-9A-Za-z_-]{30,}|AKIA[0-9A-Z]{16}|K00[0-9A-Za-z+/]{20,}|script\.google\.com/macros/s/[A-Za-z0-9_-]{20,}|ghp_[A-Za-z0-9]{30,}|sk-[A-Za-z0-9]{20,}|-----BEGIN [A-Z ]*PRIVATE KEY'
if grep -rlE "$keys" "$out" --exclude-dir=.git >/dev/null 2>&1; then
  echo "Stopped: something that looks like a key or private web address is in:" >&2
  grep -rlE "$keys" "$out" --exclude-dir=.git >&2; exit 1
fi
for f in google_sheet_settings.json; do [ ! -e "$out/$f" ] || { echo "Stopped: $f must not be public." >&2; exit 1; }; done
if find "$out" -name '*.db' -o -name '*_saved_ai_keys.json' -o -name '*_ai_settings.json' -o -name 'MY_*.gs' | grep -q .; then
  echo "Stopped: a database or saved-key file is in the copy." >&2; exit 1
fi

echo "Public copy ready in $out ($(du -sh "$out" --exclude=.git | cut -f1)). Checks passed."
