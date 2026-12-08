@echo off
setlocal
cd /d "%~dp0"
node sync-menus.mjs
if errorlevel 1 echo The import did not complete for every hall. See the status above.
pause
