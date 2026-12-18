@echo off
powershell.exe -NoProfile -ExecutionPolicy Bypass -File "%~dp0start-live-server.ps1" %*
exit /b %ERRORLEVEL%
