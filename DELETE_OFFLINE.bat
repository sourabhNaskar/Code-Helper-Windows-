@echo off
cd /d "%~dp0"
where ollama >nul 2>nul || (echo Ollama is not installed, so there is no offline model to delete. & goto clean)
echo This deletes the offline AI models downloaded for Code Helper.
choice /m "Delete them now"
if errorlevel 2 exit /b
start "" /b ollama list >nul 2>nul
timeout /t 5 >nul
ollama rm qwen2.5-coder:3b
ollama rm qwen2.5-coder:7b
echo.
echo Models still on this PC:
ollama list
echo "not found" above just means that model was never downloaded.
echo To remove Ollama too: Windows Settings, Apps, Installed apps, Ollama, Uninstall.
:clean
del SETUP_OFFLINE.bat 2>nul
pause
