/**
 * AuthShell
 * A single-page container that manages both Login and Register modes.
 * Switching between them happens in-place with smooth AnimatePresence transitions.
 *
 * Login.jsx  → <AuthShell initialMode="login"    />
 * Register.jsx → <AuthShell initialMode="register" />
 */

import { useState, useRef } from "react";
import { Link, useNavigate } from "react-router-dom";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { supabase } from "@/lib/supabaseClient";
import { Button } from "@/components/ui/button";
import { AlertCircle, Check, Eye, EyeOff, Loader2, Lock, LogIn, Mail, Route, User, UserPlus } from "lucide-react";
import AuthVideoPanel from "@/components/auth/AuthVideoPanel";
import AuthField from "@/components/auth/AuthField";

/* ─────────────────────────────────────────────────────── helpers ─── */
const formVariants = {
  enter: (dir) => ({ opacity: 0, x: dir === "right" ? 32 : -32 }),
  centre: { opacity: 1, x: 0, transition: { duration: 0.46, ease: [0.22, 1, 0.36, 1] } },
  exit:  (dir) => ({ opacity: 0, x: dir === "right" ? -24 : 24, transition: { duration: 0.28 } }),
};

const fieldItem = {
  hidden: { opacity: 0, y: 10 },
  show:   { opacity: 1, y: 0, transition: { duration: 0.38, ease: [0.22, 1, 0.36, 1] } },
};
const fieldList = {
  hidden: {},
  show: { transition: { staggerChildren: 0.07, delayChildren: 0.06 } },
};

/* ── success overlay ── */
function SuccessOverlay({ show, label }) {
  if (!show) return null;
  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      role="status"
      className="absolute inset-0 z-20 flex flex-col items-center justify-center gap-3 rounded-[28px] bg-card/96 backdrop-blur-sm"
    >
      <motion.span
        initial={{ scale: 0.6, opacity: 0 }}
        animate={{ scale: 1, opacity: 1 }}
        transition={{ type: "spring", stiffness: 260, damping: 18 }}
        className="flex h-14 w-14 items-center justify-center rounded-full bg-primary text-primary-foreground"
      >
        <Check className="h-6 w-6" aria-hidden="true" />
      </motion.span>
      <p className="text-sm font-medium text-foreground">{label}</p>
    </motion.div>
  );
}

/* ── error banner ── */
function ErrorBanner({ message }) {
  if (!message) return null;
  return (
    <motion.div
      key={message}
      role="alert"
      initial={{ opacity: 0, y: -6 }}
      animate={{ opacity: 1, y: 0, x: [0, -6, 6, -4, 4, 0] }}
      transition={{ duration: 0.45 }}
      className="mb-4 flex items-start gap-2.5 rounded-[14px] border border-destructive/25 bg-destructive/10 p-3 text-sm text-destructive"
    >
      <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
      <span>{message}</span>
    </motion.div>
  );
}

/* ── tab switcher button ── */
function ModeTab({ label, active, onClick }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`relative flex-1 py-2 text-sm font-semibold rounded-xl transition-colors duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40 ${
        active ? "text-primary" : "text-muted-foreground hover:text-foreground"
      }`}
    >
      {label}
      {active && (
        <motion.span
          layoutId="auth-tab-indicator"
          className="absolute inset-0 rounded-xl bg-primary/10 border border-primary/20"
          transition={{ type: "spring", stiffness: 380, damping: 30 }}
        />
      )}
    </button>
  );
}

