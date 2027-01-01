@echo off
setlocal
set "venv=%~dp0..\..\..\.venv\Scripts\python.exe"
set "studio=%~dp0scripts\studio.py"
if exist "%venv%" (
    "%venv%" "%studio%" %*
) else (
    where py.exe >NUL 2>&1
    if errorlevel 1 (
        python "%studio%" %*
    ) else (
        py -3 "%studio%" %*
    )
)
if errorlevel 1 (
    pause
    exit /b 1
)
