import fs from 'node:fs';
import path from 'node:path';
import { hashFile } from './handler-inputs.mjs';
import { dependencyReport, npmCommand } from './doctor-lib.mjs';
import { discover as discoverProject } from './agent-report.mjs';
import { analyzeModule } from './project-cases.mjs';
import { root, exists, read, invoke } from './pipeline-runtime.mjs';
export function discoverSources({ project, report, options, stage }) {
  const layout = discoverProject(project);
  const { names, multi, batch, source } = layout;
  report.kind = multi ? 'MULTI' : 'SINGLE';
  report.handlers = names;
  if (options['--target'] && !names.includes(options['--target']))
    throw new Error('Target must be a manifest handler');
  if (options['--inline-helpers'] && !batch) throw new Error('Inlining requires a handler manifest');
  stage('discovery', 'PASS', { sources: names.map(source) });
  return layout;
}
export function prepareCompiler({ state, options, stage, dest }) {
  state.current = 'compiler';
  const compilerReady = () => dependencyReport(root, 'assets/toolchain').every((d) => d.available);
  if (!compilerReady()) {
    if (options['--offline']) throw new Error('Compiler missing. Run once without --offline.');
    const npm = npmCommand();
    if (!npm) throw new Error('Install Node and npm first');
    process.stderr.write('[hook] installing pinned compiler\n');
    invoke(
      npm.command,
      [
        ...npm.argv.slice(0, -1),
        'ci',
        '--ignore-scripts',
        '--no-audit',
        '--no-fund',
        '--prefix',
        path.join(root, 'assets/toolchain'),
      ],
      dest('compiler.log'),
    );
    if (!compilerReady()) throw new Error('Compiler dependencies unavailable after setup');
  }
  stage('compiler', 'PASS');
}
// A missing guard permits mock diagnostics but blocks ledger execution.
export function prepareGuard({ state, options, stage, report, run }) {
  state.current = 'guard-setup';
  const guardDir = path.join(root, 'build/guard'),
    proof = path.join(guardDir, 'provenance.json'),
    checker = path.join(guardDir, 'guard_checker');
  let skip = !!options['--compile-only'];
  const windows = process.platform === 'win32';
  if (!windows && options['--wsl']) throw new Error('--wsl requires Windows Node');
  const wsl = windows ? ['--wsl', options['--wsl'] ?? read(proof)?.wsl ?? 'Ubuntu'] : [];
  if (!skip && (!exists(checker) || !exists(proof))) {
    try {
      if (options['--offline']) throw new Error('Checker missing. Run once without --offline.');
      run('guard-setup', 'setup-guard', ['--out', guardDir, ...wsl]);
      stage('guard-setup', 'PASS');
    } catch (error) {
      skip = true;
      state.failed = true;
      stage('guard-setup', 'FAIL', { error: error.message });
      report.warnings.push('Tests continue without guard. Check g++ and, on Windows, the WSL distribution.');
    }
  }
  return { skip, wsl };
}
export async function buildHooks(
  { state, options, project, report, local, dest, run, stage, runs },
  { manifest, batch, names, multi, src, single, source },
  { skip, wsl },
) {
  state.current = 'build';
  const build = dest('build'),
    projectPolicy = local('protocol/policy.json');
  const configured = !batch && fs.lstatSync(projectPolicy, { throwIfNoEntry: false });
  if (configured && !exists(projectPolicy)) throw new Error('Cannot read protocol/policy.json');
  const { explore, hasRegressions } = await import('./property-tests.mjs');
  const properties =
    !!options['--ledger'] || runs !== undefined || options['--seed'] !== undefined || hasRegressions(project);
  const fallback = !batch && !configured && (properties || report.repair?.status === 'CANDIDATE');
  const policy = fallback ? path.join(root, 'assets/local-test-policy.json') : projectPolicy;
  if (fallback) {
    report.artifactPolicy = 'LOCAL_TEST_DEFAULT';
    report.warnings.push(
      'No protocol/policy.json. Applying the bundled local test policy. Review imports and exports before release.',
    );
  }
  const flags = skip ? ['--compile-only'] : wsl;
  const buildArgs = batch
    ? [
        '--source',
        src,
        '--manifest',
        manifest,
        '--policies',
        local('hook/config/policies'),
        ...(report.repair?.legacyHandlers.length ? ['--legacy-handlers', report.repair.legacyHandlers.join(',')] : []),
        ...(options['--inline-helpers'] ? ['--inline-helpers'] : []),
      ]
    : ['--source', single, ...(exists(policy) ? ['--policy', policy] : [])];
  if (!options['--no-cache'])
    process.env.XAHAU_PIPELINE_CACHE = JSON.stringify([
      fs.realpathSync(project),
      batch ? 'handlers' : single,
    ]);
  try {
    run('build', batch ? 'build-handlers' : 'build-hook', [...buildArgs, '--out', build, ...flags]);
  } finally {
    delete process.env.XAHAU_PIPELINE_CACHE;
    const evidence = read(path.join(build, batch ? 'handlers.json' : 'evidence.json'));
    if (evidence) {
      report.artifacts = (batch ? evidence.items : [{ ...evidence, name: 'main' }]).map(
        ({ name, build, structure, guard, errors, findings, bytes }) => ({
          name,
          build,
          structure,
          guard,
          errors,
          findings,
          bytes,
        }),
      );
      for (const row of report.artifacts) {
        const record = read(path.join(build, batch ? row.name : '', 'artifact/build.json'));
        row.cache = record?.cache ?? (options['--no-cache'] ? 'DISABLED' : 'NOT_RUN');
      }
      for (const row of report.artifacts)
        if (row.findings)
          report.warnings.push(row.name + ' has ' + row.findings + ' lint findings to review.');
      if (!skip) {
        if (report.artifacts.every((item) => item.guard === 'PASS')) report.guard = 'PASS';
        else if (report.artifacts.some((item) => item.guard === 'FAIL')) report.guard = 'FAIL';
      }
    }
  }
  stage('build', 'PASS', { guard: report.guard });
  if (!batch && !exists(policy))
    report.warnings.push('No protocol/policy.json. Project import/export policy was not checked.');
  const modules = names.map((name) =>
    analyzeModule(name, source(name), path.join(build, batch ? name : '', 'artifact/hook.cleaned.wasm')),
  );
  const emitters = modules.filter((m) => m.emits);
  if (
    options['--target'] &&
    (!multi ||
      emitters.length ||
      !modules.some((m) => m.imports.includes('state')) ||
      !modules.some((m) => m.imports.includes('state_set')))
  ) {
    state.partial = true;
    report.warnings.push('Target preparation requires synchronous handlers with state reads and writes.');
  }
  report.modules = modules.map((m) => ({
    name: m.name,
    wasm: m.wasm,
    sha256: hashFile(m.wasm),
    emit: m.emits,
    cbak: m.callback,
  }));
  return { modules, build, emitters, properties, explore };
}
