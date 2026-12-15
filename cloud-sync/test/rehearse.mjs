// Compile, do not deploy. Run the same contract against the actual dry-run artifact.
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";

const cwd = new URL("../", import.meta.url);
const cmd = (file, args, vars = {}) => execFileSync(file, args, {
  cwd, stdio: "inherit",
  env: { ...process.env, WRANGLER_SEND_METRICS: "false", ...vars },
});
cmd(process.execPath, ["--test", "test/staging.test.mjs"]);
cmd("wrangler", ["deploy", "--dry-run", "--config", "wrangler.example.jsonc", "--outdir", ".wrangler/rehearsal"]);
cmd(process.execPath, ["--test", "test/sync.test.mjs"], { SYNC_REHEARSAL: "1" });
const bundle = await readFile(new URL(".wrangler/rehearsal/index.js", cwd));
console.log("Verified local staging bundle SHA-256:", createHash("sha256").update(bundle).digest("hex"));
