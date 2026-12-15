@echo off
title COLOR ROYALE Launcher
cd /d "%~dp0"

echo.
echo  ============================================
echo    C O L O R   R O Y A L E
echo    Starting local game server...
echo  ============================================
echo.

start "COLOR ROYALE Server" cmd /c "python -m http.server 8123 --bind 127.0.0.1"
timeout /t 2 /nobreak >nul
start "" "http://127.0.0.1:8123/index.html"

echo  Game opening in your browser.
echo  Keep the "COLOR ROYALE Server" window open while playing.
echo  Close that server window when you are done.
echo.
pause
