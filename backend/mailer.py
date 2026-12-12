"""
RoadWatch outgoing email (verification codes and sign-in codes).

Configured only through environment variables, so no credential is ever written in code:

    ROADWATCH_EMAIL_BACKEND   smtp (default) | file | memory
    ROADWATCH_SMTP_HOST       e.g. smtp.gmail.com, smtp.sendgrid.net, email-smtp.<region>.amazonaws.com
    ROADWATCH_SMTP_PORT       587 (STARTTLS, default) or 465 (SSL)
    ROADWATCH_SMTP_SECURITY   starttls | ssl | none. When not set: ssl for port 465, otherwise starttls
    ROADWATCH_SMTP_USER       SMTP user name
    ROADWATCH_SMTP_PASSWORD   SMTP password / app password / API key
    ROADWATCH_EMAIL_FROM      sender, e.g. "RoadWatch <no-reply@yourdomain.com>" (defaults to the SMTP user)
    ROADWATCH_SMTP_TIMEOUT    seconds, default 15

Backends:
    smtp    real delivery (production).
    file    development only: every message is written as an .eml file to ROADWATCH_DEV_OUTBOX
            (default backend/dev_outbox/). Nothing is printed, so codes never reach the logs.
    memory  automated tests: messages are kept in OUTBOX (a list) in this process.

Message bodies and codes are never logged. A failed send raises MailError with a generic message for the
user; the server log gets the reason (e.g. "SMTP login rejected") so the problem can be fixed.

Check the configuration from the backend folder (sends one real test email, no code in it):
    python mailer.py check                    show the email settings in use (no password)
    python mailer.py test you@example.com     send a test email and report exactly what went wrong
"""

from __future__ import annotations

import logging
import os
import smtplib
import socket
import ssl
import sys
import threading
import time
from email.message import EmailMessage
from email.utils import formataddr, make_msgid, parseaddr

HERE = os.path.dirname(os.path.abspath(__file__))
log = logging.getLogger("roadwatch.mailer")

OUTBOX: list[dict] = []          # memory backend only
_outbox_lock = threading.Lock()


class MailError(Exception):
    """The message could not be handed to the mail server. `reason` is safe for server logs (no secrets)."""

    def __init__(self, message: str, reason: str = ""):
        super().__init__(message)
        self.reason = reason or message


def mask(address: str) -> str:
    local, _, domain = (address or "").partition("@")
    return f"{local[:2]}•••@{domain}" if domain else "•••"


def backend() -> str:
    return (os.getenv("ROADWATCH_EMAIL_BACKEND") or "smtp").strip().lower()


def _sender() -> str:
    sender = (os.getenv("ROADWATCH_EMAIL_FROM") or os.getenv("ROADWATCH_SMTP_USER") or "").strip()
    if not sender:
        return formataddr(("RoadWatch", "no-reply@roadwatch.local"))
    name, addr = parseaddr(sender)
    return formataddr((name or "RoadWatch", addr)) if addr else sender


def smtp_settings() -> dict:
    """SMTP settings from the environment. The security mode follows the port when it is not set explicitly."""
    host = (os.getenv("ROADWATCH_SMTP_HOST") or "").strip()
    security = (os.getenv("ROADWATCH_SMTP_SECURITY") or "").strip().lower()
    port_text = (os.getenv("ROADWATCH_SMTP_PORT") or "").strip()
    try:
        port = int(port_text) if port_text else None
    except ValueError:
        port = None
    if not security:
        security = "ssl" if port == 465 else "starttls"
    if port is None:
        port = 465 if security == "ssl" else 587
    try:
        timeout = float(os.getenv("ROADWATCH_SMTP_TIMEOUT") or 15)
    except ValueError:
        timeout = 15.0
    return {"host": host, "port": port, "security": security, "user": (os.getenv("ROADWATCH_SMTP_USER") or "").strip(),
            "password": os.getenv("ROADWATCH_SMTP_PASSWORD") or "", "timeout": timeout}


def is_configured() -> bool:
    if backend() in ("file", "memory"):
        return True
    return bool(smtp_settings()["host"])


def outbox_dir() -> str:
    return os.getenv("ROADWATCH_DEV_OUTBOX") or os.path.join(HERE, "dev_outbox")


