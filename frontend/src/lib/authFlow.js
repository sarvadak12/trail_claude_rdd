// Checks on the backend's answers during sign-in and registration (no imports, so Node can test it:
//   node --test frontend/src/lib/authFlow.test.mjs).
//
// Why: if an older RoadWatch backend is still running (not restarted after the update, or a second copy still
// holding port 8000), POST /api/auth/login answers { token, user } and sends no email, and the newer
// endpoints (/api/auth/login/resend, /login/verify, /verify-email) do not exist (plain-text 404). Without
// these checks the app opened the code screen anyway: no email arrived and "Resend code" showed
// "Backend error (404)".

export const OUTDATED_BACKEND_MESSAGE =
  "The RoadWatch backend that is running is an older version without sign-in codes, so no code was emailed. " +
  "Stop every running backend (close its terminal or press Ctrl+C), start it again from the updated backend " +
  "folder with `python app.py`, then log in again.";

function outdated() {
  const error = new Error(OUTDATED_BACKEND_MESSAGE);
  error.code = "backend_outdated";
  error.kind = "outdated";
  return error;
}

/** The login answer must be a sign-in challenge. Anything else (e.g. an old-style token) is refused. */
export function checkLoginResponse(r) {
  if (r && r.otp_required === true && typeof r.challenge_id === "string" && r.challenge_id) {
    return {
      otpRequired: true,
      challengeId: r.challenge_id,
      email: r.email,
      expiresIn: r.expires_in,
      resendIn: r.resend_in,
    };
  }
  throw outdated(); // never store a token that skipped the emailed code
}

/** The registration answer must say that the email still has to be verified. */
export function checkRegisterResponse(r) {
  if (r && r.status === "verification_required" && r.email) {
    return { verificationRequired: true, email: r.email, emailSent: r.email_sent !== false, resendIn: r.resend_in };
  }
  throw outdated();
}

/**
 * A 404 from an /api/auth/... endpoint means the route does not exist on the running backend (our own
 * "not found" answers use other status codes), so explain it instead of showing "Backend error (404)".
 */
export function explainAuthError(error) {
  if (error && error.status === 404 && String(error.path || "").includes("/api/auth/")) return outdated();
  return error;
}
