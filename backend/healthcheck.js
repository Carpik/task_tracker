// Minimal healthcheck used by Compose to verify the API is serving.
import http from "http";

const port = process.env.PORT || 3000;

const req = http.get(
  { host: "127.0.0.1", port, path: "/api/health", timeout: 4000 },
  (res) => {
    process.exit(res.statusCode === 200 ? 0 : 1);
  }
);

req.on("error", () => process.exit(1));
req.on("timeout", () => {
  req.destroy();
  process.exit(1);
});
