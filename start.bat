@echo off
cd /d "%~dp0"
where node >nul 2>nul
if errorlevel 1 (
  echo Node.js is not installed on this computer.
  echo Install it from https://nodejs.org ^(the LTS version^) and double-click this file again.
  pause
  exit /b 1
)
echo Starting the Marketing CRM. Keep this window open while people use it.
echo.
node server.js
pause
