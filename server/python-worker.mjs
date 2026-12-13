import { parentPort } from 'node:worker_threads';
import { loadPyodide } from 'pyodide';

const HELPER_SETUP_PY = `
import ast
import builtins
import importlib.util
import sys
import traceback

def _cg_no_stdin(prompt=""):
    raise EOFError("Interactive input() is not supported in this runner.")

builtins.input = _cg_no_stdin

_cg_preview_result = {}

def _cg_find_missing_imports(source):
    try:
        tree = ast.parse(source)
    except SyntaxError:
        return []
    names = []
    for node in ast.walk(tree):
        if isinstance(node, ast.Import):
            for alias in node.names:
                names.append(alias.name.split(".")[0])
        elif isinstance(node, ast.ImportFrom) and node.module and node.level == 0:
            names.append(node.module.split(".")[0])
    missing = []
    seen = set()
    stdlib = getattr(sys, "stdlib_module_names", set())
    for name in names:
        if name in seen or name in stdlib or name in sys.modules:
            continue
        seen.add(name)
        if importlib.util.find_spec(name) is None:
            missing.append(name)
    return missing

def _cg_execute_flask_preview(app):
    import flask
    captured = []

    def _on_exc(sender, exception, **extra):
        captured.append("".join(traceback.format_exception(type(exception), exception, exception.__traceback__)))

    flask.got_request_exception.connect(_on_exc, app)
    try:
        with app.test_client() as client:
            resp = client.get("/", follow_redirects=True)
            body = resp.get_data(as_text=True)
            ctype = resp.content_type or ""
            _cg_preview_result.clear()
            _cg_preview_result.update({
                "status_code": resp.status_code,
                "content_type": ctype,
                "body": body,
                "exception": "\\n".join(captured) if captured else "",
            })
        print(f"[Flask Preview] GET / -> {resp.status_code} ({ctype})")
    finally:
        flask.got_request_exception.disconnect(_on_exc, app)

def _cg_render_template_fallback(template_name, context, missing_name):
    import html
    import json

    safe_tpl = html.escape(str(missing_name or template_name))
    rows = []
    for k, v in context.items():
        try:
            rendered_val = json.dumps(v, default=str)
        except Exception:
            rendered_val = repr(v)
        rows.append(
            f"<tr><td><code>{html.escape(str(k))}</code></td>"
            f"<td><code>{html.escape(rendered_val)}</code></td></tr>"
        )
    ctx_section = (
        f"<table><thead><tr><th>Context variable</th><th>Value</th></tr></thead><tbody>{''.join(rows)}</tbody></table>"
        if rows
        else "<p class='muted'>No template context variables were passed.</p>"
    )
    return f"""<!doctype html>
<html>
<head>
  <meta charset="UTF-8" />
  <style>
    body {{ font-family: system-ui, sans-serif; margin: 0; padding: 28px; background: #f8fafc; color: #0f172a; }}
    .card {{ max-width: 640px; background: #fff; border: 1px solid #e2e8f0; border-radius: 14px; padding: 22px 24px; box-shadow: 0 10px 28px #0f172a0d; }}
    .pill {{ display: inline-block; font-size: 11px; font-weight: 700; letter-spacing: .06em; text-transform: uppercase; color: #1d4ed8; background: #dbeafe; padding: 4px 10px; border-radius: 999px; }}
    h1 {{ font-size: 20px; margin: 12px 0 8px; }}
    p {{ font-size: 13px; line-height: 1.6; color: #475569; margin: 0 0 14px; }}
    .muted {{ color: #64748b; font-style: italic; }}
    code {{ font-family: ui-monospace, monospace; background: #f1f5f9; padding: 2px 6px; border-radius: 5px; font-size: 12px; color: #0f172a; }}
    table {{ width: 100%; border-collapse: collapse; margin-top: 8px; font-size: 12px; }}
    th, td {{ text-align: left; padding: 8px 10px; border-bottom: 1px solid #e2e8f0; }}
    th {{ background: #f8fafc; color: #334155; font-weight: 700; }}
    .tip {{ margin-top: 16px; padding: 11px 13px; border-radius: 9px; background: #eff6ff; border: 1px solid #bfdbfe; font-size: 12px; color: #1e3a8a; }}
  </style>
</head>
<body>
  <div class="card">
    <span class="pill">Flask Route Rendered · Template Fallback</span>
    <h1>Template <code>{safe_tpl}</code> not found in single-file workspace</h1>
    <p>Flask executed your route successfully, but external file <code>templates/{safe_tpl}</code> does not exist in this single-file editor.</p>
    {ctx_section}
    <div class="tip"><b>Tip:</b> Replace <code>render_template("{safe_tpl}", ...)</code> with <code>render_template_string("&lt;h1&gt;...&lt;/h1&gt;", ...)</code> to render custom HTML directly.</div>
  </div>
</body>
</html>"""

def _cg_patch_flask():
    if "flask" not in sys.modules and importlib.util.find_spec("flask") is None:
        return
    import flask
    import jinja2
    if not getattr(flask.Flask.run, "_cg_patched", False):
        def _cg_flask_run(self, host=None, port=None, debug=None, load_dotenv=True, **options):
            _cg_execute_flask_preview(self)

        _cg_flask_run._cg_patched = True
        flask.Flask.run = _cg_flask_run

    if not getattr(flask.render_template, "_cg_patched", False):
        _orig_render_template = flask.render_template

        def _cg_render_template(template_name_or_list, **context):
            try:
                return _orig_render_template(template_name_or_list, **context)
            except jinja2.TemplateNotFound as exc:
                print(f"[Flask Preview] Note: 'templates/{exc.name}' not found; showing fallback template preview.")
                return _cg_render_template_fallback(template_name_or_list, context, exc.name)

        _cg_render_template._cg_patched = True
        flask.render_template = _cg_render_template

def _cg_auto_probe_flask(ns):
    if _cg_preview_result or "flask" not in sys.modules:
        return
    import flask
    for val in list(ns.values()):
        if isinstance(val, flask.Flask):
            _cg_execute_flask_preview(val)
            break
`;

