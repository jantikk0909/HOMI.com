@echo off
setlocal
title HOMMI Sense 0.2 - Home Network
cd /d "%~dp0"
py -3 -V >nul 2>&1
if not errorlevel 1 (
  py -3 server.py --lan
) else (
  python -V >nul 2>&1
  if errorlevel 1 (
    echo Python 3 is required. See README-RU.md.
  ) else (
    python server.py --lan
  )
)
pause
