import { readSettlement } from "../src/settlement.mjs";

const a = Number(process.argv[2]);
const b = Number(process.argv[3]);
if (!Number.isFinite(a) || !Number.isFinite(b)) {
  console.error(JSON.stringify({ ok: false, error: "usage: node bin/replay_range.mjs <start> <end>" }, null, 2));
  process.exit(1);
}

try {
  const entries = readSettlement();
  if (a < 0 || b < a || b >= entries.length) throw new Error("invalid range");
  const slice = entries.slice(a, b + 1).map(e => ({
    index: e.index,
    proposal_id: e.proposal_id,
    outcome: e.outcome,
    event_hash: e.event_hash,
    prev_hash: e.prev_hash
  }));
  console.log(JSON.stringify({ ok: true, range: [a, b], slice }, null, 2));
} catch (e) {
  console.error(JSON.stringify({ ok: false, error: String(e.message || e) }, null, 2));
  process.exit(1);
}
