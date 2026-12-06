@echo off
setlocal
cd /d "%~dp0"

where python >nul 2>nul
if %errorlevel%==0 (
  set "PY=python"
) else (
  where py >nul 2>nul
  if %errorlevel%==0 (
    set "PY=py -3"
  ) else (
    echo.
    echo Grand Theft Andrew needs Python 3 to serve the game files.
    echo Install it from https://www.python.org/downloads/ and run this again.
    echo.
    pause
    exit /b 1
  )
)

echo Starting Grand Theft Andrew at http://localhost:8123 ...
start "Grand Theft Andrew Server" /min cmd /c "%PY% -m http.server 8123"
timeout /t 2 /nobreak >nul
start "" "http://localhost:8123/"

echo.
echo The game should now be open in your browser.
echo Keep the "Grand Theft Andrew Server" window running while you play.
echo Close this window or the server window to stop the server.
echo.
pause
