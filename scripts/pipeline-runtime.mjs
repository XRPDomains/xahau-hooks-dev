import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { diagnosticExcerpt } from './run-feedback.mjs';
import { jsonFile } from './lib.mjs';
export const root = fileURLToPath(new URL('../', import.meta.url));
export const exists = fs.existsSync;
export const read = (p) => (exists(p) ? jsonFile(p) : null);
export function invoke(command, argv, log) {
  const p = spawnSync(command, argv, {
    cwd: root,
    shell: false,
    windowsHide: true,
    encoding: 'utf8',
    timeout: 600000,
    maxBuffer: 32 * 1024 * 1024,
  });
  const details = [p.error?.message, p.stderr, p.stdout].filter(Boolean).join('\n');
  if (log) fs.writeFileSync(log, details);
  if (p.error || p.status !== 0)
    throw new Error(
      diagnosticExcerpt([p.error?.message, p.stdout, p.stderr].filter(Boolean).join('\n')) ||
        'Command failed',
    );
}
export const node = (name, argv, log) =>
  invoke(process.execPath, [path.join(root, 'scripts', name + '.mjs'), ...argv], log);

// Each invocation owns its evidence and status. A failed project assertion stays failed through generation.
export function createRun({
  project,
  out,
  options,
  started,
  local,
  dest,
  seed,
  runs,
  limit,
  coverageBudget,
  minimum,
  journal,
}) {
  const report = {
    project,
    out,
    scope: 'LOCAL',
    deployment: 'NOT_RUN',
    nativeSettlement: 'NOT_RUN',
    stages: [],
    warnings: [],
    projectCases: 0,
    failedProjectCases: 0,
    generatedCases: 0,
    guard: 'NOT_RUN',
    businessRules: 'REVIEW_REQUIRED',
  };
  let last = started;
  const stage = (name, status, detail = {}) => {
    const now = performance.now();
    report.stages.push({ name, status, ...detail, elapsedMs: Math.round(now - last) });
    last = now;
  };

  const state = { current: 'discovery', failed: false, partial: false };
  const run = (label, script, argv) => {
    state.current = label;
    process.stderr.write('[hook] ' + label + '\n');
    node(script, argv, dest(label + '.log'));
  };
  async function check(name, work, file) {
    state.current = name;
    try {
      await work();
    } catch (error) {
      state.failed = true;
      const details = read(dest(name + '.json'));
      const rows = details?.cases ?? details?.results ?? [];
      const failures = rows.filter(
        (c) => c.assertions === 'FAIL' || c.result === 'FAIL' || c.result?.outcome === 'trap',
      );
      if (file) {
        report.projectCases += rows.length;
        report.failedProjectCases += failures.length;
      }
      const message = failures.length
        ? failures.map((c) => c.name + ' [' + (c.mismatches ?? []).join(', ') + ']').join(', ')
        : error.message;
      stage(name, 'FAIL', { file, error: message, log: name + '.log', counted: failures.length > 0 });
    }
  }

  return {
    project,
    out,
    options,
    started,
    local,
    dest,
    seed,
    runs,
    limit,
    coverageBudget,
    minimum,
    journal,
    report,
    state,
    stage,
    run,
    check,
  };
}
