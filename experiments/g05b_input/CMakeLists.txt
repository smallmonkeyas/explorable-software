cmake_minimum_required(VERSION 3.20)
project(g05b_input LANGUAGES CXX)

set(CTP_ROOT "D:/prj/item/ctp" CACHE PATH "Read-only CTP source root")
set(SDK_ROOT "${CTP_ROOT}/ctp_client/ctp_sdk_core")
set(COMMON_ROOT "${CTP_ROOT}/ctp_common")

add_executable(g05b_input
    main.cpp
    log_stub.cpp
    "${SDK_ROOT}/src/framework/CCtpMsgOutBuffer.cpp"
)

target_include_directories(g05b_input PRIVATE
    "${SDK_ROOT}/src/framework"
    "${COMMON_ROOT}/protocol"
    "${COMMON_ROOT}/utils"
)

target_compile_features(g05b_input PRIVATE cxx_std_17)
# Export only the two local logging stubs instead of importing logutils.
# Do not link the real logging library into this experiment target.
target_compile_definitions(g05b_input PRIVATE LOGUTILS_EXPORT)

if(MSVC)
    target_compile_options(g05b_input PRIVATE /W4 /permissive- /EHsc /utf-8)
endif()
