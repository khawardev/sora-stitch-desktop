// electron-builder drops every node_modules folder from extraResources, and the Next.js server needs its own.
// So the server (.next/standalone, staged by stage-server.mjs) is copied into Resources/server here, before signing.
const { cpSync } = require("node:fs");
const path = require("node:path");

exports.default = async ({ appOutDir, electronPlatformName, packager }) => {
  const resources = electronPlatformName === "darwin"
    ? path.join(appOutDir, `${packager.appInfo.productFilename}.app`, "Contents", "Resources")
    : path.join(appOutDir, "resources");
  cpSync(".next/standalone", path.join(resources, "server"), { recursive: true, verbatimSymlinks: true });
};
