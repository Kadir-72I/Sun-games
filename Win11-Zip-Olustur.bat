@echo off
chcp 65001 >nul
title Sun Games — Windows 11 Tasinabilir ZIP Olusturucu
cd /d "%~dp0"

echo.
echo  Sun Games Windows 11 Tasinabilir ZIP paketi hazirlaniyor...
echo.

powershell.exe -NoProfile -ExecutionPolicy Bypass -File "%~dp0scripts\build-win11-zip.ps1"

if errorlevel 1 (
    echo.
    echo  [HATA] Paketleme sirasinda bir sorun olustu. Yukaridaki ciktiyi kontrol edin.
    pause
    exit /b 1
)

echo.
echo  Islem tamamlandi! Pencereyi kapatmak icin bir tusa basin...
pause >nul
