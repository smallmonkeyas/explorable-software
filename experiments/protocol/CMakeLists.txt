cmake_minimum_required(VERSION 3.20)
project(GenesisProtocolExperiments LANGUAGES CXX)

set(CTP_ROOT "D:/prj/item/ctp" CACHE PATH "Read-only CTP source root")
set(CTP_COMMON "${CTP_ROOT}/ctp_common")
set(CTP_CLIENT "${CTP_ROOT}/ctp_client/ctp_sdk_core")
set(CTP_AGENT "${CTP_ROOT}/ctp_server/ctp_agent")

foreach(required
    "${CTP_COMMON}/protocol/ctp/protocol.h"
    "${CTP_CLIENT}/src/framework/CCtpMsgOutBuffer.cpp"
    "${CTP_CLIENT}/src/framework/CCtpMsgInBuffer.cpp"
    "${CTP_CLIENT}/src/framework/os_depends/win/TCPSocket.cpp"
    "${CTP_AGENT}/src/services/main_service/framework/CCtpMsgOutBuffer.cpp")
    if(NOT EXISTS "${required}")
        message(FATAL_ERROR "Required read-only source is missing: ${required}")
    endif()
endforeach()

set(COMMON_INCLUDES
    "${CTP_COMMON}/utils"
    "${CTP_COMMON}/protocol")

add_executable(client_protocol_harness
    client_protocol_harness.cpp
    logging_stub.cpp
    "${CTP_CLIENT}/src/framework/CCtpMsgOutBuffer.cpp"
    "${CTP_CLIENT}/src/framework/CCtpMsgInBuffer.cpp"
    "${CTP_CLIENT}/src/framework/os_depends/win/TCPSocket.cpp")
target_compile_features(client_protocol_harness PRIVATE cxx_std_17)
target_compile_definitions(client_protocol_harness PRIVATE LOGUTILS_EXPORT)
target_include_directories(client_protocol_harness PRIVATE
    "${CTP_CLIENT}/src/framework"
    "${CTP_CLIENT}/src/includes"
    ${COMMON_INCLUDES})
target_link_libraries(client_protocol_harness PRIVATE ws2_32)

add_executable(server_fragmentation_harness
    server_fragmentation_harness.cpp
    logging_stub.cpp
    "${CTP_AGENT}/src/services/main_service/framework/CCtpMsgOutBuffer.cpp")
target_compile_features(server_fragmentation_harness PRIVATE cxx_std_17)
target_compile_definitions(server_fragmentation_harness PRIVATE LOGUTILS_EXPORT)
target_include_directories(server_fragmentation_harness BEFORE PRIVATE
    "${CMAKE_CURRENT_SOURCE_DIR}/stubs"
    "${CTP_AGENT}/src/services/main_service/framework"
    ${COMMON_INCLUDES})

add_executable(ctp_protocol_bridge_current
    protocol_bridge.cpp
    logging_stub.cpp
    "${CTP_AGENT}/src/services/main_service/framework/CCtpMsgOutBuffer.cpp")
target_compile_features(ctp_protocol_bridge_current PRIVATE cxx_std_17)
target_compile_definitions(ctp_protocol_bridge_current PRIVATE LOGUTILS_EXPORT)
target_include_directories(ctp_protocol_bridge_current BEFORE PRIVATE
    "${CMAKE_CURRENT_SOURCE_DIR}/stubs"
    "${CTP_AGENT}/src/services/main_service/framework"
    ${COMMON_INCLUDES})

set(ISOLATED_65534_SOURCE "${CMAKE_CURRENT_SOURCE_DIR}/../evolution/isolated/v2/CCtpMsgOutBuffer.cpp")
if(EXISTS "${ISOLATED_65534_SOURCE}")
    add_executable(ctp_protocol_bridge_isolated_65534
        protocol_bridge.cpp
        logging_stub.cpp
        "${ISOLATED_65534_SOURCE}")
    target_compile_features(ctp_protocol_bridge_isolated_65534 PRIVATE cxx_std_17)
    target_compile_definitions(ctp_protocol_bridge_isolated_65534 PRIVATE
        LOGUTILS_EXPORT
        CTP_BRIDGE_SOURCE_IMPLEMENTATION="isolated_65534_not_current_ctp")
    target_include_directories(ctp_protocol_bridge_isolated_65534 BEFORE PRIVATE
        "${CMAKE_CURRENT_SOURCE_DIR}/stubs"
        "${CTP_AGENT}/src/services/main_service/framework"
        ${COMMON_INCLUDES})
endif()

if(MSVC)
    target_compile_options(client_protocol_harness PRIVATE /W4 /EHsc /utf-8)
    target_compile_options(server_fragmentation_harness PRIVATE /W4 /EHsc /utf-8)
    target_compile_options(ctp_protocol_bridge_current PRIVATE /W4 /EHsc /utf-8)
    if(TARGET ctp_protocol_bridge_isolated_65534)
        target_compile_options(ctp_protocol_bridge_isolated_65534 PRIVATE /W4 /EHsc /utf-8)
    endif()
endif()
