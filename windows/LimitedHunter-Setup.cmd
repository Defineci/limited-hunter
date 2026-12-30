@echo off
rem Limited Hunter setup. No admin rights needed.
rem Uninstall: schtasks /delete /tn LimitedHunterUpdate /f  and delete the LimitedHunter folder.
setlocal
set "HOME_DIR=%USERPROFILE%\LimitedHunter"
set "BASE=https://github.com/Defineci/limited-hunter/releases/latest/download"
if not exist "%HOME_DIR%" mkdir "%HOME_DIR%"
curl.exe -fsSL -o "%HOME_DIR%\update.cmd" "%BASE%/update.cmd" || goto :fail
if exist "%HOME_DIR%\version.txt" del "%HOME_DIR%\version.txt"
call "%HOME_DIR%\update.cmd" || goto :fail
schtasks /create /f /sc minute /mo 10 /tn "LimitedHunterUpdate" /tr "conhost.exe --headless cmd.exe /c \"%HOME_DIR%\update.cmd\"" >nul || echo Could not set up automatic updates.
<nul set /p "=%HOME_DIR%\extension" | clip
echo.
echo Installed. Open chrome://extensions, turn on "Developer mode",
echo click "Load unpacked" and paste this path (already copied):
echo      %HOME_DIR%\extension
pause
exit /b 0
:fail
echo Setup failed. Check your internet connection.
pause
exit /b 1
