"""Accept only literal Steam metadata calls, never general Lua programs."""
import re

_NUMBER = r'[0-9]{1,20}'
_STRING = r'(?:"[0-9a-fA-F]+"|\'[0-9a-fA-F]+\')'
_NUMBER_TEXT = r'(?:' + _NUMBER + r'|"[0-9]{1,20}"|\'[0-9]{1,20}\')'
# addtoken(appid, "token") is the access token some games need before Steam
# hands out their depots (Don't Starve Together, for example). Rejecting it
# made the whole package fail to install.
_CALL = re.compile(
    r'(?:addappid\(\s*' + _NUMBER +
    r'(?:\s*,\s*[01](?:\s*,\s*' + _STRING + r')?)?\s*\)'
    r'|setManifestid\(\s*' + _NUMBER +
    r'\s*,\s*' + _NUMBER_TEXT +
    r'(?:\s*,\s*' + _NUMBER_TEXT + r')?\s*\)'
    r'|addtoken\(\s*' + _NUMBER + r'\s*,\s*' + _NUMBER_TEXT + r'\s*\))\s*;?')


def validate_lua(data):
    if len(data) > 2 * 1024 * 1024:
        raise ValueError('Lua demasiado grande')
    text = data.decode('utf-8-sig', errors='strict')
    for line in text.splitlines():
        line = line.strip()
        if not line or line.startswith('--'):
            if '[[' in line or '[=' in line:
                raise ValueError('Comentários Lua de bloco não permitidos')
            continue
        # Comment delimiters cannot occur inside the permitted literal alphabet.
        line = line.split('--', 1)[0].strip()
        if not _CALL.fullmatch(line):
            raise ValueError('Lua recusado: só são permitidas chamadas literais de metadados')
    return data
