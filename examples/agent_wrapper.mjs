#!/usr/bin/env node
/**
 * Minimal AEG mental model:
 * request permission -> execute only if allowed -> verify afterward
 *
 * This is an adoption-facing wrapper example, not the proof core.
 */

import { execFileSync } from "node:child_process";

function runNode(script, args = []) {
  const out = execFileSync("node", [script, ...args], {
    encoding: "utf8",
    stdio: ["ignore", "pipe", "inherit"],
  });
  return JSON.parse(out);
}

// Simulated "issue" step using existing demo fixtures.
// For the quickstart, choose one of: allow | refuse | defer
const mode = process.argv[2] || "allow";

const map = {
  allow: "bin/demo_allow.mjs",
  refuse: "bin/demo_refuse.mjs",
  defer: "bin/demo_defer.mjs",
};

if (!map[mode]) {
  console.error(`usage: node examples/agent_wrapper.mjs <allow|refuse|defer>`);
  process.exit(1);
}

// Start clean so the example is deterministic.
runNode("bin/reset_demo.mjs");

// Ask the gate for a decision.
const decision = runNode(map[mode]);

// REFUSE / DEFER stop execution cleanly.
if (decision.outcome !== "ALLOW") {
  console.log(JSON.stringify({
    ok: false,
    stage: "gate",
    decision: decision.outcome,
    proposal_id: decision.proposal_id,
    event_hash: decision.event_hash,
    message: "Execution blocked by AEG.",
  }, null, 2));
  process.exit(0);
}

// Existing app/tool call would happen here.
const result = {
  ok: true,
  stage: "execute",
  action: "deploy",
  target: "service:smartlabel-web",
  status: "executed",
};

// Verify the receipt after execution.
const receipt = runNode("bin/verify_receipt.mjs", ["0"]);

console.log(JSON.stringify({
  ok: true,
  decision: decision.outcome,
  executed: result,
  verified: receipt,
}, null, 2));
