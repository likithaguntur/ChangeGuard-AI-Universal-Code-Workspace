/**
 * Helpers for building sandboxed iframe srcDoc documents for HTML, CSS, and JS.
 * All script-enabled documents run inside <iframe sandbox="allow-scripts"> (null origin)
 * and forward console logs and runtime errors via window.parent.postMessage.
 */

import { marked } from 'marked';

export const PREVIEW_CHANNEL = 'change-guard-preview';

function createBridgeScript(runId) {
  const safeChannel = JSON.stringify(PREVIEW_CHANNEL);
  const safeRunId = JSON.stringify(runId);

  return `<script data-cg-bridge="true">
(function () {
  var CHANNEL = ${safeChannel};
  var RUN_ID = ${safeRunId};

  function serialize(value) {
    if (typeof value === 'string') return value;
    if (value instanceof Error) return value.stack || value.message || String(value);
    try { return JSON.stringify(value); } catch (_) { return String(value); }
  }

  function post(kind, payload) {
    try {
      window.parent.postMessage(
        Object.assign({ channel: CHANNEL, runId: RUN_ID, kind: kind }, payload),
        '*'
      );
    } catch (_) {}
  }

  ['log', 'info', 'warn', 'error'].forEach(function (level) {
    var original = console[level] ? console[level].bind(console) : function () {};
    console[level] = function () {
      var args = Array.prototype.slice.call(arguments);
      var text = args.map(serialize).join(' ');
      post('console', { level: level, text: text });
      if (typeof window.__cgAppendConsole === 'function') {
        window.__cgAppendConsole(level, text);
      }
      original.apply(console, arguments);
    };
  });

  window.addEventListener('error', function (event) {
    var loc = event.lineno ? ' (line ' + event.lineno + (event.colno ? ':' + event.colno : '') + ')' : '';
    var msg = (event.error && (event.error.stack || event.error.message)) || event.message || 'Runtime error';
    post('error', { text: msg + (msg.indexOf('line ') === -1 ? loc : '') });
  });

  window.addEventListener('unhandledrejection', function (event) {
    var reason = event.reason;
    var msg = reason instanceof Error ? (reason.stack || reason.message) : serialize(reason);
    post('error', { text: 'Unhandled Promise rejection: ' + msg });
  });
})();
<\/script>`;
}

/**
 * Injects the console/error bridge into user HTML without altering styling or markup.
 */
export function buildHtmlPreviewDoc(htmlSource, runId) {
  const bridge = createBridgeScript(runId);
  const raw = String(htmlSource || '');

  if (/<head\b[^>]*>/i.test(raw)) {
    return raw.replace(/<head\b[^>]*>/i, (match) => `${match}\n${bridge}`);
  }
  if (/<html\b[^>]*>/i.test(raw)) {
    return raw.replace(/<html\b[^>]*>/i, (match) => `${match}\n<head>${bridge}</head>`);
  }
  return `<!doctype html>
<html>
<head>
  <meta charset="UTF-8" />
  ${bridge}
</head>
<body>
${raw}
</body>
</html>`;
}

/**
 * Builds an isolated HTML document to preview CSS styles across text, buttons, and media.
 */
export function buildCssPreviewDoc(cssSource) {
  const safeCss = String(cssSource || '').replace(/<\/style/gi, '<\\/style');
  return `<!doctype html>
<html>
<head>
  <meta charset="UTF-8" />
  <style>${safeCss}</style>
</head>
<body>
  <div class="card">
    <h1>CSS Preview</h1>
    <p>Your styles are applied to this sample webpage with text, media, and controls.</p>
    <img alt="Sample vector badge" src="data:image/svg+xml;utf8,%3Csvg xmlns='http://www.w3.org/2000/svg' width='320' height='96' viewBox='0 0 320 96'%3E%3Crect width='320' height='96' rx='12' fill='%23dbeafe'/%3E%3Ccircle cx='48' cy='48' r='22' fill='%232563eb'/%3E%3Ctext x='86' y='54' font-family='system-ui,sans-serif' font-size='16' font-weight='700' fill='%231e3a8a'%3ECSS Visual Element%3C/text%3E%3C/svg%3E" style="display:block;max-width:100%;margin:12px 0;border-radius:10px;" />
    <button type="button">Sample button</button>
  </div>
</body>
</html>`;
}

