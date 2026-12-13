# Change Guard AI – Universal Code Workspace

A multi-language coding workspace designed to write, execute, preview, and review code in one place.

Change Guard AI combines a code editor, live output preview, backend-powered code execution, and rule-based static code analysis in a single developer workspace.

## Overview

Change Guard AI provides a split-screen development environment where developers can write code on the left and view execution results or previews on the right.

The application supports multiple programming languages and content formats through browser-based previews and a Node.js backend execution service.

## Key Features

- **Code Workspace:** Split-screen editor and output interface.
- **Multi-Language Support:** Language selection for HTML, CSS, JavaScript, Python, SQL, C, C++, Java, SVG, JSON, and Markdown.
- **Code Execution:** Backend execution support for Python, SQL, C, C++, and Java.
- **Live Preview:** Preview HTML, CSS, SVG, JSON, and Markdown content.
- **JavaScript Execution:** Browser-based JavaScript execution with console output.
- **Static Code Review:** Rule-based analysis to identify selected risky coding patterns and potential issues.
- **Console Output:** Displays execution results, errors, and console messages.
- **Runtime Health Check:** Checks the availability of backend execution runtimes.
- **File Operations:** Upload and download code files.

## Technology Stack

### Frontend
- React.js
- JavaScript
- HTML5
- CSS3
- Vite
- Lucide React

### Backend
- Node.js
- Node.js Worker Threads
- Pyodide
- Java Parser
- JSCPP
- SQLite

## Supported Languages and Formats

| Language / Format | Implementation |
|---|---|
| HTML | Sandboxed iframe preview |
| CSS | Browser-based preview |
| JavaScript | Browser-side execution |
| Python | Pyodide-based backend execution |
| SQL | In-memory SQLite execution |
| C | Native compiler or JSCPP fallback |
| C++ | Native compiler or JSCPP fallback |
| Java | JDK execution or limited transpiler fallback |
| SVG | Preview |
| JSON | Preview |
| Markdown | Preview using Marked |

**Note:** Some fallback execution implementations support only a subset of their respective languages. They should not be considered full replacements for native language runtimes.

## Project Structure

```text
change-guard-ai-universal/
│
├── scripts/
│   └── dev.mjs
│
├── server/
│   ├── index.js
│   ├── python-worker.mjs
│   ├── cpp-worker.mjs
│   └── java-worker.mjs
│
├── src/
│   ├── App.jsx
│   ├── main.jsx
│   ├── styles.css
│   └── utils/
│       ├── codeReview.js
│       └── previewBuilder.js
│
├── index.html
├── package.json
├── package-lock.json
├── vite.config.js
├── run.cmd
└── README.md
```

## Installation and Setup

### Prerequisites

- Node.js
- npm
- Git

For native execution paths, install the relevant runtime tools:
- Python is handled through Pyodide.
- GCC for native C execution.
- G++ for native C++ execution.
- JDK for native Java execution.

### Step 1: Clone the Repository

```bash
git clone https://github.com/likithaguntur/ChangeGuard-AI-Universal-Code-Workspace.git
```

### Step 2: Navigate to the Project

```bash
cd ChangeGuard-AI-Universal-Code-Workspace
```

### Step 3: Install Dependencies

```bash
npm install
```

### Step 4: Start the Application

```bash
npm run dev
```

Open the local development URL displayed in the terminal, usually:

```text
http://localhost:5173
```

### Step 5: Build for Production

```bash
npm run build
```

The production frontend files will be generated inside the `dist/` directory.

## Backend API

The backend provides the following endpoints:

### Runtime Health Check

```http
GET /api/health
```

Checks available execution runtimes.

### Code Execution

```http
POST /api/execute
Content-Type: application/json
```

Example request:

```json
{
  "language": "python",
  "source": "print('Hello from Change Guard AI!')"
}
```

The backend returns execution status, standard output, and error information.

## Code Review

The application includes a rule-based static code review utility.

It checks selected patterns such as:

- Dynamic code execution patterns.
- Potential HTML injection sinks.
- Insecure external HTTP asset references.
- Missing image alternative text.
- Potentially destructive SQL statements.
- Possible hardcoded credentials.

The analyzer reports matching rules and provides a summary when no warnings are detected.

**Note:** This is rule-based static analysis, not an AI-powered code review engine.

## Security Considerations

Change Guard AI includes iframe previews, worker threads, execution timeouts, and backend runtime checks.

However, these mechanisms do not provide complete operating-system or container-level isolation.

- Do not use the current execution service as a hardened sandbox for untrusted code.
- Worker threads and execution timeouts are not substitutes for OS-level security.
- Native C, C++, and Java execution require additional isolation for production use.
- Avoid exposing secrets, credentials, or API keys in source code.
- Production deployment should use properly isolated execution environments with resource, filesystem, and network restrictions.

## Future Enhancements

- Stronger isolated execution environments.
- Expanded programming language compatibility.
- Enhanced static code analysis.
- AI-assisted code explanations and suggestions.
- Improved deployment and runtime management.

## Author

**G. Likitha Sai**

GitHub: https://github.com/likithaguntur

LinkedIn: https://linkedin.com/in/likitha-sai-g-29b9b631a/

---

**Change Guard AI – One Workspace. Multiple Languages. Smarter Development.**
