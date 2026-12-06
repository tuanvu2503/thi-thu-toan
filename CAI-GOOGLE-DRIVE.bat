@echo off
cd /d "%~dp0"
where py >nul 2>nul
if errorlevel 1 (python -m pip install google-api-python-client google-auth-oauthlib) else (py -3 -m pip install google-api-python-client google-auth-oauthlib)
pause
