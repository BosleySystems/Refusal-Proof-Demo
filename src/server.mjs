import http from "node:http";
import { computeAdmissibility } from "./engine.mjs";
import { appendSettlement, readSettlement, indexByProposalId } from "./settlement.mjs";

function readBody(req) {
  return new Promise((resolve, reject) => {
    let buf = "";
    req.on("data", (c) => (buf += c));
    req.on("end", () => resolve(buf));
    req.on("error", reject);
  });
}

function send(res, code, obj) {
  const body = JSON.stringify(obj, null, 2);
  res.writeHead(code, {
    "content-type": "application/json; charset=utf-8",
    "content-length": Buffer.byteLength(body)
  });
  res.end(body);
}

export function startServer({ port = 8787 } = {}) {
  const server = http.createServer(async (req, res) => {
    try {
      // Health
      if (req.method === "GET" && req.url === "/") {
        return send(res, 200, { ok: true, name: "refusal-proof-demo", endpoints: ["/v1/admit", "/v1/verify/settlement", "/v1/replay?start=0&end=1", "/v1/receipt/<proposal_id>"] });
      }

      // POST /v1/admit
      if (req.method === "POST" && req.url === "/v1/admit") {
        const raw = await readBody(req);
        const input = JSON.parse(raw);

        // Deterministic decision time: caller can provide nowISO, else use request.requested_at
        const nowISO = input.nowISO || input.request?.requested_at;

        const { receipt, impossibility } = computeAdmissibility({
          request: input.request,
          policy: input.policy,
          authority: input.authority,
          evidence: input.evidence,
          external_state: input.external_state,
          nowISO
        });

        const entry = appendSettlement({
          proposal_id: receipt.proposal_id,
          outcome: receipt.outcome,
          receipt,
          impossibility
        });

        return send(res, 200, { ok: true, receipt, impossibility, settlement_index: entry.index, event_hash: entry.event_hash });
      }

      // GET /v1/verify/settlement
      if (req.method === "GET" && req.url === "/v1/verify/settlement") {
        const entries = readSettlement();
        // Reuse verifier logic quickly: just basic chain checks
        let prev = "GENESIS";
        for (let i = 0; i < entries.length; i++) {
          if (entries[i].index !== i) throw new Error("index mismatch");
          if (entries[i].prev_hash !== prev) throw new Error("prev_hash mismatch");
          prev = entries[i].event_hash;
        }
        return send(res, 200, { ok: true, entries: entries.length, head: entries[0]?.event_hash || null, tail: entries[entries.length - 1]?.event_hash || null });
      }

      // GET /v1/replay?start=&end=
      if (req.method === "GET" && req.url?.startsWith("/v1/replay")) {
        const u = new URL(req.url, "http://localhost");
        const start = Number(u.searchParams.get("start"));
        const end = Number(u.searchParams.get("end"));
        const entries = readSettlement();
        if (!Number.isFinite(start) || !Number.isFinite(end)) throw new Error("start/end required");
        if (start < 0 || end < start || end >= entries.length) throw new Error("invalid range");
        const slice = entries.slice(start, end + 1).map(e => ({
          index: e.index,
          proposal_id: e.proposal_id,
          outcome: e.outcome,
          event_hash: e.event_hash,
          prev_hash: e.prev_hash
        }));
        return send(res, 200, { ok: true, range: [start, end], slice });
      }

      // GET /v1/receipt/<proposal_id>
      if (req.method === "GET" && req.url?.startsWith("/v1/receipt/")) {
        const proposal_id = decodeURIComponent(req.url.split("/").pop() || "");
        const map = indexByProposalId();
        const entry = map.get(proposal_id);
        if (!entry) return send(res, 404, { ok: false, error: "not found" });
        return send(res, 200, { ok: true, proposal_id, receipt: entry.receipt, impossibility: entry.impossibility, event_hash: entry.event_hash, index: entry.index });
      }

      return send(res, 404, { ok: false, error: "not found" });
    } catch (e) {
      return send(res, 400, { ok: false, error: String(e.message || e) });
    }
  });

  server.listen(port, () => {
    console.log(JSON.stringify({ ok: true, listening: true, url: `http://localhost:${port}` }, null, 2));
  });
}
