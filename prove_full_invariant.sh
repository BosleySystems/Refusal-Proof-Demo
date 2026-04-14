#!/usr/bin/env bash
set -euo pipefail

node bin/reset_demo.mjs
node bin/demo_allow.mjs >/dev/null
node bin/demo_refuse.mjs >/dev/null
node bin/demo_defer.mjs >/dev/null

node bin/verify_receipt.mjs 0
node bin/verify_receipt.mjs 1
node bin/verify_receipt.mjs 2

node bin/verify_impossibility.mjs 2
node bin/verify_settlement.mjs
node bin/replay_range.mjs 0 2
