import http from 'node:http';
import { Worker } from 'node:worker_threads';
import { DatabaseSync } from 'node:sqlite';
import { execFile } from 'node:child_process';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.RUNNER_PORT || 3001);
const MAX_BODY_BYTES = 256 * 1024;
const INSTALL_TIMEOUT_MS = 45_000;
const EXEC_TIMEOUT_MS = 10_000;

/** Detect whether a command exists on PATH. */
function checkCommand(cmd) {
  const locator = process.platform === 'win32' ? 'where.exe' : 'which';
  return new Promise((resolve) => {
    execFile(locator, [cmd], { timeout: 3000 }, (err, stdout) => {
      if (err || !stdout.trim()) return resolve(null);
      resolve(stdout.trim().split(/\r?\n/)[0]);
    });
  });
}

const runtimeAvailability = {
  python: 'pyodide',
  sql: 'node:sqlite',
  c: await checkCommand('gcc'),
  cpp: await checkCommand('g++'),
  java: (await checkCommand('javac')) && (await checkCommand('java')) ? 'jdk' : null
};

let pythonWorker = null;
let workerQueue = Promise.resolve();
let nextJobId = 1;

function createPythonWorker() {
  const worker = new Worker(new URL('./python-worker.mjs', import.meta.url));
  worker.on('error', () => {
    if (pythonWorker === worker) pythonWorker = null;
  });
  worker.on('exit', () => {
    if (pythonWorker === worker) pythonWorker = null;
  });
  return worker;
}

// Warm up Pyodide in the background so the first user execution is fast.
pythonWorker = createPythonWorker();

/** Run a one-shot worker script with a hard execution timeout. */
function runEphemeralWorker(workerFile, payload, label) {
  return new Promise((resolve) => {
    const worker = new Worker(new URL(workerFile, import.meta.url));
    const id = nextJobId++;
    let settled = false;

    const cleanup = () => {
      clearTimeout(timer);
      worker.off('message', onMessage);
      worker.off('error', onError);
      worker.off('exit', onExit);
    };

    const timer = setTimeout(async () => {
      if (settled) return;
      settled = true;
      cleanup();
      await worker.terminate();
      resolve({
        status: 'error',
        stdout: '',
        stderr: `Execution timed out after ${EXEC_TIMEOUT_MS / 1000}s.`
      });
    }, EXEC_TIMEOUT_MS);

    const onMessage = (msg) => {
      if (msg?.id !== id || settled) return;
      settled = true;
      cleanup();
      worker.terminate();
      resolve({
        status: msg.status,
        stdout: msg.stdout || '',
        stderr: msg.stderr || ''
      });
    };

    const onError = (err) => {
      if (settled) return;
      settled = true;
      cleanup();
      resolve({ status: 'error', stdout: '', stderr: err?.message || String(err) });
    };

    const onExit = (code) => {
      if (settled) return;
      settled = true;
      cleanup();
      resolve({ status: 'error', stdout: '', stderr: `${label} runner exited unexpectedly (code ${code}).` });
    };

    worker.on('message', onMessage);
    worker.on('error', onError);
    worker.on('exit', onExit);
    worker.postMessage({ id, ...payload });
  });
}

/** Run Python source inside an isolated worker thread with a hard timeout. */
function runPython(source) {
  const job = workerQueue.then(() => executePythonInWorker(source));
  workerQueue = job.catch(() => {});
  return job;
}

function executePythonInWorker(source) {
  if (!pythonWorker) {
    pythonWorker = createPythonWorker();
  }
  const worker = pythonWorker;
  const id = nextJobId++;

  return new Promise((resolve) => {
    let settled = false;
    let phase = 'preparing';

    const cleanup = () => {
      clearTimeout(timer);
      worker.off('message', onMessage);
      worker.off('exit', onExit);
    };

    const scheduleTimeout = (ms) => setTimeout(async () => {
      if (settled) return;
      settled = true;
      cleanup();
      if (pythonWorker === worker) pythonWorker = null;
      await worker.terminate();
      resolve({
        status: 'error',
        stdout: '',
        stderr: phase === 'preparing'
          ? `Package setup timed out after ${ms / 1000}s.`
          : `Execution timed out after ${ms / 1000}s.`
      });
    }, ms);

    let timer = scheduleTimeout(INSTALL_TIMEOUT_MS);

    const onMessage = (msg) => {
      if (msg?.type === 'ready' || msg?.id !== id || settled) return;
      if (msg.type === 'running') {
        phase = 'running';
        clearTimeout(timer);
        timer = scheduleTimeout(EXEC_TIMEOUT_MS);
        return;
      }
      settled = true;
      cleanup();
      resolve({
        status: msg.status,
        stdout: msg.stdout || '',
        stderr: msg.stderr || '',
        previewHtml: msg.previewHtml || ''
      });
    };

    const onExit = (code) => {
      if (settled) return;
      settled = true;
      cleanup();
      resolve({
        status: 'error',
        stdout: '',
        stderr: `Python worker exited unexpectedly (code ${code}).`
      });
    };

    worker.on('message', onMessage);
    worker.on('exit', onExit);
    worker.postMessage({ id, source });
  });
}

