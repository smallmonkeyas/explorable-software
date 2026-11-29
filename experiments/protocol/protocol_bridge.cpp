#include "CCtpMsgOutBuffer.h"
#include "harness_common.h"

#include <cstring>
#include <filesystem>
#include <fstream>
#include <iostream>
#include <sstream>
#include <string>
#include <vector>

#ifndef CTP_BRIDGE_SOURCE_IMPLEMENTATION
#define CTP_BRIDGE_SOURCE_IMPLEMENTATION "current_reference_server"
#endif

namespace
{
using genesis::JsonEscape;
using genesis::Require;

struct Options
{
    std::string requestId;
    std::filesystem::path input;
    std::filesystem::path outputDirectory;
    uint32_t messageType = 0;
    uint32_t proxyId = 0;
};

std::vector<uint8_t> ReadBinary(const std::filesystem::path &path)
{
    std::ifstream input(path, std::ios::binary | std::ios::ate);
    Require(input.good(), "Cannot open input payload");
    const auto end = input.tellg();
    Require(end >= 0, "Cannot determine input payload size");
    std::vector<uint8_t> data(static_cast<size_t>(end));
    input.seekg(0, std::ios::beg);
    if (!data.empty())
    {
        input.read(reinterpret_cast<char *>(data.data()), static_cast<std::streamsize>(data.size()));
    }
    Require(input.good() || input.eof(), "Cannot read complete input payload");
    return data;
}

std::string HexCompact(const std::vector<uint8_t> &data)
{
    static constexpr char digits[] = "0123456789abcdef";
    std::string output;
    output.resize(data.size() * 2);
    for (size_t i = 0; i < data.size(); ++i)
    {
        output[i * 2] = digits[data[i] >> 4];
        output[i * 2 + 1] = digits[data[i] & 0x0f];
    }
    return output;
}

std::vector<uint8_t> BytesOf(const CCtpMsgOutBuffer::Ptr &segment)
{
    return std::vector<uint8_t>(segment->GetData(), segment->GetData() + segment->GetDataSize());
}

void WriteBinary(const std::filesystem::path &path, const std::vector<uint8_t> &data)
{
    std::ofstream output(path, std::ios::binary | std::ios::trunc);
    Require(output.good(), "Cannot create segment evidence file");
    if (!data.empty())
    {
        output.write(reinterpret_cast<const char *>(data.data()), static_cast<std::streamsize>(data.size()));
    }
    Require(output.good(), "Cannot write complete segment evidence file");
}

Options ParseOptions(int argc, char **argv)
{
    Require(argc == 11, "Expected five named options");
    Options options;
    for (int i = 1; i < argc; i += 2)
    {
        const std::string name = argv[i];
        const std::string value = argv[i + 1];
        if (name == "--request-id") options.requestId = value;
        else if (name == "--input") options.input = value;
        else if (name == "--output-dir") options.outputDirectory = value;
        else if (name == "--message-type") options.messageType = static_cast<uint32_t>(std::stoul(value));
        else if (name == "--proxy-id") options.proxyId = static_cast<uint32_t>(std::stoul(value));
        else Require(false, "Unknown option: " + name);
    }
    Require(!options.requestId.empty() && !options.input.empty() && !options.outputDirectory.empty(), "Missing required option");
    Require(options.messageType <= 65535 && options.proxyId <= 255, "Protocol field exceeds accepted range");
    return options;
}

void WriteFailure(const Options &options, const std::string &message)
{
    if (options.outputDirectory.empty()) return;
    std::filesystem::create_directories(options.outputDirectory);
    std::ofstream output(options.outputDirectory / "result.json", std::ios::binary | std::ios::trunc);
    output << "{\"schema_version\":\"ctp_world.protocol_execution.v1\",\"request_id\":\""
           << JsonEscape(options.requestId) << "\",\"status\":\"failed\",\"execution_class\":\"real_component\","
           << "\"error\":\"" << JsonEscape(message) << "\"}\n";
    Require(output.good(), "Cannot write failure result");
}
}

