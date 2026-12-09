"use strict";

const fs = require("node:fs");
const path = require("node:path");
const { patchSource } = require("./ws3-fca-error-patch");

const packageRoot = path.join(__dirname, "..", "node_modules", "ws3-fca-legacy");
const packageJsonPath = path.join(packageRoot, "package.json");
if (!fs.existsSync(packageJsonPath)) throw new Error("[postinstall] ws3-fca-legacy alias is missing.");
const metadata = JSON.parse(fs.readFileSync(packageJsonPath, "utf8"));
if (metadata.version !== "2.0.1" || metadata.name !== "ws3-fca") {
  throw new Error("[postinstall] Expected aliased ws3-fca@2.0.1; received " + String(metadata.name) + "@" + String(metadata.version));
}

const rootUtilsFile = path.join(packageRoot, "utils.js");
if (!fs.existsSync(rootUtilsFile)) throw new Error("[postinstall] Legacy ws3-fca package-root utils.js was not found.");
const original = fs.readFileSync(rootUtilsFile, "utf8");
const patched = patchSource(original);
if (!patched.includes("ECLIPSE_WS3_HTTP_DIAGNOSTICS_V1")) {
  throw new Error("[postinstall] Legacy ws3-fca parser did not match the verified 2.0.1 patch seam; refusing an unpatched legacy engine.");
}
if (patched !== original) {
  fs.writeFileSync(rootUtilsFile, patched, "utf8");
  console.log("[postinstall] Applied guarded HTTP diagnostics to ws3-fca-legacy@2.0.1.");
} else {
  console.log("[postinstall] Legacy ws3-fca HTTP diagnostics already present.");
}
