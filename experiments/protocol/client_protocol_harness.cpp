#include "CCtpMsgInBuffer.h"
#include "CCtpMsgOutBuffer.h"
#include "TCPSocket.h"
#include "harness_common.h"

#include <atomic>
#include <chrono>
#include <cstring>
#include <exception>
#include <sstream>
#include <thread>
#include <vector>

namespace
{
using genesis::Case;
using genesis::Hex;
using genesis::Require;

std::shared_ptr<CCtpMsgOutBuffer> MakeFrame(uint16_t type, uint8_t id, const std::vector<uint8_t> &payload)
{
    auto frame = CCtpMsgOutBuffer::CreateCtpMsgOutBuffer(type, static_cast<uint32_t>(payload.size()), payload.data());
    Require(frame != nullptr, "CreateCtpMsgOutBuffer returned null");
    Require(frame->AddProxyHeader(PROXY_HEAD_CMD_DATA, id, static_cast<uint16_t>(frame->GetDataSize())), "AddProxyHeader failed");
    return frame;
}

std::vector<uint8_t> BytesOf(const std::shared_ptr<CCtpMsgOutBuffer> &frame)
{
    return std::vector<uint8_t>(frame->GetData(), frame->GetData() + frame->GetDataSize());
}

struct ReceivedFrame
{
    ProxyProtolHeader proxy{};
    std::shared_ptr<CCtpMsgInBuffer> buffer;
    std::vector<uint8_t> bytes;
    long long headerWaitMs{0};
};

ReceivedFrame ReceiveFrame(SOCKET socket)
{
    ReceivedFrame result;
    const auto start = std::chrono::steady_clock::now();
    Require(TcpSocket::Recv(socket, reinterpret_cast<uint8_t *>(&result.proxy), sizeof(ProxyProtolHeader)), "TcpSocket::Recv(header) failed");
    result.headerWaitMs = std::chrono::duration_cast<std::chrono::milliseconds>(std::chrono::steady_clock::now() - start).count();
    Require(result.proxy.cmd == PROXY_HEAD_CMD_DATA, "Unexpected proxy command");
    Require(result.proxy.data_len > 0, "Zero proxy body is not accepted by this orchestration");

    result.buffer = CCtpMsgInBuffer::CreateCCtpMsgInBuffer(result.proxy);
    Require(result.buffer != nullptr, "CreateCCtpMsgInBuffer returned null");
    uint8_t *body = result.buffer->GetProxyBodyBuffer();
    Require(body != nullptr, "GetProxyBodyBuffer returned null");
    Require(TcpSocket::Recv(socket, body, result.proxy.data_len), "TcpSocket::Recv(body) failed");
    Require(result.buffer->GetCtpHeader() != nullptr, "CTP header view is unavailable after body receive");

    const uint8_t *proxyBytes = reinterpret_cast<const uint8_t *>(&result.proxy);
    result.bytes.insert(result.bytes.end(), proxyBytes, proxyBytes + sizeof(ProxyProtolHeader));
    result.bytes.insert(result.bytes.end(), body, body + result.proxy.data_len);
    return result;
}

std::string ReceivedJson(const ReceivedFrame &frame, const std::vector<uint8_t> &expectedPayload)
{
    const CtpDataHeader *ctp = frame.buffer->GetCtpHeader();
    Require(ctp != nullptr, "Missing CTP header");
    Require(ctp->size == expectedPayload.size(), "CTP payload size mismatch");
    Require(frame.buffer->GetCtpBodySize() == static_cast<int>(expectedPayload.size()), "GetCtpBodySize mismatch");
    Require(std::memcmp(frame.buffer->GetCtpBody(), expectedPayload.data(), expectedPayload.size()) == 0, "Payload bytes mismatch");

    std::ostringstream json;
    json << "{\"proxy\": {\"cmd\": " << static_cast<unsigned int>(frame.proxy.cmd)
         << ", \"id\": " << static_cast<unsigned int>(frame.proxy.id)
         << ", \"data_len\": " << frame.proxy.data_len << "}"
         << ", \"ctp\": {\"serial\": " << ctp->serial << ", \"type\": " << ctp->type
         << ", \"size\": " << ctp->size << ", \"sub_list\": " << ctp->sub_list
         << ", \"is_encrypted\": " << static_cast<unsigned int>(ctp->is_encrypted) << "}"
         << ", \"header_wait_ms\": " << frame.headerWaitMs
         << ", \"full_frame_hex\": \"" << Hex(frame.bytes) << "\"}";
    return json.str();
}
}

