import { spawn } from "node:child_process";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const suites = [
  "01-genesis-and-mint.mjs",
  "02-dex-pools-zap-fees.mjs",
  "03-reserve-redemption-auctions.mjs",
  "04-primary-mint-close.mjs",
  "05-lending-credit.mjs",
  "06-foreclosure.mjs",
  "07-credit-machines-and-seized-is.mjs",
  "08-seizure-revival-and-recovery.mjs",
  "09-self-financed-tranches.mjs",
  "10-concurrency-stress-invariants.mjs",
];

const runOne = (file) =>
  new Promise((resolve) => {
    const child = spawn(process.execPath, [join(here, file)], { stdio: "inherit" });
    child.on("exit", (code) => resolve(code ?? 1));
  });

let failed = 0;
for (const file of suites) {
  console.log(`\n### ${file}`);
  const code = await runOne(file);
  if (code !== 0) {
    failed += 1;
    console.error(`### FAILED ${file} (exit ${code})`);
  }
}

if (failed > 0) {
  console.error(`\n${failed}/${suites.length} PocketIC suites failed`);
  process.exit(1);
}
console.log(`\nAll ${suites.length} PocketIC suites passed`);