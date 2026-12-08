@echo off
rem Starts StudyFlow in the background (no extra windows) and opens it.
rem Logs are in the "logs" folder. Use "Stop StudyFlow.vbs" (or the Start menu shortcut) to stop it.
start "" wscript.exe "%~dp0StudyFlow.vbs"
