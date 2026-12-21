// The host sends events to the page as JS text (emitParamChanged,
// emitStateRestored, emitEvent). A key or a body that holds a quote, a backslash
// or a control character must not break that text: the page would run nothing and
// the control would keep its old value. This test builds the same script the host
// builds, parses it back with a strict JS string-literal reader, and checks that
// the literal decodes to the original text and that the call closes with `);`.

#include "PluginWrapper/BridgeEmitScript.h"

#include <cstdio>
#include <cstdlib>
#include <fstream>
#include <string>
#include <string_view>
#include <vector>

// Node is the parser this test trusts for the JS text. CMake passes its path and
// the path of Tests/bridgeEmitScriptNodeCheck.mjs. Without Node the parser check
// cannot run, so the test fails: a silent SKIP would hide the missing check.
#ifndef BRIDGE_EMIT_NODE
#define BRIDGE_EMIT_NODE ""
#endif
#ifndef BRIDGE_EMIT_NODE_SCRIPT
#define BRIDGE_EMIT_NODE_SCRIPT ""
#endif

namespace
{

int gFailures = 0;

// One event the host would send, kept so Node can parse and run the real script.
struct EmitCase
{
    std::string kind;
    std::string first;
    std::string second;
    float value = 0.0f;
    std::string js;
};

std::vector<EmitCase> gCases;

void requireCheck(bool cond, const char* expr, int line)
{
    if (!cond)
    {
        std::fprintf(stderr, "CHECK FAILED (%d): %s\n", line, expr);
        ++gFailures;
    }
}

#define CHECK(cond) requireCheck((cond), #cond, __LINE__)

int hexDigit(char c)
{
    if (c >= '0' && c <= '9') return c - '0';
    if (c >= 'a' && c <= 'f') return c - 'a' + 10;
    if (c >= 'A' && c <= 'F') return c - 'A' + 10;
    return -1;
}

// Reads one JS double-quoted string literal at `pos` and decodes it. Fails on an
// unknown escape, an unterminated literal or a raw control character, which is
// what makes the script invalid JS.
bool parseStringLiteral(std::string_view src, std::size_t pos, std::string& out, std::size_t& end)
{
    out.clear();
    if (pos >= src.size() || src[pos] != '"') return false;
    std::size_t i = pos + 1;
    while (i < src.size())
    {
        const char c = src[i];
        if (c == '"') { end = i + 1; return true; }
        if (static_cast<unsigned char>(c) < 0x20u) return false; // raw control char: invalid
        if (c != '\\') { out += c; ++i; continue; }
        if (i + 1 >= src.size()) return false;
        const char e = src[i + 1];
        switch (e)
        {
            case '"':  out += '"';  i += 2; break;
            case '\\': out += '\\'; i += 2; break;
            case '/':  out += '/';  i += 2; break;
            case 'b':  out += '\b'; i += 2; break;
            case 'f':  out += '\f'; i += 2; break;
            case 'n':  out += '\n'; i += 2; break;
            case 'r':  out += '\r'; i += 2; break;
            case 't':  out += '\t'; i += 2; break;
            case 'u':
            {
                if (i + 5 >= src.size()) return false;
                int v = 0;
                for (int k = 0; k < 4; ++k)
                {
                    const int d = hexDigit(src[i + 2 + static_cast<std::size_t>(k)]);
                    if (d < 0) return false;
                    v = v * 16 + d;
                }
                if (v <= 0x7f) out += static_cast<char>(v); // this test only uses ASCII
                i += 6;
                break;
            }
            default: return false;
        }
    }
    return false;
}

// A JS number as std::to_string writes it: digits, one dot, an optional sign.
bool isJsNumber(std::string_view s)
{
    if (s.empty()) return false;
    bool digit = false;
    for (char c : s)
    {
        if (c >= '0' && c <= '9') { digit = true; continue; }
        if (c == '.' || c == '-' || c == '+' || c == 'e' || c == 'E') continue;
        return false;
    }
    return digit;
}

void checkParamChanged(std::string_view key)
{
    const std::string js = abd::plugin::bridgeEmitParamChangedJs(key, 1.0f);
    gCases.push_back({"paramChanged", std::string(key), std::string(), 1.0f, js});
    const std::string_view prefix = "window.__ABD_BRIDGE_HOST__?.paramChanged(";
    CHECK(js.rfind(prefix, 0) == 0);
    std::string lit;
    std::size_t end = 0;
    const bool parsed = parseStringLiteral(js, prefix.size(), lit, end);
    CHECK(parsed);
    if (!parsed) return;
    CHECK(lit == key);
    const std::string_view tail(js.data() + end, js.size() - end);
    CHECK(!tail.empty() && tail.front() == ',');
    CHECK(tail.size() > 3 && tail.substr(tail.size() - 2) == ");");
    const std::string_view number = tail.substr(1, tail.size() - 3);
    CHECK(isJsNumber(number));
}

void checkStateRestored(std::string_view json)
{
    const std::string js = abd::plugin::bridgeEmitStateRestoredJs(json);
    gCases.push_back({"stateRestored", std::string(json), std::string(), 0.0f, js});
    const std::string_view prefix = "window.__ABD_BRIDGE_HOST__?.stateRestored(JSON.parse(";
    CHECK(js.rfind(prefix, 0) == 0);
    std::string lit;
    std::size_t end = 0;
    const bool parsed = parseStringLiteral(js, prefix.size(), lit, end);
    CHECK(parsed);
    if (!parsed) return;
    CHECK(lit == json);
    CHECK(std::string_view(js.data() + end, js.size() - end) == "));");
}

void checkEvent(std::string_view name, std::string_view payload)
{
    const std::string js = abd::plugin::bridgeEmitEventJs(name, payload);
    gCases.push_back({"event", std::string(name), std::string(payload), 0.0f, js});
    const std::string_view prefix = "window.__ABD_BRIDGE_HOST__?.event(";
    CHECK(js.rfind(prefix, 0) == 0);
    std::string nameLit;
    std::size_t end = 0;
    const bool parsedName = parseStringLiteral(js, prefix.size(), nameLit, end);
    CHECK(parsedName);
    if (!parsedName) return;
    CHECK(nameLit == name);
    const std::string_view mid(js.data() + end, js.size() - end);
    CHECK(mid.size() > 12 && mid.rfind(",JSON.parse(", 0) == 0);
    const std::string_view jsonPrefix = ",JSON.parse(";
    std::string payloadLit;
    std::size_t end2 = 0;
    const bool parsedPayload = parseStringLiteral(js, end + jsonPrefix.size(), payloadLit, end2);
    CHECK(parsedPayload);
    if (!parsedPayload) return;
    CHECK(payloadLit == payload);
    CHECK(std::string_view(js.data() + end2, js.size() - end2) == "));");
}

// Writes one JSON line per case for the Node checker: the kind of call, the
// original values and the exact script the host would send.
bool dumpCases(const char* path)
{
    std::ofstream out(path, std::ios::binary | std::ios::trunc);
    if (!out) return false;
    for (const auto& c : gCases)
    {
        out << "{\"kind\":\"" << c.kind
            << "\",\"first\":\"" << abd::plugin::jsonEscape(c.first)
            << "\",\"second\":\"" << abd::plugin::jsonEscape(c.second)
            << "\",\"value\":" << c.value
            << ",\"js\":\"" << abd::plugin::jsonEscape(c.js) << "\"}\n";
    }
    return out.good();
}

// Parses and runs every script with Node (vm.Script). The hand-written reader
// above is not a JS parser; this one is.
void runNodeCheck()
{
    const std::string node = BRIDGE_EMIT_NODE;
    const std::string script = BRIDGE_EMIT_NODE_SCRIPT;
    if (node.empty() || script.empty())
    {
        std::fprintf(stderr,
                     "CHECK FAILED: bridgeEmitScriptNodeCheck necesita node y no se encontro. "
                     "Instala Node o pasa -DABD_NODE_EXECUTABLE=<ruta a node> al configurar CMake.\n");
        ++gFailures;
        return;
    }
    const std::string cases = "bridge_emit_cases.ndjson";
    if (!dumpCases(cases.c_str()))
    {
        std::fprintf(stderr, "CHECK FAILED: no se pudo escribir %s\n", cases.c_str());
        ++gFailures;
        return;
    }
    std::string cmd = "\"" + node + "\" \"" + script + "\" \"" + cases + "\"";
#ifdef _WIN32
    // cmd.exe drops the first and the last quote of the line, so the whole command
    // goes wrapped in one more pair. Without this, node never starts.
    cmd = "\"" + cmd + "\"";
#endif
    const int rc = std::system(cmd.c_str());
    std::remove(cases.c_str());
    if (rc != 0)
    {
        std::fprintf(stderr, "CHECK FAILED: bridgeEmitScriptNodeCheck fallo con node (codigo %d): %s\n", rc, cmd.c_str());
        ++gFailures;
    }
}

} // namespace

