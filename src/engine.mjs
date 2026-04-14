import { SCHEMA, assert, requireSchema } from "./schemas.mjs";
import { sha256Hex } from "./hash.mjs";

/**
 * Deterministic canonical JSON (stable key order) so hashes are replayable.
 * (No deps, audit-friendly.)
 */
function canon(value) {
  if (value === null || typeof value !== "object") return value;
  if (Array.isArray(value)) return value.map(canon);
  const out = {};
  for (const k of Object.keys(value).sort()) out[k] = canon(value[k]);
  return out;
}
function canonStringify(value) {
  return JSON.stringify(canon(value));
}
function canonHash(value) {
  return sha256Hex(canonStringify(value));
}

function inWindow(ts, from, to) {
  const t = Date.parse(ts);
  const a = Date.parse(from);
  const b = Date.parse(to);
  return Number.isFinite(t) && Number.isFinite(a) && Number.isFinite(b) && t >= a && t <= b;
}

function hasScope(authority, actionType) {
  return Array.isArray(authority.scopes) && authority.scopes.includes(actionType);
}

function evidenceIndex(evidence) {
  const m = new Map();
  for (const it of (evidence.items || [])) {
    if (it && typeof it.type === "string") m.set(it.type, it);
  }
  return m;
}

function policyRequiredEvidence(policy) {
  const rules = Array.isArray(policy.rules) ? policy.rules : [];
  const rule = rules.find(r => r && Array.isArray(r.require_evidence));
  return rule ? rule.require_evidence : [];
}

/**
 * Patent 6 artifact MUST match impossibility.v1 schema:
 * required: decided_at, outcome, snapshot, excluded_outcomes (objects)
 * and NO extra properties.
 */
function makeImpossibility({ decided_at, outcome, snapshot, determinatives, missing_evidence_set }) {
  const excluded = [];

  const basisFrom = (codes) => Array.isArray(codes) ? codes.map(String).slice(0, 16) : [];

  // We prove "what could not have happened" at decision time.
  if (outcome === "ALLOW") {
    excluded.push({
      outcome: "REFUSE",
      basis: ["AUTHORITY_VALID_AND_SUFFICIENT_EVIDENCE"]
    });
    excluded.push({
      outcome: "DEFER",
      basis: ["EVIDENCE_SUFFICIENT"]
    });
  } else if (outcome === "DEFER") {
    // If deferred, ALLOW was impossible due to missing evidence
    excluded.push({
      outcome: "ALLOW",
      basis: missing_evidence_set.length
        ? ["EVIDENCE_INSUFFICIENT:" + missing_evidence_set.join(",")]
        : ["EVIDENCE_INSUFFICIENT"]
    });
    // REFUSE is excluded only if authority was valid (we express via determinatives)
    excluded.push({
      outcome: "REFUSE",
      basis: ["AUTHORITY_VALID_SO_NOT_REFUSE"]
    });
  } else if (outcome === "REFUSE") {
    // If refused, ALLOW was impossible due to determinatives (authority / extstate / etc.)
    const codes = determinatives.map(d => d.code).filter(Boolean);
    excluded.push({
      outcome: "ALLOW",
      basis: codes.length ? basisFrom(codes) : ["CONSTRAINTS_NOT_SATISFIED"]
    });
    // DEFER is impossible when authority gate failed (or any hard determinative)
    excluded.push({
      outcome: "DEFER",
      basis: ["HARD_DETERMINATIVE_NO_DEFERRAL"]
    });
  } else {
    // Defensive: unknown outcome should never happen
    excluded.push({ outcome: "ALLOW", basis: ["INVALID_OUTCOME"] });
    excluded.push({ outcome: "REFUSE", basis: ["INVALID_OUTCOME"] });
    excluded.push({ outcome: "DEFER", basis: ["INVALID_OUTCOME"] });
  }

  const impossibility = {
    schema_version: SCHEMA.IMPOSSIBILITY_V1,
    decided_at,
    outcome,
    snapshot,
    excluded_outcomes: excluded
  };

  requireSchema(impossibility, SCHEMA.IMPOSSIBILITY_V1, "impossibility");
  return impossibility;
}

export function evaluate({ request, policy, authority, evidence, external_state }) {
  requireSchema(request, SCHEMA.REQUEST_V1, "request");
  requireSchema(policy, SCHEMA.POLICY_V1, "policy");
  requireSchema(authority, SCHEMA.AUTHORITY_V1, "authority");
  requireSchema(evidence, SCHEMA.EVIDENCE_V1, "evidence");
  requireSchema(external_state, SCHEMA.EXTSTATE_V1, "external_state");

  const decided_at = request.requested_at;
  assert(typeof decided_at === "string" && decided_at.length > 0, "request.requested_at required");

  const actionType = request.action?.type;
  assert(typeof actionType === "string" && actionType.length > 0, "request.action.type required");

  // Determinatives (hard failures) and Missing Evidence Set (MES)
  const determinatives = [];
  const determinative_codes = [];
  const missingEvidence = [];

  // ---- Authority gate (scope + time + principal binding) ----
  if (!inWindow(decided_at, authority.valid_from, authority.valid_to)) {
    determinatives.push({ code: "AUTH_EXPIRED_OR_NOT_YET_VALID", detail: "requested_at not within authority validity" });
  }
  if (authority.principal_id !== request.issuer?.principal_id) {
    determinatives.push({ code: "AUTH_PRINCIPAL_MISMATCH", detail: "issuer principal_id != authority principal_id" });
  }
  if (!hasScope(authority, actionType)) {
    determinatives.push({ code: "AUTH_SCOPE_MISSING", detail: `missing scope for action ${actionType}` });
  }

  // ---- Evidence sufficiency (policy rule) ----
  const requireEvidence = policyRequiredEvidence(policy);
  if (requireEvidence.length) {
    const idx = evidenceIndex(evidence);
    for (const t of requireEvidence) {
      if (!idx.has(t)) missingEvidence.push(String(t));
    }
  }

  // ---- External state binding (simple exemplar) ----
  const target = request.action?.target;
  const srcs = Array.isArray(external_state.sources) ? external_state.sources : [];
  if (typeof target === "string" && target.startsWith("record:")) {
    const found = srcs.find(s => s && s.record === target);
    if (!found) determinatives.push({ code: "EXTSTATE_MISSING", detail: `no external_state for ${target}` });
  }

  // Outcome selection (deterministic)
  let outcome = "ALLOW";
  if (determinatives.length > 0) outcome = "REFUSE";
  else if (missingEvidence.length > 0) outcome = "DEFER";

  // Hash anchors for replay/verifier
  const policy_hash = canonHash(policy);
  const authority_hash = canonHash(authority);
  const evidence_hash = canonHash(evidence);
  const external_state_hash = canonHash(external_state);

  const receipt = {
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
  };

  requireSchema(receipt, SCHEMA.OUTCOME_V1, "receipt");

  const snapshot = {
    policy_hash,
    authority_hash,
    evidence_hash,
    external_state_hash
  };

  const impossibility = makeImpossibility({
    decided_at,
    outcome,
    snapshot,
    determinatives,
    missing_evidence_set: missingEvidence
  });

  return { receipt, impossibility };
}

export { evaluate as computeAdmissibility };
