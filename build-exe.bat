@echo off
cd /d "%~dp0"
echo Installing (first time takes a few minutes)...
call npm install
echo Building the app...
call npm run dist
echo.
echo Done! Opening the release folder...
start "" "%~dp0release"
pause
