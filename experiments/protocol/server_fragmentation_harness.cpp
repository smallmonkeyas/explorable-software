#include "CCtpMsgOutBuffer.h"
#include "harness_common.h"

#include <cstring>
#include <filesystem>
#include <fstream>
#include <sstream>
#include <vector>

namespace
{
using genesis::Case;
using genesis::Hex;
using genesis::HexPrefixSuffix;
using genesis::Require;

std::vector<uint8_t> Pattern(size_t size)
{
    std::vector<uint8_t> data(size);
    for (size_t i = 0; i < size; ++i)
    {
        data[i] = static_cast<uint8_t>(i % 256);
    }
    return data;
}

std::vector<uint8_t> BytesOf(const CCtpMsgOutBuffer::Ptr &segment)
{
    return std::vector<uint8_t>(segment->GetData(), segment->GetData() + segment->GetDataSize());
}

void WriteBinary(const std::filesystem::path &path, const uint8_t *data, size_t size)
{
    std::ofstream out(path, std::ios::binary | std::ios::trunc);
    Require(out.good(), "Cannot open binary output: " + path.string());
    out.write(reinterpret_cast<const char *>(data), static_cast<std::streamsize>(size));
    Require(out.good(), "Cannot write binary output: " + path.string());
}

void WriteBinary(const std::filesystem::path &path, const std::vector<uint8_t> &data)
{
    WriteBinary(path, data.data(), data.size());
}

struct Inspection
{
    std::vector<uint8_t> reassembled;
    std::string segmentsJson;
};

Inspection InspectSegments(const std::vector<CCtpMsgOutBuffer::Ptr> &segments, const std::vector<uint8_t> &expected)
{
    Require(!segments.empty(), "No segments returned");
    Inspection result;
    uint64_t serial = 0;
    uint32_t declaredType = 0;
    std::ostringstream json;
    json << '[';

    size_t offset = 0;
    for (size_t i = 0; i < segments.size(); ++i)
    {
        const auto &segment = segments[i];
        const ProxyProtolHeader *proxy = segment->GetProxyHeader();
        Require(proxy != nullptr, "Segment lacks proxy header");
        Require(proxy->cmd == PROXY_HEAD_CMD_DATA && proxy->id == 11, "Segment proxy fields mismatch");
        Require(segment->GetDataSize() == sizeof(ProxyProtolHeader) + proxy->data_len, "Segment frame length mismatch");

        const uint8_t *payload = nullptr;
        size_t payloadSize = 0;
        bool hasCtpHeader = segment->GetCtpHeader() != nullptr;
        if (i == 0)
        {
            const CtpDataHeader *ctp = segment->GetCtpHeader();
            Require(hasCtpHeader, "First segment lacks CTP header");
            serial = ctp->serial;
            declaredType = ctp->type;
            Require(ctp->size == expected.size(), "CTP header does not declare original message size");
            Require(proxy->data_len >= sizeof(CtpDataHeader), "First proxy body is shorter than CTP header");
            payload = segment->GetCtpBody();
            payloadSize = proxy->data_len - sizeof(CtpDataHeader);
        }
        else
        {
            Require(!hasCtpHeader, "Continuation segment unexpectedly has CTP header");
            payload = segment->GetProxyBody();
            payloadSize = proxy->data_len;
        }
        Require(payload != nullptr, "Segment payload view is null");
        Require(offset + payloadSize <= expected.size(), "Segment overruns original payload");
        Require(std::memcmp(payload, expected.data() + offset, payloadSize) == 0, "Segment payload mismatch");
        result.reassembled.insert(result.reassembled.end(), payload, payload + payloadSize);
        std::vector<uint8_t> frame = BytesOf(segment);

        if (i != 0) json << ',';
        json << "{\"index\": " << i << ", \"proxy_data_len\": " << proxy->data_len
             << ", \"frame_size\": " << frame.size() << ", \"payload_size\": " << payloadSize
             << ", \"has_ctp_header\": " << (hasCtpHeader ? "true" : "false")
             << ", \"frame_prefix_suffix_hex\": \"" << HexPrefixSuffix(frame) << "\"}";
        offset += payloadSize;
    }
    json << ']';
    Require(offset == expected.size(), "Segments do not cover original message");
    Require(result.reassembled == expected, "Harness reassembly differs from original bytes");
    result.segmentsJson = json.str();
    (void)serial;
    (void)declaredType;
    return result;
}
}

