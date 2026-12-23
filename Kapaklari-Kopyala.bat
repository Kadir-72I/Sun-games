@echo off
chcp 65001 >nul
cd /d "%~dp0"
if not exist "public\covers" mkdir "public\covers"

set "SRC=C:\Users\abdul\.gemini\antigravity\brain\5921c7ae-4a93-4e9e-903d-ddbae4c4e11a"
copy /Y "%SRC%\cover_sun_monopoly_1797972801897.jpg" "public\covers\sun-monopoly.jpg"
copy /Y "%SRC%\cover_among_sun_1797972803434.jpg" "public\covers\among-sun.jpg"
copy /Y "%SRC%\cover_buckshot_1797972802573.jpg" "public\covers\buckshot-roulette.jpg"
copy /Y "%SRC%\cover_sun_brawl_1797972805396.jpg" "public\covers\sun-brawl.jpg"
copy /Y "%SRC%\cover_imperium_1797972796295.jpg" "public\covers\imperium-ages.jpg"
copy /Y "%SRC%\cover_solaris_1797972794799.jpg" "public\covers\solaris-eclipse.jpg"

echo.
echo  Tum 6 yeni oyun kapagi public\covers\ klasorune kopyalandi!
start "" explorer.exe "%~dp0public\covers"
pause
