@echo off
rem UT Intelligence - Grid Planner (step 1: readiness review)
rem Opens the tool in its own window (Microsoft Edge app mode). Works offline.
rem Falls back to your default browser if Edge isn't found.

set "PAGE=%~dp0grid_planner.html"
set "URL=file:///%PAGE:\=/%"

set "EDGE=%ProgramFiles(x86)%\Microsoft\Edge\Application\msedge.exe"
if not exist "%EDGE%" set "EDGE=%ProgramFiles%\Microsoft\Edge\Application\msedge.exe"

if exist "%EDGE%" (
    start "" "%EDGE%" --app="%URL%" --start-maximized
) else (
    start "" "%PAGE%"
)
