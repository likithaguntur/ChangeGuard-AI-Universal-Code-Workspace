import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ShieldCheck, Play, Code2, Eye, Download, Upload, Trash2, Sparkles,
  Terminal, Globe2, Image as ImageIcon, Table2, Braces, ChevronDown,
  CheckCircle2, AlertTriangle, Clock3, FileCode2, RefreshCw, ShieldAlert
} from 'lucide-react';
import {
  PREVIEW_CHANNEL,
  buildHtmlPreviewDoc,
  buildCssPreviewDoc,
  buildJsPreviewDoc,
  buildMarkdownPreviewDoc
} from './utils/previewBuilder';
import { analyzeCodeReview } from './utils/codeReview';

const LANGUAGES = [
  { value: 'html', label: 'HTML', mode: 'Sandboxed web preview' },
  { value: 'javascript', label: 'JavaScript', mode: 'Sandboxed iframe execution' },
  { value: 'css', label: 'CSS', mode: 'Sandboxed style preview' },
  { value: 'python', label: 'Python', mode: 'Pyodide backend runner' },
  { value: 'cpp', label: 'C++', mode: 'Compiler runner' },
  { value: 'c', label: 'C', mode: 'Compiler runner' },
  { value: 'java', label: 'Java', mode: 'JVM runner' },
  { value: 'sql', label: 'SQL', mode: 'SQLite runner' },
  { value: 'json', label: 'JSON', mode: 'Structured data' },
  { value: 'svg', label: 'SVG', mode: 'Vector preview' },
  { value: 'markdown', label: 'Markdown', mode: 'Document preview' }
];

const STARTERS = {
  html: `<!doctype html>
<html>
<head>
  <style>
    body { font-family: system-ui; padding: 32px; background: #f1f5f9; }
    .card { background: white; padding: 28px; border-radius: 18px;
            max-width: 420px; box-shadow: 0 12px 35px #0f172a18; }
    h1 { color: #2563eb; }
    button { background: #2563eb; color: white; border: 0;
             padding: 10px 16px; border-radius: 9px; cursor: pointer; }
  </style>
</head>
<body>
  <div class="card">
    <img alt="Change Guard AI badge" src="data:image/svg+xml;utf8,%3Csvg xmlns='http://www.w3.org/2000/svg' width='48' height='48' viewBox='0 0 48 48'%3E%3Crect width='48' height='48' rx='12' fill='%232563eb'/%3E%3Cpath d='M16 24l6 6 11-12' fill='none' stroke='white' stroke-width='4' stroke-linecap='round' stroke-linejoin='round'/%3E%3C/svg%3E" width="44" height="44" />
    <h1>Hello, Change Guard!</h1>
    <p>Your code is now a live visual preview.</p>
    <button onclick="document.querySelector('p').textContent='Button clicked!'">
      Try it
    </button>
  </div>
</body>
</html>`,
  javascript: `// JavaScript runs in a restricted browser preview.
const values = [12, 18, 25, 31];
const average = values.reduce((a, b) => a + b, 0) / values.length;
console.log("Values:", values);
console.log("Average:", average);`,
  css: `body {
  font-family: system-ui;
  background: linear-gradient(135deg, #dbeafe, #f5d0fe);
  min-height: 100vh;
  display: grid;
  place-items: center;
}
.card {
  padding: 40px;
  background: white;
  border-radius: 24px;
  box-shadow: 0 20px 50px #33415530;
}`,
  python: `# Python sample (runs on connected Pyodide backend runner)
numbers = [12, 18, 25, 31]
average = sum(numbers) / len(numbers)
print("Values:", numbers)
print("Average:", average)`,
  cpp: `#include <iostream>
using namespace std;

int main() {
    cout << "Hello from C++!" << endl;
    return 0;
}`,
  c: `#include <stdio.h>

int main(void) {
    printf("Hello from C!\\n");
    return 0;
}`,
  java: `public class Main {
    public static void main(String[] args) {
        System.out.println("Hello from Java!");
    }
}`,
  sql: `SELECT
  'Change Guard AI' AS project,
  'Ready to connect a database' AS status;`,
  json: `{
  "project": "Change Guard AI",
  "mode": "Universal code workspace",
  "supportedOutputs": ["web", "text", "json", "svg", "tables"]
}`,
  svg: `<svg xmlns="http://www.w3.org/2000/svg" width="520" height="300" viewBox="0 0 520 300">
  <defs>
    <linearGradient id="g"><stop stop-color="#2563eb"/><stop offset="1" stop-color="#14b8a6"/></linearGradient>
  </defs>
  <rect width="520" height="300" rx="24" fill="#eef2ff"/>
  <circle cx="260" cy="125" r="72" fill="url(#g)"/>
  <path d="M225 126l23 23 49-54" fill="none" stroke="white" stroke-width="12" stroke-linecap="round" stroke-linejoin="round"/>
  <text x="260" y="245" text-anchor="middle" font-size="24" fill="#172554" font-family="Arial">SVG preview</text>
</svg>`,
  markdown: `# Change Guard AI

Your code workspace preview.

- Write code on the left
- Run supported previews
- Inspect output on the right

**Tip:** Try switching the language selector.`
};

