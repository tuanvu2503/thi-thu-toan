"""Per-user URL protocol launcher. No URL-supplied command or file is executed."""
import json
import subprocess
import sys
import webbrowser
from pathlib import Path
from urllib.request import urlopen

ROOT = Path(__file__).resolve().parents[2]
ADMIN = ROOT / 'tools' / 'latex' / 'admin.py'
KEY = r'Software\Classes\toan2503'
URL = 'http://127.0.0.1:8765/'
RUN_KEY = r'Software\Microsoft\Windows\CurrentVersion\Run'
RUN_NAME = 'MathStudioLocalLatex'


def registration_command(executable, script, action='--launch'):
    # Fixed paths, deliberately no %1 substitution. Never invoke cmd.exe with URI input.
    return subprocess.list2cmdline([str(executable), str(script), action])


def install():
    import winreg
    with winreg.CreateKey(winreg.HKEY_CURRENT_USER, KEY) as k:
        winreg.SetValueEx(k, '', 0, winreg.REG_SZ, 'URL:Toan 2503 Local LaTeX')
        winreg.SetValueEx(k, 'URL Protocol', 0, winreg.REG_SZ, '')
    with winreg.CreateKey(winreg.HKEY_CURRENT_USER, KEY + r'\shell\open\command') as k:
        winreg.SetValueEx(k, '', 0, winreg.REG_SZ, registration_command(Path(sys.executable).resolve(), Path(__file__).resolve()))
    print('Da cai dat loi mo Toan 2503 tu website cho tai khoan Windows nay.')
    print('Thu muc:', ROOT)
    print('Khong can quyen Administrator. Neu di chuyen thu muc, hay cai lai.')


def install_autostart():
    import winreg
    install()
    command = registration_command(Path(sys.executable).resolve(), Path(__file__).resolve(), '--background')
    # Windows Run values have a documented 260-character command limit.
    if len(command) > 260:
        raise SystemExit('Duong dan qua dai. Hay dat kho ma nguon trong D:\\GitHub\\thi-thu-toan.')
    with winreg.CreateKey(winreg.HKEY_CURRENT_USER, RUN_KEY) as k:
        winreg.SetValueEx(k, RUN_NAME, 0, winreg.REG_SZ, command)
    print('Da cai tu khoi dong cong cu khi dang nhap Windows. Khong mo tab trinh duyet.')
    background()


def remove_autostart():
    import winreg
    try:
        with winreg.OpenKey(winreg.HKEY_CURRENT_USER, RUN_KEY, 0, winreg.KEY_SET_VALUE) as k:
            winreg.DeleteValue(k, RUN_NAME)
    except FileNotFoundError:
        pass
    print('Da tat tu khoi dong. Cong cu dang chay khong bi dung.')


def uninstall():
    import winreg
    remove_autostart()
    for suffix in (r'\shell\open\command', r'\shell\open', r'\shell', ''):
        try:
            winreg.DeleteKey(winreg.HKEY_CURRENT_USER, KEY + suffix)
        except FileNotFoundError:
            pass
    print('Da go loi mo Toan 2503 tu website.')


def status():
    try:
        with urlopen(URL + 'api/status', timeout=0.6) as response:
            data = json.load(response)
        return data if isinstance(data, dict) and data.get('app') == 'toan2503-local-latex' else None
    except (OSError, ValueError):
        return None


def launch():
    current = status()
    if current:
        webbrowser.open(URL)
        return  # Existing converter/preview stays untouched.
    subprocess.Popen([sys.executable, str(ADMIN)], cwd=ROOT,
                     creationflags=subprocess.CREATE_NEW_CONSOLE)
    # The local server opens a browser tab when ready; works even if iframe is blocked.


def background():
    if status():
        print('Cong cu LaTeX dang chay.')
        return
    # Fixed local program, no incoming URL or commands. Keep a minimized console
    # so the teacher can inspect startup or compiler errors and stop it if needed.
    info = subprocess.STARTUPINFO()
    info.dwFlags |= subprocess.STARTF_USESHOWWINDOW
    info.wShowWindow = 7  # SW_SHOWMINNOACTIVE
    subprocess.Popen([sys.executable, str(ADMIN), '--no-browser'], cwd=ROOT,
                     creationflags=subprocess.CREATE_NEW_CONSOLE, startupinfo=info)


if __name__ == '__main__':
    if sys.platform != 'win32':
        raise SystemExit('Cong cu nay chi danh cho Windows.')
    # Only explicit install/uninstall from the local BAT files. All URI invocations
    # use a fixed --launch command and any extra arguments are ignored.
    action = sys.argv[1] if len(sys.argv) > 1 else '--launch'
    if action == '--install':
        install()
    elif action == '--install-autostart':
        install_autostart()
    elif action == '--remove-autostart':
        remove_autostart()
    elif action == '--background':
        background()
    elif action == '--uninstall':
        uninstall()
    elif action == '--launch':
        launch()
    else:
        raise SystemExit('Lenh khong hop le.')
