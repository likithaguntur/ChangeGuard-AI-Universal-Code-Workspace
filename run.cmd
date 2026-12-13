@echo off
setlocal
cd /d "%~dp0"

set "URL=http://localhost:5173/"

if not exist "node_modules" (
  echo Installing dependencies...
  call npm install
  if errorlevel 1 exit /b 1
)

curl.exe -sf "%URL%" >nul 2>&1
if %errorlevel%==0 (
  echo Change Guard AI is already running at %URL%
  start "" "%URL%"
  exit /b 0
)

echo Starting Change Guard AI and opening %URL%...
start "" /b powershell -NoProfile -Command "for ($i=0; $i -lt 30; $i++) { try { $c = New-Object Net.Sockets.TcpClient('127.0.0.1', 5173); $c.Close(); Start-Process '%URL%'; break } catch { Start-Sleep -Milliseconds 500 } }"
call npm run dev
