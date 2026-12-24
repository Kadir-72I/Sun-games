@echo off
title SUN GAMES - https://ev.sunstudio.com.tr DIREKT HTTPS SUNUCU
cd /d "%~dp0"

echo.
echo ==============================================================
echo   SUN GAMES - https://ev.sunstudio.com.tr DIREKT HTTPS SUNUCU
echo ==============================================================
echo.

set "CADDY_BIN=caddy"
where caddy >nul 2>&1
if errorlevel 1 (
  for /d %%D in ("%LOCALAPPDATA%\Microsoft\WinGet\Packages\CaddyServer.Caddy_*") do (
    if exist "%%D\caddy.exe" set "CADDY_BIN=%%D\caddy.exe"
  )
)

echo [1/2] Caddy HTTPS ters vekili ^(Let's Encrypt SSL^) baslatiliyor...
start "Caddy HTTPS (ev.sunstudio.com.tr)" /min "%CADDY_BIN%" run --config Caddyfile

echo [2/2] Sun Games canli sunucu monitoru baslatiliyor...
echo.
echo   ARKADASLARIN ICIN :  https://ev.sunstudio.com.tr
echo   SENIN KENDI PC'N  :  http://localhost:5173  ^(1 ms!^)
echo.
echo   NOT: Bu pencere acik kaldigi surece siten calisir. Ctrl+C kapatir.
echo ==============================================================
echo.

set PORT=5173
set UV_THREADPOOL_SIZE=8
node dist-server\server.cjs

echo.
echo Sunucu durdu.
pause
