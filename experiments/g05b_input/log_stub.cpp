// Experiment-only link stub: all log levels, including errors, are discarded.
// main.cpp null/context checks are the diagnostics; this is not logutils execution.
#include "logutils/include/CtpLog.h"

extern "C" int Ctp_LogPrint_Char(Ctp::CtpLogType, Ctp::CtpLogLevel, unsigned int,
    const char *, const char *, const char *, ...)
{
    return 0;
}

extern "C" int Ctp_LogPrintD_Char(Ctp::CtpLogType, Ctp::CtpLogLevel, unsigned int,
    const char *, const char *, int, const char *, const char *, ...)
{
    return 0;
}
