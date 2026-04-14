#!/usr/bin/env bash
set -euo pipefail

FILE="src/engine.mjs"
STAMP="$(date +%Y%m%d-%H%M%S)"
cp "$FILE" "${FILE}.bak.${STAMP}"
echo "[ok] backup: ${FILE}.bak.${STAMP}"

node - <<'NODE'
import fs from "node:fs";

const file = "src/engine.mjs";
let s = fs.readFileSync(file, "utf8");

const needle =
`  const receipt = {
    schema_version: SCHEMA.OUTCOME_V1,
    proposal_id: request.proposal_id,
    decided_at,
    outcome,
    policy_hash,
    authority_hash,
    evidence_hash,
    external_state_hash,
    determinatives,
    missing_evidence_set: missingEvidence
  };`;

if (!s.includes(needle)) {
  console.error("[err] expected receipt block not found. Print the area and patch manually:");
  console.error("      nl -ba src/engine.mjs | sed -n '155,195p'");
  process.exit(1);
}

const replacement =
`  const receipt = {
    schema_version: SCHEMA.OUTCOME_V1,
    proposal_id: request.proposal_id,
    decided_at,
    outcome,
    policy_hash,
    authority_hash,
    evidence_hash,
    external_state_hash,
    determinatives,
    missing_evidence_set: missingEvidence,
    determinative_codes: (() => {
      const codes = [];

      // Hard determinatives -> stable string codes
      for (const d of determinatives) {
        if (d && typeof d.code === "string" && d.code.length) codes.push(d.code);
      }

      // Missing evidence -> stable code
      if (missingEvidence.length) codes.push("EVIDENCE_MISSING");

      // Positive basis (category-proof) for ALLOW
      if (outcome === "ALLOW") {
        codes.push("ADMISSIBLE");
        codes.push("AUTHORITY_VALID");
        codes.push("EVIDENCE_SUFFICIENT");
        codes.push("EXTSTATE_BOUND");
      }

      return Array.from(new Set(codes)).sort();
    })()
  };`;

s = s.replace(needle, replacement);
fs.writeFileSync(file, s);
console.log("[ok] patched receipt to include determinative_codes");
NODE

echo "[check] syntax"
node -c src/engine.mjs
echo "[ok] syntax OK"

echo "[prove] reset + 3 clicks"
npm run reset >/dev/null
npm run click1 >/dev/null
npm run click2 >/dev/null
npm run click3 >/dev/null

echo "[prove] show determinative_codes from settlement"
node - <<'NODE'
import { readSettlement } from "./src/settlement.mjs";
const entries = readSettlement();
console.log(JSON.stringify(entries.map(e=>({
  index: e.index,
  proposal_id: e.proposal_id,
  outcome: e.outcome,
  determinative_codes: e.receipt?.determinative_codes ?? null
})), null, 2));
NODE

echo "[ok] done"
