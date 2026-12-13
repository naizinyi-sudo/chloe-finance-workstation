@echo off
title Chloe Finance Workstation
cd /d "%~dp0"
if not exist node_modules (
  echo Installing for the first time, please wait...
  call npm install --no-fund --no-audit
  if errorlevel 1 goto failed
)
if not exist .next\BUILD_ID (
  echo Preparing the app (first start or after an update^), about 1 minute...
  call npm run build
  if errorlevel 1 goto failed
)
echo.
echo Chloe Finance Workstation is running at http://127.0.0.1:3100
echo Only this PC can open it. Keep this window open while you use the app; close it to stop the app.
echo.
start "" http://127.0.0.1:3100
call npm start
goto :eof

:failed
echo.
echo Something went wrong. Take a screenshot of this window and ask for help.
pause
