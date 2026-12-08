# For teachers / administrators: sets a new password for a student who has lost both their password
# and their recovery code.   STOP nothing - the server can keep running.
#     py reset_password.py student@school.com
# The student is signed out everywhere and can sign in with the new password straight away.
import getpass
import hashlib
import secrets
import sqlite3
import sys
from pathlib import Path

DB = Path(__file__).resolve().parent / "studyflow.db"
if not DB.exists():
    raise SystemExit("studyflow.db was not found here.")

email = (sys.argv[1] if len(sys.argv) > 1 else input("Student email: ")).strip().lower()
conn = sqlite3.connect(DB)
row = conn.execute("SELECT id, name FROM users WHERE email = ?", (email,)).fetchone()
if row is None:
    raise SystemExit(f"No account with the email {email}.")

password = getpass.getpass("New password (8+ characters): ")
if len(password) < 8:
    raise SystemExit("The password must be at least 8 characters. Nothing was changed.")
if getpass.getpass("Type it again: ") != password:
    raise SystemExit("The passwords did not match. Nothing was changed.")

iterations = 240_000   # same format the server uses
salt = secrets.token_bytes(16)
digest = hashlib.pbkdf2_hmac("sha256", password.encode("utf-8"), salt, iterations)
conn.execute("UPDATE users SET password_hash = ? WHERE id = ?", (f"pbkdf2_sha256${iterations}${salt.hex()}${digest.hex()}", row[0]))
conn.execute("DELETE FROM sessions WHERE user_id = ?", (row[0],))
conn.commit()
conn.close()
print(f"Done. {row[1] or email} can now sign in with the new password.")
