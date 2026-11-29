#include "CCtpMsgOutBuffer.h"

#define MSG_OUT_BUFFER_TAG "MSG_OUT_BUFFER"

// 最大消息分片大小
const uint32_t MAX_MSG_BUFFER_SEGMENT_SIZE = 65535;

std::shared_ptr<CCtpMsgOutBuffer> CCtpMsgOutBuffer::CreateCtpMsgOutBuffer(uint16_t msgtype, uint32_t msgSize, const uint8_t *msgData)
{
    if (msgSize > MAX_MSG_SIZE)
    {
        CTP_LOG_CHAR_ERROR(MSG_OUT_BUFFER_TAG, "Msg size %u exceeds max size %u", msgSize, MAX_MSG_SIZE);
        return nullptr;
    }
    return std::shared_ptr<CCtpMsgOutBuffer>(new CCtpMsgOutBuffer(msgtype, msgSize, msgData));
}

CCtpMsgOutBuffer::Ptr CCtpMsgOutBuffer::CreateCtpMsgOutBuffer(const ProxyProtolHeader &proxyHeader)
{
    if (proxyHeader.data_len > MAX_MSG_SIZE)
    {
        CTP_LOG_CHAR_ERROR(MSG_OUT_BUFFER_TAG, "Proxy header size %u exceeds max size %u", proxyHeader.data_len, MAX_MSG_SIZE);
        return nullptr;
    }
    return CCtpMsgOutBuffer::Ptr(new CCtpMsgOutBuffer(proxyHeader));
}

CCtpMsgOutBuffer::Ptr CCtpMsgOutBuffer::CreateCtpMsgOutBuffer(const uint8_t *data, uint32_t len)
{
    // NOTE&FIXME: 仅用于内部传递自定义数据，不做最大分片大小65535校验。当前只做最大消息缓冲区校验，后续考虑优雅设计内部自定义消息结构
    if (len > MAX_MSG_BUFFER_SIZE)
    {
        CTP_LOG_CHAR_ERROR(MSG_OUT_BUFFER_TAG, "Data size %u exceeds max size %u", len, MAX_MSG_BUFFER_SIZE);
        return nullptr;
    }
    return std::shared_ptr<CCtpMsgOutBuffer>(new CCtpMsgOutBuffer(data, len));
}