function App() {
  const [language, setLanguage] = useState('html');
  const [code, setCode] = useState(STARTERS.html);
  const [output, setOutput] = useState({ type: 'empty' });
  const [busy, setBusy] = useState(false);
  const [activeTab, setActiveTab] = useState('preview');
  const [filename, setFilename] = useState('index.html');
  const [runnerRuntimes, setRunnerRuntimes] = useState(null);
  const [iframeLogs, setIframeLogs] = useState([]);
  const [runtimeErrors, setRuntimeErrors] = useState([]);
  const [review, setReview] = useState(null);
  const [lastRun, setLastRun] = useState(null);
  const fileRef = useRef(null);
  const iframeRef = useRef(null);
  const runIdRef = useRef(0);
  const activeRunIdRef = useRef(0);
  const currentLanguage = LANGUAGES.find(x => x.value === language);
  const lineCount = useMemo(() => code.split('\n').length, [code]);
  const hasUnrunChanges = lastRun !== null && (lastRun.language !== language || lastRun.code !== code);

  useEffect(() => {
    const onMessage = (event) => {
      const data = event.data;
      if (!data || data.channel !== PREVIEW_CHANNEL) return;
      if (data.runId !== activeRunIdRef.current) return;
      if (iframeRef.current && event.source !== iframeRef.current.contentWindow) return;

      if (data.kind === 'error') {
        setRuntimeErrors(prev => [...prev, data.text]);
        setIframeLogs(prev => [...prev, { level: 'error', text: data.text }]);
      } else if (data.kind === 'console') {
        setIframeLogs(prev => [...prev, { level: data.level || 'log', text: data.text }]);
      }
    };
    window.addEventListener('message', onMessage);
    return () => window.removeEventListener('message', onMessage);
  }, []);

  useEffect(() => {
    let active = true;
    fetch('/api/health')
      .then(r => (r.ok ? r.json() : null))
      .then(data => {
        if (active && data?.ok) setRunnerRuntimes(data.runtimes || {});
      })
      .catch(() => {});
    return () => { active = false; };
  }, []);

  const changeLanguage = (next) => {
    setLanguage(next);
    setCode(STARTERS[next]);
    const ext = { html: 'html', javascript: 'js', css: 'css', python: 'py', cpp: 'cpp', c: 'c', java: 'java', sql: 'sql', json: 'json', svg: 'svg', markdown: 'md' }[next];
    setFilename(next === 'java' ? 'Main.java' : `main.${ext}`);
    setOutput({ type: 'empty' });
    setIframeLogs([]);
    setRuntimeErrors([]);
    setReview(null);
    setLastRun(null);
  };

  const resetOutput = () => {
    activeRunIdRef.current = 0;
    setOutput({ type: 'empty' });
    setIframeLogs([]);
    setRuntimeErrors([]);
    setLastRun(null);
  };

  const runCode = async () => {
    const runId = ++runIdRef.current;
    activeRunIdRef.current = runId;
    setBusy(true);
    setActiveTab('preview');
    setIframeLogs([]);
    setRuntimeErrors([]);
    // AI code review runs independently of the live preview output.
    setReview(analyzeCodeReview(language, code));
    setLastRun({ language, code });

    try {
      if (language === 'html') {
        setOutput({ type: 'html', runId, srcDoc: buildHtmlPreviewDoc(code, runId) });
      } else if (language === 'javascript') {
        setOutput({ type: 'javascript', runId, srcDoc: buildJsPreviewDoc(code, runId) });
      } else if (language === 'css') {
        setOutput({ type: 'css', runId, srcDoc: buildCssPreviewDoc(code) });
      } else if (language === 'json') {
        const parsed = JSON.parse(code);
        setOutput({ type: 'json', runId, value: JSON.stringify(parsed, null, 2) });
      } else if (language === 'svg') {
        setOutput({ type: 'svg', runId, value: code });
      } else if (language === 'markdown') {
        setOutput({ type: 'markdown', runId, srcDoc: buildMarkdownPreviewDoc(code) });
      } else {
        const response = await fetch('/api/execute', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ language, source: code })
        });
        const data = await response.json();
        if (data.status === 'error') {
          setOutput({
            type: 'error',
            runId,
            value: data.stderr || 'Execution failed.',
            stdout: data.stdout || ''
          });
        } else if (data.previewHtml) {
          const logs = [];
          if (data.stdout) logs.push({ level: 'info', text: data.stdout });
          if (data.stderr) logs.push({ level: 'warn', text: data.stderr });
          if (logs.length) setIframeLogs(logs);
          setOutput({
            type: 'html',
            runId,
            srcDoc: buildHtmlPreviewDoc(data.previewHtml, runId)
          });
        } else if (data.table) {
          setOutput({
            type: 'table',
            runId,
            table: data.table,
            value: data.stdout || ''
          });
        } else {
          const combined = [data.stdout, data.stderr].filter(Boolean).join('\n');
          setOutput({
            type: 'console',
            runId,
            value: combined || 'Code completed. No output was produced.'
          });
        }
      }
    } catch (err) {
      setOutput({ type: 'error', runId, value: err?.message || String(err) });
    } finally {
      setBusy(false);
    }
  };

  const clearCode = () => { setCode(''); resetOutput(); setReview(null); };
  const downloadCode = () => {
    const blob = new Blob([code], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a'); a.href = url; a.download = filename; a.click();
    URL.revokeObjectURL(url);
  };
  const uploadFile = async (event) => {
    const file = event.target.files?.[0];
    if (!file) return;
    const text = await file.text();
    setCode(text); setFilename(file.name); setOutput({ type: 'empty' });
    const ext = file.name.split('.').pop().toLowerCase();
    const map = { html: 'html', htm: 'html', js: 'javascript', mjs: 'javascript', css: 'css', py: 'python', cpp: 'cpp', cc: 'cpp', c: 'c', java: 'java', sql: 'sql', json: 'json', svg: 'svg', md: 'markdown' };
    if (map[ext]) setLanguage(map[ext]);
    event.target.value = '';
  };

  return <div className="app-shell">
    <header className="topbar">
      <div className="brand">
        <div className="brand-mark"><ShieldCheck size={21}/></div>
        <div><div className="brand-name">CHANGE GUARD <span>AI</span></div><div className="brand-sub">UNIVERSAL CODE WORKSPACE</div></div>
      </div>
      <div className="top-right"><span className="status-dot"/><span>Workspace ready</span><div className="avatar">CG</div></div>
    </header>

    <main className="main">
      <section className="hero">
        <div><div className="eyebrow"><Sparkles size={13}/> BUILD · RUN · VISUALIZE</div><h1>One editor. <span>Every output.</span></h1><p>Write code on the left and inspect its result on the right. Preview supported formats instantly, with a modular path to secure language runtimes.</p></div>
        <div className="hero-badge"><span className="pulse"/> LIVE WORKSPACE <small>FRONTEND PROTOTYPE</small></div>
      </section>

      <section className="workspace">
        <div className="panel editor-panel">
          <div className="panel-head">
            <div className="panel-title"><Code2 size={17}/> Code editor <span className="subtle">Write or upload source</span></div>
            <div className="head-actions"><button className="icon-btn" title="Upload code file" onClick={() => fileRef.current?.click()}><Upload size={15}/></button><button className="icon-btn" title="Download source" onClick={downloadCode}><Download size={15}/></button><input ref={fileRef} type="file" hidden onChange={uploadFile}/></div>
          </div>
          <div className="editor-toolbar">
            <label className="select-wrap"><FileCode2 size={14}/><select value={language} onChange={e => changeLanguage(e.target.value)} aria-label="Programming language">{LANGUAGES.map(l => <option key={l.value} value={l.value}>{l.label}</option>)}</select><ChevronDown size={13}/></label>
            <span className="file-name">{filename}</span><span className="mode-label">{runnerRuntimes && language in runnerRuntimes ? (runnerRuntimes[language] || `${currentLanguage.label} toolchain not installed`) : currentLanguage.mode}</span>
          </div>
          <div className="code-area">
            <div className="line-numbers" aria-hidden="true">{Array.from({length: lineCount}, (_, i) => <div key={i}>{i + 1}</div>)}</div>
            <textarea spellCheck="false" value={code} onChange={e => setCode(e.target.value)} aria-label="Source code editor" placeholder="Write or paste your code here..."/>
          </div>
          <div className="editor-footer"><div className="editor-stats"><span>{lineCount} lines</span><span>{code.length} characters</span><span>{currentLanguage.label}</span></div><div className="editor-buttons"><button className="btn secondary" onClick={clearCode}><Trash2 size={14}/> Clear</button><button className="btn primary" onClick={runCode} disabled={busy}><Play size={14} fill="currentColor"/>{busy ? 'Running…' : 'Run code'}</button></div></div>
        </div>

        <div className="panel output-panel">
          <div className="panel-head">
            <div className="panel-title"><Eye size={17}/> Output viewer <span className="subtle">Sandboxed preview &amp; separate review</span></div>
            <div className="output-tools">
              <button className={`tab ${activeTab === 'preview' ? 'active' : ''}`} onClick={() => setActiveTab('preview')}><Globe2 size={13}/> Preview</button>
              <button className={`tab ${activeTab === 'console' ? 'active' : ''}`} onClick={() => setActiveTab('console')}><Terminal size={13}/> Console{iframeLogs.length ? ` (${iframeLogs.length})` : ''}</button>
              <button className={`tab ${activeTab === 'review' ? 'active' : ''}`} onClick={() => setActiveTab('review')}><ShieldAlert size={13}/> Code review{review?.findings?.length ? ` (${review.findings.length})` : ''}</button>
            </div>
          </div>
          <div className="output-toolbar">
            <div className="output-state">
              <span className={`state-dot ${output.type === 'error' || runtimeErrors.length ? 'err' : output.type !== 'empty' ? 'done' : ''}`}/>
              {output.type === 'empty'
                ? 'Waiting for execution'
                : output.type === 'error' || runtimeErrors.length
                  ? 'Runtime error'
                  : hasUnrunChanges
                    ? 'Code modified — click Run code to refresh'
                    : 'Output updated'}
            </div>
            <button className="icon-btn" title="Clear output" onClick={resetOutput}><RefreshCw size={14}/></button>
          </div>
          <div className="output-content">
            {activeTab === 'console'
              ? <ConsoleOutput output={output} iframeLogs={iframeLogs}/>
              : activeTab === 'review'
                ? <ReviewOutput review={review}/>
                : <OutputRenderer output={output} iframeRef={iframeRef} runtimeErrors={runtimeErrors} />}
          </div>
          <div className="output-footer"><span><CheckCircle2 size={13}/> Sandboxed iframe surface</span><span>{activeTab === 'review' ? 'AI review (isolated from preview)' : 'Output panel'}</span></div>
        </div>
      </section>

      <section className="capabilities">
        <div className="cap-head"><div><div className="eyebrow">FORMAT-AWARE WORKSPACE</div><h2>Designed for different kinds of output</h2></div><span className="cap-note">More runtimes can be connected through the backend.</span></div>
        <div className="cap-grid">
          <Capability icon={<Globe2/>} title="Websites" detail="HTML, CSS, JavaScript and React previews" tag="Browser preview"/>
          <Capability icon={<Braces/>} title="Program output" detail="Console logs, errors and structured data" tag="Runner integration"/>
          <Capability icon={<ImageIcon/>} title="Visual assets" detail="SVG, images, charts and generated files" tag="Viewer ready"/>
          <Capability icon={<Table2/>} title="Data & queries" detail="JSON, SQL tables and data visualizations" tag="Renderer ready"/>
        </div>
      </section>
      <div className="safety-note"><ShieldCheck size={16}/><div><b>Execution safety matters.</b> HTML, CSS, JavaScript, SVG, and Markdown render in sandboxed preview frames; Python runs in an isolated Pyodide worker (10s timeout); SQL runs in an ephemeral in-memory SQLite database; and C, C++, and Java run via local toolchains when installed or built-in worker runners.</div></div>
      <footer>CHANGE GUARD AI <span>·</span> UNIVERSAL CODE WORKSPACE <span>·</span> PROTOTYPE BUILD 1.0</footer>
    </main>
  </div>;
}