def describe() -> dict:
    """The email settings in use, safe to print: never the password."""
    kind = backend()
    info = {"backend": kind}
    if kind == "smtp":
        st = smtp_settings()
        info.update(host=st["host"] or None, port=st["port"], security=st["security"], user=st["user"] or None,
                    password_set=bool(st["password"]), sender=_sender())
        problems = []
        if not st["host"]:
            problems.append("ROADWATCH_SMTP_HOST is not set: sign-in codes cannot be emailed")
        if st["user"] and not st["password"]:
            problems.append("ROADWATCH_SMTP_PASSWORD is empty")
        if st["security"] not in ("starttls", "ssl", "none"):
            problems.append("ROADWATCH_SMTP_SECURITY must be starttls, ssl or none")
        if st["port"] == 465 and st["security"] == "starttls":
            problems.append("port 465 normally needs ROADWATCH_SMTP_SECURITY=ssl")
        if st["port"] == 587 and st["security"] == "ssl":
            problems.append("port 587 normally needs ROADWATCH_SMTP_SECURITY=starttls")
        if not (os.getenv("ROADWATCH_EMAIL_FROM") or st["user"]):
            problems.append("ROADWATCH_EMAIL_FROM is not set (most providers refuse an unknown sender)")
        info["problems"] = problems
    elif kind == "file":
        info.update(outbox=outbox_dir(), problems=["development mode: emails are SAVED to the outbox folder, "
                                                   "NOT sent (set ROADWATCH_EMAIL_BACKEND=smtp to send them)"])
    elif kind == "memory":
        info["problems"] = ["test mode: emails are kept in memory, NOT sent"]
    else:
        info["problems"] = [f"unknown ROADWATCH_EMAIL_BACKEND={kind!r} (use smtp or file)"]
    return info


def startup_report(env_loaded: list[str] | None = None, env_file: str | None = None) -> list[tuple[str, str]]:
    """(level, line) pairs describing where emails go. Printed by app.py when the server starts."""
    lines = []
    env_file = env_file or os.path.join(HERE, ".env")
    if os.path.isfile(env_file):
        lines.append(("info", f"Settings file {env_file}: {len(env_loaded or [])} value(s) loaded"
                              f"{' (' + ', '.join(env_loaded) + ')' if env_loaded else ''}."))
    else:
        lines.append(("warning", f"No settings file at {env_file} (copy .env.example to .env). Using environment "
                                 "variables and defaults only."))
    d = describe()
    if d["backend"] == "smtp":
        lines.append(("info", f"Email: SMTP {d['host'] or '(no host)'}:{d['port']} ({d['security']}), user "
                              f"{d['user'] or '(none)'}, password {'set' if d['password_set'] else 'NOT set'}, "
                              f"sender {d['sender']}."))
    elif d["backend"] == "file":
        lines.append(("warning", f"Email: development outbox {d['outbox']}"))
    for problem in d.get("problems", []):
        lines.append(("warning", f"Email: {problem}."))
    if d["backend"] == "smtp" and not d["problems"]:
        lines.append(("info", "Email: to test delivery now, run  python mailer.py test you@example.com"))
    return lines


def _build(to: str, subject: str, text: str, html: str | None) -> EmailMessage:
    msg = EmailMessage()
    msg["From"] = _sender()
    msg["To"] = to
    msg["Subject"] = subject
    msg["Message-ID"] = make_msgid(domain="roadwatch")
    msg.set_content(text)
    if html:
        msg.add_alternative(html, subtype="html")
    return msg


def _smtp_code(exc) -> str:
    code = getattr(exc, "smtp_code", None)
    if code is None and isinstance(exc, smtplib.SMTPRecipientsRefused):
        code = next((v[0] for v in exc.recipients.values()), None)
    return f" {code}" if code else ""


