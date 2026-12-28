@echo off
title StockApp - Servidor Local
echo Iniciando StockApp en http://localhost:8080 ...
start "" "http://localhost:8080"
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0iniciar-demo.ps1" -Port 8080
pause
