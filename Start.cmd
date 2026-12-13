@echo off
setlocal
title Vietnam Quest - Touch - 127.0.0.1:18180
cd /d "%~dp0"
if not exist "runtime\node.exe" goto incomplete
if not exist "server.mjs" goto incomplete
if not exist "dist\index.html" goto incomplete
"runtime\node.exe" "server.mjs" --open
if not errorlevel 1 exit /b 0
echo Please check the first game window or the instructions in docs.
goto notice

:incomplete
echo Please extract the complete Windows x64 ZIP before starting.
:notice
echo This window will close automatically.
timeout /t 18 /nobreak >nul
exit /b 1
