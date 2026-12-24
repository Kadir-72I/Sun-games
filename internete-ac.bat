@echo off
chcp 65001 >nul
title SUN GAMES - Canli Internet Sunucusu (Cloudflare Tunnel)
cd /d "%~dp0"

echo.
echo ==============================================================
echo   SUN GAMES — Kendi PC'nden Canli Internet Sunucusu Basliyor
echo ==============================================================
echo.

if not exist "dist-server\server.cjs" (
  echo [1/3] Uretim derlemesi bulunamadi, derleniyor...
  call npm run build:prod
  if errorlevel 1 (
    echo [HATA] Derleme basarisiz oldu!
    pause
    exit /b 1
  )
)

set "CF_BIN=cloudflared"
where cloudflared >nul 2>&1
if errorlevel 1 (
  if exist "C:\Program Files (x86)\cloudflared\cloudflared.exe" (
    set "CF_BIN=C:\Program Files (x86)\cloudflared\cloudflared.exe"
  ) else if exist "C:\Program Files\cloudflared\cloudflared.exe" (
    set "CF_BIN=C:\Program Files\cloudflared\cloudflared.exe"
  ) else (
    echo [HATA] cloudflared bulunamadi! Kurmak icin PowerShell'de:
    echo        winget install Cloudflare.cloudflared
    pause
    exit /b 1
  )
)

echo [1/2] Sun Games sunucusu port 5173 uzerinde baslatiliyor...
set PORT=5173
start "Sun Games Server (Port 5173)" /min cmd /c "set PORT=5173 && node dist-server\server.cjs"
timeout /t 2 /nobreak >nul

echo [2/2] Cloudflare HTTPS tuneli aciliyor...
echo.
echo  ==============================================================
echo   Asagida cikacak  https://....trycloudflare.com  linkini
echo   kopyalayip arkadaslarina atabilirsin! (TR ici ~15-35 ms!)
echo.
echo   NOT: Bu pencere acik kaldigi surece sunucun calisir.
echo        Kapatmak icin Ctrl+C yapabilirsin.
echo  ==============================================================
echo.

"%CF_BIN%" tunnel --url http://127.0.0.1:5173

echo.
echo Tunel kapandi.
pause
