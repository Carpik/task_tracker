import { useEffect, useState } from "react";
import { auth } from "../api.js";

// Reached via the link in the verification email: /verify?token=...
// Verifies the token, shows the result, and routes the user to login.
export default function VerifyEmail() {
  const [state, setState] = useState("verifying"); // verifying | success | error
  const [message, setMessage] = useState("");
  const [email, setEmail] = useState("");
  const [notice, setNotice] = useState(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const token = new URLSearchParams(window.location.search).get("token");
    if (!token) {
      setState("error");
      setMessage("This verification link is missing its token.");
      return;
    }
    auth
      .verify(token)
      .then((res) => {
        setState("success");
        setMessage(res.message);
      })
      .catch((err) => {
        setState("error");
        setMessage(err.message);
      });
  }, []);

  async function resend() {
    setBusy(true);
    setNotice(null);
    try {
      const res = await auth.resend(email);
      setNotice(res.message);
    } catch (err) {
      setNotice(err.message);
    } finally {
      setBusy(false);
    }
  }

  function goToLogin() {
    window.location.href = "/";
  }

  return (
    <div className="auth-wrap">
      <div className="auth-card center">
        <h1>Email verification</h1>

        {state === "verifying" && <div className="banner">Verifying…</div>}

        {state === "success" && (
          <>
            <div className="check-circle" aria-hidden="true">
              ✓
            </div>
            <h2 className="result-title">Email verified</h2>
            <p className="auth-sub">Your account is ready to use.</p>
            <button type="button" onClick={goToLogin}>
              Continue to login
            </button>
          </>
        )}

        {state === "error" && (
          <>
            <div className="check-circle error" aria-hidden="true">
              !
            </div>
            <h2 className="result-title">Expired or invalid link</h2>
            <div className="banner error">{message}</div>
            {notice && <div className="banner success">{notice}</div>}
            <p className="auth-sub">Enter your email to get a new link:</p>
            <label>
              Email
              <input
                type="email"
                placeholder="name@example.com"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                autoComplete="email"
              />
            </label>
            <button
              type="button"
              className="secondary"
              onClick={resend}
              disabled={busy || !email}
            >
              Resend email
            </button>
            <p className="auth-switch">
              <button type="button" className="link" onClick={goToLogin}>
                Back to login
              </button>
            </p>
          </>
        )}
      </div>
    </div>
  );
}
