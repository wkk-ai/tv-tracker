import { createHash } from "node:crypto";
import react from "@vitejs/plugin-react";
import type { Plugin } from "vite";
import { defineConfig } from "vitest/config";
import { API_URL } from "./src/lib/config.ts";

/** Tells the browser which addresses the published page may load from. Everything else is blocked. */
function contentPolicy(): Plugin {
  return {
    name: "content-policy",
    apply: "build",
    transformIndexHtml: {
      order: "post",
      handler(html) {
        const inline = /<script>([\s\S]*?)<\/script>/.exec(html)?.[1] ?? "";
        const hash = createHash("sha256").update(inline).digest("base64");
        const policy = [
          "default-src 'self'",
          `script-src 'self' 'sha256-${hash}'`,
          "style-src 'self' 'unsafe-inline'",
          "img-src 'self' https://static.tvmaze.com",
          `connect-src 'self' ${API_URL} https://api.tvmaze.com`,
          "object-src 'none'",
          "base-uri 'none'",
        ].join("; ");
        return html.replace("<head>", `<head>\n    <meta http-equiv="Content-Security-Policy" content="${policy}" />`);
      },
    },
  };
}

export default defineConfig({
  base: "./",
  plugins: [react(), contentPolicy()],
  build: { target: "es2023" },
  test: { include: ["tests/**/*.test.ts"], fileParallelism: false },
});
