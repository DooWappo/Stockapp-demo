@echo off
title StockFacil Demo - Servidor Local
echo Iniciando StockFacil Demo en http://localhost:8080 ...
start "" "http://localhost:8080"
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0iniciar-demo.ps1" -Port 8080
pause
