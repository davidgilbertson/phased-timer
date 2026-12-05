import { readFileSync } from "node:fs";
import { join } from "node:path";
import { env } from "node:process";
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { VitePWA } from "vite-plugin-pwa";

const APP_DISPLAY_NAME = "Phased Timer";

export default defineConfig(({ command, isPreview }) => {
  const certDir =
    command === "serve" && !isPreview ? join(env.LOCALAPPDATA, "dev-certs") : undefined;
  return {
    server: {
      host: true,
      port: 8080,
      https: certDir && {
        cert: readFileSync(join(certDir, "dev-server.pem")),
        key: readFileSync(join(certDir, "dev-server-key.pem")),
      },
    },
    plugins: [
      react(),
      VitePWA({
        registerType: "autoUpdate",
        includeAssets: ["**/*", "!_headers", "!**/_headers"],
        manifest: {
          id: "/",
          name: APP_DISPLAY_NAME,
          short_name: APP_DISPLAY_NAME,
          description: "A simple hold/rest interval timer.",
          start_url: "/",
          display: "standalone",
          orientation: "portrait",
          theme_color: "#04060f",
          background_color: "#04060f",
          icons: [
            {
              src: "/icon-v2-192.png",
              sizes: "192x192",
              type: "image/png",
              purpose: "any maskable",
            },
            {
              src: "/icon-v2-512.png",
              sizes: "512x512",
              type: "image/png",
              purpose: "any maskable",
            },
          ],
        },
        workbox: {
          navigateFallback: "/index.html",
        },
      }),
    ],
  };
});
