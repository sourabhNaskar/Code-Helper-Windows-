@echo off
cd /d "%~dp0"
if not exist boot.js (echo First right-click the zip, choose Extract All, then run START.bat from the new folder. & pause & exit /b)
set "PATH=%PATH%;%ProgramFiles%\nodejs"
rem Dependency fingerprint: reinstall when package.json / package-lock.json
rem changed (for example after an update) or node_modules is broken, instead
rem of trusting that electron.exe merely exists.
set "DEPS_OK="
if exist node_modules\electron\dist\electron.exe if exist node_modules\.bin\electron.cmd set "DEPS_OK=1"
set "FINGERPRINT="
for /f "usebackq delims=" %%H in (`powershell -NoProfile -Command "$h=''; foreach($f in @('package.json','package-lock.json')){ if(Test-Path $f){ $h += (Get-FileHash $f -Algorithm SHA256).Hash } }; $h"`) do set "FINGERPRINT=%%H"
set "SAVED_FINGERPRINT="
if exist node_modules\.codehelper-deps.txt set /p SAVED_FINGERPRINT=<node_modules\.codehelper-deps.txt
if defined DEPS_OK if defined FINGERPRINT if "%FINGERPRINT%"=="%SAVED_FINGERPRINT%" goto open
echo Installing or repairing app dependencies. This can take a few minutes...
where npm >nul 2>nul && goto havenode
where winget >nul 2>nul || goto nonode
echo Node.js is missing. Installing it now. Say Yes if Windows asks.
winget install -e --id OpenJS.NodeJS.LTS
where npm >nul 2>nul || goto nonode
:havenode
if exist package-lock.json (call npm ci --no-audit --no-fund) else (call npm install --no-audit --no-fund)
if errorlevel 1 (echo Dependency install failed. Check internet and try again. & pause & exit /b)
rem first time only: downloads the app engine
call npx electron --version
if not exist node_modules\electron\dist\electron.exe (echo Setup failed. Check internet and try again. & pause & exit /b)
if defined FINGERPRINT >node_modules\.codehelper-deps.txt echo %FINGERPRINT%
:open
rem adb (to connect TV and phone): pinned version, SHA256 checked, from Google.
rem If Google removes this exact file, update both the version and the hash.
if exist platform-tools\adb.exe goto adbok
echo Getting ADB from Google (Android SDK terms apply)...
powershell -NoProfile -Command "$ErrorActionPreference='Stop'; $ProgressPreference='SilentlyContinue'; $url='https://dl.google.com/android/repository/platform-tools_r35.0.2-win.zip'; $sha='2975a3eac0b19182748d64195375ad056986561d994fffbdc64332a516300bb9'; Invoke-WebRequest -UseBasicParsing -Uri $url -OutFile 'platform-tools.zip'; if((Get-FileHash 'platform-tools.zip' -Algorithm SHA256).Hash -ne $sha){ Remove-Item 'platform-tools.zip'; throw 'ADB download hash did not match, so it was not installed.' }; Expand-Archive -LiteralPath 'platform-tools.zip' -DestinationPath '.' -Force; Remove-Item 'platform-tools.zip'"
if not exist platform-tools\adb.exe (echo Could not get ADB. The app still works. Run START.bat again later. & timeout /t 6 >nul)
:adbok
rem puts a Code Helper icon on the Desktop and in the Start menu
call MAKE_SHORTCUT.bat quiet
start "" "%~dp0node_modules\electron\dist\electron.exe" "%~dp0."
exit
:nonode
echo Could not install Node.js. Get the LTS version from nodejs.org, then run START.bat again.
pause
