import fs from "node:fs";
import path from "node:path";

function readJSON(p) {
  return JSON.parse(fs.readFileSync(p, "utf8"));
}

export function loadFixture(dirName) {
  const base = path.join(process.cwd(), "fixtures", dirName);
  return {
    request: readJSON(path.join(base, "request.json")),
    policy: readJSON(path.join(base, "policy.json")),
    authority: readJSON(path.join(base, "authority.json")),
    evidence: readJSON(path.join(base, "evidence.json")),
    external_state: readJSON(path.join(base, "external_state.json"))
  };
}
