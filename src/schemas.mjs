export const SCHEMA = {
  REQUEST_V1: "request.v1",
  POLICY_V1: "policy.v1",
  AUTHORITY_V1: "authority.v1",
  EVIDENCE_V1: "evidence.v1",
  EXTSTATE_V1: "external_state.v1",
  OUTCOME_V1: "outcome.v1",
  SETTLE_V1: "settlement.v1"
};

export function assert(cond, msg) {
  if (!cond) throw new Error(msg);
}

export function requireSchema(obj, schemaVersion, name) {
  assert(obj && typeof obj === "object", `${name} must be object`);
  assert(obj.schema_version === schemaVersion, `${name}.schema_version must be ${schemaVersion}`);
}
