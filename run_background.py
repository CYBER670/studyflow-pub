# Runs part of StudyFlow in the background with no console window.
# Started by StudyFlow.vbs with pythonw ("pyw"), so nothing appears on screen.
# Everything the program prints goes to the logs folder instead:
#   logs\server.log           the web server (it also sends the live Google Sheet updates)
#
#   pyw run_background.py server
import os
import sys
from datetime import datetime
from pathlib import Path

BASE = Path(__file__).resolve().parent
os.chdir(BASE)
sys.path.insert(0, str(BASE))
LOGS = BASE / "logs"
LOGS.mkdir(exist_ok=True)

what = sys.argv[1] if len(sys.argv) > 1 else "server"
name = {"server": "server.log"}.get(what, f"{what}.log")
log = open(LOGS / name, "w", buffering=1, encoding="utf-8", errors="replace")
sys.stdout = sys.stderr = log
print(f"---- StudyFlow {what} started {datetime.now():%d %b %Y %H:%M:%S} ----")

try:
    if what == "server":
        import uvicorn
        uvicorn.run("studyflow_server:app", host="127.0.0.1", port=8000, use_colors=False)
    else:
        print(f"Unknown part: {what}")
except SystemExit:
    pass
except BaseException:
    import traceback
    traceback.print_exc()
    raise
