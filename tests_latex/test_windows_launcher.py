import sys, unittest
from pathlib import Path
from unittest.mock import patch
ROOT=Path(__file__).resolve().parents[1];sys.path.insert(0,str(ROOT/'tools/latex'))
import windows_launcher as launcher
class LauncherTests(unittest.TestCase):
    def test_fixed_command(self):
        cmd=launcher.registration_command(r'C:\Program Files\Python\python.exe',r'D:\Toan 2503\tools\latex\windows_launcher.py')
        self.assertEqual(cmd, r'"C:\Program Files\Python\python.exe" "D:\Toan 2503\tools\latex\windows_launcher.py" --launch')
        self.assertNotIn('%1',cmd)
    def test_existing_server_reused(self):
        with patch.object(launcher,'status',return_value={'app':'toan2503-local-latex'}),patch.object(launcher.subprocess,'Popen') as p,patch.object(launcher.webbrowser,'open') as w:
            launcher.launch();p.assert_not_called();w.assert_called_once_with(launcher.URL)
    def test_launch_fixed_admin(self):
        with patch.object(launcher,'status',return_value=None),patch.object(launcher.subprocess,'CREATE_NEW_CONSOLE',16,create=True),patch.object(launcher.subprocess,'Popen') as p:
            launcher.launch();p.assert_called_once_with([sys.executable,str(launcher.ADMIN)],cwd=launcher.ROOT,creationflags=16)
if __name__=='__main__':unittest.main()
