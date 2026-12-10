@echo off
cd /d "%~dp0"
node flight.mjs send 127.0.0.1 6060 keys 8081
pause
