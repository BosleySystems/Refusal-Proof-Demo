import { resetSettlement } from "../src/settlement.mjs";
import { spawnSync } from "node:child_process";

function run(cmd, args) {
  const r = spawnSync(cmd, args, { encoding: "utf8" });
  if (r.status !== 0) {
    throw new Error(`command failed: ${cmd} ${args.join(" ")}\n${r.stdout}\n${r.stderr}`);
  }
  return r.stdout.trim();
}

try {
  resetSettlement();
  run("node", ["bin/demo_allow.mjs"]);
  run("node", ["bin/demo_refuse.mjs"]);
  const settlement = run("node", ["bin/verify_settlement.mjs"]);
  const replay = run("node", ["bin/replay_range.mjs", "0", "1"]);
  console.log(JSON.stringify({
    ok: true,
    invariant_proved: true,
    settlement: JSON.parse(settlement),
    replay: JSON.parse(replay)
  }, null, 2));
} catch (e) {
  console.error(JSON.stringify({ ok: false, error: String(e.message || e) }, null, 2));
  process.exit(1);
}
