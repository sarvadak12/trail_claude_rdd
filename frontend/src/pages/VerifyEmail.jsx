import { useEffect, useRef, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { AlertCircle, ArrowLeft, CheckCircle2, Loader2, MailCheck } from "lucide-react";
import AuthLayout from "@/components/AuthLayout";
import { useAuth } from "@/lib/AuthContext";

/**
 * Opened from the link in the verification email: /verify-email?token=...
 * The token is sent once to the backend, which checks it (unknown, expired, replaced or already used)
 * and marks the account verified. Verifying never signs anyone in: the person then logs in with a code.
 */
export default function VerifyEmail() {
  const [params] = useSearchParams();
  const token = params.get("token") || "";
  const { verifyEmail } = useAuth();
  const [state, setState] = useState({ status: token ? "checking" : "error", message: "", code: null });
  const sent = useRef(false);

  useEffect(() => {
    if (!token || sent.current) return;
    sent.current = true; // React strict mode runs effects twice in development: send the token only once
    verifyEmail({ token }).then(({ error }) => {
      if (!error) setState({ status: "verified", message: "", code: null });
      else if (error.code === "already_verified" || error.code === "link_used")
        setState({ status: "verified", message: error.message, code: error.code });
      else setState({ status: "error", message: error.message, code: error.code });
    });
    // Remove the token from the address bar and browser history.
    window.history.replaceState(null, "", "/verify-email");
  }, [token, verifyEmail]);

  const loginState = { notice: "Your email is verified. Log in to continue — we'll email you a sign-in code." };

  return (
    <AuthLayout
      icon={MailCheck}
      title="Email verification"
      subtitle="Confirming your RoadWatch email address"
      footer={
        <Link to="/login" className="font-medium text-primary hover:underline">
          <ArrowLeft className="mr-1 inline h-3 w-3" />Back to log in
        </Link>
      }
    >
      {state.status === "checking" ? (
        <p role="status" className="flex items-center gap-2 text-sm text-muted-foreground">
          <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
          Checking your verification link…
        </p>
      ) : state.status === "verified" ? (
        <div className="space-y-4">
          <p role="status" className="flex items-start gap-2.5 rounded-[14px] border border-primary/20 bg-primary/5 p-3 text-sm">
            <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
            <span>{state.message || "Your email address is verified. Your RoadWatch account is active."}</span>
          </p>
          <Link
            to="/login"
            state={loginState}
            className="inline-flex h-12 w-full items-center justify-center rounded-md bg-primary text-sm font-semibold text-primary-foreground transition hover:scale-[1.01]"
          >
            Log in
          </Link>
        </div>
      ) : (
        <div className="space-y-4">
          <p role="alert" className="flex items-start gap-2.5 rounded-[14px] border border-destructive/25 bg-destructive/10 p-3 text-sm text-destructive">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{state.message || "This verification link is not valid."}</span>
          </p>
          <p className="text-sm text-muted-foreground">
            Log in with your email and password: if your email is not verified yet, RoadWatch sends you a new
            verification code straight away.
          </p>
          <Link
            to="/login"
            className="inline-flex h-12 w-full items-center justify-center rounded-md bg-primary text-sm font-semibold text-primary-foreground transition hover:scale-[1.01]"
          >
            Go to log in
          </Link>
        </div>
      )}
    </AuthLayout>
  );
}
