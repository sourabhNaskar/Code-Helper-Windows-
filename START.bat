@echo off
cd /d "%~dp0"
if not exist boot.js (echo First right-click the zip, choose Extract All, then run START.bat from the new folder. & pause & exit /b)
set "PATH=%PATH%;%ProgramFiles%\nodejs"
if exist node_modules\electron\dist\electron.exe goto open
where npm >nul 2>nul && goto havenode
where winget >nul 2>nul || goto nonode
echo Node.js is missing. Installing it now. Say Yes if Windows asks.
winget install -e --id OpenJS.NodeJS.LTS
where npm >nul 2>nul || goto nonode
:havenode
if not exist node_modules\.bin\electron.cmd call npm install
rem first time only: downloads the app engine
call npx electron --version
if not exist node_modules\electron\dist\electron.exe (echo Setup failed. Check internet and try again. & pause & exit /b)
:open
rem adb (to connect TV and phone): downloaded once from Google, into this folder
if exist platform-tools\adb.exe goto adbok
echo Getting ADB from Google (Android SDK terms apply)...
powershell -NoProfile -Command "$ErrorActionPreference='Stop'; $ProgressPreference='SilentlyContinue'; Invoke-WebRequest -UseBasicParsing -Uri 'https://dl.google.com/android/repository/platform-tools-latest-windows.zip' -OutFile 'platform-tools.zip'; Expand-Archive -LiteralPath 'platform-tools.zip' -DestinationPath '.' -Force; Remove-Item 'platform-tools.zip'"
if not exist platform-tools\adb.exe (echo Could not get ADB. The app still works. Run START.bat again later. & timeout /t 6 >nul)
:adbok
rem puts a Code Helper icon on the Desktop and in the Start menu
call MAKE_SHORTCUT.bat quiet
start "" "%~dp0node_modules\electron\dist\electron.exe" "%~dp0."
exit
:nonode
echo Could not install Node.js. Get the LTS version from nodejs.org, then run START.bat again.
pause
