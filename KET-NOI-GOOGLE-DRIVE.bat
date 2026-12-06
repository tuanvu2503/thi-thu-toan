@echo off
cd /d "%~dp0"
where py >nul 2>nul
if errorlevel 1 (python tools\latex\drive_store.py) else (py -3 tools\latex\drive_store.py)
pause
