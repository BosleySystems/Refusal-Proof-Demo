import fs from "node:fs";
import path from "node:path";
import { canonicalize, sha256Hex } from "./canon.mjs";
import { validateOrThrow } from "./validate.mjs";

const LOG_PATH = path.join(process.cwd(), "data", "settlement.jsonl");

export function readSettlement() {
  if (!fs.existsSync(LOG_PATH)) return [];
  const lines = fs.readFileSync(LOG_PATH, "utf8").trim().split("\n").filter(Boolean);
  return lines.map((l) => JSON.parse(l));
}

export function appendSettlement({ proposal_id, outcome, receipt, impossibility }) {
  const entries = readSettlement();
  const index = entries.length;
  const prev_hash = index === 0 ? "GENESIS" : entries[index - 1].event_hash;

  const core = {
    schema_version: "settlement.v1",
    index,
    proposal_id,
    outcome,
    receipt,
    impossibility,
    prev_hash,
    event_hash: ""
  };

  // Deterministic event_hash over canonical payload excluding event_hash
  const payload = { ...core, event_hash: "__PLACEHOLDER__" };
  const event_hash = sha256Hex(canonicalize(payload)).toString();

  const finalEntry = { ...core, event_hash };
  validateOrThrow("settlement.v1", finalEntry);

  fs.appendFileSync(LOG_PATH, JSON.stringify(finalEntry) + "\n");
  return finalEntry;
}

export function resetSettlement() {
  if (fs.existsSync(LOG_PATH)) fs.unlinkSync(LOG_PATH);
  return { ok: true, reset: true, file: "data/settlement.jsonl" };
}

export function indexByProposalId() {
  const entries = readSettlement();
  const map = new Map();
  for (const e of entries) map.set(e.proposal_id, e);
  return map;
}

/**
 * Verifier helpers (category-proof):
 * - recompute event_hash deterministically from stored entry fields.
 *
 * IMPORTANT: This must match the append hashing logic.
 * If you already hash differently, update computeEventHash to match EXACTLY.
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

export function computeEventHash(entry) {
  const payload = {
    proposal_id: entry.proposal_id,
    outcome: entry.outcome,
    receipt: entry.receipt,
    impossibility: entry.impossibility,
    prev_hash: entry.prev_hash
  };
  return sha256Hex(canonicalize(payload)).toString();
}


export function findByProposalId(proposal_id) {
  const all = readSettlement();
  return all.find(e => e && e.proposal_id === proposal_id) || null;
}