int main(int argc, char **argv)
{
    Options options;
    try
    {
        options = ParseOptions(argc, argv);
        std::filesystem::create_directories(options.outputDirectory);
        const std::vector<uint8_t> input = ReadBinary(options.input);
        Require(!input.empty(), "Empty payload is not accepted by this interactive operation");
        Require(input.size() <= 200000, "Payload exceeds the G0.2 resource limit");

        auto segments = CCtpMsgOutBuffer::CreateCtpMsgOutBuffer(
            PROXY_HEAD_CMD_DATA,
            static_cast<uint8_t>(options.proxyId),
            static_cast<uint16_t>(options.messageType),
            input.size(),
            input.data());
        Require(!segments.empty(), "Real CCtpMsgOutBuffer rejected the request");

        std::ostringstream json;
        json << "{\n"
             << "  \"schema_version\": \"ctp_world.protocol_execution.v1\",\n"
             << "  \"request_id\": \"" << JsonEscape(options.requestId) << "\",\n"
             << "  \"status\": \"succeeded\",\n"
             << "  \"execution_class\": \"real_component\",\n"
             << "  \"source_implementation\": \"" << CTP_BRIDGE_SOURCE_IMPLEMENTATION << "\",\n"
             << "  \"component\": \"CCtpMsgOutBuffer::CreateCtpMsgOutBuffer\",\n"
             << "  \"adapter_scope\": \"argument marshalling, real component invocation, byte capture and test-only reassembly check\",\n"
             << "  \"input\": {\"size\": " << input.size() << ", \"message_type\": " << options.messageType
             << ", \"proxy_cmd\": " << static_cast<unsigned int>(PROXY_HEAD_CMD_DATA)
             << ", \"proxy_id\": " << options.proxyId << "},\n";

        std::vector<uint8_t> reassembled;
        uint64_t serial = 0;
        uint32_t declaredType = 0;
        uint32_t declaredSize = 0;
        std::ostringstream segmentsJson;
        segmentsJson << "[";
        size_t offset = 0;
        for (size_t i = 0; i < segments.size(); ++i)
        {
            const auto &segment = segments[i];
            const ProxyProtolHeader *proxy = segment->GetProxyHeader();
            Require(proxy != nullptr, "Segment lacks Proxy header");
            Require(proxy->cmd == PROXY_HEAD_CMD_DATA && proxy->id == options.proxyId, "Proxy fields differ from request");
            Require(segment->GetDataSize() == sizeof(ProxyProtolHeader) + proxy->data_len, "Proxy frame length mismatch");

            const uint8_t *payload = nullptr;
            size_t payloadSize = 0;
            const bool hasCtpHeader = segment->GetCtpHeader() != nullptr;
            if (i == 0)
            {
                const CtpDataHeader *ctp = segment->GetCtpHeader();
                Require(ctp != nullptr && proxy->data_len >= sizeof(CtpDataHeader), "First segment lacks complete CTP header");
                serial = ctp->serial;
                declaredType = ctp->type;
                declaredSize = ctp->size;
                Require(declaredSize == input.size(), "CTP declared size differs from input");
                payload = segment->GetCtpBody();
                payloadSize = proxy->data_len - sizeof(CtpDataHeader);
            }
            else
            {
                Require(!hasCtpHeader, "Continuation unexpectedly contains a CTP header");
                payload = segment->GetProxyBody();
                payloadSize = proxy->data_len;
            }
            Require(payload != nullptr, "Segment payload pointer is null");
            Require(offset + payloadSize <= input.size(), "Segment payload overruns input");
            Require(std::memcmp(payload, input.data() + offset, payloadSize) == 0, "Segment bytes differ from input");

            const std::vector<uint8_t> frame = BytesOf(segment);
            std::ostringstream filename;
            filename << "segment_" << i << ".bin";
            WriteBinary(options.outputDirectory / filename.str(), frame);
            if (i != 0) segmentsJson << ',';
            segmentsJson << "{\"index\":" << i
                         << ",\"proxy_cmd\":" << static_cast<unsigned int>(proxy->cmd)
                         << ",\"proxy_id\":" << static_cast<unsigned int>(proxy->id)
                         << ",\"proxy_data_len\":" << proxy->data_len
                         << ",\"frame_size\":" << frame.size()
                         << ",\"payload_offset\":" << offset
                         << ",\"payload_size\":" << payloadSize
                         << ",\"has_ctp_header\":" << (hasCtpHeader ? "true" : "false")
                         << ",\"frame_file\":\"" << filename.str()
                         << "\",\"frame_hex\":\"" << HexCompact(frame) << "\"}";
            reassembled.insert(reassembled.end(), payload, payload + payloadSize);
            offset += payloadSize;
        }
        segmentsJson << ']';
        Require(offset == input.size() && reassembled == input, "Test-only adapter reassembly differs from input");

        json << "  \"message\": {\"serial\": \"" << serial << "\", \"serial_encoding\": \"decimal_u64_string\""
             << ", \"message_type\": " << declaredType << ", \"declared_size\": " << declaredSize << "},\n"
             << "  \"segment_count\": " << segments.size() << ",\n"
             << "  \"segments\": " << segmentsJson.str() << ",\n"
             << "  \"verification\": {\"adapter_reassembly_matches_input\": true"
             << ", \"scope\": \"test adapter only; not production CCtpTransport or business reassembly verification\"}\n"
             << "}\n";
        std::ofstream output(options.outputDirectory / "result.json", std::ios::binary | std::ios::trunc);
        Require(output.good(), "Cannot create result.json");
        output << json.str();
        Require(output.good(), "Cannot write complete result.json");
        return 0;
    }
    catch (const std::exception &error)
    {
        try { WriteFailure(options, error.what()); }
        catch (const std::exception &nested) { std::cerr << nested.what() << '\n'; }
        std::cerr << error.what() << '\n';
        return 1;
    }
}
