@echo off
title SUN GAMES - sunstudio.com.tr Canli Sunucu (Dusuk Ping Modu)
cd /d "%~dp0"

echo.
echo ==============================================================
echo   SUN GAMES - sunstudio.com.tr Canli Sunucu (Dusuk Ping Modu)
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
    echo [HATA] cloudflared bulunamadi!
    pause
    exit /b 1
  )
)

echo [1/2] Sun Games sunucusu port 5173 uzerinde baslatiliyor...
set PORT=5173
set UV_THREADPOOL_SIZE=8
start "Sun Games Server (Port 5173)" /min cmd /c "set PORT=5173 && set UV_THREADPOOL_SIZE=8 && node dist-server\server.cjs"
timeout /t 2 /nobreak >nul

if exist "%USERPROFILE%\.cloudflared\config.yml" (
  echo [2/2] Kalici Cloudflare Tuneli ^(sunstudio - IPv4 QUIC^) baslatiliyor...
  echo.
  echo  ==============================================================
  echo   ARKADASLARIN ICIN :  https://sunstudio.com.tr
  echo   SENIN KENDI PC'N  :  http://localhost:5173  ^(1 ms!^)
  echo.
  echo   NOT: Bu pencere acik kaldigi surece siten ve oyun sunucun
  echo        7/24 calisir. Kapatmak icin: Ctrl+C
  echo  ==============================================================
  echo.
  "%CF_BIN%" tunnel --edge-ip-version 4 --protocol quic run sunstudio
) else (
  echo [2/2] Gecici Cloudflare HTTPS tuneli aciliyor...
  "%CF_BIN%" tunnel --edge-ip-version 4 --protocol quic --url http://127.0.0.1:5173
)

echo.
echo Tunel kapandi.
pause
