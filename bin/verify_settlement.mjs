import { readSettlement } from "../src/settlement.mjs";
import { canonicalize, sha256Hex } from "../src/canon.mjs";

try {
  const entries = readSettlement();
  let prev = "GENESIS";
  for (let i = 0; i < entries.length; i++) {
    const e = entries[i];
    if (e.index !== i) throw new Error(`index mismatch at ${i}`);
    if (e.prev_hash !== prev) throw new Error(`prev_hash mismatch at ${i}`);
    const payload = { ...e, event_hash: "__PLACEHOLDER__" };
    const expected = sha256Hex(canonicalize(payload)).toString();
    if (e.event_hash !== expected) throw new Error(`event_hash mismatch at ${i}`);
    prev = e.event_hash;
  }
  console.log(JSON.stringify({
    ok: true,
    entries: entries.length,
    head: entries[0]?.event_hash || null,
    tail: entries[entries.length - 1]?.event_hash || null
  }, null, 2));
} catch (e) {
  console.error(JSON.stringify({ ok: false, error: String(e.message || e) }, null, 2));
  process.exit(1);
}
