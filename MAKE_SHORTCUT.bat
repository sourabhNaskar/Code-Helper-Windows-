@echo off
cd /d "%~dp0"
if not exist node_modules\electron\dist\electron.exe (echo Run START.bat first. & pause & exit /b)
set "APPDIR=%~dp0"
powershell -NoProfile -Command "$d=$env:APPDIR.TrimEnd('\'); $w=New-Object -ComObject WScript.Shell; foreach($f in 'Desktop','Programs'){$s=$w.CreateShortcut([Environment]::GetFolderPath($f)+'\Code Helper.lnk'); $s.TargetPath=$d+'\node_modules\electron\dist\electron.exe'; $s.Arguments=[char]34+$d+[char]34; $s.WorkingDirectory=$d; $s.IconLocation=$d+'\icon.ico'; $s.Save()}"
if "%~1"=="quiet" exit /b
if errorlevel 1 (echo Could not create the shortcut.) else (echo Shortcut "Code Helper" is on your desktop.)
pause
