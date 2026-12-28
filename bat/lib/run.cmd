@echo off
setlocal EnableExtensions DisableDelayedExpansion
echo [ProjectScope] %~1
pushd "%~dp0..\..\src" || goto failed
call :run "%~1"
set "result=%errorlevel%"
popd
if not "%result%"=="0" goto failed
echo [OK] %~1
goto finish

:failed
set "result=1"
echo [ERROR] %~1 failed. See the message above. 1>&2

:finish
if /i not "%~2"=="--no-pause" if not defined CI pause
exit /b %result%

:run
node -e "const [major,minor]=process.versions.node.split('.').map(Number); if(major<22 || (major===22 && minor<19)) process.exit(1)" || (
    echo Node.js 22.19 or later is required. 1>&2
    exit /b 1
)
where.exe npm.cmd >nul || (
    echo npm.cmd is required. 1>&2
    exit /b 1
)

rem Reuse dependencies only if the last successful install used this lockfile.
if exist "node_modules\.bin\tsc.cmd" if exist "node_modules\.projectscope-lock.json" (
    fc.exe /b package-lock.json node_modules\.projectscope-lock.json >nul && goto ready
)
echo [npm] Installing dependencies...
call npm.cmd ci --include=dev --prefer-offline --no-audit --no-fund || exit /b 1
copy /y package-lock.json node_modules\.projectscope-lock.json >nul || exit /b 1

:ready
if /i "%~1"=="build" goto build
call npm.cmd run check || exit /b 1
call npm.cmd test || exit /b 1
if /i "%~1"=="test" exit /b 0

:build
call npm.cmd run build || exit /b 1
echo [Output] "%CD%\..\dist\ProjectScope.html"
if /i not "%~1"=="test-all" exit /b 0

set "PLAYWRIGHT_BROWSERS_PATH=%CD%\artifacts\browsers"
node node_modules\playwright\cli.js install chromium --no-shell || exit /b 1
for %%T in (browser projects-test layout-test api-test bench print-test) do (
    call npm.cmd run %%T || exit /b 1
)
exit /b 0
