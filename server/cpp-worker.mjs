import { parentPort } from 'node:worker_threads';
import JSCPP from 'JSCPP';

function normalizeForJscpp(language, source) {
  let code = String(source || '');
  if (language === 'c') {
    // JSCPP expects empty parens () rather than ANSI C (void) parameter lists.
    code = code.replace(/\(\s*void\s*\)/g, '()');
  }
  return code;
}

parentPort?.on('message', ({ id, language, source }) => {
  let stdout = '';
  try {
    const code = normalizeForJscpp(language, source);
    const exitCode = JSCPP.run(code, '', {
      stdio: {
        write: (chunk) => {
          stdout += chunk;
        }
      },
      unsigned_overflow: 'warn'
    });
    parentPort?.postMessage({
      id,
      status: 'success',
      stdout: stdout.trimEnd() || `Program exited with code ${exitCode}.`,
      stderr: ''
    });
  } catch (err) {
    parentPort?.postMessage({
      id,
      status: 'error',
      stdout: stdout.trimEnd(),
      stderr: err?.message || String(err)
    });
  }
});
