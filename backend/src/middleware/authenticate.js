import { verifyToken } from "../auth.js";

/**
 * Require a valid Bearer JWT. Tokens are only issued to verified users at
 * login, so a valid token implies a verified account. Sets req.userId.
 */
export function authenticate(req, res, next) {
  const header = req.headers.authorization || "";
  const [scheme, token] = header.split(" ");

  if (scheme !== "Bearer" || !token) {
    return res.status(401).json({ error: "Authentication required" });
  }

  try {
    const payload = verifyToken(token);
    req.userId = Number(payload.sub);
    req.userEmail = payload.email;
    next();
  } catch {
    return res.status(401).json({ error: "Invalid or expired session" });
  }
}
