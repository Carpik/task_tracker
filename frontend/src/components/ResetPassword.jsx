import { useState } from "react";
import { auth } from "../api.js";

// Reached via the password-reset email: /reset?token=...
export default function ResetPassword() {
  const token = new URLSearchParams(window.location.search).get("token");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [error, setError] = useState(null);
  const [done, setDone] = useState(false);
  const [busy, setBusy] = useState(false);

  async function submit(e) {
    e.preventDefault();
    setError(null);
    if (password.length < 8) {
      setError("Password must be at least 8 characters");
      return;
    }
    if (password !== confirm) {
      setError("Passwords do not match");
      return;
    }
    setBusy(true);
    try {
      await auth.resetPassword(token, password);
      setDone(true);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  function goToLogin() {
    window.location.href = "/";
  }

  if (!token) {
    return (
      <div className="auth-wrap">
        <div className="auth-card">
          <h1>Reset password</h1>
          <div className="banner error">This reset link is missing its token.</div>
          <button type="button" onClick={goToLogin}>
            Back to login
          </button>
        </div>
      </div>
    );
  }

  if (done) {
    return (
      <div className="auth-wrap">
        <div className="auth-card">
          <h1>Password updated</h1>
          <div className="banner success">
            Your password has been changed. You can now log in.
          </div>
          <button type="button" onClick={goToLogin}>
            Go to login
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="auth-wrap">
      <form className="auth-card" onSubmit={submit}>
        <h1>Choose a new password</h1>

        {error && <div className="banner error">{error}</div>}

        <label>
          New password
          <input
            type="password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            autoComplete="new-password"
            minLength={8}
            required
          />
          <span className="hint">At least 8 characters.</span>
        </label>
        <label>
          Confirm password
          <input
            type="password"
            value={confirm}
            onChange={(e) => setConfirm(e.target.value)}
            autoComplete="new-password"
            required
          />
        </label>

        <button type="submit" disabled={busy}>
          {busy ? "Updating…" : "Update password"}
        </button>

        <p className="auth-switch">
          <button type="button" className="link" onClick={goToLogin}>
            Back to login
          </button>
        </p>
      </form>
    </div>
  );
}
