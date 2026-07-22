@echo off
chcp 65001 >nul
cd /d "%~dp0"
node tools\compile.js GameProject\代号A %*
if errorlevel 1 (
  echo.
  echo 编译失败。
  pause
  exit /b 1
)
echo.
echo 编译完成。输出在 GameProject\代号A\data 和 GameProject\代号A\js
pause
