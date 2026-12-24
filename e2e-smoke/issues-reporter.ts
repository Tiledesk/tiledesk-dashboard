import type { FullResult, Reporter, TestCase, TestResult } from '@playwright/test/reporter';
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'fs';
import { join } from 'path';
import type { Issues } from './fixtures';

const OUT = 'e2e-smoke/.results/issues.md';

/** Class name -> source file, to go from a stack trace to the file to check. */
function classIndex(dir = 'src/app', index = new Map<string, string>()) {
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    const p = join(dir, e.name);
    if (e.isDirectory()) { classIndex(p, index); }
    else if (/\.ts$/.test(p) && !/\.spec\.ts$/.test(p)) {
      for (const m of readFileSync(p, 'utf8').matchAll(/^export (?:abstract )?class (\w+)/gm)) { index.set(m[1], p); }
    }
  }
  return index;
}

const count = (list: string[]) => {
  const n = new Map<string, number>();
  list.forEach((x) => n.set(x, (n.get(x) || 0) + 1));
  return [...n].map(([x, c]) => `- ${x}${c > 1 ? ` (x${c})` : ''}`);
};

export default class IssuesReporter implements Reporter {
  private sections: string[] = [];
  private toCheck = new Set<string>();
  private index = classIndex();

  onTestEnd(test: TestCase, result: TestResult) {
    const body = result.attachments.find((a) => a.name === 'issues')?.body;
    const issues: Issues = body ? JSON.parse(body.toString()) : { js: [], http: [], blocked: [] };
    const failed = result.status !== test.expectedStatus && result.status !== 'skipped';
    const files = test.annotations.filter((a) => a.type === 'file').map((a) => a.description!);
    const js = issues.js.map(({ message, stack }) => {
      const found = new Set([...(message + '\n' + stack).matchAll(/\b([A-Z]\w+)(?:\.|_Template)/g)].map((m) => this.index.get(m[1])).filter(Boolean) as string[]);
      found.forEach((f) => this.toCheck.add(f));
      return message.slice(0, 300) + (found.size ? ` -> ${[...found].map((f) => '`' + f + '`').join(', ')}` : '');
    });
    if (failed) { files.forEach((f) => this.toCheck.add(f)); }
    const part = (title: string, lines: string[]) => (lines.length ? [`**${title}**`, ...count(lines), ''] : []);
    const skip = test.annotations.find((a) => a.type === 'skip')?.description;
    const error = result.error?.message?.replace(/\u001b\[\d+m/g, '').split('\n').filter(Boolean).slice(0, 4).join(' ');
    this.sections.push([
      `## ${failed ? 'FAILED' : result.status === 'skipped' ? 'PARTIAL' : 'OK'}: ${test.title}`, '',
      ...(skip ? [skip, ''] : []), ...(error && failed ? [error, ''] : []),
      ...part('Files', files.map((f) => '`' + f + '`')), ...part('JavaScript errors', js),
      ...part('HTTP errors', issues.http), ...part('Writes blocked by the read-only guard', issues.blocked),
    ].join('\n'));
  }

  onEnd(result: FullResult) {
    const list = [...this.toCheck].sort().map((f) => '- [ ] `' + f + '`');
    mkdirSync('e2e-smoke/.results', { recursive: true });
    writeFileSync(OUT, ['# Smoke test: files to check', '', `Outcome: ${result.status}`, '', ...(list.length ? list : ['None.']), '', ...this.sections].join('\n'));
    console.log(`\nReport: ${OUT}`);
  }
}
