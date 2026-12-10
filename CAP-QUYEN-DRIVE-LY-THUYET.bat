@echo off
cd /d "%~dp0"
where py >nul 2>nul
if errorlevel 1 (
  python tools\latex\grant_theory_folder.py
) else (
  py -3 tools\latex\grant_theory_folder.py
)
pause
