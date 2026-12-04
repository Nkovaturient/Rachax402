/**
 * Side-effect import that loads the package `.env`. It must be the FIRST import of index.ts.
 *
 * ES modules evaluate every import before the importing file's own code. A `config()` call written in index.ts
 * therefore ran after lib/contracts.ts had already read BASE_RPC_URL and the ERC-8004 registry addresses (and
 * after lib/erc8004.ts had built its RPC client from them), so values that lived only in `.env` never reached them.
 */

import { PACKAGE_ENV_FILE, loadDotEnv } from "./lib/env.js";

loadDotEnv(PACKAGE_ENV_FILE);
