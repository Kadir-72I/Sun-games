@echo off
setlocal
title Sun Games - Baslatiliyor...
cd /d "%~dp0"

where bun >nul 2>nul
if %errorlevel%==0 (
    echo [Sun Games] Bun bulundu!
    if not exist "node_modules" (
        echo [Sun Games] Bagimliliklar kuruluyor...
        call bun install
        if errorlevel 1 goto :fail
    )
    echo [Sun Games] Sunucu aciliyor: http://localhost:5173
    call bun run dev
    if errorlevel 1 goto :fail
    goto :end
)

set "NODE_CMD="
set "NPM_CMD="

where node >nul 2>nul
if %errorlevel%==0 (
    set "NODE_CMD=node"
) else if exist "%ProgramFiles%\nodejs\node.exe" (
    set "PATH=%ProgramFiles%\nodejs;%PATH%"
    set "NODE_CMD=%ProgramFiles%\nodejs\node.exe"
) else if exist "%ProgramFiles(x86)%\nodejs\node.exe" (
    set "PATH=%ProgramFiles(x86)%\nodejs;%PATH%"
    set "NODE_CMD=%ProgramFiles(x86)%\nodejs\node.exe"
) else if exist "%LocalAppData%\Programs\nodejs\node.exe" (
    set "PATH=%LocalAppData%\Programs\nodejs;%PATH%"
    set "NODE_CMD=%LocalAppData%\Programs\nodejs\node.exe"
)

where npm >nul 2>nul
if %errorlevel%==0 (
    set "NPM_CMD=npm"
) else if exist "%ProgramFiles%\nodejs\npm.cmd" (
    set "NPM_CMD=%ProgramFiles%\nodejs\npm.cmd"
) else if exist "%ProgramFiles(x86)%\nodejs\npm.cmd" (
    set "NPM_CMD=%ProgramFiles(x86)%\nodejs\npm.cmd"
) else if exist "%LocalAppData%\Programs\nodejs\npm.cmd" (
    set "NPM_CMD=%LocalAppData%\Programs\nodejs\npm.cmd"
)

if defined NODE_CMD (
    echo [Sun Games] Node.js bulundu!
    if not exist "node_modules" (
        if not defined NPM_CMD goto :missing
        echo [Sun Games] Bagimliliklar kuruluyor...
        call "%NPM_CMD%" install
        if errorlevel 1 goto :fail
    )
    echo [Sun Games] Sunucu aciliyor: http://localhost:5173
    if exist "node_modules\vite\bin\vite.js" (
        "%NODE_CMD%" "node_modules\vite\bin\vite.js"
    ) else (
        if not defined NPM_CMD goto :missing
        call "%NPM_CMD%" run dev
    )
    if errorlevel 1 goto :fail
    goto :end
)

:missing
echo [HATA] Bilgisayarda Node.js veya Bun kurulu degil!
echo Lutfen https://nodejs.org adresinden Node.js LTS kurup tekrar calistirin.
pause
goto :end

:fail
echo.
echo [HATA] Sunucu baslatilirken bir sorun olustu.
pause

:end
endlocal
