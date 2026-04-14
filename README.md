# Refusal-Proof Demo

**Deeper proof harness for governed execution.**

Refusal-Proof Demo shows that approval, refusal, and deferral are first-class governed outcomes.

It demonstrates:
- ALLOW
- REFUSE
- DEFER
- receipt verification
- replay
- settlement verification
- impossibility verification

## Quick start

```bash
npm ci
node examples/agent_wrapper.mjs allow
node examples/agent_wrapper.mjs refuse
node examples/agent_wrapper.mjs defer
./prove_full_invariant.sh