/** Split SQL text into statements while respecting quotes and comments. */
function splitSqlStatements(sql) {
  const statements = [];
  let current = '';
  let quote = null;
  let inLineComment = false;
  let inBlockComment = false;

  for (let i = 0; i < sql.length; i++) {
    const ch = sql[i];
    const next = sql[i + 1];

    if (inLineComment) {
      current += ch;
      if (ch === '\n') inLineComment = false;
      continue;
    }
    if (inBlockComment) {
      current += ch;
      if (ch === '*' && next === '/') {
        current += '/';
        i++;
        inBlockComment = false;
      }
      continue;
    }
    if (quote) {
      current += ch;
      if (ch === quote) {
        if (next === quote) {
          current += next;
          i++;
        } else {
          quote = null;
        }
      }
      continue;
    }

    if (ch === '-' && next === '-') {
      inLineComment = true;
      current += '--';
      i++;
    } else if (ch === '/' && next === '*') {
      inBlockComment = true;
      current += '/*';
      i++;
    } else if (ch === '\'' || ch === '"') {
      quote = ch;
      current += ch;
    } else if (ch === ';') {
      if (current.trim()) statements.push(current.trim());
      current = '';
    } else {
      current += ch;
    }
  }

  if (current.trim()) statements.push(current.trim());
  return statements;
}

function formatTableText(columns, rows) {
  const widths = columns.map((col) => col.length);
  const stringRows = rows.map((row) =>
    columns.map((col, idx) => {
      const val = row[col] === null || row[col] === undefined ? 'NULL' : String(row[col]);
      widths[idx] = Math.max(widths[idx], val.length);
      return val;
    })
  );
  const header = columns.map((col, i) => col.padEnd(widths[i])).join(' | ');
  const sep = widths.map((w) => '-'.repeat(w)).join('-+-');
  const body = stringRows.map((r) => r.map((v, i) => v.padEnd(widths[i])).join(' | '));
  return [header, sep, ...body].join('\n');
}

/** Execute SQL queries against an ephemeral in-memory SQLite database. */
function runSql(source) {
  const db = new DatabaseSync(':memory:');
  try {
    const statements = splitSqlStatements(source);
    if (!statements.length) {
      return { status: 'error', stdout: '', stderr: 'No SQL statements to execute.' };
    }

    const logs = [];
    let lastTable = null;

    for (const sqlText of statements) {
      const stmt = db.prepare(sqlText);
      const cols = stmt.columns();
      if (cols.length > 0) {
        const columns = cols.map((c) => c.name);
        const rows = stmt.all().map((row) => Object.fromEntries(columns.map((c) => [c, row[c]])));
        lastTable = { columns, rows };
        logs.push(formatTableText(columns, rows));
      } else {
        const info = stmt.run();
        if (info.changes > 0) {
          logs.push(`Query OK (${info.changes} row${info.changes === 1 ? '' : 's'} affected)`);
        }
      }
    }

    return {
      status: 'success',
      stdout: logs.join('\n\n') || 'SQL executed successfully.',
      stderr: '',
      table: lastTable
    };
  } catch (err) {
    return {
      status: 'error',
      stdout: '',
      stderr: err?.message || String(err)
    };
  } finally {
    db.close();
  }
}

function execAsync(cmd, args, cwd) {
  return new Promise((resolve) => {
    execFile(cmd, args, { cwd, timeout: EXEC_TIMEOUT_MS, maxBuffer: 1024 * 1024 }, (err, stdout, stderr) => {
      resolve({ err, stdout: stdout || '', stderr: stderr || '' });
    });
  });
}