/**
 * Builds a sandboxed HTML document that executes JavaScript in an isolated iframe,
 * rendering both DOM output and console logs while catching syntax and runtime errors.
 */
export function buildJsPreviewDoc(jsSource, runId) {
  const bridge = createBridgeScript(runId);
  // Escape '<' so a '</script>' sequence inside user JS cannot prematurely close the tag.
  const serializedCode = JSON.stringify(String(jsSource || '')).replace(/</g, '\\u003c');

  return `<!doctype html>
<html>
<head>
  <meta charset="UTF-8" />
  <style>
    body { margin: 0; font-family: 'DM Sans', system-ui, sans-serif; background: #0b1220; color: #dbeafe; padding: 18px; }
    .cg-js-label { font-size: 10px; letter-spacing: .12em; text-transform: uppercase; color: #65d9cb; margin-bottom: 10px; font-weight: 700; }
    #cg-js-console { margin: 0 0 14px; padding: 12px 14px; border-radius: 10px; background: #111c2d; border: 1px solid #24354d; font: 12px/1.65 'DM Mono', ui-monospace, monospace; white-space: pre-wrap; word-break: break-word; }
    .cg-line-warn { color: #fbbf24; }
    .cg-line-error { color: #fda4af; }
    .cg-muted { color: #64748b; }
  </style>
  ${bridge}
</head>
<body>
  <div class="cg-js-label">Sandboxed JavaScript Output</div>
  <pre id="cg-js-console"><span class="cg-muted">Running script…</span></pre>
  <div id="app"></div>
  <script>
    (function () {
      var consoleEl = document.getElementById('cg-js-console');
      var lines = [];
      window.__cgAppendConsole = function (level, text) {
        lines.push({ level: level, text: text });
        consoleEl.innerHTML = '';
        lines.forEach(function (entry) {
          var div = document.createElement('div');
          if (entry.level === 'warn') div.className = 'cg-line-warn';
          if (entry.level === 'error') div.className = 'cg-line-error';
          div.textContent = (entry.level === 'warn' ? '⚠ ' : entry.level === 'error' ? '✖ ' : '') + entry.text;
          consoleEl.appendChild(div);
        });
      };

      try {
        var userCode = ${serializedCode};
        var fn = new Function('"use strict";\\n' + userCode + '\\n//# sourceURL=change-guard-user-code.js');
        fn();
        if (!lines.length && !document.getElementById('app').innerHTML.trim()) {
          consoleEl.innerHTML = '<span class="cg-muted">Code completed. No console or DOM output was produced.</span>';
        }
      } catch (err) {
        var msg = (err && (err.stack || err.message)) || String(err);
        window.__cgAppendConsole('error', msg);
        window.parent.postMessage({
          channel: ${JSON.stringify(PREVIEW_CHANNEL)},
          runId: ${JSON.stringify(runId)},
          kind: 'error',
          text: msg
        }, '*');
      }
    })();
  <\/script>
</body>
</html>`;
}

/**
 * Renders Markdown source into a clean sandboxed HTML document (scripts disabled).
 */
export function buildMarkdownPreviewDoc(markdownSource) {
  const rendered = marked.parse(String(markdownSource || ''), { gfm: true, breaks: true });
  return `<!doctype html>
<html>
<head>
  <meta charset="UTF-8" />
  <style>
    body { margin: 0; padding: 24px 28px; font-family: 'DM Sans', system-ui, sans-serif; color: #1e293b; background: #fff; line-height: 1.65; font-size: 14px; }
    h1, h2, h3 { color: #0f172a; margin: 0 0 12px; line-height: 1.25; }
    h1 { font-size: 24px; border-bottom: 1px solid #e2e8f0; padding-bottom: 8px; }
    p { margin: 0 0 12px; }
    ul, ol { margin: 0 0 12px; padding-left: 22px; }
    li { margin: 4px 0; }
    code { font-family: 'DM Mono', ui-monospace, monospace; background: #f1f5f9; padding: 2px 6px; border-radius: 5px; font-size: 12px; }
    pre { background: #0f172a; color: #e2e8f0; padding: 14px; border-radius: 10px; overflow: auto; }
    pre code { background: transparent; padding: 0; color: inherit; }
    blockquote { margin: 0 0 12px; padding: 8px 14px; border-left: 4px solid #3b82f6; background: #eff6ff; color: #1e3a8a; border-radius: 0 8px 8px 0; }
  </style>
</head>
<body>${rendered}</body>
</html>`;
}
