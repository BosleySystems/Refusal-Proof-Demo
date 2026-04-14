import crypto from "node:crypto";

function sortKeysDeep(x) {
  if (Array.isArray(x)) return x.map(sortKeysDeep);
  if (x && typeof x === "object") {
    const out = {};
    for (const k of Object.keys(x).sort()) out[k] = sortKeysDeep(x[k]);
    return out;
  }
  return x;
}

export function canonicalize(obj) {
  return JSON.stringify(sortKeysDeep(obj));
}

export function sha256Hex(str) {
  return crypto.createHash("sha256").update(str).digest("hex");
}

export function canonHash(obj) {
  return "sha256:" + sha256Hex(canonicalize(obj));
}