/** Compile and run C, C++, or Java when local toolchains are installed, with built-in fallbacks. */
async function runCompiledLanguage(language, source) {
  if ((language === 'c' && !runtimeAvailability.c) || (language === 'cpp' && !runtimeAvailability.cpp)) {
    return runEphemeralWorker('./cpp-worker.mjs', { language, source }, 'C/C++');
  }
  if (language === 'java' && !runtimeAvailability.java) {
    return runEphemeralWorker('./java-worker.mjs', { source }, 'Java');
  }

  const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'cg-runner-'));
  try {
    if (language === 'c' || language === 'cpp') {
      const isCpp = language === 'cpp';
      const srcFile = path.join(tmpDir, isCpp ? 'main.cpp' : 'main.c');
      const outFile = path.join(tmpDir, process.platform === 'win32' ? 'main.exe' : 'main');
      await fs.writeFile(srcFile, source, 'utf8');

      const compile = await execAsync(isCpp ? 'g++' : 'gcc', [srcFile, '-o', outFile], tmpDir);
      if (compile.err) {
        return { status: 'error', stdout: compile.stdout, stderr: compile.stderr || compile.err.message };
      }
      const run = await execAsync(outFile, [], tmpDir);
      return {
        status: run.err ? 'error' : 'success',
        stdout: run.stdout,
        stderr: run.stderr || (run.err ? run.err.message : '')
      };
    }

    const classMatch = source.match(/public\s+class\s+([A-Za-z_]\w*)/);
    const className = classMatch ? classMatch[1] : 'Main';
    const javaFile = path.join(tmpDir, `${className}.java`);
    await fs.writeFile(javaFile, source, 'utf8');

    const compile = await execAsync('javac', [javaFile], tmpDir);
    if (compile.err) {
      return { status: 'error', stdout: compile.stdout, stderr: compile.stderr || compile.err.message };
    }
    const run = await execAsync('java', ['-cp', tmpDir, className], tmpDir);
    return {
      status: run.err ? 'error' : 'success',
      stdout: run.stdout,
      stderr: run.stderr || (run.err ? run.err.message : '')
    };
  } finally {
    await fs.rm(tmpDir, { recursive: true, force: true });
  }
}

function readJsonBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let total = 0;
    req.on('data', (chunk) => {
      total += chunk.length;
      if (total > MAX_BODY_BYTES) {
        reject(new Error('Request payload exceeds 256 KB limit.'));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      try {
        resolve(JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}'));
      } catch {
        reject(new Error('Invalid JSON request body.'));
      }
    });
    req.on('error', reject);
  });
}

function sendJson(res, statusCode, payload) {
  res.writeHead(statusCode, { 'Content-Type': 'application/json; charset=utf-8' });
  res.end(JSON.stringify(payload));
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`);

  if (req.method === 'GET' && url.pathname === '/api/health') {
    return sendJson(res, 200, {
      ok: true,
      runtimes: {
        python: 'Pyodide (WASM)',
        sql: 'SQLite (Node)',
        c: runtimeAvailability.c ? 'GCC' : 'JSCPP (Built-in)',
        cpp: runtimeAvailability.cpp ? 'G++' : 'JSCPP (Built-in)',
        java: runtimeAvailability.java ? 'JDK' : 'Built-in Java runner'
      }
    });
  }

  if (req.method === 'POST' && url.pathname === '/api/execute') {
    let body;
    try {
      body = await readJsonBody(req);
    } catch (err) {
      return sendJson(res, 400, { status: 'error', stdout: '', stderr: err.message, artifacts: [] });
    }

    const { language, source } = body;
    if (typeof language !== 'string' || typeof source !== 'string') {
      return sendJson(res, 400, {
        status: 'error',
        stdout: '',
        stderr: 'Both "language" and "source" strings are required.',
        artifacts: []
      });
    }

    let result;
    if (language === 'python') {
      result = await runPython(source);
    } else if (language === 'sql') {
      result = runSql(source);
    } else if (language === 'c' || language === 'cpp' || language === 'java') {
      result = await runCompiledLanguage(language, source);
    } else {
      return sendJson(res, 400, {
        status: 'error',
        stdout: '',
        stderr: `Unsupported backend language: ${language}`,
        artifacts: []
      });
    }

    return sendJson(res, 200, { ...result, artifacts: [] });
  }

  sendJson(res, 404, { error: 'Not found' });
});

server.listen(PORT, '127.0.0.1', () => {
  console.log(`Change Guard runner listening on http://127.0.0.1:${PORT}`);
});
