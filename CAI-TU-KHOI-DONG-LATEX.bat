@echo off
cd /d "%~dp0"
where py >nul 2>&1
if errorlevel 1 (
  python tools\latex\windows_launcher.py --install-autostart
) else (
  py -3 tools\latex\windows_launcher.py --install-autostart
)
if errorlevel 1 echo That bai. Kiem tra Python va thu muc website.
pause
