@echo off
setlocal

set "ROOT_DIR=%~dp0"
set "RUST_DIR=%ROOT_DIR%rekordbox_stream"
set "UI_DIR=%ROOT_DIR%showcontrol"

if not exist "%RUST_DIR%" (
  echo [lightlink] Missing folder: %RUST_DIR%
  exit /b 1
)

if not exist "%UI_DIR%" (
  echo [lightlink] Missing folder: %UI_DIR%
  exit /b 1
)

echo [lightlink] Rebuilding Rust backend (rekordbox_stream)...
pushd "%RUST_DIR%"
if errorlevel 1 exit /b 1

cargo build --release
if errorlevel 1 (
  popd
  exit /b 1
)

popd

pushd "%UI_DIR%"
if errorlevel 1 exit /b 1

set "ELECTRON_RUN_AS_NODE="
call npm run dev
set "EXIT_CODE=%ERRORLEVEL%"

popd
exit /b %EXIT_CODE%
