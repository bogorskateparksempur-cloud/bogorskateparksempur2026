@echo off
setlocal
if "%BCM_PRINTER_BRIDGE_TOKEN%"=="" (
  echo BCM_PRINTER_BRIDGE_TOKEN belum diatur.
  echo Jalankan: set BCM_PRINTER_BRIDGE_TOKEN=token-rahasia-anda
  pause
  exit /b 1
)
node server.mjs
pause
