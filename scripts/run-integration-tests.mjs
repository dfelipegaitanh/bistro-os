// ============================================================================
// scripts/run-integration-tests.mjs — Isolated Ephemeral HTTP Integration Runner
// ============================================================================
// - Strips DATABASE_URL and forces PGLITE_DATA_DIR=memory:// (never touches ./data/pglite_db)
// - Uses isolated NEXT_DIST_DIR=.next-integration so an active `next dev` on :3000 is untouched
// - Spawns Next.js on TEST_PORT (default 3005), waits for GET /api/menu -> 200
// - Executes `node --test tests/integration/orders.integration.mjs`
// - Always kills the ephemeral server and removes .next-integration/ in finally
// ============================================================================

import { spawn } from 'node:child_process';
import fs from 'node:fs/promises';
import path from 'node:path';
import process from 'node:process';

const PORT = Number(process.env.TEST_PORT || 3005);
const BASE_URL = `http://127.0.0.1:${PORT}`;
const DIST_DIR = '.next-integration';
const ROOT_DIR = process.cwd();
const DIST_PATH = path.join(ROOT_DIR, DIST_DIR);
const TSCONFIG_PATH = path.join(ROOT_DIR, 'tsconfig.json');
const NEXT_BIN = path.join(ROOT_DIR, 'node_modules', '.bin', 'next');

const READY_TIMEOUT_MS = 90_000;
const POLL_INTERVAL_MS = 400;

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function waitForServer(url, serverProc) {
  const deadline = Date.now() + READY_TIMEOUT_MS;
  while (Date.now() < deadline) {
    if (serverProc.exitCode !== null) {
      throw new Error(`Ephemeral Next.js server exited prematurely with code ${serverProc.exitCode}`);
    }
    try {
      const res = await fetch(`${url}/api/menu`, { cache: 'no-store' });
      if (res.ok) {
        return;
      }
    } catch {
      // Server still booting
    }
    await sleep(POLL_INTERVAL_MS);
  }
  throw new Error(`Timed out waiting for ephemeral server at ${url}/api/menu after ${READY_TIMEOUT_MS}ms`);
}

function stopProcess(child) {
  return new Promise((resolve) => {
    if (!child || child.exitCode !== null || child.killed) {
      resolve();
      return;
    }

    const forceTimer = setTimeout(() => {
      try {
        process.kill(-child.pid, 'SIGKILL');
      } catch {
        try {
          child.kill('SIGKILL');
        } catch {
          // already stopped
        }
      }
      resolve();
    }, 5000);
    if (forceTimer.unref) forceTimer.unref();

    child.once('exit', () => {
      clearTimeout(forceTimer);
      resolve();
    });

    try {
      process.kill(-child.pid, 'SIGTERM');
    } catch {
      try {
        child.kill('SIGTERM');
      } catch {
        clearTimeout(forceTimer);
        resolve();
      }
    }
  });
}

function runNodeTests(baseUrl) {
  return new Promise((resolve, reject) => {
    const testEnv = {
      ...process.env,
      INTEGRATION_BASE_URL: baseUrl,
      INTEGRATION_EPHEMERAL_RUNNER: '1',
    };
    delete testEnv.DATABASE_URL;

    const child = spawn(
      process.execPath,
      ['--test', 'tests/integration/orders.integration.mjs'],
      {
        cwd: ROOT_DIR,
        env: testEnv,
        stdio: 'inherit',
      }
    );

    child.once('error', reject);
    child.once('exit', (code) => {
      resolve(code ?? 1);
    });
  });
}

async function main() {
  if (!Number.isInteger(PORT) || PORT <= 0 || PORT > 65535) {
    throw new Error(`Invalid TEST_PORT: ${process.env.TEST_PORT}`);
  }

  const childEnv = { ...process.env };
  delete childEnv.DATABASE_URL;
  childEnv.PGLITE_DATA_DIR = 'memory://';
  childEnv.NEXT_DIST_DIR = DIST_DIR;
  childEnv.NEXT_TELEMETRY_DISABLED = '1';

  console.log(`[integration] Starting isolated Next.js server on ${BASE_URL} (PGLITE_DATA_DIR=memory://, distDir=${DIST_DIR})...`);

  const tsconfigBackup = await fs.readFile(TSCONFIG_PATH, 'utf8').catch(() => null);

  const serverProc = spawn(
    NEXT_BIN,
    ['dev', '-H', '127.0.0.1', '-p', String(PORT)],
    {
      cwd: ROOT_DIR,
      env: childEnv,
      detached: true,
      stdio: ['ignore', 'pipe', 'pipe'],
    }
  );

  let serverLogs = '';
  const appendLog = (chunk) => {
    const text = chunk.toString();
    serverLogs = (serverLogs + text).slice(-6000);
  };
  serverProc.stdout?.on('data', appendLog);
  serverProc.stderr?.on('data', appendLog);

  let exitCode = 1;
  try {
    await waitForServer(BASE_URL, serverProc);
    console.log(`[integration] Server ready at ${BASE_URL}. Running integration suite...`);
    exitCode = await runNodeTests(BASE_URL);
  } catch (err) {
    console.error('[integration] Runner error:', err);
    if (serverLogs.trim()) {
      console.error('[integration] Last server logs:\n' + serverLogs);
    }
    exitCode = 1;
  } finally {
    console.log('[integration] Shutting down ephemeral server and cleaning temp dist dir...');
    await stopProcess(serverProc);
    await fs.rm(DIST_PATH, { recursive: true, force: true }).catch(() => {});
    if (tsconfigBackup !== null) {
      await fs.writeFile(TSCONFIG_PATH, tsconfigBackup, 'utf8').catch(() => {});
    }
  }

  process.exit(exitCode);
}

main();
