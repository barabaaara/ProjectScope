@echo off
call "%~dp0lib\run.cmd" test "%~1"
exit /b %errorlevel%
