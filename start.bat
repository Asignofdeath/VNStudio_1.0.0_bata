@echo off
chcp 65001 >nul 2>&1
cd /d "%~dp0"
echo Starting VN Studio...
rem 使用发行包内置 Node，不依赖用户系统是否已安装 Node.js
"%~dp0runtime\node\node.exe" tools\studio-server.js
