"""One-time, narrowly scoped OAuth grant for the configured theory folder.
No upload, delete, or database changes. Replace the cached token only after validation.
"""
import json
import os
import sys
import tempfile
from pathlib import Path

HOME = Path(os.environ.get('LOCALAPPDATA', str(Path.home() / '.config'))) / 'Toan2503'
SCOPE = ['https://www.googleapis.com/auth/drive.file']
TARGET = '1QhY1aOxxpCd_EK78Aqy9HIm5n21w5vuC'
FOLDER_MIME = 'application/vnd.google-apps.folder'
FIELDS = 'id,name,trashed,mimeType,capabilities(canAddChildren)'

class GrantError(Exception):
    pass

def folder_info(service, fid):
    return service.files().get(fileId=fid, fields=FIELDS, supportsAllDrives=True).execute()

def require_writable(service, fid):
    f = folder_info(service, fid)
    if (f.get('id') != fid or f.get('trashed') or f.get('mimeType') != FOLDER_MIME
            or not f.get('capabilities', {}).get('canAddChildren')):
        raise GrantError('Folder is not writable: ' + fid)
    return f

def identity(service):
    u = service.about().get(fields='user(permissionId,emailAddress)').execute().get('user', {})
    if not u.get('permissionId'):
        raise GrantError('Cannot verify Google account identity.')
    return u

def validate_new(old_user, service, root):
    if identity(service)['permissionId'] != old_user['permissionId']:
        raise GrantError('Wrong Google account. Existing token was not replaced.')
    require_writable(service, root)
    return require_writable(service, TARGET)

def atomic_write(path, text):
    tmp = None
    try:
        with tempfile.NamedTemporaryFile(mode='w', encoding='utf-8', dir=path.parent,
                                         prefix='.drive-token-', delete=False) as f:
            tmp = Path(f.name)
            f.write(text)
            f.flush()
            os.fsync(f.fileno())
        os.replace(tmp, path)
    finally:
        if tmp is not None and tmp.exists():
            tmp.unlink()

def main():
    from google.oauth2.credentials import Credentials
    from google.auth.transport.requests import Request
    from google_auth_oauthlib.flow import InstalledAppFlow
    from googleapiclient.discovery import build
    from googleapiclient.errors import HttpError
    token = HOME / 'drive-token.json'
    client = HOME / 'oauth-client.json'
    root_file = HOME / 'drive-folder.json'
    if not all(p.is_file() for p in (token, client, root_file)):
        raise GrantError('Existing Drive connection files not found. Do not delete any files; check the existing Drive setup.')
    root = json.loads(root_file.read_text(encoding='utf-8-sig'))['id']
    if not isinstance(root, str) or not root:
        raise GrantError('Existing exam folder ID is missing.')
    old = Credentials.from_authorized_user_file(str(token), SCOPE)
    if not old.valid:
        old.refresh(Request())
    old_service = build('drive', 'v3', credentials=old, cache_discovery=False)
    old_user = identity(old_service)
    require_writable(old_service, root)
    print('Current Google account:', old_user.get('emailAddress', '(not returned)'))
    print('Existing exam folder: OK')
    try:
        require_writable(old_service, TARGET)
    except HttpError as exc:
        if exc.resp.status not in (403, 404):
            raise
    except GrantError:
        raise GrantError('Target folder is visible but not writable. Ask the owner for Editor access before retrying.')
    else:
        print('SUCCESS: Existing connection already has access to the theory folder. Nothing changed.')
        return
    print('Choose the SAME Google account and the exact theory folder in Google Picker.')
    print('The app requests drive.file only, not full Drive access.')
    flow = InstalledAppFlow.from_client_secrets_file(str(client), SCOPE)
    new = flow.run_local_server(port=0, access_type='offline', prompt='consent',
                                trigger_onepick='true', allow_folder_selection='true',
                                file_ids=TARGET, include_granted_scopes='false',
                                authorization_prompt_message='',
                                success_message='Return to the Math Studio console to see the verification result.')
    if not new.refresh_token:
        raise GrantError('Google did not return an offline refresh token. Existing token was not replaced.')
    if new.granted_scopes is not None and set(new.granted_scopes) != set(SCOPE):
        raise GrantError('Unexpected OAuth scopes. Existing token was not replaced.')
    new_service = build('drive', 'v3', credentials=new, cache_discovery=False)
    f = validate_new(old_user, new_service, root)
    atomic_write(token, new.to_json())
    print('SUCCESS: Theory folder access granted:', f.get('name', TARGET))
    print('Existing exam folder: OK. No files uploaded or deleted.')

if __name__ == '__main__':
    try:
        main()
    except GrantError as e:
        print('ERROR:', e)
        sys.exit(1)
    except ImportError:
        print('ERROR: Google Drive Python libraries missing. Run CAI-GOOGLE-DRIVE.bat from the existing repository.')
        sys.exit(1)
    except Exception as e:
        # Do not print raw OAuth responses, URLs, credentials or tokens.
        status = getattr(getattr(e, 'resp', None), 'status', None)
        print('ERROR:', type(e).__name__, ('HTTP ' + str(status)) if status else '')
        print('Existing token was not intentionally replaced unless all checks passed. Check Picker API, account and folder access.')
        sys.exit(1)
