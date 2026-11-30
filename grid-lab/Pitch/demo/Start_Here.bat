@echo off
rem UT Intelligence - start here. Opens any of the three product tools.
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
echo   2  Agile Link     The switch: every key on at least two locks;
echo                     revoke a broken one by policy, the link stays up.
echo.
echo   3  Link Monitor   The subscription: a live quantum-key alarm that
echo                     catches a fiber tap.
echo.
echo   Q  Quit
echo.
choice /c 123Q /n /m "  Choose 1, 2, 3 or Q: "
if errorlevel 4 goto :eof
if errorlevel 3 start "" "%~dp03_Link_Monitor.bat" & goto menu
if errorlevel 2 start "" "%~dp02_Agile_Link.bat" & goto menu
if errorlevel 1 start "" "%~dp01_Grid_Planner.bat" & goto menu
goto menu