def _failure_reason(exc: Exception, st: dict) -> str:
    """A short explanation for the server log. Never includes the password, the message or a code."""
    where = f"{st['host']}:{st['port']} ({st['security']})"
    if isinstance(exc, smtplib.SMTPAuthenticationError):
        return (f"SMTP login rejected by {where}{_smtp_code(exc)}. Check ROADWATCH_SMTP_USER / ROADWATCH_SMTP_PASSWORD "
                "(Gmail and Outlook need an App Password, not the normal account password).")
    if isinstance(exc, smtplib.SMTPSenderRefused):
        return f"Sender refused{_smtp_code(exc)}. ROADWATCH_EMAIL_FROM must be an address this SMTP account may send as."
    if isinstance(exc, smtplib.SMTPRecipientsRefused):
        return f"Recipient address refused by the mail server{_smtp_code(exc)}."
    if isinstance(exc, smtplib.SMTPNotSupportedError):
        return f"{where}: the server does not support that security mode. Check ROADWATCH_SMTP_SECURITY / PORT."
    if isinstance(exc, ssl.SSLError):
        return (f"TLS handshake failed with {where}. Port 465 needs ROADWATCH_SMTP_SECURITY=ssl, "
                "port 587 needs starttls.")
    if isinstance(exc, socket.gaierror):
        return f"Mail server host {st['host']!r} not found. Check ROADWATCH_SMTP_HOST."
    if isinstance(exc, ConnectionRefusedError):
        return f"Connection refused by {where}. Check ROADWATCH_SMTP_HOST and ROADWATCH_SMTP_PORT."
    if isinstance(exc, (TimeoutError, socket.timeout)):
        return (f"Timed out connecting to {where}. A firewall/antivirus or network may block the port; "
                "check ROADWATCH_SMTP_PORT.")
    if isinstance(exc, smtplib.SMTPServerDisconnected):
        return f"{where} closed the connection{_smtp_code(exc)}. Often a wrong port/security combination."
    if isinstance(exc, smtplib.SMTPResponseException):
        return f"{where} refused the message{_smtp_code(exc)}."
    return f"{type(exc).__name__} while talking to {where}."


def _send_smtp(msg: EmailMessage) -> None:
    st = smtp_settings()
    if not st["host"]:
        reason = "ROADWATCH_SMTP_HOST is not set, so no email can be sent (see backend/.env.example)."
        log.error("RoadWatch email not sent: %s", reason)
        raise MailError("Email delivery is not configured on the server.", reason)
    if st["security"] not in ("starttls", "ssl", "none"):
        reason = f"ROADWATCH_SMTP_SECURITY={st['security']!r} is not one of starttls, ssl, none."
        log.error("RoadWatch email not sent: %s", reason)
        raise MailError("Email delivery is not configured correctly on the server.", reason)
    context = ssl.create_default_context()
    try:
        if st["security"] == "ssl":
            server = smtplib.SMTP_SSL(st["host"], st["port"], timeout=st["timeout"], context=context)
        else:
            server = smtplib.SMTP(st["host"], st["port"], timeout=st["timeout"])
        with server:
            server.ehlo()
            if st["security"] == "starttls":
                server.starttls(context=context)
                server.ehlo()
            if st["user"]:
                server.login(st["user"], st["password"])
            refused = server.send_message(msg)
            if refused:
                raise smtplib.SMTPRecipientsRefused(refused)
    except (smtplib.SMTPException, OSError) as exc:
        reason = _failure_reason(exc, st)
        log.error("RoadWatch email delivery failed: %s", reason)
        raise MailError("The email could not be sent. Please try again in a moment.", reason) from None


def _send_file(msg: EmailMessage) -> str:
    folder = outbox_dir()
    os.makedirs(folder, exist_ok=True)
    name = f"{time.strftime('%Y%m%d-%H%M%S')}-{int(time.time() * 1000) % 1000:03d}-{os.urandom(3).hex()}.eml"
    path = os.path.join(folder, name)
    with open(path, "wb") as f:
        f.write(bytes(msg))
    return path


def send(to: str, subject: str, text: str, html: str | None = None) -> None:
    """Send one message. Raises MailError when it cannot be delivered to the mail server."""
    msg = _build(to, subject, text, html)
    kind = backend()
    if kind == "memory":
        with _outbox_lock:
            OUTBOX.append({"to": to, "subject": subject, "text": text, "html": html})
        return
    if kind == "file":
        try:
            path = _send_file(msg)
        except OSError:
            raise MailError("The email could not be written to the development outbox.", "outbox not writable") from None
        # Loud on purpose: in this mode nothing reaches the inbox. (File name only; the code stays in the file.)
        log.warning("RoadWatch email NOT sent (ROADWATCH_EMAIL_BACKEND=file): %r for %s saved to %s",
                    subject, mask(to), path)
        return
    if kind != "smtp":
        reason = f"Unknown ROADWATCH_EMAIL_BACKEND={kind!r} (use smtp or file)."
        log.error("RoadWatch email not sent: %s", reason)
        raise MailError("Email delivery is not configured correctly on the server.", reason)
    _send_smtp(msg)
    log.info("RoadWatch email %r for %s accepted by %s.", subject, mask(to), smtp_settings()["host"])


