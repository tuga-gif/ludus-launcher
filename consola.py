"""Escreve logs sem interromper a aplicação por erros de codificação.

Mascara emails e campos comuns de credenciais antes da escrita. Este módulo
é independente do backend para evitar imports circulares.
"""

import re
import sys

# Os logs podem ser partilhados com o suporte. Aplicar as máscaras antes da escrita.
_EMAIL = re.compile(r"\b([\w.+-]+)@([\w-]+\.[\w.-]+)\b")
_BEARER = re.compile(r'(?i)\bBearer\s+[^\s,;\"\'<>]+')
_SECRET = re.compile(r'''(?ix)(\b(?:access_token|refresh_token|password|client_secret|api_key|apikey|tk|x-ludus-token|x-adm-token)\b["']?\s*[:=]\s*["']?)[^\s&,"'<>}]+''')


def redact_secrets(text):
    text = _BEARER.sub('Bearer [REDACTED]', str(text))
    return _SECRET.sub(lambda match: match.group(1) + '[REDACTED]', text)


def _mask(match):
    name, domain = match.groups()
    # With one or two letters, showing the first and last is showing the entire
    # name. Then nothing remains.
    if len(name) <= 2:
        return "***@%s" % domain
    return "%s***%s@%s" % (name[0], name[-1], domain)


def mask_emails(text):
    """`joao.silva@gmail.com` -> `j***a@gmail.com`.

    Leaves the domain visible: support personnel need to know which service it
    is, and that doesn't identify anyone. What disappears is the name.
    """
    if not isinstance(text, str) or "@" not in text:
        return text
    return _EMAIL.sub(_mask, text)


def safe_print(*args, **kwargs):
    """Like `print`, but never raises exceptions due to encoding.

    Email addresses come out masked — see the note on `_EMAIL`.
    """
    args = tuple(mask_emails(redact_secrets(a)) for a in args)
    try:
        print(*args, **kwargs)
        sys.stdout.flush()
    except Exception:
        try:
            message = ' '.join(str(a) for a in args)
            print(message.encode('ascii', 'replace').decode('ascii'))
            sys.stdout.flush()
        except Exception:
            pass


def security_log(message):
    """Log a security decision, always with the same prefix.

    The `[SECURITY]` prefix is what allows filtering these lines in the middle
    of everything else — it's what you search for when you want to know what
    the app refused and why.
    """
    try:
        print("[SECURITY]", mask_emails(redact_secrets(message)))
    except Exception:
        pass
