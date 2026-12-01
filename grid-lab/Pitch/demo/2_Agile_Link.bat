@echo off
rem UT Intelligence - Agile Link (step 2: move to switchable encryption)
rem Runs the five Agile Link scenarios one at a time, with a pause between them for the presenter.
rem Needs Python 3. Installs kyber-py 1.2.0 the first time (needs internet once; run this before the event).
rem   2_Agile_Link.bat        one scenario at a time (for the pitch)
rem   2_Agile_Link.bat all    all five at once
setlocal
title UT Intelligence - Agile Link
cd /d "%~dp0"
chcp 65001 >nul
set "PYTHONIOENCODING=utf-8"
color F1

set "PY="
py -3 --version >nul 2>&1 && set "PY=py -3"
if not defined PY python --version >nul 2>&1 && set "PY=python"
if not defined PY (
    echo Python 3 was not found. Install it from https://www.python.org/downloads/
    echo and tick "Add python.exe to PATH", then run this file again.
    pause
    exit /b 1
)

%PY% -c "import kyber_py" >nul 2>&1
if errorlevel 1 (
    echo Installing kyber-py 1.2.0, one time only. This needs internet...
    %PY% -m pip install --user --disable-pip-version-check -q kyber-py==1.2.0
    if errorlevel 1 (
        echo Install failed. Connect to the internet and run this file again.
        pause
        exit /b 1
    )
)

cls
echo.
echo   UT INTELLIGENCE  ^|  AGILE LINK
echo   Every key rests on at least two independent locks: math (ML-KEM), physics (quantum key), shared secret (AES-256).
echo   When one fails, the link moves to the others by policy. No new hardware, no outage.
echo.

if /i "%~1"=="all" (
    %PY% agile_link.py
    echo.
    pause
    exit /b 0
)

for %%N in (1 2 3 4 5) do (
    %PY% agile_link.py --scenario %%N
    echo.
    if not "%%N"=="5" (
        echo   Press any key for the next scenario...
        pause >nul
        echo.
    )
)
echo   All five scenarios done. The link never went dark.
pause >nul
