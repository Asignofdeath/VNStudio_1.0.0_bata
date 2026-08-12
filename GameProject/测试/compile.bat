@echo off
chcp 65001 >nul
cd /d "%~dp0"
node "..\..\tools\compile.js" "%~dp0" %*
if errorlevel 1 (
  echo.
  echo 编译失败。
  pause
  exit /b 1
)
echo.
echo 编译完成。
pause
