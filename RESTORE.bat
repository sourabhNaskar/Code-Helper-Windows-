@echo off
cd /d "%~dp0"
if not exist app_backup (echo No backup found. & pause & exit /b)
copy /y app_backup\* . >nul
del .updated .starting 2>nul
echo Previous version restored.
pause
