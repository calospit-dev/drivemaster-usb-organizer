@echo off
title DriveMaster - USB Smart Organizer Universale
echo ========================================================
echo   ⚡ DriveMaster: USB Smart Organizer Universale
echo ========================================================
echo.
echo Controllo installazione Node.js...
where node >nul 2>&1
if %errorlevel% neq 0 (
    echo [ERRORE] Node.js non trovato! 
    echo Per usare DriveMaster, installa Node.js gratuito da https://nodejs.org
    echo.
    pause
    exit /b
)

echo Avvio del server su http://localhost:3855...
start http://localhost:3855
node server.js
pause
