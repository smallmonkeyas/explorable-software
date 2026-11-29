#include "logutils/include/CtpLog.h"

#include <cstdarg>

namespace Ctp
{
void Ctp_SetLogDirectory(const char *, const char *)
{
}

bool Ctp_GetLogDirectory(char *dirBuffer, int dirBufferSize, char *prefixBuffer, int prefixBufSize)
{
    if (dirBuffer != nullptr && dirBufferSize > 0)
    {
        dirBuffer[0] = '\0';
    }
    if (prefixBuffer != nullptr && prefixBufSize > 0)
    {
        prefixBuffer[0] = '\0';
    }
    return false;
}

void Ctp_SetMinLogLevel(CtpLogLevel)
{
}

void Ctp_SetLogFileMode(unsigned int)
{
}

int Ctp_LogPrint_Char(CtpLogType, CtpLogLevel, unsigned int, const char *, const char *, const char *, ...)
{
    return 0;
}

int Ctp_LogPrint_Wchar(CtpLogType, CtpLogLevel, unsigned int, const char *, const char *, const wchar_t *, ...)
{
    return 0;
}

int Ctp_LogPrintD_Char(CtpLogType, CtpLogLevel, unsigned int, const char *, const char *, int, const char *, const char *, ...)
{
    return 0;
}

int Ctp_LogPrintD_Wchar(CtpLogType, CtpLogLevel, unsigned int, const char *, const char *, int, const char *, const wchar_t *, ...)
{
    return 0;
}

bool Ctp_EnableCrashDump(const char *, const char *)
{
    return false;
}

bool Ctp_DisableCrashDump()
{
    return false;
}
}
