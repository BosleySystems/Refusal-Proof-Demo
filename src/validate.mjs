import fs from "node:fs";
import path from "node:path";
import addFormats from "ajv-formats";
import Ajv2020 from "ajv/dist/2020.js";

const ajv = new Ajv2020({
  allErrors: true,
  strict: true
});
addFormats(ajv);

function loadSchema(id) {
  const p = path.join(process.cwd(), "src", "schemas", `${id}.schema.json`);
  return JSON.parse(fs.readFileSync(p, "utf8"));
}

const SCHEMA_IDS = [
  "request.v1",
  "policy.v1",
  "authority.v1",
  "evidence.v1",
  "external_state.v1",
  "receipt.v1",
  "impossibility.v1",
  "settlement.v1"
];

for (const id of SCHEMA_IDS) {
  ajv.addSchema(loadSchema(id), id);
}

export function validateOrThrow(id, data) {
  const ok = ajv.validate(id, data);
  if (!ok) {
    const msg = ajv.errorsText(ajv.errors, { separator: " | " });
    const err = new Error(`schema ${id} invalid: ${msg}`);
    err.details = ajv.errors;
    throw err;
  }
}
