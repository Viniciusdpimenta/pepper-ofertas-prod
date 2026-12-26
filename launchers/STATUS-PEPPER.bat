@echo off
chcp 65001 >nul
title Status Pepper Ofertas
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0status-pepper.ps1"
echo.
pause
