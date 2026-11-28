@echo off
rem Keep the server running on Windows. Requires a prior `pnpm build`.
setlocal
cd /d "%~dp0"

where node >nul 2>nul
if errorlevel 1 (
  echo [Mystic Tarot] Node.js not found in PATH. Install Node.js 24 or newer first.
  exit /b 1
)

if not exist "dist\server\src\server.js" (
  echo [Mystic Tarot] Build output not found. Run: pnpm install ^&^& pnpm build
  exit /b 1
)

if not exist "logs" mkdir "logs"

:loop
echo [%date% %time%] starting server>> "logs\server.log"
node "dist\server\src\server.js" >> "logs\server.log" 2>&1
echo [%date% %time%] server exited, restarting in 5 seconds>> "logs\server.log"
timeout /t 5 /nobreak >nul
goto loop
