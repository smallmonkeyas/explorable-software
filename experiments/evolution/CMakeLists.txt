cmake_minimum_required(VERSION 3.20)
project(GenesisIsolatedEvolution LANGUAGES CXX)

set(CTP_ROOT "D:/prj/item/ctp" CACHE PATH "Read-only CTP source root")
set(VARIANT_SOURCE "" CACHE FILEPATH "Isolated CCtpMsgOutBuffer.cpp variant")
if(NOT EXISTS "${VARIANT_SOURCE}")
    message(FATAL_ERROR "VARIANT_SOURCE must name an isolated source copy")
endif()

set(CTP_COMMON "${CTP_ROOT}/ctp_common")
set(CTP_AGENT "${CTP_ROOT}/ctp_server/ctp_agent")
add_executable(evolution_fragmentation_harness
    evolution_fragmentation_harness.cpp
    "${CMAKE_CURRENT_SOURCE_DIR}/../protocol/logging_stub.cpp"
    "${VARIANT_SOURCE}")
target_compile_features(evolution_fragmentation_harness PRIVATE cxx_std_17)
target_compile_definitions(evolution_fragmentation_harness PRIVATE LOGUTILS_EXPORT)
target_include_directories(evolution_fragmentation_harness BEFORE PRIVATE
    "${CMAKE_CURRENT_SOURCE_DIR}/../protocol/stubs"
    "${CMAKE_CURRENT_SOURCE_DIR}/../protocol"
    "${CTP_AGENT}/src/services/main_service/framework"
    "${CTP_COMMON}/utils"
    "${CTP_COMMON}/protocol")
if(MSVC)
    target_compile_options(evolution_fragmentation_harness PRIVATE /W4 /EHsc /utf-8)
endif()
