@echo off
setlocal
cd /d "%~dp0"

if not exist "local.mjs" goto NotExtracted
node -e "process.exit(Number(process.versions.node.split('.')[0]) < 24 ? 1 : 0)" >nul 2>&1
if errorlevel 1 goto NeedsNode

node local.mjs --open
if not errorlevel 1 exit /b 0
echo.
echo The app could not start. See the error above.
pause
exit /b 1

:NotExtracted
echo Select Extract All on the ZIP, then open Start App.cmd in the extracted folder.
pause
exit /b 1

:NeedsNode
echo The full app needs Node.js 24 or newer on your Windows PATH.
echo You can install it from https://nodejs.org/ and then double-click Start App.cmd again.
pause
exit /b 1