# ── templates ─────────────────────────────────────────────────────────────

def _html(title: str, intro: str, code: str, minutes: int, link: str | None, footer: str) -> str:
    button = (
        f'<p style="margin:24px 0"><a href="{link}" style="background:#13294b;color:#fff;padding:12px 22px;'
        f'border-radius:999px;text-decoration:none;font-weight:600">Verify my email</a></p>'
        if link else ""
    )
    return f"""<!doctype html><html><body style="margin:0;background:#f7f5ef;font-family:Arial,Helvetica,sans-serif;color:#13294b">
<div style="max-width:480px;margin:0 auto;padding:32px 24px">
  <p style="font-weight:700;font-size:18px;margin:0 0 24px">Road<span style="color:#f28c28">Watch</span></p>
  <h1 style="font-size:20px;margin:0 0 12px">{title}</h1>
  <p style="font-size:14px;line-height:1.5;margin:0 0 20px">{intro}</p>
  <p style="font-size:32px;letter-spacing:8px;font-weight:700;background:#fff;border:1px solid #e3dfd3;
     border-radius:16px;padding:16px;text-align:center;margin:0">{code}</p>
  <p style="font-size:13px;color:#5b6477;margin:12px 0 0">This code expires in {minutes} minutes and works once.</p>
  {button}
  <p style="font-size:12px;color:#5b6477;line-height:1.5;margin:24px 0 0">{footer}</p>
</div></body></html>"""


def verification_email(name: str | None, code: str, link: str, minutes: int) -> tuple[str, str, str]:
    hello = f"Hi {name}," if name else "Hi,"
    subject = "Verify your RoadWatch email"
    text = (
        f"{hello}\n\nYour RoadWatch email verification code is: {code}\n\n"
        f"Or open this link to verify: {link}\n\n"
        f"The code and link expire in {minutes} minutes and work once.\n"
        "If you did not create a RoadWatch account, ignore this email.\n"
    )
    html = _html("Confirm your email address", f"{hello} enter this code in RoadWatch to activate your account.",
                 code, minutes, link, "If you did not create a RoadWatch account, you can ignore this email.")
    return subject, text, html


def login_code_email(name: str | None, code: str, minutes: int) -> tuple[str, str, str]:
    hello = f"Hi {name}," if name else "Hi,"
    subject = "Your RoadWatch sign-in code"
    text = (
        f"{hello}\n\nYour RoadWatch sign-in code is: {code}\n\n"
        f"It expires in {minutes} minutes and works once. Never share it with anyone.\n"
        "If you did not try to sign in, change your password: someone may know it.\n"
    )
    html = _html("Your sign-in code", f"{hello} someone (hopefully you) is signing in to RoadWatch.",
                 code, minutes, None,
                 "Never share this code. If you did not try to sign in, change your password: someone may know it.")
    return subject, text, html


# ── command line: check / test the configuration ──────────────────────────

def _cli(argv: list[str]) -> int:
    import envfile
    loaded = envfile.load()
    logging.basicConfig(level=logging.INFO, format="%(levelname)s | %(message)s")
    if len(argv) >= 1 and argv[0] in ("check", "test"):
        for level, line in startup_report(loaded):
            print(("WARNING: " if level == "warning" else "") + line)
    if len(argv) == 2 and argv[0] == "test":
        to = argv[1].strip()
        if "@" not in to:
            print("Give the address to send the test email to.")
            return 2
        text = ("This is a RoadWatch test email. If you can read it, sign-in codes and verification emails "
                "will be delivered.\n")
        try:
            send(to, "RoadWatch test email", text, None)
        except MailError as exc:
            print(f"\nFAILED: {exc.reason}")
            return 1
        if backend() == "smtp":
            print(f"\nOK: the mail server accepted the test email for {to}. Check that inbox (and the spam folder).")
        else:
            print(f"\nNot sent: ROADWATCH_EMAIL_BACKEND={backend()}. Set it to smtp to send real email.")
        return 0
    if len(argv) == 1 and argv[0] == "check":
        return 0
    print(__doc__)
    return 2


if __name__ == "__main__":
    sys.exit(_cli(sys.argv[1:]))
