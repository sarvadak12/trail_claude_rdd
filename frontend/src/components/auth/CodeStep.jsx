/**
 * CodeStep — enter the 6-digit code that RoadWatch emailed (sign-in code or email-verification code).
 *
 * The code only lives in this component's state while it is typed; it is sent once to the backend
 * and never written to storage. All checks (expiry, attempts, single use) happen on the server.
 */
import { useEffect, useRef, useState } from "react";
import { motion } from "framer-motion";
import { AlertCircle, ArrowLeft, Loader2, MailCheck, RotateCw, ShieldCheck } from "lucide-react";
import { Button } from "@/components/ui/button";
import { InputOTP, InputOTPGroup, InputOTPSlot } from "@/components/ui/input-otp";

const CODE_LENGTH = 6;

// Errors after which this code / sign-in request can no longer succeed: the person must request a new one.
const DEAD_ENDS = new Set(["too_many_attempts", "code_replaced", "challenge_closed", "invalid_challenge", "code_used",
  "too_many_resends", "email_quota", "no_active_code", "backend_outdated"]);

function useCountdown(initialSeconds) {
  const [left, setLeft] = useState(Math.max(0, Math.round(initialSeconds || 0)));
  useEffect(() => {
    if (left <= 0) return undefined;
    const id = window.setTimeout(() => setLeft((s) => Math.max(0, s - 1)), 1000);
    return () => window.clearTimeout(id);
  }, [left]);
  return [left, setLeft];
}

export default function CodeStep({
  title,
  description,
  email,
  icon: Icon = ShieldCheck,
  submitLabel = "Verify",
  resendIn = 45,
  expiresIn = null,
  notice = null,
  restartLabel = "Back to log in",
  resendRevives = false, // true: a new code fixes a dead end (email verification); false: sign in again (login)
  onVerify,      // async (code) => { error }
  onResend,      // async () => { data: { resend_in }, error }
  onRestart,     // () => void  (back to the email + password form)
}) {
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [resending, setResending] = useState(false);
  const [error, setError] = useState("");
  const [info, setInfo] = useState(notice);
  const [deadEnd, setDeadEnd] = useState(false);
  const [cooldown, setCooldown] = useCountdown(resendIn);
  const [validFor, setValidFor] = useCountdown(expiresIn || 0);
  const submitted = useRef("");

  const submit = async (value = code) => {
    if (busy || value.length !== CODE_LENGTH || deadEnd) return;
    submitted.current = value;
    setBusy(true);
    setError("");
    setInfo(null);
    const { error: err } = await onVerify(value);
    setBusy(false);
    if (!err) return;
    setCode("");
    setError(err.message || "That code did not work.");
    if (err.code === "otp_expired") setCooldown(0); // a new code can be requested straight away
    if (DEAD_ENDS.has(err.code)) setDeadEnd(true);
  };

  const resend = async () => {
    if (resending || cooldown > 0) return;
    setResending(true);
    setError("");
    setInfo(null);
    const { data, error: err } = await onResend();
    setResending(false);
    if (err) {
      setError(err.message || "A new code could not be sent.");
      if (err.data?.retry_after) setCooldown(err.data.retry_after);
      if (DEAD_ENDS.has(err.code)) setDeadEnd(true);
      return;
    }
    setCode("");
    setDeadEnd(false);
    setCooldown(data?.resend_in ?? resendIn);
    if (data?.expires_in) setValidFor(data.expires_in);
    setInfo("A new code is on its way. Earlier codes no longer work.");
  };

  const minutes = Math.floor(validFor / 60);
  const seconds = String(validFor % 60).padStart(2, "0");

  return (
    <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.35 }}>
      <div className="mb-6 flex items-center gap-3">
        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-primary text-primary-foreground">
          <Icon className="h-4 w-4" aria-hidden="true" />
        </span>
        <div className="min-w-0">
          <h1 className="text-xl font-bold tracking-tight sm:text-2xl">{title}</h1>
          <p className="mt-0.5 text-sm text-muted-foreground">
            {description} {email ? <span className="break-all font-medium text-foreground">{email}</span> : null}
          </p>
        </div>
      </div>

      {info ? (
        <div role="status" className="mb-4 flex items-start gap-2.5 rounded-[14px] border border-primary/20 bg-primary/5 p-3 text-sm text-foreground">
          <MailCheck className="mt-0.5 h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
          <span>{info}</span>
        </div>
      ) : null}

      {error ? (
        <div role="alert" className="mb-4 flex items-start gap-2.5 rounded-[14px] border border-destructive/25 bg-destructive/10 p-3 text-sm text-destructive">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <span>
            {error}
            {deadEnd && !resendRevives ? " Go back and log in again to get a new code." : ""}
          </span>
        </div>
      ) : null}

      <form
        onSubmit={(e) => { e.preventDefault(); submit(); }}
        className="space-y-5"
      >
        <div className="flex justify-center">
          <InputOTP
            maxLength={CODE_LENGTH}
            value={code}
            onChange={(v) => {
              const digits = v.replace(/\D/g, "");
              setCode(digits);
              if (digits.length === CODE_LENGTH && digits !== submitted.current) submit(digits);
            }}
            inputMode="numeric"
            autoComplete="one-time-code"
            pattern="[0-9]*"
            disabled={busy || deadEnd}
            autoFocus
            aria-label={`${CODE_LENGTH}-digit code`}
          >
            <InputOTPGroup className="gap-2">
              {Array.from({ length: CODE_LENGTH }, (_, i) => (
                <InputOTPSlot
                  key={i}
                  index={i}
                  className="h-12 w-11 rounded-[12px] border border-border bg-background/60 text-lg font-semibold first:rounded-[12px] last:rounded-[12px] sm:h-14 sm:w-12"
                />
              ))}
            </InputOTPGroup>
          </InputOTP>
        </div>

        {expiresIn ? (
          <p className="text-center text-xs text-muted-foreground" aria-live="polite">
            {validFor > 0 ? <>Code valid for {minutes}:{seconds}</> : "This code has expired. Request a new one."}
          </p>
        ) : null}

        <Button
          type="submit"
          disabled={busy || deadEnd || code.length !== CODE_LENGTH}
          className="h-12 w-full font-semibold transition-all duration-200 hover:scale-[1.01] active:scale-[0.99]"
        >
          {busy ? <><Loader2 className="mr-2 h-4 w-4 animate-spin" />Checking…</> : submitLabel}
        </Button>
      </form>

      <div className="mt-5 flex flex-wrap items-center justify-between gap-3 text-sm">
        <button
          type="button"
          onClick={onRestart}
          className="inline-flex items-center gap-1.5 font-medium text-muted-foreground transition-colors hover:text-foreground"
        >
          <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
          {restartLabel}
        </button>
        <button
          type="button"
          onClick={resend}
          disabled={resending || cooldown > 0 || (deadEnd && !resendRevives)}
          className="inline-flex items-center gap-1.5 font-medium text-primary transition-opacity hover:underline disabled:cursor-not-allowed disabled:no-underline disabled:opacity-50"
        >
          {resending ? <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" /> : <RotateCw className="h-3.5 w-3.5" aria-hidden="true" />}
          {cooldown > 0 ? `Resend code in ${cooldown}s` : "Resend code"}
        </button>
      </div>
    </motion.div>
  );
}
