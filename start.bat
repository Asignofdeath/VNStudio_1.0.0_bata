@echo off
chcp 65001 >nul 2>&1
setlocal enabledelayedexpansion
cd /d "%~dp0"

echo ========================================
echo   VN Studio 启动
echo ========================================
echo.

rem === 1. 确定 Node.js 运行时 ===
set "NODE_EXE=%~dp0runtime\node\node.exe"
if exist "%NODE_EXE%" (
    echo [ok] Node.js: 内置 runtime\node\node.exe
) else (
    where node >nul 2>&1
    if !errorlevel! equ 0 (
        for /f "delims=" %%i in ('where node') do set "NODE_EXE=%%i"
        echo [ok] Node.js: 系统 !NODE_EXE!
    ) else (
        echo [warn] 未检测到 Node.js，尝试自动下载便携版...
        call :download_node
        if !errorlevel! neq 0 goto :fail_node
        set "NODE_EXE=%~dp0runtime\node\node.exe"
        echo [ok] Node.js: 已下载到 runtime\node\
    )
)
echo.

rem === 2. 检测 npm 依赖 ===
if exist "%~dp0node_modules" (
    echo [ok] 依赖已就绪
) else (
    echo [info] 缺少依赖，执行 npm install...
    call :install_deps
    if !errorlevel! neq 0 goto :fail_deps
    echo [ok] 依赖安装完成
)
echo.

rem === 3. 启动 Studio 服务 ===
echo [info] 启动本地服务 http://127.0.0.1:3456
echo [info] 浏览器将自动打开，请勿关闭此窗口
echo.
"%NODE_EXE%" tools\studio-server.js
goto :eof

:fail_node
echo.
echo ========================================
echo   [错误] Node.js 自动下载失败
echo ========================================
echo  请手动安装 Node.js LTS:
echo    https://nodejs.org/
echo  安装完成后重新运行 start.bat
echo.
pause
exit /b 1

:fail_deps
echo.
echo ========================================
echo   [错误] 依赖安装失败
echo ========================================
echo  请检查网络连接，然后在项目根目录手动运行:
echo    npm install
echo  完成后重新运行 start.bat
echo.
pause
exit /b 1

rem ============================================================
rem 子过程：下载并解压 Node.js 便携版到 runtime\node\
rem 如需更换版本，修改下方 DN_VER 即可
rem ============================================================
:download_node
set "DN_VER=v20.18.0"
set "DN_ARCH=win-x64"
if "%PROCESSOR_ARCHITECTURE%"=="x86" set "DN_ARCH=win-x86"
set "DN_URL=https://nodejs.org/dist/!DN_VER!/node-!DN_VER!-!DN_ARCH!.zip"
set "DN_ZIP=%TEMP%\node-!DN_VER!-!DN_ARCH!.zip"
set "DN_TMP=%TEMP%\vn-node-extract"
echo [info] 下载 !DN_URL!
powershell -NoProfile -Command "[Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12; try { Invoke-WebRequest -Uri '!DN_URL!' -OutFile '!DN_ZIP!' -UseBasicParsing } catch { exit 1 }"
if !errorlevel! neq 0 exit /b 1
if not exist "!DN_ZIP!" exit /b 1
if exist "!DN_TMP!" rmdir /s /q "!DN_TMP!"
echo [info] 解压中...
powershell -NoProfile -Command "try { Expand-Archive -Path '!DN_ZIP!' -DestinationPath '!DN_TMP!' -Force } catch { exit 1 }"
if !errorlevel! neq 0 (
    del "!DN_ZIP!" 2>nul
    exit /b 1
)
if not exist "%~dp0runtime" mkdir "%~dp0runtime"
xcopy /e /y /i /q "!DN_TMP!\node-!DN_VER!-!DN_ARCH!\*" "%~dp0runtime\node\" >nul
if !errorlevel! neq 0 (
    rmdir /s /q "!DN_TMP!" 2>nul
    del "!DN_ZIP!" 2>nul
    exit /b 1
)
rmdir /s /q "!DN_TMP!" 2>nul
del "!DN_ZIP!" 2>nul
if not exist "%~dp0runtime\node\node.exe" exit /b 1
exit /b 0

rem ============================================================
rem 子过程：安装 npm 依赖（优先用内置 npm，回退系统 npm）
rem ============================================================
:install_deps
set "ID_NPM=%~dp0runtime\node\node_modules\npm\bin\npm-cli.js"
if exist "%ID_NPM%" (
    "%NODE_EXE%" "%ID_NPM%" install
    exit /b !errorlevel!
)
where npm >nul 2>&1
if !errorlevel! equ 0 (
    call npm install
    exit /b !errorlevel!
)
exit /b 1
