#include "CCtpMsgOutBuffer.h"
#include "ctp/message.h"

#include <cstddef>
#include <cstdint>
#include <cstring>
#include <iomanip>
#include <iostream>
#include <memory>
#include <sstream>
#include <string>
#include <vector>

namespace
{
// These values are static expectations from InputModule.h/.cpp, not an
// executed InputModule mapping. The executed boundary starts at the real
// public key payloads and CCtpMsgOutBuffer.
constexpr uint32_t kWMakeCode = 0x11;
constexpr uint32_t kWBreakCode = 0x91;
constexpr uint8_t kProxyLinkId = 7;

int failures = 0;

void expect(bool condition, const std::string &label)
{
    std::cout << "CHECK " << label << "=" << (condition ? "PASS" : "FAIL") << '\n';
    if (!condition)
    {
        ++failures;
    }
}

std::string hex(const uint8_t *data, size_t size)
{
    std::ostringstream out;
    out << std::hex << std::setfill('0');
    for (size_t i = 0; i < size; ++i)
    {
        if (i != 0)
        {
            out << ' ';
        }
        out << std::setw(2) << static_cast<unsigned int>(data[i]);
    }
    return out.str();
}

void print_layouts()
{
    std::cout << "LAYOUT CtpMsgcKeyDown sizeof=" << sizeof(CtpMsgcKeyDown)
              << " code_offset=" << offsetof(CtpMsgcKeyDown, code) << '\n';
    std::cout << "LAYOUT CtpMsgcKeyUp sizeof=" << sizeof(CtpMsgcKeyUp)
              << " code_offset=" << offsetof(CtpMsgcKeyUp, code) << '\n';
    std::cout << "LAYOUT CtpDataHeader sizeof=" << sizeof(CtpDataHeader)
              << " serial_offset=" << offsetof(CtpDataHeader, serial)
              << " type_offset=" << offsetof(CtpDataHeader, type)
              << " size_offset=" << offsetof(CtpDataHeader, size)
              << " sub_list_offset=" << offsetof(CtpDataHeader, sub_list)
              << " is_encrypted_offset=" << offsetof(CtpDataHeader, is_encrypted) << '\n';
    std::cout << "LAYOUT ProxyProtolHeader sizeof=" << sizeof(ProxyProtolHeader)
              << " cmd_offset=" << offsetof(ProxyProtolHeader, cmd)
              << " id_offset=" << offsetof(ProxyProtolHeader, id)
              << " data_len_offset=" << offsetof(ProxyProtolHeader, data_len) << '\n';

    expect(sizeof(CtpMsgcKeyDown) == 4 && offsetof(CtpMsgcKeyDown, code) == 0,
        "key_down_layout");
    expect(sizeof(CtpMsgcKeyUp) == 4 && offsetof(CtpMsgcKeyUp, code) == 0,
        "key_up_layout");
    expect(sizeof(CtpDataHeader) == 19, "ctp_header_size");
    expect(sizeof(ProxyProtolHeader) == 4, "proxy_header_size");
}

void run_key_message(const char *name, bool is_down, uint32_t code,
    uint64_t expected_serial)
{
    const uint16_t expected_type = static_cast<uint16_t>(
        is_down ? CTP_MSGC_INPUTS_KEY_DOWN : CTP_MSGC_INPUTS_KEY_UP);
    std::vector<uint8_t> payload(sizeof(code));
    std::memcpy(payload.data(), &code, sizeof(code));

    std::shared_ptr<CCtpMsgOutBuffer> message;
    if (is_down)
    {
        CtpMsgcKeyDown down{code};
        message = CCtpMsgOutBuffer::CreateCtpMsgOutBuffer(
            CTP_MSGC_INPUTS_KEY_DOWN, sizeof(down), reinterpret_cast<const uint8_t *>(&down));
    }
    else
    {
        CtpMsgcKeyUp up{code};
        message = CCtpMsgOutBuffer::CreateCtpMsgOutBuffer(
            CTP_MSGC_INPUTS_KEY_UP, sizeof(up), reinterpret_cast<const uint8_t *>(&up));
    }

    expect(message != nullptr, std::string(name) + "_create");
    if (!message)
    {
        std::cout << "CREATE_CONTEXT " << name << " type=" << expected_type
                  << " payload_size=" << sizeof(code) << '\n';
        return;
    }

    const CtpDataHeader *header = message->GetCtpHeader();
    expect(header != nullptr, std::string(name) + "_ctp_header");
    if (!header)
    {
        return;
    }

    const uint32_t app_size = message->GetDataSize();
    const uint32_t body_size = header->size;
    const uint64_t serial = header->serial;
    const uint16_t actual_type = header->type;
    const uint32_t sub_list = header->sub_list;
    const uint8_t is_encrypted = header->is_encrypted;
    const std::vector<uint8_t> app_bytes(
        message->GetData(), message->GetData() + app_size);
    const std::string app_hex = hex(app_bytes.data(), app_bytes.size());
    const std::string payload_hex = hex(message->GetCtpBody(), body_size);

    std::cout << "STATIC_SOURCE_INSPECTION " << name << " w_code=0x"
              << std::hex << code << std::dec << '\n';
    std::cout << "APP_MESSAGE " << name << " type=" << actual_type
              << " serial=" << serial << " size=" << body_size
              << " data_size=" << app_size << " sub_list=" << sub_list
              << " is_encrypted=" << static_cast<unsigned int>(is_encrypted)
              << " has_proxy=" << message->HasProxyHeader() << '\n';
    std::cout << "PAYLOAD_HEX " << name << ' ' << payload_hex << '\n';
    std::cout << "APP_HEX " << name << ' ' << app_hex << '\n';

    expect(actual_type == expected_type, std::string(name) + "_type");
    expect(serial == expected_serial, std::string(name) + "_serial");
    expect(body_size == sizeof(code), std::string(name) + "_body_size");
    expect(app_size == sizeof(CtpDataHeader) + sizeof(code), std::string(name) + "_app_size");
    expect(sub_list == 0 && is_encrypted == 0, std::string(name) + "_flags");
    expect(!message->HasProxyHeader(), std::string(name) + "_initially_without_proxy");
    expect(message->GetCtpBody() != nullptr
            && std::memcmp(message->GetCtpBody(), payload.data(), payload.size()) == 0,
        std::string(name) + "_payload");

    const bool added = message->AddProxyHeader(
        PROXY_HEAD_CMD_DATA, kProxyLinkId, static_cast<uint16_t>(app_size));
    expect(added, std::string(name) + "_add_proxy");
    const ProxyProtolHeader *proxy = message->GetProxyHeader();
    expect(proxy != nullptr, std::string(name) + "_proxy_header");
    if (!proxy)
    {
        return;
    }

    const uint8_t proxy_cmd = proxy->cmd;
    const uint8_t proxy_id = proxy->id;
    const uint16_t proxy_data_len = proxy->data_len;
    const uint32_t frame_size = message->GetDataSize();
    std::cout << "PROXY_FRAME " << name << " cmd=" << static_cast<unsigned int>(proxy_cmd)
              << " id=" << static_cast<unsigned int>(proxy_id)
              << " data_len=" << proxy_data_len << " frame_size=" << frame_size
              << " ctp_type=" << message->GetCtpHeader()->type
              << " ctp_serial=" << message->GetCtpHeader()->serial
              << " ctp_size=" << message->GetCtpHeader()->size << '\n';
    std::cout << "FRAME_HEX " << name << ' ' << hex(message->GetData(), frame_size) << '\n';

    expect(message->HasProxyHeader(), std::string(name) + "_has_proxy");
    expect(proxy_cmd == PROXY_HEAD_CMD_DATA && proxy_id == kProxyLinkId
            && proxy_data_len == app_size,
        std::string(name) + "_proxy_fields");
    expect(frame_size == sizeof(ProxyProtolHeader) + app_size,
        std::string(name) + "_frame_size");
    expect(message->GetProxyBody() != nullptr
            && std::memcmp(message->GetProxyBody(), app_bytes.data(), app_bytes.size()) == 0,
        std::string(name) + "_proxy_body_preserves_app_message");
    expect(message->GetCtpBody() != nullptr
            && std::memcmp(message->GetCtpBody(), payload.data(), payload.size()) == 0,
        std::string(name) + "_proxy_preserves_payload");
    expect(!message->AddProxyHeader(PROXY_HEAD_CMD_DATA, kProxyLinkId,
            static_cast<uint16_t>(app_size)),
        std::string(name) + "_duplicate_proxy_rejected");
}
}

int main()
{
    std::cout << "EVIDENCE real_component=CCtpMsgOutBuffer+ctp_common_key_messages"
              << " input_module_executed=false"
              << " w_mapping_provenance=static_source_inspection"
              << " network_send_executed=false"
              << " byte_order=little_endian" << '\n';
    std::cout << "STATIC_SOURCE_INSPECTION"
              << " source=InputModule.h:18-38,InputModule.cpp:637-643,667-688"
              << " CTPKBD_W=17 expected_make=0x11 expected_break=0x91" << '\n';

    print_layouts();
    run_key_message("down", true, kWMakeCode, 1);
    run_key_message("up", false, kWBreakCode, 2);

    std::cout << "RESULT failures=" << failures << " status="
              << (failures == 0 ? "PASS" : "FAIL") << '\n';
    return failures == 0 ? 0 : 1;
}
