@echo off
call "%~dp0lib\run.cmd" build-and-test "%~1"
exit /b %errorlevel%