/* ─────────────────────────────────────────────────── forms ─── */
function LoginForm({ onSuccess, onError, loading, setLoading }) {
  const [email,    setEmail]    = useState("");
  const [password, setPassword] = useState("");

  const handleSubmit = async (e) => {
    e.preventDefault();
    onError("");
    setLoading(true);
    try {
      const { error } = await supabase.auth.signInWithPassword({ email, password });
      if (error) throw error;
      onSuccess("Signed in. Taking you in…");
    } catch (err) {
      onError(err.message || "Invalid email or password.");
      setLoading(false);
    }
  };

  return (
    <motion.form
      onSubmit={handleSubmit}
      variants={fieldList}
      initial="hidden"
      animate="show"
      className="space-y-4"
    >
      <motion.div variants={fieldItem}>
        <AuthField id="login-email" label="Email" type="email" icon={Mail}
          autoComplete="email" autoFocus placeholder="you@example.com"
          value={email} onChange={(e) => setEmail(e.target.value)} required />
      </motion.div>

      <motion.div variants={fieldItem}>
        <AuthField id="login-password" label="Password" type="password" icon={Lock}
          autoComplete="current-password" placeholder="••••••••"
          value={password} onChange={(e) => setPassword(e.target.value)} required
          hint={<Link to="/forgot-password" className="text-xs text-primary hover:underline">Forgot password?</Link>}
        />
      </motion.div>

      <motion.div variants={fieldItem}>
        <Button type="submit" disabled={loading}
          className="h-12 w-full font-semibold transition-all duration-200 hover:scale-[1.01] active:scale-[0.99]">
          {loading ? <><Loader2 className="mr-2 h-4 w-4 animate-spin" />Logging in…</> : <><LogIn className="mr-2 h-4 w-4" />Log In</>}
        </Button>
      </motion.div>
    </motion.form>
  );
}

function RegisterForm({ onSuccess, onError, loading, setLoading }) {
  const [fullName,        setFullName]        = useState("");
  const [email,           setEmail]           = useState("");
  const [password,        setPassword]        = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");

  const handleSubmit = async (e) => {
    e.preventDefault();
    onError("");
    if (password !== confirmPassword) { onError("Passwords do not match."); return; }
    if (password.length < 6)          { onError("Password must be at least 6 characters."); return; }

    setLoading(true);
    try {
      const { error } = await supabase.auth.signUp({
        email, password,
        options: { data: { full_name: fullName.trim() || undefined } },
      });
      if (error) throw error;
      onSuccess("Account created! Check your email to confirm.");
    } catch (err) {
      onError(err.message || "Registration failed. Please try again.");
      setLoading(false);
    }
  };

  return (
    <motion.form
      onSubmit={handleSubmit}
      variants={fieldList}
      initial="hidden"
      animate="show"
      className="space-y-4"
    >
      <motion.div variants={fieldItem}>
        <AuthField id="reg-name" label="Full Name" type="text" icon={User}
          autoComplete="name" autoFocus placeholder="Your name"
          value={fullName} onChange={(e) => setFullName(e.target.value)} />
      </motion.div>

      <motion.div variants={fieldItem}>
        <AuthField id="reg-email" label="Email" type="email" icon={Mail}
          autoComplete="email" placeholder="you@example.com"
          value={email} onChange={(e) => setEmail(e.target.value)} required />
      </motion.div>

      <motion.div variants={fieldItem}>
        <AuthField id="reg-password" label="Password" type="password" icon={Lock}
          autoComplete="new-password" placeholder="Min. 6 characters"
          value={password} onChange={(e) => setPassword(e.target.value)} required />
      </motion.div>

      <motion.div variants={fieldItem}>
        <AuthField id="reg-confirm" label="Confirm Password" type="password" icon={Lock}
          autoComplete="new-password" placeholder="••••••••"
          value={confirmPassword} onChange={(e) => setConfirmPassword(e.target.value)} required />
      </motion.div>

      <motion.div variants={fieldItem}>
        <Button type="submit" disabled={loading}
          className="h-12 w-full font-semibold transition-all duration-200 hover:scale-[1.01] active:scale-[0.99]">
          {loading ? <><Loader2 className="mr-2 h-4 w-4 animate-spin" />Creating account…</> : <><UserPlus className="mr-2 h-4 w-4" />Create Account</>}
        </Button>
      </motion.div>
    </motion.form>
  );
}

