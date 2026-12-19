import React, { useState } from "react";
import { authClient } from "./auth-client.js";
import "./auth.css";

const blank = { name: "", email: "", password: "", confirmPassword: "" };

export default function AuthGate({ children }) {
  const { data: session, isPending } = authClient.useSession();
  const [mode, setMode] = useState(() => window.location.pathname.replace(/\/$/, "") === "/signup" ? "signup" : "signin");
  const [form, setForm] = useState(blank);
  const [visible, setVisible] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const token = new URLSearchParams(window.location.search).get("token");
  const resetError = new URLSearchParams(window.location.search).get("error");
  const currentMode = token ? "reset" : mode;
  const set = (key) => (event) => setForm((old) => ({ ...old, [key]: event.target.value }));
  const switchMode = (next) => {
    setMode(next);
    const nextPath = next === "signup" ? "/signup" : "/";
    if (window.location.pathname !== nextPath) window.history.pushState({}, "", nextPath);
    setForm(blank);
    setMessage("");
    setError("");
  };

  async function submit(event) {
    event.preventDefault(); setError(""); setMessage("");
    if (currentMode === "signup" && form.password !== form.confirmPassword) return setError("Passwords do not match.");
    if ((currentMode === "signup" || currentMode === "reset") && form.password.length < 10) return setError("Use at least 10 characters.");
    setBusy(true);
    try {
      let result;
      if (currentMode === "signup") result = await authClient.signUp.email({ name: form.name.trim(), email: form.email.trim(), password: form.password });
      else if (currentMode === "signin") result = await authClient.signIn.email({ email: form.email.trim(), password: form.password, rememberMe: true });
      else if (currentMode === "forgot") result = await authClient.requestPasswordReset({ email: form.email.trim(), redirectTo: window.location.origin + "/?reset=1" });
      else result = await authClient.resetPassword({ newPassword: form.password, token });
      if (result?.error) { const authError = new Error(result.error.message || "Authentication request failed."); authError.status = result.error.status; authError.code = result.error.code; authError.statusText = result.error.statusText; throw authError; }
      if (currentMode === "signup") setMessage("Account created. Check your email if verification is enabled.");
      if (currentMode === "forgot") setMessage("If the account exists, a reset email will be sent.");
      if (currentMode === "reset") { window.history.replaceState({}, "", window.location.pathname); switchMode("signin"); setMessage("Password updated. Sign in with your new password."); }
    } catch (e) { console.error("OrbitScope auth request failed", { mode: currentMode, status: e?.status, code: e?.code, message: e?.message }); const details = [e?.message, e?.code && `Code: ${e.code}`, e?.status && `HTTP ${e.status}`].filter(Boolean); setError(details.length ? details.join(" · ") : "Unable to complete the request."); }
    finally { setBusy(false); }
  }

  if (isPending) return <div className="auth-loading">Checking secure session…</div>;
  if (session?.user) return <>{children}<div className="auth-session"><span>{session.user.email}</span><button onClick={() => authClient.signOut()}>Sign out</button></div></>;

  const title = currentMode === "signup" ? "Create your account" : currentMode === "forgot" ? "Recover your account" : currentMode === "reset" ? "Set a new password" : "Sign in to OrbitScope";
  return <main className="auth-shell"><section className="auth-card">
    <div className="auth-brand"><b>O</b><span><strong>OrbitScope</strong><small>SOLAR EXPLORER</small></span></div>
    <div className="auth-kicker">PRIVATE ASTRONOMY WORKSPACE</div>
    <h1>{title}</h1>
    <p className="auth-subtitle">{currentMode === "signup" ? "Create a secure account to save and manage your solar-system discoveries." : currentMode === "forgot" ? "Enter your registered email address to receive a secure password reset link." : "Sign in to access your solar-system exploration workspace."}</p>
    {resetError && <div className="auth-error">The reset link is invalid or expired. Request another link.</div>}
    {error && <div className="auth-error" role="alert">{error}</div>}
    {message && <div className="auth-message" role="status">{message}</div>}
    <form onSubmit={submit}>
      {currentMode === "signup" && <label>FULL NAME<input value={form.name} onChange={set("name")} autoComplete="name" required maxLength={100}/></label>}
      {currentMode !== "reset" && <label>EMAIL ADDRESS<input type="email" value={form.email} onChange={set("email")} autoComplete="email" required maxLength={254}/></label>}
      {["signin","signup","reset"].includes(currentMode) && <label>PASSWORD<div className="auth-password"><input type={visible ? "text" : "password"} value={form.password} onChange={set("password")} autoComplete={currentMode === "signin" ? "current-password" : "new-password"} required minLength={currentMode === "signin" ? 1 : 10} maxLength={128}/><button type="button" onClick={() => setVisible(v => !v)}>{visible ? "Hide" : "Show"}</button></div></label>}
      {currentMode === "signup" && <label>CONFIRM PASSWORD<input type={visible ? "text" : "password"} value={form.confirmPassword} onChange={set("confirmPassword")} autoComplete="new-password" required minLength={10} maxLength={128}/></label>}
      <button className="auth-submit" disabled={busy}>{busy ? "Please wait…" : currentMode === "signup" ? "Create account" : currentMode === "forgot" ? "Send reset link" : currentMode === "reset" ? "Update password" : "Sign in"}</button>
    </form>
    <div className="auth-links">
      {currentMode === "signin" && <><button onClick={() => switchMode("signup")}>Create account</button><button onClick={() => switchMode("forgot")}>Forgot password?</button></>}
      {currentMode === "signup" && <button onClick={() => switchMode("signin")}>Already registered? Sign in</button>}
      {currentMode === "forgot" && <button onClick={() => switchMode("signin")}>Back to sign in</button>}
      {currentMode === "reset" && <button onClick={() => { window.history.replaceState({}, "", window.location.pathname); switchMode("signin"); }}>Back to sign in</button>}
    </div>
    <div className="auth-foot">Passwords are processed on the server. Configure a verified email sender to enable verification and password-reset delivery.</div>
  </section></main>;
}
