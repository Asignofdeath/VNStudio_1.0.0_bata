@echo off
setlocal EnableExtensions EnableDelayedExpansion
cd /d "%~dp0"

echo ========================================
echo   VN Studio Start
echo ========================================
echo.

rem === 1. Resolve Node.js ===
set "NODE_EXE=%~dp0runtime\node\node.exe"
if exist "%NODE_EXE%" goto :node_ok

where node >nul 2>&1
if errorlevel 1 goto :node_download
for /f "delims=" %%i in ('where node') do (
  set "NODE_EXE=%%i"
  goto :node_ok
)

:node_download
echo [warn] Node.js not found. Downloading portable runtime...
call :download_node
if errorlevel 1 goto :fail_node
set "NODE_EXE=%~dp0runtime\node\node.exe"
if not exist "%NODE_EXE%" goto :fail_node

:node_ok
echo [ok] Node.js: !NODE_EXE!
echo.

rem === 2. Ensure npm dependencies ===
if exist "%~dp0node_modules" goto :deps_ok
echo [info] Missing node_modules. Running npm install...
call :install_deps
if errorlevel 1 goto :fail_deps
if not exist "%~dp0node_modules" goto :fail_deps

:deps_ok
echo [ok] Dependencies ready
echo.

rem === 3. Start Studio server ===
echo [info] Starting http://127.0.0.1:3456
echo [info] Keep this window open. Browser should open automatically.
echo.
"%NODE_EXE%" "tools\studio-server.js"
set "EXITCODE=!errorlevel!"
if not "!EXITCODE!"=="0" (
  echo.
  echo [error] studio-server exited with code !EXITCODE!
  pause
)
exit /b !EXITCODE!

:fail_node
echo.
echo ========================================
echo   [error] Node.js setup failed
echo ========================================
echo  Install Node.js LTS manually:
echo    https://nodejs.org/
echo  Then run start.bat again.
echo.
pause
exit /b 1

:fail_deps
echo.
echo ========================================
echo   [error] npm install failed
echo ========================================
echo  Check network, then run in project root:
echo    npm install
echo  Then run start.bat again.
echo.
pause
exit /b 1

rem ============================================================
:download_node
set "DN_VER=v20.18.0"
set "DN_ARCH=win-x64"
if /i "%PROCESSOR_ARCHITECTURE%"=="x86" set "DN_ARCH=win-x86"
if /i "%PROCESSOR_ARCHITECTURE%"=="ARM64" set "DN_ARCH=win-arm64"
set "DN_URL=https://nodejs.org/dist/%DN_VER%/node-%DN_VER%-%DN_ARCH%.zip"
set "DN_ZIP=%TEMP%\node-%DN_VER%-%DN_ARCH%.zip"
set "DN_TMP=%TEMP%\vn-node-extract"
echo [info] Downloading %DN_URL%
powershell -NoProfile -ExecutionPolicy Bypass -Command ^
  "[Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12; Invoke-WebRequest -Uri $env:DN_URL -OutFile $env:DN_ZIP -UseBasicParsing"
if errorlevel 1 exit /b 1
if not exist "%DN_ZIP%" exit /b 1
if exist "%DN_TMP%" rmdir /s /q "%DN_TMP%"
echo [info] Extracting...
powershell -NoProfile -ExecutionPolicy Bypass -Command ^
  "Expand-Archive -LiteralPath $env:DN_ZIP -DestinationPath $env:DN_TMP -Force"
if errorlevel 1 (
  del "%DN_ZIP%" 2>nul
  exit /b 1
)
if not exist "%~dp0runtime" mkdir "%~dp0runtime"
if exist "%~dp0runtime\node" rmdir /s /q "%~dp0runtime\node"
xcopy /e /y /i /q "%DN_TMP%\node-%DN_VER%-%DN_ARCH%\*" "%~dp0runtime\node\" >nul
if errorlevel 1 (
  rmdir /s /q "%DN_TMP%" 2>nul
  del "%DN_ZIP%" 2>nul
  exit /b 1
)
rmdir /s /q "%DN_TMP%" 2>nul
del "%DN_ZIP%" 2>nul
if not exist "%~dp0runtime\node\node.exe" exit /b 1
exit /b 0

rem ============================================================
:install_deps
set "ID_NPM=%~dp0runtime\node\node_modules\npm\bin\npm-cli.js"
if exist "%ID_NPM%" (
  "%NODE_EXE%" "%ID_NPM%" install
  exit /b !errorlevel!
)
where npm >nul 2>&1
if errorlevel 1 exit /b 1
call npm install
exit /b !errorlevel!