/* ─────────────────────────────────────────────────── shell ─── */
export default function AuthShell({ initialMode = "login" }) {
  const navigate  = useNavigate();
  const reduce    = useReducedMotion();

  const [mode,     setMode]    = useState(initialMode);  // "login" | "register"
  const [dir,      setDir]     = useState("right");      // animation direction
  const [error,    setError]   = useState("");
  const [loading,  setLoading] = useState(false);
  const [success,  setSuccess] = useState(null);         // null | string label

  const switchMode = (next) => {
    if (next === mode || loading) return;
    setError("");
    setDir(next === "register" ? "right" : "left");
    setMode(next);
    // also update the URL so back/forward work
    navigate(next === "login" ? "/login" : "/register", { replace: true });
  };

  const handleSuccess = (label) => {
    setSuccess(label);
    setTimeout(() => navigate(mode === "login" ? "/" : "/login"), 2000);
  };

  const isLogin    = mode === "login";
  const panelDir   = dir === "right" ? "up" : "down";

  return (
    <div className="min-h-screen bg-background text-foreground">
      <div className="grid min-h-screen lg:grid-cols-[minmax(0,45fr)_minmax(0,55fr)]">

        {/* ══ LEFT — form panel ══ */}
        <div className="flex items-center justify-center px-5 py-10 sm:px-8 lg:px-12 lg:py-16">
          <motion.div
            initial={{ opacity: 0, y: reduce ? 0 : 24 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.6, delay: 0.06, ease: [0.22, 1, 0.36, 1] }}
            className="w-full max-w-md"
          >
            {/* mobile logo */}
            <Link to="/" className="mb-6 inline-flex items-center gap-2 lg:hidden">
              <span className="flex h-8 w-8 items-center justify-center rounded-full bg-primary text-primary-foreground">
                <Route className="h-4 w-4" aria-hidden="true" />
              </span>
              <span className="text-base font-semibold tracking-[-0.02em]">RoadWatch</span>
            </Link>

            {/* card */}
            <div className="relative rounded-[28px] border border-border bg-card p-6 shadow-[0_34px_80px_-52px_hsl(var(--foreground)/0.5)] sm:p-8">
              <SuccessOverlay show={!!success} label={success ?? ""} />

              {/* ── mode tab switcher ── */}
              <div className="mb-7 flex gap-1 rounded-[14px] border border-border bg-muted/60 p-1">
                <ModeTab label="Log In"      active={isLogin}   onClick={() => switchMode("login")}    />
                <ModeTab label="Sign Up"     active={!isLogin}  onClick={() => switchMode("register")} />
              </div>

              {/* ── heading — animates when mode changes ── */}
              <AnimatePresence mode="wait" custom={dir}>
                <motion.header
                  key={`hdr-${mode}`}
                  custom={dir}
                  variants={formVariants}
                  initial="enter"
                  animate="centre"
                  exit="exit"
                  className="mb-6"
                >
                  <div className="flex items-center gap-3">
                    <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-primary text-primary-foreground">
                      {isLogin
                        ? <LogIn  className="h-4 w-4" aria-hidden="true" />
                        : <UserPlus className="h-4 w-4" aria-hidden="true" />
                      }
                    </span>
                    <div>
                      <h1 className="text-xl font-bold tracking-tight sm:text-2xl">
                        {isLogin ? "Welcome Back" : "Create Your Account"}
                      </h1>
                      <p className="mt-0.5 text-sm text-muted-foreground">
                        {isLogin
                          ? "Log in to access your RoadWatch account."
                          : "Join RoadWatch and help build safer roads."}
                      </p>
                    </div>
                  </div>
                </motion.header>
              </AnimatePresence>

              {/* error */}
              <ErrorBanner message={error} />

              {/* ── form body — animates when mode changes ── */}
              <AnimatePresence mode="wait" custom={dir}>
                <motion.div
                  key={`form-${mode}`}
                  custom={dir}
                  variants={formVariants}
                  initial="enter"
                  animate="centre"
                  exit="exit"
                >
                  {isLogin
                    ? <LoginForm    onSuccess={handleSuccess} onError={setError} loading={loading} setLoading={setLoading} />
                    : <RegisterForm onSuccess={handleSuccess} onError={setError} loading={loading} setLoading={setLoading} />
                  }
                </motion.div>
              </AnimatePresence>

              {/* footer link */}
              <p className="mt-6 text-center text-sm text-muted-foreground">
                {isLogin ? (
                  <>Don&apos;t have an account?{" "}
                    <button onClick={() => switchMode("register")} className="font-medium text-primary hover:underline">
                      Create one
                    </button>
                  </>
                ) : (
                  <>Already have an account?{" "}
                    <button onClick={() => switchMode("login")} className="font-medium text-primary hover:underline">
                      Log in
                    </button>
                  </>
                )}
              </p>
            </div>
          </motion.div>
        </div>

        {/* ══ RIGHT — video panel ══ */}
        <AuthVideoPanel mode={mode} direction={panelDir} />
      </div>
    </div>
  );
}
