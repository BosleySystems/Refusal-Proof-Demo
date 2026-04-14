import http from 'node:http';
import path from 'node:path';
import fs from 'node:fs/promises';
import { spawn, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const PUBLIC_DIR = path.join(ROOT, 'public', 'demo');
const HOST = process.env.DEMO_HOST || '127.0.0.1';
const PORT = Number(process.env.DEMO_PORT || 8787);

let busy = false;

const ACTIONS = {
  reset: { label: 'Reset Demo', command: 'node', args: ['bin/reset_demo.mjs'] },

  allow: { label: 'ALLOW', command: 'node', args: ['bin/demo_allow.mjs'] },
  refuse: { label: 'REFUSE', command: 'node', args: ['bin/demo_refuse.mjs'] },
  defer: { label: 'DEFER', command: 'node', args: ['bin/demo_defer.mjs'] },

  verify_receipt_0: { label: 'Verify Receipt 0', command: 'node', args: ['bin/verify_receipt.mjs', '0'] },
  verify_receipt_1: { label: 'Verify Receipt 1', command: 'node', args: ['bin/verify_receipt.mjs', '1'] },
  verify_receipt_2: { label: 'Verify Receipt 2', command: 'node', args: ['bin/verify_receipt.mjs', '2'] },

  verify_impossibility_2: { label: 'Verify Impossibility 2', command: 'node', args: ['bin/verify_impossibility.mjs', '2'] },
  verify_settlement: { label: 'Verify Settlement', command: 'node', args: ['bin/verify_settlement.mjs'] },
  replay_0_2: { label: 'Replay 0-2', command: 'node', args: ['bin/replay_range.mjs', '0', '2'] },
};

const SURFACE_MAP = {
  unauthorized: 'refuse',
  missing: 'defer',
  admissible: 'allow',
};

function gitShortHead() {
  const out = spawnSync('git', ['rev-parse', '--short', 'HEAD'], { cwd: ROOT, encoding: 'utf8' });
  return out.status === 0 ? out.stdout.trim() : 'unknown';
}

function gitHead() {
  const out = spawnSync('git', ['rev-parse', 'HEAD'], { cwd: ROOT, encoding: 'utf8' });
  return out.status === 0 ? out.stdout.trim() : 'unknown';
}

function json(res, status, payload) {
  res.writeHead(status, {
    'content-type': 'application/json; charset=utf-8',
    'cache-control': 'no-store',
  });
  res.end(JSON.stringify(payload, null, 2));
}

async function serveFile(res, filePath, contentType) {
  try {
    const body = await fs.readFile(filePath);
    res.writeHead(200, { 'content-type': contentType });
    res.end(body);
  } catch {
    json(res, 404, { ok: false, error: 'not_found', filePath });
  }
}

function extractJsonObjects(input) {
  const objects = [];
  let start = -1;
  let depth = 0;
  let inString = false;
  let escape = false;

  for (let i = 0; i < input.length; i += 1) {
    const ch = input[i];

    if (start === -1) {
      if (ch === '{') {
        start = i;
        depth = 1;
        inString = false;
        escape = false;
      }
      continue;
    }

    if (inString) {
      if (escape) {
        escape = false;
      } else if (ch === '\\') {
        escape = true;
      } else if (ch === '"') {
        inString = false;
      }
      continue;
    }

    if (ch === '"') {
      inString = true;
      continue;
    }
    if (ch === '{') depth += 1;
    if (ch === '}') depth -= 1;

    if (depth === 0) {
      const chunk = input.slice(start, i + 1);
      try {
        objects.push(JSON.parse(chunk));
      } catch {}
      start = -1;
    }
  }

  return objects;
}

function stateSnapshotFromLines(lines) {
  const chain = lines
    .map((line) => line.trim())
    .filter(Boolean)
    .map((line) => {
      try {
        return JSON.parse(line);
      } catch {
        return null;
      }
    })
    .filter(Boolean);

  return {
    entries: chain.length,
    latest: chain.length ? chain[chain.length - 1] : null,
    chain,
  };
}

async function readSettlementState() {
  const file = path.join(ROOT, 'data', 'settlement.jsonl');
  try {
    const raw = await fs.readFile(file, 'utf8');
    return stateSnapshotFromLines(raw.split('\n'));
  } catch {
    return { entries: 0, latest: null, chain: [] };
  }
}

async function runCommand(command, args) {
  return await new Promise((resolve) => {
    const child = spawn(command, args, {
      cwd: ROOT,
      env: process.env,
      stdio: ['ignore', 'pipe', 'pipe'],
    });

    let stdout = '';
    let stderr = '';

    child.stdout.on('data', (buf) => {
      stdout += buf.toString();
    });

    child.stderr.on('data', (buf) => {
      stderr += buf.toString();
    });

    child.on('close', (code) => {
      resolve({
        ok: code === 0,
        exitCode: code,
        stdout,
        stderr,
        objects: extractJsonObjects(stdout),
      });
    });
  });
}

async function runAction(actionId, meta = {}) {
  const def = ACTIONS[actionId];
  if (!def) {
    return {
      ok: false,
      actionId,
      error: 'unknown_action',
      meta,
    };
  }

  const result = await runCommand(def.command, def.args);
  return {
    ok: result.ok,
    actionId,
    label: def.label,
    command: [def.command, ...def.args].join(' '),
    exitCode: result.exitCode,
    stdout: result.stdout,
    stderr: result.stderr,
    objects: result.objects,
    primary: result.objects.length ? result.objects[result.objects.length - 1] : null,
    meta,
  };
}

async function runCanonicalProof() {
  const order = [
    'reset',
    'allow',
    'refuse',
    'defer',
    'verify_receipt_0',
    'verify_receipt_1',
    'verify_receipt_2',
    'verify_impossibility_2',
    'verify_settlement',
    'replay_0_2',
  ];

  const steps = [];
  for (const actionId of order) {
    steps.push(await runAction(actionId, { mode: 'canonical' }));
  }

  const state = await readSettlementState();

  return {
    ok: steps.every((x) => x.ok),
    mode: 'canonical',
    commit: gitShortHead(),
    steps,
    state,
  };
}

async function withBusy(res, fn) {
  if (busy) {
    return json(res, 409, {
      ok: false,
      error: 'busy',
      message: 'another demo action is already running',
    });
  }

  busy = true;
  try {
    const payload = await fn();
    return json(res, payload.ok === false ? 500 : 200, payload);
  } catch (err) {
    return json(res, 500, {
      ok: false,
      error: 'server_error',
      message: err instanceof Error ? err.message : String(err),
    });
  } finally {
    busy = false;
  }
}

async function statePayload() {
  return {
    ok: true,
    commit: gitShortHead(),
    head: gitHead(),
    busy,
    state: await readSettlementState(),
  };
}

async function requestHandler(req, res) {
  const url = new URL(req.url, `http://${req.headers.host || `${HOST}:${PORT}`}`);

  if (req.method === 'GET' && (url.pathname === '/' || url.pathname === '/demo')) {
    return serveFile(res, path.join(PUBLIC_DIR, 'index.html'), 'text/html; charset=utf-8');
  }

  if (req.method === 'GET' && url.pathname === '/api/health') {
    return json(res, 200, {
      ok: true,
      name: 'refusal-proof-demo-panel',
      commit: gitShortHead(),
      head: gitHead(),
      busy,
    });
  }

  if (req.method === 'GET' && url.pathname === '/api/state') {
    return json(res, 200, await statePayload());
  }

  if (req.method === 'POST' && url.pathname === '/api/run/canonical') {
    return withBusy(res, async () => await runCanonicalProof());
  }

  if (req.method === 'POST' && url.pathname === '/api/action/reset') {
    return withBusy(res, async () => ({
      ...(await runAction('reset')),
      state: await readSettlementState(),
    }));
  }

  if (req.method === 'POST' && url.pathname === '/api/verify/settlement') {
    return withBusy(res, async () => ({
      ...(await runAction('verify_settlement')),
      state: await readSettlementState(),
    }));
  }

  if (req.method === 'POST' && url.pathname === '/api/verify/replay') {
    return withBusy(res, async () => ({
      ...(await runAction('replay_0_2')),
      state: await readSettlementState(),
    }));
  }

  if (req.method === 'POST' && url.pathname === '/api/verify/impossibility/2') {
    return withBusy(res, async () => ({
      ...(await runAction('verify_impossibility_2')),
      state: await readSettlementState(),
    }));
  }

  if (req.method === 'POST' && /^\/api\/verify\/receipt\/[012]$/.test(url.pathname)) {
    const idx = url.pathname.split('/').pop();
    return withBusy(res, async () => ({
      ...(await runAction(`verify_receipt_${idx}`)),
      state: await readSettlementState(),
    }));
  }

  if (req.method === 'POST' && /^\/api\/surface\/[^/]+\/(unauthorized|missing|admissible)$/.test(url.pathname)) {
    const parts = url.pathname.split('/').filter(Boolean);
    const surface = parts[2];
    const mode = parts[3];
    const actionId = SURFACE_MAP[mode];

    return withBusy(res, async () => ({
      ...(await runAction(actionId, { surface, mode })),
      state: await readSettlementState(),
    }));
  }

  return json(res, 404, { ok: false, error: 'not_found', path: url.pathname });
}

export function startDemoPanel() {
  const server = http.createServer((req, res) => {
    requestHandler(req, res);
  });

  server.listen(PORT, HOST, () => {
    console.log(JSON.stringify({
      ok: true,
      name: 'refusal-proof-demo-panel',
      url: `http://${HOST}:${PORT}`,
      commit: gitShortHead(),
      head: gitHead(),
    }, null, 2));
  });

  return server;
}
