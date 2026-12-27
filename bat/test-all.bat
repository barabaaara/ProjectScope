@echo off
call "%~dp0lib\run.cmd" test-all "%~1"
exit /b %errorlevel%
