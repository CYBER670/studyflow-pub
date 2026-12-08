/* StudyFlow.exe - starts StudyFlow quietly and opens it.
 * It simply runs StudyFlow.vbs from the same folder (which starts the server and the
 * Excel updater in the background and opens the site), so there is one launcher to maintain.
 * Built as a Windows GUI program, so no console window ever appears. */
#define UNICODE
#define _UNICODE
#include <windows.h>
#include <shellapi.h>
#include <wchar.h>

int WINAPI wWinMain(HINSTANCE hInst, HINSTANCE hPrev, PWSTR cmdLine, int nShow) {
    wchar_t exePath[MAX_PATH * 4];
    wchar_t dir[MAX_PATH * 4];
    wchar_t vbs[MAX_PATH * 4];
    wchar_t args[MAX_PATH * 4 + 8];
    wchar_t wscript[MAX_PATH];

    DWORD n = GetModuleFileNameW(NULL, exePath, MAX_PATH * 4);
    if (n == 0 || n >= MAX_PATH * 4) {
        MessageBoxW(NULL, L"StudyFlow could not find its own folder.", L"StudyFlow", MB_ICONERROR);
        return 1;
    }
    wcscpy(dir, exePath);
    wchar_t *slash = wcsrchr(dir, L'\\');
    if (slash) *slash = L'\0';

    _snwprintf(vbs, MAX_PATH * 4, L"%ls\\StudyFlow.vbs", dir);
    if (GetFileAttributesW(vbs) == INVALID_FILE_ATTRIBUTES) {
        MessageBoxW(NULL,
            L"StudyFlow.vbs was not found next to StudyFlow.exe.\n\n"
            L"Keep StudyFlow.exe inside the Study AI 2.0 folder. To put it on the taskbar, "
            L"pin it (or a shortcut to it) instead of moving it.",
            L"StudyFlow", MB_ICONWARNING);
        return 1;
    }

    UINT w = GetSystemDirectoryW(wscript, MAX_PATH);
    if (w == 0 || w >= MAX_PATH - 20) wcscpy(wscript, L"wscript.exe");
    else wcscat(wscript, L"\\wscript.exe");

    _snwprintf(args, MAX_PATH * 4 + 8, L"//nologo \"%ls\"", vbs);

    HINSTANCE r = ShellExecuteW(NULL, L"open", wscript, args, dir, SW_HIDE);
    if ((INT_PTR)r <= 32) {
        MessageBoxW(NULL, L"StudyFlow could not start Windows Script Host (wscript.exe).",
                    L"StudyFlow", MB_ICONERROR);
        return 1;
    }
    return 0;
}
