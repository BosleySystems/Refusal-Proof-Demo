import { readSettlement } from "../src/settlement.mjs";
import { verifyImpossibilityAtIndex } from "../src/impossibility.mjs";

const idx = Number(process.argv[2]);
if (!Number.isInteger(idx)) {
  console.error(JSON.stringify({ ok: false, error: "usage: node bin/verify_impossibility.mjs <index>" }, null, 2));
  process.exit(1);
}

try {
  const entries = readSettlement();
  const out = verifyImpossibilityAtIndex(entries, idx);
  console.log(JSON.stringify({ ok: true, index: idx, ...out }, null, 2));
} catch (e) {
  console.error(JSON.stringify({ ok: false, error: String(e.message || e) }, null, 2));
  process.exit(1);
}
