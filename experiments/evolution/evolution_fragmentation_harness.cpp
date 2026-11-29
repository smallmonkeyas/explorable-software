#include "CCtpMsgOutBuffer.h"
#include "harness_common.h"

#include <cstring>
#include <sstream>
#include <string>
#include <vector>

namespace
{
using genesis::Case;
using genesis::Require;

std::vector<uint8_t> Pattern(size_t size)
{
    std::vector<uint8_t> data(size);
    for (size_t i = 0; i < size; ++i) data[i] = static_cast<uint8_t>(i % 256);
    return data;
}

std::string Inspect(const std::vector<CCtpMsgOutBuffer::Ptr> &segments, const std::vector<uint8_t> &expected, uint32_t proxyMax)
{
    Require(!segments.empty(), "No fragments produced");
    const size_t firstCapacity = proxyMax - sizeof(CtpDataHeader);
    const size_t expectedCount = expected.size() <= firstCapacity
        ? 1
        : 1 + (expected.size() - firstCapacity + proxyMax - 1) / proxyMax;
    Require(segments.size() == expectedCount, "Fragment count differs from isolated rule expectation");
    std::vector<uint8_t> reassembled;
    std::ostringstream json;
    json << "{\"input_size\": " << expected.size() << ", \"expected_segment_count\": " << expectedCount
         << ", \"actual_segment_count\": " << segments.size() << ", \"segments\": [";
    for (size_t i = 0; i < segments.size(); ++i)
    {
        const auto &segment = segments[i];
        const ProxyProtolHeader *proxy = segment->GetProxyHeader();
        Require(proxy != nullptr && proxy->data_len <= proxyMax, "Proxy body exceeds variant rule");
        const uint8_t *payload = nullptr;
        size_t payloadSize = 0;
        if (i == 0)
        {
            const CtpDataHeader *ctp = segment->GetCtpHeader();
            Require(ctp != nullptr && ctp->size == expected.size(), "First fragment CTP header mismatch");
            payload = segment->GetCtpBody();
            payloadSize = proxy->data_len - sizeof(CtpDataHeader);
        }
        else
        {
            Require(segment->GetCtpHeader() == nullptr, "Continuation unexpectedly has a CTP header");
            payload = segment->GetProxyBody();
            payloadSize = proxy->data_len;
        }
        reassembled.insert(reassembled.end(), payload, payload + payloadSize);
        if (i != 0) json << ',';
        json << "{\"index\": " << i << ", \"proxy_data_len\": " << proxy->data_len
             << ", \"payload_size\": " << payloadSize << ", \"has_ctp_header\": " << (i == 0 ? "true" : "false") << "}";
    }
    json << "]}";
    Require(reassembled == expected, "Adapter reassembly differs from input");
    return json.str();
}
}

int main(int argc, char **argv)
{
    if (argc != 3) return 2;
    const uint32_t proxyMax = static_cast<uint32_t>(std::stoul(argv[2]));
    if (proxyMax != 65535 && proxyMax != 65534) return 2;
    std::vector<Case> cases;
    genesis::RunCase(cases, "controlled_boundary_shift", [proxyMax]() {
        const size_t inputSize = 65516;
        auto input = Pattern(inputSize);
        auto segments = CCtpMsgOutBuffer::CreateCtpMsgOutBuffer(PROXY_HEAD_CMD_DATA, 11, 1001, input.size(), input.data());
        std::string inspection = Inspect(segments, input, proxyMax);
        const size_t expected = proxyMax == 65535 ? 1 : 2;
        Require(segments.size() == expected, "Controlled constant did not produce the expected boundary shift");
        return inspection;
    });
    genesis::RunCase(cases, "variant_matrix_and_reassembly", [proxyMax]() {
        const std::vector<size_t> sizes{65515, 65516, 65517, 200000};
        std::ostringstream json;
        json << "{\"expected_proxy_body_max\": " << proxyMax << ", \"cases\": [";
        for (size_t i = 0; i < sizes.size(); ++i)
        {
            auto input = Pattern(sizes[i]);
            auto segments = CCtpMsgOutBuffer::CreateCtpMsgOutBuffer(PROXY_HEAD_CMD_DATA, 11, 1001, input.size(), input.data());
            if (i != 0) json << ',';
            json << Inspect(segments, input, proxyMax);
        }
        json << "]}";
        return json.str();
    });
    genesis::RunCase(cases, "variant_invalid_inputs", []() {
        uint8_t value = 0x42;
        auto zero = CCtpMsgOutBuffer::CreateCtpMsgOutBuffer(PROXY_HEAD_CMD_DATA, 11, 1001, 0, &value);
        auto nullData = CCtpMsgOutBuffer::CreateCtpMsgOutBuffer(PROXY_HEAD_CMD_DATA, 11, 1001, 10, nullptr);
        Require(zero.empty() && nullData.empty(), "Variant accepted invalid fragmented input");
        return "{\"zero_size_rejected\": true, \"null_data_rejected\": true}";
    });
    genesis::WriteResult(argv[1], std::string("isolated_server_fragmentation_proxy_max_") + std::to_string(proxyMax), cases);
    for (const auto &item : cases) if (!item.passed) return 1;
    return 0;
}
