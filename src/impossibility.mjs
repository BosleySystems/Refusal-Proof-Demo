import fs from "node:fs";
import path from "node:path";
import { canonicalize, sha256Hex } from "./canon.mjs";
import { validateOrThrow } from "./validate.mjs";

function h(obj) {
  return "sha256:" + sha256Hex(canonicalize(obj)).toString();
}

function basisFromReceipt(receipt) {
  const out = [];

  if (receipt && Array.isArray(receipt.determinatives) && receipt.determinatives.length) {
    for (const d of receipt.determinatives) out.push(String(d));
  }

  if (receipt && Array.isArray(receipt.missing_evidence) && receipt.missing_evidence.length) {
    out.push("missing_evidence:" + receipt.missing_evidence.map(String).join(","));
  }

  if (!out.length) out.push("computed_under_evaluated_constraints");
  return out;
}

export function buildImpossibility({ request, policy, authority, evidence, external_state, receipt, outcome }) {
  const decided_at =
    (request && request.requested_at) ||
    (receipt && receipt.decided_at) ||
    "1970-01-01T00:00:00.000Z";

  const snapshot = {
    proposal_hash: h(request),
    policy_hash: h(policy),
    authority_hash: h(authority),
    evidence_hash: h(evidence),
    external_state_hash: h(external_state),
  };

  const all = ["ALLOW", "REFUSE", "DEFER"];
  const excluded = all.filter((x) => x !== outcome);
  const baseBasis = basisFromReceipt(receipt);

  const excluded_outcomes = excluded.map((x) => ({
    outcome: x,
    basis: [
      `excluded_by_constraints_for_actual_outcome:${outcome}`,
      ...baseBasis,
    ],
  }));

  const impossibility = {
    schema_version: "impossibility.v1",
    decided_at,
    outcome,
    snapshot,
    excluded_outcomes,
  };

  validateOrThrow("impossibility.v1", impossibility);
  return impossibility;
}

function fixtureDirFromProposalId(proposalId) {
  if (proposalId === "P-ALLOW-0001") return "click1_allow";
  if (proposalId === "P-REFUSE-0002") return "click2_refuse";
  if (proposalId === "P-DEFER-0003") return "click3_defer";
  if (proposalId === "P-IMPOSSIBLE-0004") return "click3_impossible";
  throw new Error(`unknown proposal_id: ${proposalId}`);
}

function readJson(p) {
  return JSON.parse(fs.readFileSync(p, "utf8"));
}

export function verifyImpossibilityAtIndex(entries, idx) {
  if (!Array.isArray(entries)) throw new Error("entries must be an array");
  if (!Number.isInteger(idx)) throw new Error("index must be an integer");
  if (idx < 0 || idx >= entries.length) throw new Error(`index out of range: ${idx}`);

  const entry = entries[idx];
  const fixtureDir = fixtureDirFromProposalId(entry.proposal_id);
  const base = path.join(process.cwd(), "fixtures", fixtureDir);

  const request = readJson(path.join(base, "request.json"));
  const policy = readJson(path.join(base, "policy.json"));
  const authority = readJson(path.join(base, "authority.json"));
  const evidence = readJson(path.join(base, "evidence.json"));
  const external_state = readJson(path.join(base, "external_state.json"));

  const impossibility = buildImpossibility({
    request,
    policy,
    authority,
    evidence,
    external_state,
    receipt: entry,
    outcome: entry.outcome,
  });

  validateOrThrow("impossibility.v1", impossibility);

  return {
    proposal_id: entry.proposal_id,
    outcome: entry.outcome,
    impossibility,
  };
}
