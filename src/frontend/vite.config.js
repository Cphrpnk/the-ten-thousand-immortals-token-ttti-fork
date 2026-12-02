import { existsSync, readFileSync } from "node:fs";
import { fileURLToPath, URL } from "url";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";
import environment from "vite-plugin-environment";

const localNetwork =
  process.env.ICP_CLI_NETWORK === "local" ||
  process.env.ICP_CLI_ENVIRONMENT === "local";
const mainnetNetwork =
  process.env.ICP_CLI_NETWORK === "ic" ||
  process.env.ICP_CLI_ENVIRONMENT === "ic";
const useLocalII = localNetwork || process.env.VITE_LOCAL_II === "true";
const localIIUrl = "http://id.ai.localhost:8000/authorize";
const defaultIIUrl = useLocalII ? localIIUrl : "https://id.ai/authorize";

if (
  mainnetNetwork &&
  (useLocalII ||
    process.env.II_URL?.includes("localhost") ||
    process.env.II_URL?.includes("127.0.0.1"))
) {
  throw new Error(
    "Refusing to build mainnet with a local Internet Identity URL",
  );
}

process.env.II_URL = process.env.II_URL || defaultIIUrl;
process.env.II_CANISTER_ID =
  process.env.II_CANISTER_ID || "rdmx6-jaaaa-aaaaa-aaadq-cai";

const localIdsPath = fileURLToPath(
  new URL("../../.icp/cache/mappings/local.ids.json", import.meta.url),
);
const localDescriptorPath = fileURLToPath(
  new URL("../../.icp/cache/networks/local/descriptor.json", import.meta.url),
);

function localIds() {
  if (!existsSync(localIdsPath)) return null;
  const ids = JSON.parse(readFileSync(localIdsPath, "utf8"));
  return ids.backend || ids["dex-core"] ? ids : null;
}

function localEnvJson() {
  const ids = localIds();
  if (!ids) return null;
  return JSON.stringify({
    backend_host: process.env.BACKEND_HOST || "http://localhost:8000",
    backend_canister_id: ids.backend || ids["dex-core"],
    canisters: ids,
    project_id: "undefined",
    ii_derivation_origin: "undefined",
    storage_gateway_url: "undefined",
  });
}

function localEnvCookie() {
  const ids = localIds();
  if (!ids || !existsSync(localDescriptorPath)) return null;
  const descriptor = JSON.parse(readFileSync(localDescriptorPath, "utf8"));
  const rootKey = descriptor["root-key"];
  if (!rootKey) return null;
  const parts = [`ic_root_key=${rootKey}`];
  for (const [name, id] of Object.entries(ids)) {
    if (id) parts.push(`PUBLIC_CANISTER_ID:${name}=${id}`);
  }
  const value = parts.join("&");
  return `ic_env=${encodeURIComponent(value)}; Path=/; SameSite=Lax`;
}

function localEnvMiddleware() {
  return {
    name: "local-env-json",
    configureServer(server) {
      if (!useLocalII) return;
      server.middlewares.use((req, res, next) => {
        const cookie = localEnvCookie();
        if (cookie) res.setHeader("Set-Cookie", cookie);
        if (req.url !== "/env.json" && !req.url?.startsWith("/env.json?")) {
          return next();
        }
        const body = localEnvJson();
        if (!body) {
          res.statusCode = 503;
          res.setHeader("Content-Type", "text/plain");
          res.end(
            "Local backend canister ID not found. Deploy the local network first.",
          );
          return;
        }
        res.setHeader("Content-Type", "application/json");
        res.end(body);
      });
    },
  };
}

export default defineConfig({
  logLevel: "error",
  define: {
    global: "globalThis",
  },
  build: {
    emptyOutDir: true,
    sourcemap: false,
    minify: true,
    rollupOptions: {
      output: {
        manualChunks(id) {
          const match = /\/i18n\/split\/[^/]+\/([^/]+)\.tsx?$/.exec(id);
          return match ? `i18n-${match[1]}` : undefined;
        },
      },
    },
  },
  css: {
    // The CSS minifier drops declarations it cannot parse (for example the
    // invalid `var(--spacing(8))` emitted for a shadcn utility) instead of
    // failing the build. Browsers ignore those declarations as well.
    lightningcss: { errorRecovery: true },
  },
  optimizeDeps: {
    rolldownOptions: {
      transform: { define: { global: "globalThis" } },
    },
  },
  server: {
    proxy: {
      "/api": {
        target: "http://127.0.0.1:8000",
        changeOrigin: true,
      },
    },
  },
  plugins: [
    localEnvMiddleware(),
    environment("all", { prefix: "CANISTER_" }),
    environment("all", { prefix: "DFX_" }),
    environment({
      II_URL: process.env.II_URL,
      II_CANISTER_ID:
        process.env.II_CANISTER_ID ||
        (new URL(process.env.II_URL || "https://id.ai").hostname ===
        "beta.id.ai"
          ? "fgte5-ciaaa-aaaad-aaatq-cai"
          : "rdmx6-jaaaa-aaaaa-aaadq-cai"),
    }),
    react(),
  ],
  resolve: {
    alias: [
      {
        find: "declarations",
        replacement: fileURLToPath(new URL("../declarations", import.meta.url)),
      },
      {
        find: "@",
        replacement: fileURLToPath(new URL("./src", import.meta.url)),
      },
    ],
    dedupe: ["@icp-sdk/core"],
  },
});
