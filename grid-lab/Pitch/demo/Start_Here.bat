@echo off
rem UT Intelligence - start here. Opens any of the two demos.
title UT Intelligence - Agile grid security
color F1
:menu
cls
echo.
echo   UT INTELLIGENCE  ^|  AGILE GRID SECURITY
echo   ------------------------------------------------------------------
echo.
echo   1  Grid Planner   Readiness review: which links are at risk today,
echo                     our agile design, and a stress test.
echo.
echo   2  Agile Link     See how policy handles the loss of a key source.
echo.
echo   Q  Quit
echo.
choice /c 12Q /n /m "  Choose 1, 2 or Q: "
if errorlevel 3 goto :eof
if errorlevel 2 start "" "%~dp02_Agile_Link.bat" & goto menu
if errorlevel 1 start "" "%~dp01_Grid_Planner.bat" & goto menu
goto menu
