@echo off
setlocal
cd /d "%~dp0"
title MangaCosmic

echo Starting MangaCosmic at http://localhost:8080/
echo Keep this window open while using the app.
echo.

powershell.exe -NoLogo -NoProfile -ExecutionPolicy Bypass -File "%~dp0server.ps1"

if errorlevel 1 (
    echo.
    echo MangaCosmic stopped with an error.
    pause
)

endlocal