std::vector<CCtpMsgOutBuffer::Ptr> CCtpMsgOutBuffer::CreateCtpMsgOutBuffer(uint8_t cmd, uint8_t id, uint16_t msgType, uint32_t msgSize, const uint8_t *msgData)
{
    std::vector<CCtpMsgOutBuffer::Ptr> segments;
    if (msgSize == 0 || !msgData)
    {
        CTP_LOG_CHAR_WARN(MSG_OUT_BUFFER_TAG, "Invalid msg size or data, msgSize: %u", msgSize);
        return segments;
    }

    // 计算第一个分片最大数据大小（包含ctp header）
    uint32_t firstSegDataSize = MAX_MSG_BUFFER_SEGMENT_SIZE - CTP_HEADER_SIZE;
    // 计算分片数量
    uint32_t remainingSize = msgSize;
    uint32_t offset = 0;
    uint32_t segIndex = 0;

    // 生成统一的消息序列号
    uint64_t serial = GetNextSerial();

    while (remainingSize > 0)
    {
        // 计算当前分片数据大小
        uint16_t segDataSize = static_cast<uint16_t>(std::min(remainingSize, MAX_MSG_BUFFER_SEGMENT_SIZE));
        // 第一个分片包含Ctp header，需单独处理
        if (segIndex == 0)
        {
            segDataSize = static_cast<uint16_t>(std::min(firstSegDataSize, remainingSize));
        }

        // 创建分片缓冲区
        CCtpMsgOutBuffer::Ptr buffer = CCtpMsgOutBuffer::Ptr(new CCtpMsgOutBuffer());
        if (!buffer)
        {
            CTP_LOG_CHAR_ERROR(MSG_OUT_BUFFER_TAG, "Failed to create output buffer");
            return segments;
        }

        size_t bufferSize = PROXY_HEADER_SIZE + segDataSize;
        // 第一个分片：Proxy header + Ctp Header + Data
        if (segIndex == 0)
        {
            bufferSize = PROXY_HEADER_SIZE + CTP_HEADER_SIZE + segDataSize;
        }
        buffer->m_msgOutBufferSize = bufferSize;
        buffer->m_msgOutBuffer = new(std::nothrow) uint8_t[bufferSize];
        if (!buffer->m_msgOutBuffer)
        {
            CTP_LOG_CHAR_ERROR(MSG_OUT_BUFFER_TAG, "Failed to allocate memory for output buffer");
            return segments;
        }
        std::memset(buffer->m_msgOutBuffer, 0, bufferSize);

        // 构建Proxy header
        ProxyProtolHeader *proxyHeader = reinterpret_cast<ProxyProtolHeader *>(buffer->m_msgOutBuffer);
        proxyHeader->cmd = cmd;
        proxyHeader->id = id;
        proxyHeader->data_len = static_cast<uint16_t>(bufferSize - PROXY_HEADER_SIZE);
        buffer->m_hasProxyHeader = true;
        buffer->m_proxyBodyReady = true;
        buffer->m_hasCtpHeader = false;
        buffer->m_ctpBodyReady = false;

        // 构建分片数据
        if (segIndex == 0)
        {
            CtpDataHeader *ctpHeader = reinterpret_cast<CtpDataHeader *>(buffer->m_msgOutBuffer + PROXY_HEADER_SIZE);
            ctpHeader->serial = serial;
            ctpHeader->type = msgType;   // Ctp消息类型
            ctpHeader->size = msgSize;   // Ctp消息大小
            ctpHeader->sub_list = 0;     // 预留，默认0
            ctpHeader->is_encrypted = 0; // 是否加密，默认0

            buffer->m_hasCtpHeader = true;
            buffer->m_ctpBodyReady = true;

            memcpy(buffer->m_msgOutBuffer + PROXY_HEADER_SIZE + CTP_HEADER_SIZE,
                   msgData + offset, segDataSize);
        }
        else
        {
            memcpy(buffer->m_msgOutBuffer + PROXY_HEADER_SIZE, msgData + offset, segDataSize);
        }

        segments.push_back(buffer);
        // 更新数据偏移和剩余大小
        offset += segDataSize;
        remainingSize -= segDataSize;
        segIndex++;
    }

    return segments;
}

 std::vector<CCtpMsgOutBuffer::Ptr> CCtpMsgOutBuffer::CreateCtpMsgOutBuffer(uint8_t cmd, uint8_t id, uint32_t msgSize, const uint8_t *msgData)
 {
    std::vector<CCtpMsgOutBuffer::Ptr> segments;
    if (msgSize == 0 || !msgData)
    {
        CTP_LOG_CHAR_WARN(MSG_OUT_BUFFER_TAG, "Invalid msg size or data, msgSize: %u", msgSize);
        return segments;
    }

    uint32_t offset = 0;
    uint32_t remainingSize = msgSize;
    while (remainingSize > 0)
    {
        uint32_t segDataSize = std::min(remainingSize, MAX_MSG_BUFFER_SEGMENT_SIZE);
        // 创建分片缓冲区
        CCtpMsgOutBuffer::Ptr buffer = CCtpMsgOutBuffer::Ptr(new CCtpMsgOutBuffer());
        if (!buffer)
        {
            CTP_LOG_CHAR_ERROR(MSG_OUT_BUFFER_TAG, "Failed to create output buffer");
            return segments;
        }
        // 分配内存并初始化
        size_t bufferSize = PROXY_HEADER_SIZE + segDataSize;
        buffer->m_msgOutBufferSize = bufferSize;
        buffer->m_msgOutBuffer = new(std::nothrow) uint8_t[bufferSize];
        if (!buffer->m_msgOutBuffer)
        {
            CTP_LOG_CHAR_ERROR(MSG_OUT_BUFFER_TAG, "Failed to allocate memory for output buffer, bufferSize: %zu", bufferSize);
            return segments;
        }
        std::memset(buffer->m_msgOutBuffer, 0, bufferSize);

        // 构建Proxy header
        ProxyProtolHeader *proxyHeader = reinterpret_cast<ProxyProtolHeader *>(buffer->m_msgOutBuffer);
        proxyHeader->cmd = cmd;
        proxyHeader->id = id;
        proxyHeader->data_len = static_cast<uint16_t>(segDataSize);
        buffer->m_hasProxyHeader = true;
        buffer->m_proxyBodyReady = true;
        buffer->m_hasCtpHeader = false;
        buffer->m_ctpBodyReady = false;
        // 复制数据到分片缓冲区
        memcpy(buffer->m_msgOutBuffer + PROXY_HEADER_SIZE, msgData + offset, segDataSize);
        segments.push_back(buffer);
        // 更新数据偏移和剩余大小
        offset += segDataSize;
        remainingSize -= segDataSize;
    }

    return segments;
 }