function Capability({icon,title,detail,tag}) {
  return <div className="cap-card"><div className="cap-icon">{icon}</div><div><h3>{title}</h3><p>{detail}</p><span>{tag}</span></div></div>;
}

function ConsoleOutput({output, iframeLogs}) {
  if (output.type === 'html' || output.type === 'javascript') {
    if (!iframeLogs.length) {
      return <div className="empty-state small"><div className="empty-icon"><Terminal size={21}/></div><b>No console output captured</b><p>Use console.log(), console.warn(), or trigger an error inside your {output.type === 'html' ? 'HTML script' : 'JavaScript'} to inspect it here.</p></div>;
    }
    return <div className="console-stream">{iframeLogs.map((entry, idx) => (
      <div key={idx} className={`console-line level-${entry.level}`}>
        <span className="console-badge">{entry.level}</span>
        <span>{entry.text}</span>
      </div>
    ))}</div>;
  }
  if (output.type === 'console' || output.type === 'table') return <pre className="console-text">{output.value}</pre>;
  if (output.type === 'error') {
    const text = [output.stdout, output.value].filter(Boolean).join('\n');
    return <pre className="console-error">{text}</pre>;
  }
  return <div className="empty-state small"><div className="empty-icon"><Terminal size={21}/></div><b>Console output will appear here</b><p>Run HTML, JavaScript, Python, SQL, or another supported language to inspect standard output and errors.</p></div>;
}

