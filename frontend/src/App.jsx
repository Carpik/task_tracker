import { useEffect, useState } from "react";
import { auth, setToken } from "./api.js";
import Workspace from "./components/Workspace.jsx";
import Login from "./components/Login.jsx";
import Signup from "./components/Signup.jsx";
import VerifyEmail from "./components/VerifyEmail.jsx";
import ForgotPassword from "./components/ForgotPassword.jsx";
import ResetPassword from "./components/ResetPassword.jsx";

export default function App() {
  const [user, setUser] = useState(null);
  const [checking, setChecking] = useState(true);
  const [authView, setAuthView] = useState("login"); // 'login' | 'signup' | 'forgot'

  // Email links land on /verify?token=... or /reset?token=... — always public.
  const path = window.location.pathname;
  const isVerifyRoute = path.startsWith("/verify");
  const isResetRoute = path.startsWith("/reset");
  const isPublicRoute = isVerifyRoute || isResetRoute;

  useEffect(() => {
    if (isPublicRoute) {
      setChecking(false);
      return;
    }
    // Restore session if a token is present and still valid.
    auth
      .me()
      .then(setUser)
      .catch(() => {
        setToken(null);
        setUser(null);
      })
      .finally(() => setChecking(false));
  }, []);

  async function handleLogout() {
    try {
      await auth.logout();
    } catch {
      /* ignore */
    }
    setToken(null);
    setUser(null);
  }

  if (isVerifyRoute) return <VerifyEmail />;
  if (isResetRoute) return <ResetPassword />;

  if (checking) {
    return (
      <div className="app">
        <div className="banner">Loading…</div>
      </div>
    );
  }

  if (!user) {
    if (authView === "signup")
      return <Signup onSwitch={() => setAuthView("login")} />;
    if (authView === "forgot")
      return <ForgotPassword onSwitch={() => setAuthView("login")} />;
    return (
      <Login
        onLoggedIn={setUser}
        onSwitch={() => setAuthView("signup")}
        onForgot={() => setAuthView("forgot")}
      />
    );
  }

  return <Workspace user={user} onLogout={handleLogout} />;
}