CCtpMsgOutBuffer::CCtpMsgOutBuffer(uint16_t msgtype, uint32_t msgSize, const uint8_t *msgData)
    : m_hasCtpHeader(true), m_hasProxyHeader(false), m_proxyBodyReady(true), m_ctpBodyReady(true), m_msgOutBufferSize(PROXY_HEADER_SIZE + CTP_HEADER_SIZE + msgSize), m_msgOutBuffer(new uint8_t[m_msgOutBufferSize])
{
    std::memset(m_msgOutBuffer, 0, m_msgOutBufferSize);

    CtpDataHeader *ctpHeader = reinterpret_cast<CtpDataHeader *>(m_msgOutBuffer + PROXY_HEADER_SIZE);
    ctpHeader->serial = GetNextSerial();
    ctpHeader->type = msgtype;
    ctpHeader->size = msgSize;
    ctpHeader->sub_list = 0;
    ctpHeader->is_encrypted = 0;

    if (msgSize > 0 && msgData != nullptr)
    {
        std::memcpy(reinterpret_cast<uint8_t *>(ctpHeader) + CTP_HEADER_SIZE, msgData, msgSize);
    }
}

CCtpMsgOutBuffer::CCtpMsgOutBuffer()
    : m_hasProxyHeader(false), m_hasCtpHeader(false), m_proxyBodyReady(false), m_ctpBodyReady(false), m_msgOutBufferSize(0), m_msgOutBuffer(nullptr)
{
}

CCtpMsgOutBuffer::CCtpMsgOutBuffer(const ProxyProtolHeader &proxyHeader)
    : m_hasProxyHeader(true), m_hasCtpHeader(false), m_proxyBodyReady(false), m_ctpBodyReady(false), m_msgOutBufferSize(PROXY_HEADER_SIZE + proxyHeader.data_len), m_msgOutBuffer(new uint8_t[m_msgOutBufferSize])
{
    std::memset(m_msgOutBuffer, 0, m_msgOutBufferSize);
    std::memcpy(m_msgOutBuffer, &proxyHeader, PROXY_HEADER_SIZE);
}

CCtpMsgOutBuffer::CCtpMsgOutBuffer(const uint8_t *data, uint32_t len)
    : m_hasProxyHeader(true), m_hasCtpHeader(false), m_proxyBodyReady(false), m_ctpBodyReady(false)
{
    m_msgOutBufferSize = len;
    m_msgOutBuffer = new uint8_t[m_msgOutBufferSize];
    std::memcpy(m_msgOutBuffer, data, m_msgOutBufferSize);
}

CCtpMsgOutBuffer::~CCtpMsgOutBuffer()
{
    if (m_msgOutBuffer)
    {
        delete[] m_msgOutBuffer;
        m_msgOutBuffer = nullptr;
    }
}

const uint8_t *CCtpMsgOutBuffer::GetData()
{
    std::lock_guard<std::mutex> lock(m_mutex);
    if (m_hasProxyHeader)
        return m_msgOutBuffer;

    return m_msgOutBuffer + PROXY_HEADER_SIZE;
}

const uint32_t CCtpMsgOutBuffer::GetDataSize()
{
    std::lock_guard<std::mutex> lock(m_mutex);
    if (m_hasProxyHeader)
        return m_msgOutBufferSize;

    return m_msgOutBufferSize - PROXY_HEADER_SIZE;
}

const uint8_t *CCtpMsgOutBuffer::GetProxyBody()
{
    std::lock_guard<std::mutex> lock(m_mutex);
    if (m_hasProxyHeader && m_proxyBodyReady)
    {
        const size_t requiredSize = PROXY_HEADER_SIZE;
        if (requiredSize >= m_msgOutBufferSize)
        {
            return nullptr;
        }
        return m_msgOutBuffer + requiredSize;
    }
    return nullptr;
}

uint8_t *CCtpMsgOutBuffer::GetProxyBodyBuffer()
{
    std::lock_guard<std::mutex> lock(m_mutex);
    if (m_hasProxyHeader)
    {
        const size_t requiredSize = PROXY_HEADER_SIZE;
        if (m_msgOutBufferSize <= requiredSize)
        {
            return nullptr;
        }
        m_hasCtpHeader = true;
        m_proxyBodyReady = true;
        m_ctpBodyReady = true;
        std::memset(m_msgOutBuffer + requiredSize, 0, m_msgOutBufferSize - requiredSize);
        return m_msgOutBuffer + requiredSize;
    }
    return nullptr;
}

const uint8_t *CCtpMsgOutBuffer::GetCtpBody()
{
    std::lock_guard<std::mutex> lock(m_mutex);
    if (m_hasCtpHeader && m_ctpBodyReady)
    {
        const size_t requiredSize = PROXY_HEADER_SIZE + CTP_HEADER_SIZE;
        if (requiredSize >= m_msgOutBufferSize)
        {
            return nullptr;
        }
        return m_msgOutBuffer + requiredSize;
    }
    return nullptr;
}

