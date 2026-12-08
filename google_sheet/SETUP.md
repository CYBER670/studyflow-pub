# Set up the StudyFlow live Google Sheet (about 5 minutes, free)

You only do this once. Use the Google account that should own the sheet.

1. Open **https://sheets.new** in your browser. A new, empty Google Sheet opens.
   Click "Untitled spreadsheet" at the top left and name it **StudyFlow Live**.
2. In the menu, click **Extensions → Apps Script**. A new tab opens with some code in it.
3. Delete all the code there (click inside it, press **Ctrl + A**, then **Delete**).
4. Open the file **MY_StudyFlow_Sheet.gs** (in the `google_sheet` folder of StudyFlow), or the code file Claude sent in the chat, with Notepad.
   Press **Ctrl + A**, **Ctrl + C** to copy everything, go back to the Apps Script tab and press **Ctrl + V**.
5. Click the **Save** icon (the little disk), or press **Ctrl + S**.
6. Click the blue **Deploy** button (top right) → **New deployment**.
   - Click the gear icon next to "Select type" and choose **Web app**.
   - "Execute as": **Me**.
   - "Who has access": **Anyone**.
   - Click **Deploy**.
7. Google asks for permission. Click **Authorize access** and choose your account.
   If you see "Google hasn't verified this app", click **Advanced**, then **Go to (unsafe)**, then **Allow**.
   That warning is normal: the "app" is your own script, and only you have it.
8. Copy the **Web app URL** (it starts with `https://script.google.com/macros/s/...` and ends with `/exec`).
   Send it to Claude in the chat. Claude puts it into StudyFlow for you.
9. Go back to the sheet tab and refresh the page. A **StudyFlow** menu appears.
   Click **StudyFlow → Set up / tidy the sheet** once (allow it again if asked).
   The Summary, Students, Sessions and Activity tabs appear with their colours.

After that, run **Stop StudyFlow** and then **StudyFlow** from the Start menu. Within a few seconds every
student is in the Students tab, and each sign-in, quiz, past paper, study timer and sign-out shows up by itself.

## Good to know
- Do not share the Web app URL publicly. It only accepts updates that carry StudyFlow's secret, but keep it private anyway.
- If you change the script later, use **Deploy → Manage deployments → edit (pencil) → Version: New version → Deploy**
  so the same web address keeps working.
- If the sheet stops updating, look in `logs\server.log` for lines starting with `[google sheet]`.
- When StudyFlow goes online, the same address and secret go into the host's settings as
  `STUDYFLOW_SHEET_URL` and `STUDYFLOW_SHEET_SECRET`.
