// Run: node --test frontend/src/lib/authFlow.test.mjs
import assert from "node:assert/strict";
import test from "node:test";
import { checkLoginResponse, checkRegisterResponse, explainAuthError } from "./authFlow.js";

test("a real sign-in challenge is accepted", () => {
  const r = checkLoginResponse({ otp_required: true, challenge_id: "abc", email: "a•••@x.com", expires_in: 300, resend_in: 45 });
  assert.deepEqual(r, { otpRequired: true, challengeId: "abc", email: "a•••@x.com", expiresIn: 300, resendIn: 45 });
});

test("an old backend's token answer is refused (no code screen, no token kept)", () => {
  assert.throws(() => checkLoginResponse({ token: "t", user: { id: "u" } }), (e) => e.code === "backend_outdated");
  assert.throws(() => checkLoginResponse({ otp_required: true }), (e) => e.code === "backend_outdated");
  assert.throws(() => checkLoginResponse(null), (e) => e.code === "backend_outdated");
});

test("registration must ask for verification", () => {
  assert.equal(checkRegisterResponse({ status: "verification_required", email: "a@x.com", email_sent: false, resend_in: 0 }).emailSent, false);
  assert.throws(() => checkRegisterResponse({ token: "t", user: {} }), (e) => e.code === "backend_outdated");
});

test("404 on an auth route is explained; other errors pass through", () => {
  const notFound = Object.assign(new Error("Backend error (404)"), { status: 404, path: "/api/auth/login/resend" });
  assert.equal(explainAuthError(notFound).code, "backend_outdated");
  const report404 = Object.assign(new Error("Report not found."), { status: 404, path: "/api/reports/x" });
  assert.equal(explainAuthError(report404), report404);
  const cooldown = Object.assign(new Error("Please wait"), { status: 429, path: "/api/auth/login/resend", code: "resend_cooldown" });
  assert.equal(explainAuthError(cooldown), cooldown);
});
