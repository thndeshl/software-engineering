@echo off
rem Pudin launcher: double-click to start the server and open the browser.
rem First run installs packages (1-3 min, internet required).
rem Data is stored in pudin.db (SQLite) in this folder instead of MySQL.
cd /d "%~dp0"

set PY=python
where py >nul 2>nul && set PY=py

if exist venv\Scripts\python.exe goto run

echo First run: installing required packages. Please wait 1-3 minutes...
%PY% -m venv venv
if errorlevel 1 goto nopython
venv\Scripts\python -m pip install --disable-pip-version-check -r requirements.txt
if errorlevel 1 goto fail

:run
set DATABASE_URL=sqlite:///./pudin.db
echo.
echo Pudin is running. Browser opens at http://localhost:8000/login
echo To stop the server, close this window.
echo.
start "" cmd /c "timeout /t 5 /nobreak >nul & start http://localhost:8000/login"
venv\Scripts\python -m uvicorn app.main:app --port 8000
pause
exit /b

:nopython
echo.
echo [ERROR] Python is not installed. Install Python from python.org first.
echo During install, check "Add python.exe to PATH".
pause
exit /b

:fail
echo.
echo [ERROR] Package install failed. Check the internet connection and run again.
rmdir /s /q venv
pause
exit /b
