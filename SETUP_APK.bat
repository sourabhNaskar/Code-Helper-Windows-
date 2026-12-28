@echo off
cd /d "%~dp0"
title Code Helper - APK setup
set "STUDIO=%ProgramFiles%\Android\Android Studio\bin\studio64.exe"
set "PATH=%PATH%;%ProgramFiles%\nodejs"
call :checknode && goto nodeok
where winget >nul 2>nul || goto nonode
echo APK needs Node.js 22 or newer. Installing it now. Say Yes if Windows asks.
winget install -e --id OpenJS.NodeJS.LTS
call :checknode || goto nonode
:nodeok
if exist "%STUDIO%" goto open
where winget >nul 2>nul || goto nowinget
echo Downloading Android Studio from Google. It is big, so this takes time.
winget install -e --id Google.AndroidStudio
if not exist "%STUDIO%" goto failed
:open
echo.
echo Android Studio will open now. Do this once:
echo   1. Choose STANDARD setup.
echo   2. Read and accept the licenses, then click Finish.
echo   3. Wait until every download is complete, then close it.
echo Already set up before? Just update it if it asks, then close it.
start "" "%STUDIO%"
echo.
echo After that, open Code Helper and press Make APK.
pause
exit /b
:checknode
where node >nul 2>nul || exit /b 1
node -e "process.exit(Number(process.versions.node.split('.')[0])>=22?0:1)"
exit /b %errorlevel%
:nonode
echo Could not get Node.js 22. Install the LTS version from nodejs.org, then run this again.
pause
exit /b
:nowinget
echo Windows "winget" is missing. Download Android Studio from developer.android.com/studio
pause
exit /b
:failed
echo Android Studio was not installed. Check the message above, or get it from developer.android.com/studio
pause
