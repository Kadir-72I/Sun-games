@echo off
chcp 65001 >nul
title SUN GAMES - sunstudio.com.tr Canli Sunucu
cd /d "%~dp0"

echo.
echo ==============================================================
echo   SUN GAMES — sunstudio.com.tr Canli Sunucu Baslatiliyor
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

if exist "%USERPROFILE%\.cloudflared\config.yml" (
  echo [2/2] Kalici Cloudflare Tuneli ^(sunstudio^) baslatiliyor...
  echo.
  echo  ==============================================================
  echo   CANLI SITEN HAZIR:  https://sunstudio.com.tr
  echo   Yedek Adres      :  https://www.sunstudio.com.tr
  echo.
  echo   NOT: Bu pencere acik kaldigi surece siten ve oyun sunucun
  echo        7/24 calisir ^(TR ici ~15-35 ms^). Kapatmak: Ctrl+C
  echo  ==============================================================
  echo.
  "%CF_BIN%" tunnel run sunstudio
) else (
  echo [2/2] Gecici Cloudflare HTTPS tuneli aciliyor...
  "%CF_BIN%" tunnel --url http://127.0.0.1:5173
)

echo.
echo Tunel kapandi.
pause
