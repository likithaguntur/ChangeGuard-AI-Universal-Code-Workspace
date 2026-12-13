/**
 * Static Change Guard AI code review analyzer.
 * Kept separate from the live preview surface so review findings never pollute rendered output.
 */

const RULES = [
  {
    id: 'eval-usage',
    languages: ['html', 'javascript', 'python'],
    pattern: /\b(eval|exec)\s*\(/,
    severity: 'high',
    title: 'Dynamic code execution detected',
    detail: 'Avoid eval()/exec() on untrusted input as it introduces code-injection risk.'
  },
  {
    id: 'new-function',
    languages: ['html', 'javascript'],
    pattern: /\bnew\s+Function\s*\(/,
    severity: 'high',
    title: 'Dynamic Function constructor detected',
    detail: 'Prefer static functions or structured parsers over new Function().'
  },
  {
    id: 'innerhtml-sink',
    languages: ['html', 'javascript'],
    pattern: /\.innerHTML\s*=|document\.write\s*\(/,
    severity: 'medium',
    title: 'Direct DOM HTML injection sink',
    detail: 'Use textContent or sanitize values before assigning innerHTML to prevent XSS.'
  },
  {
    id: 'inline-handler',
    languages: ['html'],
    pattern: /\son[a-z]+\s*=/i,
    severity: 'info',
    title: 'Inline HTML event handler attribute',
    detail: 'Prefer addEventListener() inside <script> over inline on* attributes for stricter CSP compatibility.'
  },
  {
    id: 'insecure-http-asset',
    languages: ['html', 'css', 'javascript'],
    pattern: /http:\/\/(?!localhost|127\.0\.0\.1)/i,
    severity: 'medium',
    title: 'Unencrypted HTTP resource URL',
    detail: 'Use HTTPS URLs for external scripts, stylesheets, and images to avoid mixed-content issues.'
  },
  {
    id: 'missing-img-alt',
    languages: ['html'],
    pattern: /<img\b(?![^>]*\balt\s*=)[^>]*>/i,
    severity: 'info',
    title: 'Image element missing alt text',
    detail: 'Add an alt attribute to <img> elements for accessibility and fallback clarity.'
  },
  {
    id: 'unsafe-sql-mutation',
    languages: ['sql'],
    pattern: /\b(DROP\s+TABLE|TRUNCATE\s+TABLE|DELETE\s+FROM\s+\w+\s*(?:;|$))/i,
    severity: 'medium',
    title: 'Unfiltered destructive SQL statement',
    detail: 'Ensure DROP/TRUNCATE or unconditioned DELETE statements are intentional.'
  },
  {
    id: 'hardcoded-secret',
    languages: ['html', 'javascript', 'python', 'cpp', 'c', 'java', 'json'],
    pattern: /(api[_-]?key|secret|password|token)\s*[:=]\s*['"][^'"]{8,}['"]/i,
    severity: 'high',
    title: 'Possible hardcoded credential',
    detail: 'Move API keys, tokens, and passwords to server-side environment variables.'
  }
];

export function analyzeCodeReview(language, source) {
  const code = String(source || '');
  if (!code.trim()) {
    return {
      language,
      reviewedAt: new Date().toLocaleTimeString(),
      findings: [
        {
          id: 'empty-input',
          severity: 'info',
          title: 'No source code submitted',
          detail: 'Enter code in the editor and click Run code to inspect security and quality findings.'
        }
      ]
    };
  }

  const findings = RULES
    .filter((rule) => rule.languages.includes(language) && rule.pattern.test(code))
    .map(({ id, severity, title, detail }) => ({ id, severity, title, detail }));

  if (!findings.length) {
    findings.push({
      id: 'clean-pass',
      severity: 'pass',
      title: 'No static review warnings found',
      detail: `Reviewed ${code.split('\n').length} lines of ${language.toUpperCase()} with no risky patterns detected.`
    });
  }

  return {
    language,
    reviewedAt: new Date().toLocaleTimeString(),
    findings
  };
}
