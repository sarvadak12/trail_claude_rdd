# RoadWatch OTP fix — files and where they go

Copy these over the previous update in `C:\Users\ASUS\Downloads\trail_rdd\` (paths are relative to that folder).
`otp-fix.diff` shows every line that changed since the previous update.

| File | Put it at | Action | Change |
|---|---|---|---|
| `mailer.py` | `backend\mailer.py` | Replace | Start-up report of email settings (no secrets); every send/failure logged with a reason ("SMTP login rejected … 535 … App Password", host not found, connection refused, TLS mismatch, timeout, sender refused); loud warning in `file` mode; security follows the port (465 → ssl) when not set; `python mailer.py check` / `python mailer.py test you@example.com`. |
| `app.py` | `backend\app.py` | Replace | Prints the email report at start-up; `GET /` returns `"auth_flow": "email-otp-v1"`. |
| `test_auth_otp.py` | `backend\test_auth_otp.py` | Replace | 7 new tests (SMTP delivery of login + resend codes, rejected SMTP login → 503 and no session, unreachable server, port/security, start-up report, file mode, all auth routes registered). |
| `.env.example` | `backend\.env.example` | Replace | Notes on App Passwords, security/port, test command. |
| `AuthContext.jsx` | `frontend\src\lib\AuthContext.jsx` | Replace | Login/registration answers are checked; a 404 on an auth route gets a clear "restart the backend" message. |
| `authFlow.js` | `frontend\src\lib\authFlow.js` | New | The checks (no imports, testable with Node). |
| `authFlow.test.mjs` | `frontend\src\lib\authFlow.test.mjs` | New | `node --test frontend/src/lib/authFlow.test.mjs` |
| `CodeStep.jsx` | `frontend\src\components\auth\CodeStep.jsx` | Replace | "Resend" is disabled after the outdated-backend error. |
| `README.md`, `CHANGES.md` | project root | Replace | Troubleshooting section; change log. |

No database change. No new packages. Registration, email verification, OTP rules, sessions and reports are unchanged.
