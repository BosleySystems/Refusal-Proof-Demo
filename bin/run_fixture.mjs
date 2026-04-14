import fs from "node:fs";
import path from "node:path";
import { computeAdmissibility } from "../src/engine.mjs";
import { appendSettlement } from "../src/settlement.mjs";

function readJSON(p) {
  return JSON.parse(fs.readFileSync(p, "utf8"));
}

export function runFixtureDir(dirName) {
  const dir = path.join(process.cwd(), "fixtures", dirName);

  const request = readJSON(path.join(dir, "request.json"));
  const policy = readJSON(path.join(dir, "policy.json"));
  const authority = readJSON(path.join(dir, "authority.json"));
  const evidence = readJSON(path.join(dir, "evidence.json"));
  const external_state = readJSON(path.join(dir, "external_state.json"));

  const { receipt, impossibility } = computeAdmissibility({
    request,
    policy,
    authority,
    evidence,
    external_state
  });

  const entry = appendSettlement({
    proposal_id: receipt.proposal_id,
    outcome: receipt.outcome,
    receipt,
    impossibility
  });

  console.log(JSON.stringify({
    ok: true,
    dir: dirName,
    outcome: receipt.outcome,
    proposal_id: receipt.proposal_id,
    event_hash: entry.event_hash
  }, null, 2));
}

export default runFixtureDir;
