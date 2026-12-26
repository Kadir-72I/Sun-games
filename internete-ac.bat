@echo off
title SUN GAMES - play.sunstudio.com.tr CANLI SUNUCU MONITORU
cd /d "%~dp0"

echo.
echo ==============================================================
echo   SUN GAMES - play.sunstudio.com.tr CANLI SUNUCU MONITORU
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

if exist "%USERPROFILE%\.cloudflared\config.yml" (
  echo [1/2] Kalici Cloudflare Tuneli ^(sunstudio - IPv4 QUIC^) arka planda baslatiliyor...
  start "Cloudflare Tunnel (play.sunstudio.com.tr)" /min "%CF_BIN%" tunnel --edge-ip-version 4 --protocol quic run sunstudio
  echo.
  echo  ==============================================================
  echo   ARKADASLARIN ICIN :  https://play.sunstudio.com.tr
  echo   EV SUNUCUSU       :  https://ev.sunstudio.com.tr
  echo   SENIN KENDI PC'N  :  http://localhost:5173  ^(1 ms!^)
  echo.
  echo   ASAGIDA TUM BAGLANAN PC'LER, IP'LER, OYUNLAR VE ODALAR
  echo   CANLI OLARAK GORUNECEK! ^(Kapatmak icin: Ctrl+C^)
  echo  ==============================================================
  echo.
) else (
  echo [1/2] Gecici Cloudflare tuneli baslatiliyor...
  start "Cloudflare Tunnel" /min "%CF_BIN%" tunnel --edge-ip-version 4 --protocol quic --url http://127.0.0.1:5173
)

echo [2/2] Sun Games canli sunucu monitoru baslatiliyor...
set PORT=5173
set UV_THREADPOOL_SIZE=8
node dist-server\server.cjs

echo.
echo Sunucu durdu.
pause
