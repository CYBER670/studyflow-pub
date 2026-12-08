"""Writes the answer key for every past paper in advance, so students never wait for one.

Needs a Gemini key on the server:   set GEMINI_API_KEY=your_key   (Windows)   then   py make_answer_keys.py
Papers that already have a key in past_papers/answer_keys/ are skipped. Run it again any time; it carries on
where it stopped. Add --subject Physics to do one subject only.
"""
import base64
import json
import sys
import time
from datetime import datetime

import studyflow_server as s


def main() -> None:
    if not s.SERVER_GEMINI_KEY:
        sys.exit("Set GEMINI_API_KEY first (the same key the server uses).")
    only = sys.argv[sys.argv.index("--subject") + 1] if "--subject" in sys.argv else None
    papers = [p for p in s._paper_catalog() if p.get("answer_key", True) and (not only or p["subject"] == only)]
    s.ANSWER_KEY_DIR.mkdir(parents=True, exist_ok=True)
    done = failed = 0
    for i, paper in enumerate(papers, 1):
        if s._read_key(paper["id"]) is not None:
            continue
        print(f"[{i}/{len(papers)}] {paper['title']} ...", flush=True)
        pdf = (s.PAST_PAPER_DIR / paper["file"]).read_bytes()
        payload = {"contents": [{"role": "user", "parts": [
            {"text": s._key_prompt(paper)},
            {"inline_data": {"mime_type": "application/pdf", "data": base64.b64encode(pdf).decode()}}]}],
            "generationConfig": {"responseMimeType": "application/json"}}
        try:
            data = s._gemini_with_retry(s.SERVER_GEMINI_KEY, payload, timeout=300)
            text = "".join(x.get("text", "") for x in data["candidates"][0]["content"]["parts"])
            questions = s._clean_key(s.parse_json_loose(text), paper["subject"])
        except Exception as err:  # keep going with the next paper
            failed += 1
            print(f"    failed: {getattr(err, 'message', err)}")
            time.sleep(5)
            continue
        key = {"paper_id": paper["id"], "source": "ai", "generated_at": datetime.now().isoformat(timespec="seconds"),
               "max_marks": paper["max_marks"], "questions": questions}
        s._key_path(paper["id"]).write_text(json.dumps(key, ensure_ascii=False, indent=1), encoding="utf-8")
        done += 1
        print(f"    saved {len(questions)} answers")
    print(f"Done: {done} new keys, {failed} failed. Papers with keys: "
          f"{sum(1 for p in papers if s._read_key(p['id']) is not None)}/{len(papers)}")


if __name__ == "__main__":
    main()
