#ifndef GENESIS_HARNESS_COMMON_H
#define GENESIS_HARNESS_COMMON_H

#include <cstdint>
#include <fstream>
#include <iomanip>
#include <sstream>
#include <stdexcept>
#include <string>
#include <vector>

namespace genesis
{
inline void Require(bool condition, const std::string &message)
{
    if (!condition)
    {
        throw std::runtime_error(message);
    }
}

inline std::string Hex(const uint8_t *data, size_t size)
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

inline std::string Hex(const std::vector<uint8_t> &data)
{
    return Hex(data.data(), data.size());
}

inline std::string HexPrefixSuffix(const std::vector<uint8_t> &data, size_t edge = 16)
{
    if (data.size() <= edge * 2)
    {
        return Hex(data);
    }
    return Hex(data.data(), edge) + " ... " + Hex(data.data() + data.size() - edge, edge);
}

inline std::string JsonEscape(const std::string &value)
{
    std::ostringstream out;
    for (unsigned char ch : value)
    {
        switch (ch)
        {
        case '\\': out << "\\\\"; break;
        case '"': out << "\\\""; break;
        case '\n': out << "\\n"; break;
        case '\r': out << "\\r"; break;
        case '\t': out << "\\t"; break;
        default:
            if (ch < 0x20)
            {
                out << "\\u" << std::hex << std::setw(4) << std::setfill('0') << static_cast<unsigned int>(ch);
            }
            else
            {
                out << static_cast<char>(ch);
            }
        }
    }
    return out.str();
}

struct Case
{
    std::string name;
    bool passed;
    std::string detailsJson;
};

inline void AddCase(std::vector<Case> &cases, const std::string &name, const std::string &detailsJson)
{
    cases.push_back({name, true, detailsJson});
}

inline void WriteResult(const std::string &path, const std::string &harness, const std::vector<Case> &cases)
{
    size_t passed = 0;
    for (const auto &item : cases)
    {
        passed += item.passed ? 1U : 0U;
    }

    std::ofstream out(path, std::ios::binary | std::ios::trunc);
    Require(out.good(), "Cannot open result file: " + path);
    out << "{\n  \"schema_version\": \"genesis.protocol-result.v1\",\n";
    out << "  \"execution_class\": \"real_component\",\n";
    out << "  \"harness\": \"" << JsonEscape(harness) << "\",\n";
    out << "  \"cases\": [\n";
    for (size_t i = 0; i < cases.size(); ++i)
    {
        const auto &item = cases[i];
        out << "    {\"name\": \"" << JsonEscape(item.name) << "\", \"passed\": " << (item.passed ? "true" : "false")
            << ", \"details\": " << item.detailsJson << "}";
        if (i + 1 != cases.size())
        {
            out << ',';
        }
        out << '\n';
    }
    out << "  ],\n  \"summary\": {\"total\": " << cases.size() << ", \"passed\": " << passed
        << ", \"failed\": " << (cases.size() - passed) << "}\n}\n";
    Require(out.good(), "Failed while writing result file: " + path);
}

template <typename Fn>
inline void RunCase(std::vector<Case> &cases, const std::string &name, Fn fn)
{
    try
    {
        cases.push_back({name, true, fn()});
    }
    catch (const std::exception &error)
    {
        cases.push_back({name, false, std::string("{\"error\": \"") + JsonEscape(error.what()) + "\"}"});
    }
}
}

#endif
