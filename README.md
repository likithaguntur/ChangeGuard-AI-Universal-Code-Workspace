# Change Guard AI – Universal Code Workspace

A browser-based coding workspace that brings multiple programming languages, live previews, code execution, and static code review together in one interface.

## Overview

**Change Guard AI** is a universal code workspace designed to make coding, testing, and previewing easier. It provides a split-screen environment where developers can write code on the left and view the output on the right.

The application supports multiple programming languages and frontend formats, with an integrated backend execution service for supported languages.

## Features

- **Code Editor:** Write and edit code in a simple workspace.
- **Multi-language Support:** Work with JavaScript, Python, SQL, C, C++, and Java.
- **Live Preview:** Preview HTML, CSS, SVG, JSON, and Markdown content.
- **JavaScript Execution:** Run JavaScript code and view console output.
- **Backend Code Execution:** Execute supported languages through a Node.js backend.
- **Static Code Review:** Detect selected risky patterns and potential coding issues using rule-based checks.
- **Output Viewer:** View program output, errors, and previews.
- **File Operations:** Upload and download code files.
- **Responsive Workspace:** Split-screen editor and output interface.

## Technology Stack

| Area | Technologies |
|---|---|
| Frontend | React 18, JavaScript |
| Build Tool | Vite |
| Backend | Node.js |
| Python Runtime | Pyodide |
| C/C++ Execution | JSCPP / Native Compiler |
| Java Execution | Java Parser / JDK |
| SQL Execution | SQLite |
| Icons | Lucide React |

## Supported Languages and Formats

| Language / Format | Support |
|---|---|
| JavaScript | Browser-side execution |
| Python | Pyodide-based execution |
| SQL | In-memory SQLite execution |
| C | JSCPP or native compiler |
| C++ | JSCPP or native compiler |
| Java | JDK execution or limited transpiler fallback |
| HTML | Live preview |
| CSS | Live preview |
| SVG | Live preview |
| JSON | Output preview |
| Markdown | Rendered preview |

**Note:** Some language features and libraries may have compatibility limitations depending on the runtime available.

## Static Code Review

The project includes a rule-based static code review utility.

It checks for selected patterns such as:

- Use of `eval()` and `exec()`.
- Dynamic function construction.
- Potential HTML injection patterns.
- Inline HTML event handlers.
- Insecure HTTP URLs.
- Missing image alternative text.
- Destructive SQL statements.
- Possible hardcoded credentials.

The review is based on predefined rules and does not use an AI model.

## Project Structure

```text
change-guard-ai-universal/
│
├── scripts/
│
├── server/
│   ├── index.js
│   ├── python-worker.mjs
│   ├── cpp-worker.mjs
│   └── java-worker.mjs
│
├── src/
│   ├── App.jsx
│   └── utils/
│       ├── codeReview.js
│       └── previewBuilder.js
│
├── .gitignore
├── index.html
├── package.json
├── package-lock.json
├── README.md
├── run.cmd
└── vite.config.js
```

## Installation and Setup

### Prerequisites

- Node.js
- npm
- Git

### 1. Clone the Repository

```bash
git clone https://github.com/likithaguntur/ChangeGuard-AI-Universal-Code-Workspace.git
```

### 2. Open the Project

```bash
cd ChangeGuard-AI-Universal-Code-Workspace
```

### 3. Install Dependencies

```bash
npm install
```

### 4. Start the Application

```bash
npm run dev
```

Open the local URL displayed in the terminal to access the application.

## Backend API

The backend provides the following API endpoints:

| Method | Endpoint | Purpose |
|---|---|---|
| GET | `/api/health` | Check runtime availability |
| POST | `/api/execute` | Execute supported programming language code |

The execution endpoint accepts a language and source code in the request body.

Example:

```json
{
  "language": "python",
  "source": "print('Hello, World!')"
}
```

## Security Considerations

This project is a development and demonstration workspace.

- Code execution uses worker threads and execution timeouts.
- Request bodies have a size limit.
- - The execution service applies a timeout to limit long-running tasks.
- Request bodies are restricted by a size limit.
- Runtime compatibility depends on the installed tools and available execution environment.
- Worker threads and timeouts do not provide complete security isolation.
- This project is not intended for running untrusted code in a production environment.

## Future Enhancements

- Improve language runtime compatibility.
- Add more programming language support.
- Enhance static code review rules.
- Improve error reporting and debugging.
- Introduce stronger execution isolation.

## Author

**G. Likitha Sai**

- GitHub: https://github.com/likithaguntur
- LinkedIn: https://linkedin.com/in/likitha-sai-g-29b9b631a/

---


