' StudyFlow launcher: starts the server quietly in the background
' (no black windows), waits until the site is ready, then opens StudyFlow in its own
' app window. It also creates the StudyFlow shortcuts on your Desktop and in the Start menu.
'
' Logs for troubleshooting are in the "logs" folder next to this file.
' To stop StudyFlow, use the "Stop StudyFlow" shortcut in the Start menu.
Option Explicit

Dim sh, fso, dir, url, i, ready
Set sh = CreateObject("WScript.Shell")
Set fso = CreateObject("Scripting.FileSystemObject")
dir = fso.GetParentFolderName(WScript.ScriptFullName)
url = "http://127.0.0.1:8000"
sh.CurrentDirectory = dir
If Not fso.FolderExists(dir & "\logs") Then fso.CreateFolder dir & "\logs"

EnsureShortcuts

' 1. Close any copy of StudyFlow that is already running (old code would keep port 8000 busy).
StopStudyFlow

' 2. Start the server with no console window. (It also keeps the Google Sheet up to date.)
sh.Run "pyw """ & dir & "\run_background.py"" server", 0, False

' 3. Wait (up to 30 seconds) until the site answers.
ready = False
For i = 1 To 60
    WScript.Sleep 500
    If ServerUp() Then
        ready = True
        Exit For
    End If
Next

If Not ready Then
    MsgBox "StudyFlow could not start." & vbCrLf & vbCrLf & _
           "The details are in logs\server.log, which will open now.", vbExclamation, "StudyFlow"
    sh.Run "notepad """ & dir & "\logs\server.log""", 1, False
    WScript.Quit 1
End If

' 4. Open StudyFlow in its own window (Google Chrome app mode if installed, else Microsoft Edge), or the normal browser.
OpenApp
WScript.Quit 0


Sub StopStudyFlow()
    Dim ps
    ps = "powershell -NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -Command """ & _
         "Get-CimInstance Win32_Process | Where-Object { $_.ProcessId -ne $PID -and (" & _
         "$_.CommandLine -like '*run_background.py*' -or " & _
         "$_.CommandLine -like '*studyflow_server:app*' -or " & _
         "$_.CommandLine -like '*export_to_excel.py*') } | " & _
         "ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }; " & _
         "Get-NetTCPConnection -LocalPort 8000 -State Listen -ErrorAction SilentlyContinue | " & _
         "ForEach-Object { Stop-Process -Id $_.OwningProcess -Force -ErrorAction SilentlyContinue }"""
    sh.Run ps, 0, True
End Sub

Function ServerUp()
    Dim http
    ServerUp = False
    On Error Resume Next
    Set http = CreateObject("MSXML2.ServerXMLHTTP.6.0")
    http.setTimeouts 1000, 1000, 1000, 1000
    http.Open "GET", url & "/", False
    http.Send
    If Err.Number = 0 Then
        If http.Status = 200 Then ServerUp = True
    End If
    Err.Clear
    On Error GoTo 0
End Function

Sub OpenApp()
    Dim edge, candidates, c
    edge = ""
    candidates = Array( _
        sh.ExpandEnvironmentStrings("%ProgramFiles%") & "\Google\Chrome\Application\chrome.exe", _
        sh.ExpandEnvironmentStrings("%ProgramFiles(x86)%") & "\Google\Chrome\Application\chrome.exe", _
        sh.ExpandEnvironmentStrings("%LocalAppData%") & "\Google\Chrome\Application\chrome.exe", _
        sh.ExpandEnvironmentStrings("%ProgramFiles(x86)%") & "\Microsoft\Edge\Application\msedge.exe", _
        sh.ExpandEnvironmentStrings("%ProgramFiles%") & "\Microsoft\Edge\Application\msedge.exe", _
        sh.ExpandEnvironmentStrings("%LocalAppData%") & "\Microsoft\Edge\Application\msedge.exe")
    For Each c In candidates
        If fso.FileExists(c) Then
            edge = c
            Exit For
        End If
    Next
    If edge <> "" Then
        sh.Run """" & edge & """ --app=" & url & " --window-size=1400,900", 1, False
    Else
        sh.Run url, 1, False
    End If
End Sub

Sub MakeShortcut(path, script, description)
    Dim lnk
    Set lnk = sh.CreateShortcut(path)
    ' Target the Windows script host (a signed Windows program) so Smart App Control allows it
    ' and the shortcut can be pinned to the taskbar.
    lnk.TargetPath = sh.ExpandEnvironmentStrings("%WINDIR%") & "\System32\wscript.exe"
    lnk.Arguments = """" & dir & "\" & script & """"
    lnk.WorkingDirectory = dir
    lnk.IconLocation = dir & "\studyflow.ico,0"
    lnk.Description = description
    lnk.Save
End Sub

Sub EnsureShortcuts()
    Dim desktop, programs
    On Error Resume Next
    desktop = sh.SpecialFolders("Desktop")
    programs = sh.SpecialFolders("Programs")
    ' Always rewrite them so they keep pointing at this folder and use the current icon.
    MakeShortcut desktop & "\StudyFlow.lnk", "StudyFlow.vbs", "Open StudyFlow"
    MakeShortcut programs & "\StudyFlow.lnk", "StudyFlow.vbs", "Open StudyFlow"
    MakeShortcut programs & "\Stop StudyFlow.lnk", "Stop StudyFlow.vbs", "Stop StudyFlow running in the background"
    Err.Clear
    ' Note where the shortcuts went, so problems can be checked in logs\shortcuts.log.
    Dim f, p
    Set f = fso.CreateTextFile(dir & "\logs\shortcuts.log", True)
    f.WriteLine "Updated " & Now
    For Each p In Array(desktop & "\StudyFlow.lnk", programs & "\StudyFlow.lnk", programs & "\Stop StudyFlow.lnk")
        f.WriteLine fso.FileExists(p) & "  " & p
    Next
    f.Close
    On Error GoTo 0
End Sub