int main()
{
    std::setvbuf(stdout, nullptr, _IONBF, 0);

    // A key with quotes, a backslash, a real newline and a control character.
    checkParamChanged("key_mode");
    checkParamChanged("he said \"x\"");
    checkParamChanged("C:\\ABD\\patch");
    checkParamChanged("both \" and \\ mixed");
    checkParamChanged("line\nbreak\tand\ttab");
    checkParamChanged(std::string("ctrl") + '\x01' + "char");
    checkParamChanged("comillas \" y barra \\ juntas");
    checkParamChanged("acaba en barra \\");
    checkParamChanged("no ascii: \xC3\xB1 y flecha \xE2\x86\x92");

    // Whole-state JSON with escaped quotes and Windows paths.
    checkStateRestored(R"({"presetName":"a\"b","bytes":[1,2]})");
    checkStateRestored(R"({"dir":"C:\\ABD\\banks","note":"say \"hi\""})");
    checkStateRestored("{\"line\":\"one\\ntwo\"}");
    checkStateRestored(R"({"q":"a\"b","p":"C:\\x\\y","tail":"z\\"})");

    // Named event with a JSON body.
    checkEvent("onParamChanged", R"({"key":"sat_type","value":7})");
    checkEvent("on \"X\"\\Y", R"({"msg":"q\"q","path":"C:\\a"})");
    checkEvent("ev \"q\" \\", R"({"msg":"one\ntwo","tail":"z\\"})");

    // The old shape (raw concatenation without escape) must not decode to the
    // key, so the checks above cannot pass on a script that is not valid.
    {
        const std::string_view prefix = "window.__ABD_BRIDGE_HOST__?.paramChanged(";
        const std::string broken = std::string(prefix) + "\"he said \"x\"\",1);";
        std::string lit;
        std::size_t end = 0;
        const bool parsed = parseStringLiteral(broken, prefix.size(), lit, end);
        CHECK(parsed);
        if (parsed) CHECK(lit != "he said \"x\"");
    }

    runNodeCheck();

    if (gFailures == 0)
    {
        std::printf("[PASS] BridgeEmitScriptTest (escapes keep the JS valid)\n");
        return 0;
    }
    std::printf("[FAIL] BridgeEmitScriptTest: %d fallo(s)\n", gFailures);
    return 1;
}
