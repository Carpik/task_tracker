import { useState } from "react";
import { auth, setToken } from "../api.js";

export default function Login({ onLoggedIn, onSwitch, onForgot }) {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState(null);
  const [notice, setNotice] = useState(null);
  const [unverified, setUnverified] = useState(false);
  const [busy, setBusy] = useState(false);

  async function submit(e) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    setNotice(null);
    setUnverified(false);
    try {
      const { token, user } = await auth.login(email, password);
      setToken(token);
      onLoggedIn(user);
    } catch (err) {
      if (err.code === "EMAIL_NOT_VERIFIED") {
        setUnverified(true);
        setError(err.message);
      } else {
        setError(err.message);
      }
    } finally {
      setBusy(false);
    }
  }

  async function resend() {
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const res = await auth.resend(email);
      setNotice(res.message);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="auth-wrap">
      <form className="auth-card" onSubmit={submit}>
        <h1>Log in</h1>
        <p className="auth-sub">Use your verified account.</p>

        {error && <div className="banner error">{error}</div>}
        {notice && <div className="banner success">{notice}</div>}

        <label>
          Email
          <input
            type="email"
            placeholder="name@example.com"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            autoComplete="email"
            required
          />
        </label>
        <label>
          Password
          <input
            type="password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            autoComplete="current-password"
            required
          />
        </label>

        <button type="submit" disabled={busy}>
          {busy ? "Logging in…" : "Log in"}
        </button>

        <p className="auth-hint">
          <button type="button" className="link" onClick={onForgot}>
            Forgot password?
          </button>
        </p>

        {unverified && (
          <div className="auth-inline">
            <span>Account not verified?</span>
            <button
              type="button"
              className="secondary"
              onClick={resend}
              disabled={busy || !email}
            >
              Resend email
            </button>
          </div>
        )}

        <p className="auth-switch">
          <button type="button" className="link" onClick={onSwitch}>
            Create an account →
          </button>
        </p>
      </form>
    </div>
  );
}
