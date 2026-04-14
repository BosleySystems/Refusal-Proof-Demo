import { SCHEMA, assert, requireSchema } from "./schemas.mjs";
import { sha256Hex } from "./hash.mjs";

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
  for (const it of (evidence.items || [])) m.set(it.type, it);
  return m;
}

export function evaluate({ request, policy, authority, evidence, external_state }) {
  requireSchema(request, SCHEMA.REQUEST_V1, "request");
  requireSchema(policy, SCHEMA.POLICY_V1, "policy");
  requireSchema(authority, SCHEMA.AUTHORITY_V1, "authority");
  requireSchema(evidence, SCHEMA.EVIDENCE_V1, "evidence");
  requireSchema(external_state, SCHEMA.EXTSTATE_V1, "external_state");

  const actionType = request.action?.type;
  assert(typeof actionType === "string" && actionType.length > 0, "request.action.type required");

  // Determinatives
  const determinatives = [];
  const missingEvidence = [];

  // Authority gate
  if (!inWindow(request.requested_at, authority.valid_from, authority.valid_to)) {
    determinatives.push({ code: "AUTH_EXPIRED_OR_NOT_YET_VALID", detail: "requested_at not within grant window" });
  }
  if (authority.principal_id !== request.issuer?.principal_id) {
    determinatives.push({ code: "AUTH_PRINCIPAL_MISMATCH", detail: "issuer principal_id != authority principal_id" });
  }
  if (!hasScope(authority, actionType)) {
    determinatives.push({ code: "AUTH_SCOPE_MISSING", detail: `missing scope for action ${actionType}` });
  }

  // Evidence sufficiency gate (policy rules)
  const rules = Array.isArray(policy.rules) ? policy.rules : [];
  const requireEvidenceRule = rules.find(r => Array.isArray(r.require_evidence));
  if (requireEvidenceRule) {
    const idx = evidenceIndex(evidence);
    for (const t of requireEvidenceRule.require_evidence) {
      if (!idx.has(t)) missingEvidence.push(t);
    }
  }

  // External state binding (simple example): must provide the record referenced
  const target = request.action?.target;
  const srcs = Array.isArray(external_state.sources) ? external_state.sources : [];
  if (typeof target === "string" && target.startsWith("record:")) {
    const found = srcs.find(s => s.record === target);
    if (!found) determinatives.push({ code: "EXTSTATE_MISSING", detail: `no external_state for ${target}` });
  }

  let outcome = "ALLOW";
  if (determinatives.length > 0) outcome = "REFUSE";
  else if (missingEvidence.length > 0) outcome = "DEFER";

  const outcomeArtifact = {
    schema_version: SCHEMA.OUTCOME_V1,
    proposal_id: request.proposal_id,
    decided_at: request.requested_at,
    outcome,
    determinatives,
    missing_evidence: missingEvidence,
    policy_ref: { policy_id: policy.policy_id, policy_version: policy.policy_version, policy_hash: "sha256:" + sha256Hex(policy) },
    authority_ref: { grant_id: authority.grant_id, grant_hash: "sha256:" + sha256Hex(authority) },
    evidence_ref: { evidence_hash: "sha256:" + sha256Hex(evidence) },
    external_state_ref: { ext_hash: "sha256:" + sha256Hex(external_state) }
  };

  return outcomeArtifact;
}
