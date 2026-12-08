' Stops StudyFlow (the background server). It also stops the old Excel updater if one is still running.
Option Explicit

Dim sh, ps
Set sh = CreateObject("WScript.Shell")
ps = "powershell -NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -Command """ & _
     "Get-CimInstance Win32_Process | Where-Object { $_.ProcessId -ne $PID -and (" & _
     "$_.CommandLine -like '*run_background.py*' -or " & _
     "$_.CommandLine -like '*studyflow_server:app*' -or " & _
     "$_.CommandLine -like '*export_to_excel.py*') } | " & _
     "ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }; " & _
     "Get-NetTCPConnection -LocalPort 8000 -State Listen -ErrorAction SilentlyContinue | " & _
     "ForEach-Object { Stop-Process -Id $_.OwningProcess -Force -ErrorAction SilentlyContinue }"""
sh.Run ps, 0, True
MsgBox "StudyFlow has been stopped.", vbInformation, "StudyFlow"
