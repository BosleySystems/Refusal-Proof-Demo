import { readSettlement } from "../src/settlement.mjs";

const idx = Number(process.argv[2]);
if (!Number.isFinite(idx)) {
  console.error(JSON.stringify({ ok: false, error: "usage: node bin/verify_receipt.mjs <index>" }, null, 2));
  process.exit(1);
}

try {
  const entries = readSettlement();
  if (idx < 0 || idx >= entries.length) throw new Error(`index out of range: ${idx}`);
  const e = entries[idx];
  console.log(JSON.stringify({
    ok: true,
    index: e.index,
    proposal_id: e.proposal_id,
    outcome: e.outcome,
    event_hash: e.event_hash
  }, null, 2));
} catch (e) {
  console.error(JSON.stringify({ ok: false, error: String(e.message || e) }, null, 2));
  process.exit(1);
}
