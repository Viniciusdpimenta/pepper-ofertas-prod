@echo off
chcp 65001 >nul
title Pepper Ofertas (Localhost)
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0iniciar-pepper.ps1"
echo.
pause
