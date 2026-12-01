@echo off
setlocal
set "SOURCE_DIR=%~dp0"
set "CMAKE=D:/VS2022BT/BuildTools/Common7/IDE/CommonExtensions/Microsoft/CMake/CMake/bin/cmake.exe"
set "NINJA=D:/VS2022BT/BuildTools/Common7/IDE/CommonExtensions/Microsoft/CMake/Ninja/ninja.exe"
set "SDK_VERSION=10.0.26100.0"
set "SDK_ROOT=C:/Program Files (x86)/Windows Kits/10"
set "SDK_BIN=%SDK_ROOT%/bin/%SDK_VERSION%/x64"

call D:/VS2022BT/BuildTools/VC/Auxiliary/Build/vcvars64.bat
if errorlevel 1 exit /b %errorlevel%
set "PATH=%SDK_BIN%;%PATH%"
set "INCLUDE=%SDK_ROOT%/Include/%SDK_VERSION%/ucrt;%SDK_ROOT%/Include/%SDK_VERSION%/um;%SDK_ROOT%/Include/%SDK_VERSION%/shared;%SDK_ROOT%/Include/%SDK_VERSION%/winrt;%INCLUDE%"
set "LIB=%SDK_ROOT%/Lib/%SDK_VERSION%/ucrt/x64;%SDK_ROOT%/Lib/%SDK_VERSION%/um/x64;%LIB%"

"%CMAKE%" -S "%SOURCE_DIR%." -B "%SOURCE_DIR%build-ninja" -G Ninja -DCMAKE_MAKE_PROGRAM="%NINJA%" -DCMAKE_CXX_COMPILER=cl.exe -DCMAKE_RC_COMPILER:FILEPATH="%SDK_BIN%/rc.exe" -DCMAKE_MT:FILEPATH="%SDK_BIN%/mt.exe" -DCMAKE_BUILD_TYPE=Debug -DCTP_ROOT=D:/prj/item/ctp
if errorlevel 1 exit /b %errorlevel%

"%CMAKE%" --build "%SOURCE_DIR%build-ninja" --verbose
if errorlevel 1 exit /b %errorlevel%

"%SOURCE_DIR%build-ninja/g05b_input.exe"
exit /b %errorlevel%
