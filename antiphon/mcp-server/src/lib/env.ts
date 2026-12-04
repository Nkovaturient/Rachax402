import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { config } from "dotenv";

/** The package's own `.env`, wherever the package is installed (this file sits in `src/lib` or `dist/lib`). */
export const PACKAGE_ENV_FILE = resolve(dirname(fileURLToPath(import.meta.url)), "..", "..", ".env");

/**
 * Loads a dotenv file into `target` (the process environment by default).
 *   - Quiet: dotenv 17 logs "injecting env" to stdout, which is the MCP protocol channel.
 *   - Never overrides: a value the host already set (a Claude Desktop `env` block, the shell) beats the file.
 *   - A missing file is fine.
 */
export function loadDotEnv(file: string, target: Record<string, string | undefined> = process.env): void {
  config({ path: file, quiet: true, processEnv: target as Record<string, string> });
}
