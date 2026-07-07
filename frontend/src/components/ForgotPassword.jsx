import { useState } from "react";
import { auth } from "../api.js";

export default function ForgotPassword({ onSwitch }) {
  const [email, setEmail] = useState("");
  const [notice, setNotice] = useState(null);
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);

  async function submit(e) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const res = await auth.forgotPassword(email);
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
        <h1>Reset your password</h1>
        <p className="auth-sub">
          Enter your email and we'll send a reset link.
        </p>

        {error && <div className="banner error">{error}</div>}
        {notice && <div className="banner success">{notice}</div>}

        <label>
          Email
          <input
            type="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            autoComplete="email"
            required
          />
        </label>

        <button type="submit" disabled={busy || !email}>
          {busy ? "Sending…" : "Send reset link"}
        </button>

        <p className="auth-switch">
          <button type="button" className="link" onClick={onSwitch}>
            Back to login
          </button>
        </p>
      </form>
    </div>
  );
}
