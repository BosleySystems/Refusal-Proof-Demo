import crypto from "node:crypto";
import { canonicalize } from "./canonicalize.mjs";

export function sha256Hex(obj) {
  const canon = canonicalize(obj);
  return crypto.createHash("sha256").update(canon, "utf8").digest("hex");
}