int main(int argc, char **argv)
{
    if (argc != 3)
    {
        return 2;
    }
    const std::filesystem::path bytesDirectory(argv[2]);
    std::filesystem::create_directories(bytesDirectory);
    std::vector<Case> cases;

    genesis::RunCase(cases, "normal_message_actual_bytes", []() {
        const std::vector<uint8_t> payload{0x00, 0x01, 0x02, 0xfd, 0xfe, 0xff};
        auto out = CCtpMsgOutBuffer::CreateCtpMsgOutBuffer(1001, payload.size(), payload.data());
        Require(out != nullptr, "Single-message factory failed");
        std::vector<uint8_t> ctpBytes(out->GetData(), out->GetData() + out->GetDataSize());
        Require(out->AddProxyHeader(PROXY_HEAD_CMD_DATA, 11, static_cast<uint16_t>(out->GetDataSize())), "Proxy header creation failed");
        std::vector<uint8_t> fullFrame = BytesOf(out);
        Require(out->GetCtpHeader()->size == payload.size(), "Single-message CTP size mismatch");
        Require(std::memcmp(out->GetCtpBody(), payload.data(), payload.size()) == 0, "Single-message payload mismatch");
        std::ostringstream json;
        json << "{\"serial\": " << out->GetCtpHeader()->serial
             << ", \"ctp_frame_hex\": \"" << Hex(ctpBytes) << "\""
             << ", \"full_proxy_frame_hex\": \"" << Hex(fullFrame) << "\"}";
        return json.str();
    });

    genesis::RunCase(cases, "legal_fragment_boundaries", []() {
        const size_t firstCapacity = 65535 - sizeof(CtpDataHeader);
        const std::vector<size_t> sizes{firstCapacity, firstCapacity + 1, 200000};
        std::ostringstream json;
        json << "{\"first_segment_payload_capacity\": " << firstCapacity << ", \"cases\": [";
        for (size_t caseIndex = 0; caseIndex < sizes.size(); ++caseIndex)
        {
            std::vector<uint8_t> input = Pattern(sizes[caseIndex]);
            auto segments = CCtpMsgOutBuffer::CreateCtpMsgOutBuffer(PROXY_HEAD_CMD_DATA, 11, 1001, input.size(), input.data());
            Inspection inspection = InspectSegments(segments, input);
            if (caseIndex == 0) Require(segments.size() == 1, "Exact first-segment boundary produced extra fragment");
            if (caseIndex == 1)
            {
                Require(segments.size() == 2, "Boundary plus one did not produce two fragments");
                Require(segments[1]->GetProxyHeader()->data_len == 1, "Boundary plus one continuation is not one byte");
            }
            if (caseIndex == 2) Require(segments.size() == 4, "200000-byte payload did not produce four fragments");
            if (caseIndex != 0) json << ',';
            json << "{\"input_size\": " << input.size() << ", \"segment_count\": " << segments.size()
                 << ", \"segments\": " << inspection.segmentsJson << "}";
        }
        json << "], \"reassembly_check\": \"test adapter only; validates real segment bytes, not CCtpTransport business reassembly\"}";
        return json.str();
    });

    genesis::RunCase(cases, "large_message_binary_evidence", [&]() {
        std::vector<uint8_t> input = Pattern(200000);
        auto segments = CCtpMsgOutBuffer::CreateCtpMsgOutBuffer(PROXY_HEAD_CMD_DATA, 11, 1001, input.size(), input.data());
        Inspection inspection = InspectSegments(segments, input);
        WriteBinary(bytesDirectory / "server_large_input.bin", input);
        WriteBinary(bytesDirectory / "server_large_reassembled.bin", inspection.reassembled);
        for (size_t i = 0; i < segments.size(); ++i)
        {
            WriteBinary(bytesDirectory / ("server_large_segment_" + std::to_string(i) + ".bin"), BytesOf(segments[i]));
        }
        std::ostringstream json;
        json << "{\"input_file\": \"server_large_input.bin\", \"reassembled_file\": \"server_large_reassembled.bin\""
             << ", \"segment_files\": [";
        for (size_t i = 0; i < segments.size(); ++i)
        {
            if (i != 0) json << ',';
            json << "\"server_large_segment_" << i << ".bin\"";
        }
        json << "], \"input_prefix_suffix_hex\": \"" << HexPrefixSuffix(input) << "\""
             << ", \"segments\": " << inspection.segmentsJson << "}";
        return json.str();
    });

    genesis::RunCase(cases, "invalid_and_single_message_limits", []() {
        std::vector<uint8_t> one{0x42};
        auto zero = CCtpMsgOutBuffer::CreateCtpMsgOutBuffer(PROXY_HEAD_CMD_DATA, 11, 1001, 0, one.data());
        auto nullData = CCtpMsgOutBuffer::CreateCtpMsgOutBuffer(PROXY_HEAD_CMD_DATA, 11, 1001, 10, nullptr);
        Require(zero.empty(), "Zero-sized fragmented message was accepted");
        Require(nullData.empty(), "Null-data fragmented message was accepted");
        auto tooLargeSingle = CCtpMsgOutBuffer::CreateCtpMsgOutBuffer(1001, MAX_MSG_SIZE + 1, one.data());
        Require(tooLargeSingle == nullptr, "Oversized single message was accepted");
        std::ostringstream json;
        json << "{\"zero_size_fragment_count\": " << zero.size()
             << ", \"null_data_fragment_count\": " << nullData.size()
             << ", \"single_message_max_payload\": " << MAX_MSG_SIZE
             << ", \"single_message_above_max_rejected\": true"
             << ", \"note\": \"single-message MAX_MSG_SIZE and fragmented first-segment capacity are different constants and must not be conflated\"}";
        return json.str();
    });

    genesis::WriteResult(argv[1], "server_current_source_with_qt_dependency_stub", cases);
    for (const auto &item : cases)
    {
        if (!item.passed)
        {
            return 1;
        }
    }
    return 0;
}
