@echo off
chcp 65001 >nul
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0scripts\install-agent-purge.ps1" %*
set "EC=%ERRORLEVEL%"
echo.
if not "%EC%"=="0" (
    echo [ERROR] 导入失败，退出码：%EC%
) else (
    echo [OK] 导入成功。
)
pause
exit /b %EC%
