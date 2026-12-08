/**
 * @coinbase/cdp-sdk CJS calls require("jose"). jose 6 is ESM-only, and
 * Vercel's Node runtime throws ERR_REQUIRE_ESM on that require.
 * JWT helpers are already async, so load jose with import() instead.
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const jwtPath = path.join(root, "node_modules/@coinbase/cdp-sdk/_cjs/auth/utils/jwt.js");

if (!fs.existsSync(jwtPath)) {
  console.log("patch-cdp-jose: @coinbase/cdp-sdk not installed, skipping");
  process.exit(0);
}

const source = fs.readFileSync(jwtPath, "utf8");
if (source.includes("function loadJose(")) {
  process.exit(0);
}

const requireLine = 'const jose_1 = require("jose");\n';
if (!source.includes(requireLine)) {
  console.error("patch-cdp-jose: jwt.js no longer require()s jose; update the patch");
  process.exit(1);
}

const loader = `let joseModulePromise;
function loadJose() {
    if (!joseModulePromise) {
        joseModulePromise = import("jose");
    }
    return joseModulePromise;
}
`;

let next = source.replace(requireLine, loader);
const patched = next.replace(
  /async function (generateWalletJwt|isValidECKey|buildECJWT|buildEdwardsJWT)\(([^)]*)\) \{\n/g,
  "async function $1($2) {\n    const jose_1 = await loadJose();\n",
);

if (patched === source || !patched.includes("function loadJose(")) {
  console.error("patch-cdp-jose: failed to rewrite jwt.js");
  process.exit(1);
}

const uses = patched.match(/jose_1\./g) ?? [];
if (uses.length < 4) {
  console.error("patch-cdp-jose: jose call sites missing after rewrite");
  process.exit(1);
}

fs.writeFileSync(jwtPath, patched);
console.log("patch-cdp-jose: jwt.js now imports jose dynamically");
