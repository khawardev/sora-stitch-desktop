import type { NextConfig } from "next";
// standalone: a self-contained server that the Electron app runs (electron/main.js, scripts/stage-server.mjs).
const config: NextConfig = { output: "standalone", poweredByHeader: false, devIndicators: false, allowedDevOrigins: ["127.0.0.1"], outputFileTracingIncludes: { "/api/mockup": ["./assets/references/listing-photo-style.png"] },
  // Restarting `next dev` on a saved Turbopack cache reloads the page in a loop ("HMR hash mismatch", Next 16.4.6).
  experimental: { turbopackFileSystemCacheForDev: false },
  // Native canvas and MuPDF's WebAssembly load at runtime; the MCP route needs them unbundled.
  serverExternalPackages: ["@napi-rs/canvas", "mupdf"],
  // MuPDF only imports node:fs/module under Node; the browser worker never reaches them.
  turbopack: { resolveAlias: { module: { browser: "./lib/empty-module.ts" } } },
  webpack: (webpackConfig, { isServer, webpack }) => {
    if (!isServer) webpackConfig.plugins.push(new webpack.IgnorePlugin({ resourceRegExp: /^(node:fs|module)$/ }));
    return webpackConfig;
  } };
export default config;
