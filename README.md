# Change Guard AI — Universal Code Workspace

A React + Vite starter for a split-screen coding workspace:
- Left: code editor, language selector, upload and download.
- Right: output viewer with preview and console tabs.
- Frontend demos: HTML, CSS, SVG, JSON, Markdown, and browser-side JavaScript.
- Other language selections clearly show that a secure backend runner must be connected.

## Import into Google Antigravity

1. Download and extract `change-guard-ai-universal-antigravity.zip`.
2. Open Antigravity.
3. Select **Open Folder** and choose the extracted `change-guard-ai-universal` folder.
4. Open the integrated terminal in that folder.
5. Install dependencies and start the development server:

   ```bash
   npm install
   npm run dev
   ```

6. Open the local URL printed in the terminal (usually `http://localhost:5173`).

## Build for deployment

```bash
npm run build
```

The production frontend will be generated in `dist/`.

## Important execution and security notes

This is a frontend starter, not a universal secure code-execution service.

- HTML and SVG previews run in sandboxed iframes.
- JavaScript currently runs in a browser-side demo context. Do not treat this as a hardened security boundary for untrusted code.
- Python, C, C++, Java, and SQL are represented in the UI but require backend runner adapters before they can execute.
- For real multi-language execution, build an authenticated backend that dispatches jobs to isolated containers or dedicated runtimes with strict CPU, memory, time, filesystem, and network limits.
- Never expose provider API keys in frontend code. Keep secrets on the server.
- AI image generation requires a configured image-generation service; image-generation source code cannot create images without such a service.

## Suggested backend API contract

`POST /api/execute`

Request:
```json
{
  "language": "python",
  "source": "print('hello')"
}
```

Response:
```json
{
  "status": "success",
  "stdout": "hello\n",
  "stderr": "",
  "artifacts": [
    { "name": "plot.png", "mimeType": "image/png", "url": "/api/jobs/job-id/artifacts/plot.png" }
  ]
}
```

The frontend can then route each artifact to a suitable viewer: text/console, image, HTML preview, JSON, CSV/table, audio, or video.
