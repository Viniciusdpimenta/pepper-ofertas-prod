@echo off
chcp 65001 >nul
title Parar Pepper Ofertas
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0parar-pepper.ps1"
echo.
pause
