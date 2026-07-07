import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

export default defineConfig({
  plugins: [react()],
  server: {
    // Used only for local `npm run dev`; in containers the nginx tier proxies /api.
    proxy: {
      "/api": "http://localhost:3000",
    },
  },
});