int main(int argc, char **argv)
{
    if (argc != 2)
    {
        return 2;
    }

    std::vector<Case> cases;
    genesis::RunCase(cases, "layout_constants", []() {
        Require(sizeof(ProxyProtolHeader) == 4, "Unexpected ProxyProtolHeader size");
        Require(sizeof(CtpDataHeader) == 19, "Unexpected CtpDataHeader size");
        std::ostringstream json;
        json << "{\"proxy_header_size\": " << sizeof(ProxyProtolHeader)
             << ", \"ctp_data_header_size\": " << sizeof(CtpDataHeader)
             << ", \"protocol_version\": \"" << CTP_VERSION_MAJOR << '.' << CTP_VERSION_MINOR << "\""
             << ", \"max_msg_buffer_size\": " << MAX_MSG_BUFFER_SIZE
             << ", \"layout_note\": \"packed structs; byte output is actual MSVC x64 little-endian execution, not a cross-platform wire portability proof\"}";
        return json.str();
    });

    genesis::RunCase(cases, "normal_message_and_actual_bytes", []() {
        const std::vector<uint8_t> payload{0xde, 0xad, 0xbe, 0xef, 0x00, 0x7f};
        auto out = CCtpMsgOutBuffer::CreateCtpMsgOutBuffer(CTP_MSGC_INPUTS_MOUSE_POSITION, payload.size(), payload.data());
        Require(out != nullptr, "Output buffer allocation failed");
        Require(!out->HasProxyHeader(), "New output buffer unexpectedly has proxy header");
        const uint32_t ctpFrameSize = out->GetDataSize();
        Require(ctpFrameSize == sizeof(CtpDataHeader) + payload.size(), "CTP frame size mismatch before proxy header");
        std::vector<uint8_t> ctpBytes(out->GetData(), out->GetData() + out->GetDataSize());
        const CtpDataHeader *ctp = out->GetCtpHeader();
        Require(ctp != nullptr && ctp->size == payload.size(), "CTP header fields mismatch");
        Require(ctp->type == CTP_MSGC_INPUTS_MOUSE_POSITION, "CTP message type mismatch");
        Require(std::memcmp(out->GetCtpBody(), payload.data(), payload.size()) == 0, "Output payload mismatch");

        Require(out->AddProxyHeader(PROXY_HEAD_CMD_DATA, 7, static_cast<uint16_t>(ctpFrameSize)), "Adding proxy header failed");
        Require(!out->AddProxyHeader(PROXY_HEAD_CMD_DATA, 7, static_cast<uint16_t>(ctpFrameSize)), "Duplicate proxy header was accepted");
        const ProxyProtolHeader *proxy = out->GetProxyHeader();
        Require(proxy != nullptr && proxy->cmd == PROXY_HEAD_CMD_DATA && proxy->id == 7 && proxy->data_len == ctpFrameSize, "Proxy header fields mismatch");
        std::vector<uint8_t> fullBytes = BytesOf(out);
        Require(fullBytes.size() == sizeof(ProxyProtolHeader) + ctpFrameSize, "Full proxy frame size mismatch");
        Require(out->RemoveProxyHeader(), "RemoveProxyHeader failed");
        Require(out->GetDataSize() == ctpFrameSize, "Proxy removal did not restore CTP view");

        std::ostringstream json;
        json << "{\"message_type\": " << CTP_MSGC_INPUTS_MOUSE_POSITION
             << ", \"serial\": " << ctp->serial
             << ", \"payload_hex\": \"" << Hex(payload) << "\""
             << ", \"ctp_frame_hex\": \"" << Hex(ctpBytes) << "\""
             << ", \"full_proxy_frame_hex\": \"" << Hex(fullBytes) << "\""
             << ", \"duplicate_proxy_add_accepted\": false, \"proxy_remove_restores_ctp_view\": true}";
        return json.str();
    });

    genesis::RunCase(cases, "meaningful_buffer_boundaries", []() {
        uint8_t dummy = 0x42;
        auto oversized = CCtpMsgOutBuffer::CreateCtpMsgOutBuffer(1, MAX_MSG_BUFFER_SIZE, &dummy);
        Require(oversized == nullptr, "Oversized output buffer was not rejected");

        ProxyProtolHeader zero{PROXY_HEAD_CMD_DATA, 1, 0};
        auto zeroInput = CCtpMsgInBuffer::CreateCCtpMsgInBuffer(zero);
        Require(zeroInput != nullptr, "Zero-length proxy buffer allocation unexpectedly failed");
        Require(zeroInput->GetProxyBodyBuffer() == nullptr, "Zero-length proxy body unexpectedly became writable");
        Require(zeroInput->GetProxyBody() == nullptr, "Zero-length proxy body unexpectedly became readable");

        auto nullPayload = CCtpMsgOutBuffer::CreateCtpMsgOutBuffer(9, 4, nullptr);
        Require(nullPayload != nullptr, "Null payload with nonzero size was rejected by buffer factory");
        const std::vector<uint8_t> expectedZeros(4, 0);
        Require(std::memcmp(nullPayload->GetCtpBody(), expectedZeros.data(), expectedZeros.size()) == 0, "Null payload body was not zero initialized");

        std::ostringstream json;
        json << "{\"oversize_rejected\": true, \"zero_length_input\": {\"allocated\": true, \"body_buffer\": null, \"body_view\": null}"
             << ", \"null_payload_with_nonzero_size\": {\"allocated\": true, \"body_hex\": \"" << Hex(expectedZeros) << "\"}"
             << ", \"scope\": \"buffer behavior only; CCtpProxyChannel rejection policy was not executed\"}";
        return json.str();
    });

    genesis::RunCase(cases, "tcp_header_body_splits_and_consecutive_frames", []() {
        const std::vector<uint8_t> payload1{0x10, 0x20, 0x30, 0x40, 0x50};
        const std::vector<uint8_t> payload2{0xaa, 0xbb, 0xcc};
        auto frame1 = MakeFrame(CTP_MSGC_INPUTS_MOUSE_POSITION, 3, payload1);
        auto frame2 = MakeFrame(CTP_MSGC_INPUTS_MOUSE_PRESS, 3, payload2);
        std::vector<uint8_t> bytes1 = BytesOf(frame1);
        std::vector<uint8_t> bytes2 = BytesOf(frame2);
        std::vector<uint8_t> stream = bytes1;
        stream.insert(stream.end(), bytes2.begin(), bytes2.end());

        Require(TcpSocket::InitWinsock(), "Winsock initialization failed");
        SOCKET listener = TcpSocket::CreateSocket(AF_INET);
        SOCKET client = INVALID_SOCKET;
        SOCKET server = INVALID_SOCKET;
        std::vector<std::vector<uint8_t>> sendChunks;
        std::vector<ReceivedFrame> received;
        unsigned long senderTid = 0;
        std::atomic<bool> senderOk{true};
        std::exception_ptr pendingError;

        try
        {
            Require(listener != INVALID_SOCKET, "Listener creation failed");
            int port = TcpSocket::BindV4(listener, "127.0.0.1", 0);
            Require(port > 0, "Listener bind failed");
            Require(TcpSocket::Listen(listener, 1), "Listener listen failed");
            client = TcpSocket::CreateSocket(AF_INET);
            Require(client != INVALID_SOCKET, "Client creation failed");
            Require(TcpSocket::ConnectV4(client, "127.0.0.1", port), "Client connect failed");
            server = TcpSocket::Accept(listener);
            Require(server != INVALID_SOCKET, "Server accept failed");

            const std::vector<size_t> chunkSizes{2, 5, 7, 1, stream.size() - 15};
            std::thread sender([&]() {
                senderTid = GetCurrentThreadId();
                size_t offset = 0;
                for (size_t chunkSize : chunkSizes)
                {
                    std::vector<uint8_t> chunk(stream.begin() + offset, stream.begin() + offset + chunkSize);
                    sendChunks.push_back(chunk);
                    if (!TcpSocket::Send(client, stream.data() + offset, chunkSize))
                    {
                        senderOk.store(false);
                        return;
                    }
                    offset += chunkSize;
                    Sleep(15);
                }
            });

            try
            {
                received.push_back(ReceiveFrame(server));
                received.push_back(ReceiveFrame(server));
            }
            catch (...)
            {
                pendingError = std::current_exception();
            }
            sender.join();
            Require(senderOk.load(), "Fragmented sender failed");
        }
        catch (...)
        {
            if (!pendingError)
            {
                pendingError = std::current_exception();
            }
        }

        if (server != INVALID_SOCKET) TcpSocket::CloseSocket(server);
        if (client != INVALID_SOCKET) TcpSocket::CloseSocket(client);
        if (listener != INVALID_SOCKET) TcpSocket::CloseSocket(listener);
        TcpSocket::CleanupWinsock();
        if (pendingError)
        {
            std::rethrow_exception(pendingError);
        }
        Require(received.size() == 2, "Did not deliver exactly two frames");
        Require(sendChunks.size() == 5, "Unexpected send chunk count");

        std::ostringstream json;
        json << "{\"orchestration\": \"test adapter calls real TcpSocket::Recv for exact proxy-header and body lengths, then real CCtpMsgInBuffer accessors; CCtpProxyChannel and CCtpTransport were not executed\""
             << ", \"tcp_chunks_are_not_ctp_fragments\": true"
             << ", \"receiver_tid\": " << GetCurrentThreadId() << ", \"sender_tid\": " << senderTid
             << ", \"send_chunks\": [";
        for (size_t i = 0; i < sendChunks.size(); ++i)
        {
            if (i != 0) json << ',';
            json << "{\"index\": " << i << ", \"size\": " << sendChunks[i].size()
                 << ", \"hex\": \"" << Hex(sendChunks[i]) << "\"}";
        }
        json << "], \"expected_frame_hex\": [\"" << Hex(bytes1) << "\", \"" << Hex(bytes2) << "\"]"
             << ", \"received_frames\": [" << ReceivedJson(received[0], payload1) << ", " << ReceivedJson(received[1], payload2) << "]"
             << ", \"business_reassembly_verified\": false}";
        return json.str();
    });

    genesis::WriteResult(argv[1], "client_current_source_with_local_tcp", cases);
    for (const auto &item : cases)
    {
        if (!item.passed)
        {
            return 1;
        }
    }
    return 0;
}
