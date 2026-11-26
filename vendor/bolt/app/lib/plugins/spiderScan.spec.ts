import { describe, expect, it } from 'vitest';
import { analyzeProbe, analyzeSourceFiles, buildSpiderMarkdown, projectSourceFiles } from './spiderScan';

const NVIDIA_TEST_TOKEN = `nvapi-${'TEST'.repeat(5)}`;

const sourceFiles = () =>
  projectSourceFiles(
    {
      'src/routes/api.ts': {
        type: 'file',
        isBinary: false,
        content: [
          `const apiKey = "${NVIDIA_TEST_TOKEN}";`,
          'db.query(`SELECT * FROM users WHERE id = ${userId}`);',
          'localStorage.setItem("token", sessionToken);',
        ].join('\n'),
      },
      'node_modules/dependency/index.js': { type: 'file', isBinary: false, content: 'apiKey = "sk-should-be-ignored"' },
      'assets/logo.png': { type: 'file', isBinary: true, content: 'binary' },
    } as any,
    20,
  );

describe('Spider scan engine', () => {
  it('reviews only project source files and masks secret evidence', () => {
    const files = sourceFiles();

    expect(files.map((file) => file.path)).toEqual(['src/routes/api.ts']);

    const findings = analyzeSourceFiles(files);
    const secrets = findings.find((finding) => finding.category === 'secrets');
    const database = findings.find((finding) => finding.category === 'database');

    expect(secrets?.severity).toBe('high');
    expect(secrets?.evidence).not.toContain(NVIDIA_TEST_TOKEN);
    expect(database?.severity).toBe('critical');
    expect(findings.some((finding) => finding.category === 'auth')).toBe(true);
  });

  it('checks local preview headers and cookie flags without sending writes', () => {
    const findings = analyzeProbe(
      '/',
      {
        status: 200,
        contentType: 'text/html',
        headers: { 'x-frame-options': 'DENY' },
        cookies: [{ name: 'session', flags: ['path=/', 'secure'] }],
      },
      'apexspider1234',
      'all',
    );

    expect(findings.map((finding) => finding.title)).toContain('No Content-Security-Policy header');
    expect(findings.map((finding) => finding.title)).toContain('Cookie session is not HttpOnly');
    expect(findings.map((finding) => finding.title)).toContain('Cookie session has no SameSite policy');
    expect(findings.some((finding) => finding.title.includes('clickjacking'))).toBe(false);

    const safeCookies = analyzeProbe(
      '/',
      {
        status: 200,
        cookies: [{ name: 'session', flags: ['httponly', 'samesite=lax', 'secure'] }],
      },
      undefined,
      'auth',
    );

    expect(safeCookies).toEqual([]);
  });

  it('writes a report that contains no raw secret material', () => {
    const findings = analyzeSourceFiles(sourceFiles());

    const markdown = buildSpiderMarkdown({
      generatedAt: '2026-11-26T00:00:00.000Z',
      target: 'http://localhost:5173',
      scope: 'Active Apex project source and its local preview only',
      focus: 'all',
      summary: {
        scannedFiles: 1,
        probeRequests: 1,
        findings: findings.length,
        bySeverity: { critical: 1, high: 1, medium: 1, low: 0, info: 0 },
      },
      findings,
      reportPath: 'SPIDER_REPORT.md',
    });

    expect(markdown).toContain('# Apex Spider Security Report');
    expect(markdown).toContain('`SPIDER_REPORT.md`');
    expect(markdown).toContain('inert reflection markers only');
    expect(markdown).not.toContain(NVIDIA_TEST_TOKEN);
  });
});