uint8_t *CCtpMsgOutBuffer::GetCtpBodyBuffer()
{
    std::lock_guard<std::mutex> lock(m_mutex);
    if (m_hasCtpHeader)
    {
        const size_t requiredSize = PROXY_HEADER_SIZE + CTP_HEADER_SIZE;
        if (m_msgOutBufferSize <= requiredSize)
        {
            return nullptr;
        }
        m_ctpBodyReady = true;
        std::memset(m_msgOutBuffer + requiredSize, 0, m_msgOutBufferSize - requiredSize);
        return m_msgOutBuffer + requiredSize;
    }
    return nullptr;
}

const ProxyProtolHeader *CCtpMsgOutBuffer::GetProxyHeader()
{
    std::lock_guard<std::mutex> lock(m_mutex);
    if (m_hasProxyHeader)
    {
        const size_t requiredSize = PROXY_HEADER_SIZE;
        if (m_msgOutBufferSize >= PROXY_HEADER_SIZE)
        {
            return reinterpret_cast<const ProxyProtolHeader *>(m_msgOutBuffer);
        }
    }
    else
    {
    }
    return nullptr;
}

const CtpDataHeader *CCtpMsgOutBuffer::GetCtpHeader()
{
    std::lock_guard<std::mutex> lock(m_mutex);
    if (m_hasCtpHeader)
    {
        const size_t requiredSize = PROXY_HEADER_SIZE + CTP_HEADER_SIZE;
        if (m_msgOutBufferSize >= requiredSize)
        {
            return reinterpret_cast<const CtpDataHeader *>(m_msgOutBuffer + PROXY_HEADER_SIZE);
        }
    }
    else
    {
    }

    return nullptr;
}

bool CCtpMsgOutBuffer::AddProxyHeader(uint8_t cmd, uint8_t id, uint16_t data_len)
{
    std::lock_guard<std::mutex> lock(m_mutex);
    if (m_hasProxyHeader)
    {
        return false;
    }

    const size_t requiredSize = PROXY_HEADER_SIZE;
    if (m_msgOutBufferSize >= requiredSize)
    {
        ProxyProtolHeader *proxyHeader = reinterpret_cast<ProxyProtolHeader *>(m_msgOutBuffer);
        proxyHeader->cmd = cmd;
        proxyHeader->id = id;
        proxyHeader->data_len = data_len;
        m_hasProxyHeader = true;
        return true;
    }
    return false;
}

bool CCtpMsgOutBuffer::RemoveProxyHeader()
{
    std::lock_guard<std::mutex> lock(m_mutex);
    if (m_hasProxyHeader)
    {
        std::memset(m_msgOutBuffer, 0, PROXY_HEADER_SIZE);
        m_hasProxyHeader = false;

        return true;
    }
    return false;
}

bool CCtpMsgOutBuffer::HasProxyHeader()
{
    std::lock_guard<std::mutex> lock(m_mutex);
    return m_hasProxyHeader;
}

uint64_t CCtpMsgOutBuffer::GetNextSerial()
{
    static std::atomic<uint64_t> serial{0};
    return ++serial;
}

CCtpMsgOutBufferArray::Ptr CCtpMsgOutBufferArray::CreateCtpMsgOutBufferArray(uint8_t cmd, uint8_t id, uint16_t msgtype, uint32_t msgSize, const uint8_t *msgData)
{
    CCtpMsgOutBufferArray::Ptr bufferArray = std::make_shared<CCtpMsgOutBufferArray>();
    bufferArray->AddSegments(CCtpMsgOutBuffer::CreateCtpMsgOutBuffer(cmd, id, msgtype, msgSize, msgData));
    return bufferArray;
}

CCtpMsgOutBufferArray::Ptr CCtpMsgOutBufferArray::CreateProxyMsgOutBufferArray(uint8_t cmd, uint8_t id, uint32_t msgSize, const uint8_t *msgData)
{
    CCtpMsgOutBufferArray::Ptr bufferArray = std::make_shared<CCtpMsgOutBufferArray>();
    bufferArray->AddSegments(CCtpMsgOutBuffer::CreateCtpMsgOutBuffer(cmd, id, msgSize, msgData));
    return bufferArray;
}

void CCtpMsgOutBufferArray::AddSegment(CCtpMsgOutBuffer::Ptr segment)
{
    m_segments.push_back(segment);
}

void CCtpMsgOutBufferArray::AddSegments(std::vector<CCtpMsgOutBuffer::Ptr> segments)
{
    m_segments.insert(m_segments.end(), segments.begin(), segments.end());
}