function ReviewOutput({review}) {
  if (!review) {
    return <div className="empty-state small"><div className="empty-icon"><ShieldAlert size={21}/></div><b>AI code review is separate from live preview</b><p>Click <b>Run code</b> to run static security &amp; quality checks here without mixing them into the webpage preview.</p></div>;
  }
  return <div className="review-panel">
    <div className="review-header">
      <span>Change Guard AI Review · {review.language.toUpperCase()}</span>
      <small>Checked at {review.reviewedAt}</small>
    </div>
    <div className="review-list">
      {review.findings.map((item) => (
        <div key={item.id} className={`review-card sev-${item.severity}`}>
          <div className="review-sev">{item.severity.toUpperCase()}</div>
          <div>
            <b>{item.title}</b>
            <p>{item.detail}</p>
          </div>
        </div>
      ))}
    </div>
  </div>;
}

function OutputRenderer({output, iframeRef, runtimeErrors}) {
  if (output.type === 'empty') return <div className="empty-state"><div className="empty-icon"><Eye size={25}/></div><h3>Your output appears here</h3><p>Select a language, enter code and press <b>Run code</b>. The viewer chooses a suitable output format when supported.</p><div className="empty-hint"><Play size={12}/> Ready when you are</div></div>;
  if (output.type === 'html' || output.type === 'javascript') {
    const title = output.type === 'html' ? 'Sandboxed HTML preview' : 'Sandboxed JavaScript preview';
    return <div className="preview-shell">
      {runtimeErrors.length > 0 && (
        <div className="runtime-error-banner" role="alert">
          <AlertTriangle size={16}/>
          <div>
            <b>Runtime error in {output.type === 'html' ? 'HTML script' : 'JavaScript'}</b>
            {runtimeErrors.map((msg, i) => <pre key={i}>{msg}</pre>)}
          </div>
        </div>
      )}
      <iframe ref={iframeRef} key={output.runId} title={title} sandbox="allow-scripts" className="preview-frame" srcDoc={output.srcDoc}/>
    </div>;
  }
  if (output.type === 'css') return <iframe key={output.runId} title="Sandboxed CSS preview" sandbox="" className="preview-frame" srcDoc={output.srcDoc}/>;
  if (output.type === 'svg') return <iframe key={output.runId} title="Sandboxed SVG preview" sandbox="" className="preview-frame" srcDoc={output.value}/>;
  if (output.type === 'json') return <pre className="json-output">{output.value}</pre>;
  if (output.type === 'markdown') return <iframe key={output.runId} title="Sandboxed Markdown preview" sandbox="" className="preview-frame" srcDoc={output.srcDoc}/>;
  if (output.type === 'table') {
    const { columns, rows } = output.table;
    return <div className="table-wrap"><table className="result-table"><thead><tr>{columns.map(col => <th key={col}>{col}</th>)}</tr></thead><tbody>{rows.map((row, idx) => <tr key={idx}>{columns.map(col => <td key={col}>{row[col] === null || row[col] === undefined ? 'NULL' : String(row[col])}</td>)}</tr>)}</tbody></table></div>;
  }
  if (output.type === 'console') return <pre className="console-text">{output.value}</pre>;
  if (output.type === 'error') return <div className="notice error"><AlertTriangle size={19}/><div><b>Could not process this input</b>{output.stdout ? <pre className="error-stdout">{output.stdout}</pre> : null}<pre>{output.value}</pre></div></div>;
  if (output.type === 'notice') return <div className="notice"><Clock3 size={20}/><div><b>{output.language} runner not connected</b><p>{output.value}</p><small>Antigravity can help implement the backend adapter and secure execution service.</small></div></div>;
  return null;
}

export default App;