@echo off
call "%~dp0lib\run.cmd" build "%~1"
exit /b %errorlevel%
