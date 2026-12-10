@echo off
cd /d "%~dp0"
set /p IP=Receiver Wi-Fi IPv4 [172.16.225.221]: 
if "%IP%"=="" set IP=172.16.225.221
node live-security.mjs "%IP%"
pause