const PACKAGE_ALIASES = {
  bs4: 'beautifulsoup4',
  cv2: 'opencv-python',
  PIL: 'pillow',
  sklearn: 'scikit-learn',
  yaml: 'pyyaml'
};

let activeStdout = null;
let activeStderr = null;
let micropipLoaded = false;

async function ensureMicropip(py) {
  if (!micropipLoaded) {
    await py.loadPackage('micropip');
    micropipLoaded = true;
  }
  return py.pyimport('micropip');
}

async function prepareImports(py, source) {
  const findMissing = py.globals.get('_cg_find_missing_imports');
  const missingProxy = findMissing(source);
  const missing = missingProxy.toJs();
  missingProxy.destroy();

  if (!missing.length) return;

  try {
    await py.loadPackagesFromImports(source);
  } catch {
    // Fall back to micropip for pure-Python PyPI packages.
  }

  const remainingProxy = findMissing(source);
  const remaining = remainingProxy.toJs();
  remainingProxy.destroy();

  if (!remaining.length) return;

  const micropip = await ensureMicropip(py);
  for (const modName of remaining) {
    const pkgName = PACKAGE_ALIASES[modName] || modName;
    await micropip.install(pkgName);
  }
}

// Pass stdout/stderr callbacks at loadPyodide() time because worker_threads
// do not have numeric process.stdout.fd / process.stderr.fd descriptors.
const pyodideReady = loadPyodide({
  stdout: (line) => {
    if (activeStdout) activeStdout.push(line);
  },
  stderr: (line) => {
    if (activeStderr) activeStderr.push(line);
  }
}).then(async (py) => {
  py.runPython(HELPER_SETUP_PY);
  try {
    const micropip = await ensureMicropip(py);
    await micropip.install('flask');
  } catch {
    // Offline or CDN unavailable; stdlib Python still works immediately.
  }
  parentPort?.postMessage({ type: 'ready' });
  return py;
});

parentPort?.on('message', async ({ id, source }) => {
  const stdoutLines = [];
  const stderrLines = [];

  try {
    const py = await pyodideReady;
    await prepareImports(py, source);

    py.runPython('_cg_preview_result.clear()\n_cg_patch_flask()');
    parentPort?.postMessage({ id, type: 'running' });

    activeStdout = stdoutLines;
    activeStderr = stderrLines;
    py.setStdout({ batched: (line) => stdoutLines.push(line) });
    py.setStderr({ batched: (line) => stderrLines.push(line) });

    const globals = py.globals.get('dict')();
    globals.set('__name__', '__main__');
    try {
      await py.runPythonAsync(source, { globals });
      py.globals.get('_cg_auto_probe_flask')(globals);
    } finally {
      globals.destroy();
      activeStdout = null;
      activeStderr = null;
    }

    const previewProxy = py.globals.get('_cg_preview_result');
    const previewMap = previewProxy.toJs();
    const getField = (k) => (previewMap instanceof Map ? previewMap.get(k) : previewMap?.[k]);

    const statusCode = Number(getField('status_code') || 0);
    const previewBody = getField('body');
    const previewType = String(getField('content_type') || '');
    const flaskException = String(getField('exception') || '');

    if (statusCode >= 500 && flaskException) {
      const logStderr = stderrLines.join('\n');
      const stderr = logStderr.includes('Traceback')
        ? logStderr
        : [logStderr, flaskException].filter(Boolean).join('\n');
      parentPort?.postMessage({
        id,
        status: 'error',
        stdout: stdoutLines.join('\n'),
        stderr,
        previewHtml: ''
      });
      return;
    }

    const previewHtml =
      typeof previewBody === 'string' && previewType.includes('html')
        ? previewBody
        : '';
    if (typeof previewBody === 'string' && !previewHtml) {
      stdoutLines.push(previewBody);
    }

    parentPort?.postMessage({
      id,
      status: 'success',
      stdout: stdoutLines.join('\n'),
      stderr: stderrLines.join('\n'),
      previewHtml
    });
  } catch (err) {
    activeStdout = null;
    activeStderr = null;
    const errText = err?.message || String(err);
    const stderr = [stderrLines.join('\n'), errText].filter(Boolean).join('\n');
    parentPort?.postMessage({
      id,
      status: 'error',
      stdout: stdoutLines.join('\n'),
      stderr,
      previewHtml: ''
    });
  }
});
