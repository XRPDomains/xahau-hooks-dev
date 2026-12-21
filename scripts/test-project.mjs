import fs from 'node:fs';
import { randomUUID } from 'node:crypto';
import path from 'node:path';
import { args, integer, main, print } from './lib.mjs';
import { agentSummary, preview } from './agent-report.mjs';
import { root, exists, node, createRun } from './pipeline-runtime.mjs';
import { discoverSources, prepareCompiler, prepareGuard, buildHooks } from './pipeline-build.mjs';
import { runMockTests } from './pipeline-mock.mjs';
import { runProperties, runLedger } from './pipeline-ledger.mjs';
import { finishPipeline } from './pipeline-report.mjs';
async function execute() {
  const started = performance.now();
  delete process.env.XAHAU_BATCH_KEY;
  delete process.env.XAHAU_PIPELINE_CACHE;
  const options = args(
    process.argv.slice(2),
    [
      '--project',
      '--out',
      '--new',
      '--wsl',
      '--params',
      '--hook-params',
      '--retry-params',
      '--target',
      '--max-cases',
      '--budget',
      '--depth',
      '--payment',
      '--xahaud',
      '--seed',
      '--runs',
      '--coverage-budget',
      '--min-branch-coverage',
    ],
    [
      '--discover-network',
      '--ledger',
      '--offline',
      '--repair',
      '--compile-only',
      '--inline-helpers',
      '--no-cache',
      '--summary',
      '--agent-report',
      '--source-only',
      '--dry-run',
      '--help',
    ],
  );
  if (options['--help'])
    return print({
      usage:
        'node scripts/test-project.mjs [--project DIR] [--new TEMPLATE] [--out NEW_DIR] [--discover-network] [--ledger [--xahaud FILE]] [--offline] [--no-cache] [--summary | --agent-report] [--dry-run] [--source-only] [--repair] [--compile-only] [--wsl DISTRO] [--inline-helpers] [--target NAME] [--params key=hex] [--hook-params key=hex] [--coverage-budget N] [--min-branch-coverage PERCENT] [--seed UINT32] [--runs 0..64] [--payment DROPS] [--retry-params key=hex] [--max-cases N] [--depth N] [--budget N]',
      setup:
        'Installs missing pinned tools in the skill directory. Only --ledger starts a disposable local node, signs and submits to it.',
    });
  if (options['--agent-report'] && options['--summary'])
    throw new Error('Choose --summary or --agent-report');
  if (options['--source-only']) {
    const bad = Object.keys(options).find(
      (k) => !['--project', '--source-only', '--dry-run', '--offline', '--agent-report'].includes(k),
    );
    if (bad) throw new Error('Cannot combine --source-only with ' + bad);
  }
  if (options['--repair'] && options['--compile-only']) throw new Error('--repair requires Guard');
  if (options['--ledger'] && options['--compile-only'])
    throw new Error('Ledger deployment requires guard. Remove --compile-only.');
  if (options['--xahaud'] && !options['--ledger']) throw new Error('Use --xahaud only with --ledger');
  const coverageBudget = integer(Number(options['--coverage-budget'] ?? 16), 0, 64, 'coverage budget');
  const minimum =
    options['--min-branch-coverage'] === undefined
      ? null
      : integer(Number(options['--min-branch-coverage']), 0, 100, 'minimum branch coverage');
  const seed = integer(Number(options['--seed'] ?? 42), 0, 4294967295, 'property seed');
  const runs =
    options['--runs'] === undefined ? undefined : integer(Number(options['--runs']), 0, 64, 'property runs');
  const limit = integer(Number(options['--max-cases'] ?? 32), 1, 100, 'max cases');
  const project = path.resolve(options['--project'] ?? '.');
  const slug = path
    .basename(project)
    .toLowerCase()
    .replace(/[^a-z0-9-]+/g, '-')
    .slice(0, 63);
  if (options['--new'] && exists(project))
    throw new Error('Project already exists. Omit --new to test it or choose a fresh --project directory.');
  if (!options['--new'] && !exists(project))
    throw new Error(
      'Project directory missing. Check --project or use --new shared-state to create a starter.',
    );
  if (options['--dry-run'] || options['--source-only']) {
    const result = preview(root, project, options);
    const exit = result.result === 'BLOCKED' ? 1 : 0;
    process.exitCode = exit;
    return print(options['--agent-report'] ? agentSummary(result, exit) : result);
  }
  if (options['--new'])
    node('init-project', [
      '--name',
      /^[a-z]/.test(slug) ? slug : 'my-hook',
      '--template',
      options['--new'],
      '--out',
      project,
    ]);
  if (!fs.statSync(project).isDirectory()) throw new Error('Expected project directory');
  const local = (...p) => path.join(project, ...p);
  const base = local('hook', 'build');
  const out = options['--out'] ? path.resolve(options['--out']) : path.join(base, 'test-' + randomUUID());
  fs.mkdirSync(path.dirname(out), { recursive: true });
  fs.mkdirSync(out);
  const dest = (...p) => path.join(out, ...p);
  const journal = dest('coverage-inputs.jsonl');
  let measured;
  const ctx = createRun({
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
  });
  try {
    const layout = discoverSources(ctx);
    prepareCompiler(ctx);
    const guard = prepareGuard(ctx);
    let built;
    try {
      built = await buildHooks(ctx, layout, guard);
    } catch (error) {
      if (!options['--repair'] || ctx.state.current !== 'build') throw error;
      const { repairBuild } = await import('./compatibility-repair.mjs');
      built = await repairBuild(ctx, layout, guard, buildHooks, error);
    }
    measured = built.modules;

    // Journal only mock executions. Release capture even if a stage throws.
    fs.writeFileSync(journal, '', { flag: 'wx' });
    process.env.XAHAU_TEST_CAPTURE = journal;
    let rules;
    try {
      rules = await runMockTests(ctx, layout, built);
      await runProperties(ctx, built, rules);
    } finally {
      delete process.env.XAHAU_TEST_CAPTURE;
    }
    if (options['--ledger']) await runLedger(ctx, built, guard.wsl, rules);
  } catch (error) {
    ctx.state.failed = true;
    ctx.stage(ctx.state.current, 'FAIL', { error: error.message });
  }
  await finishPipeline(ctx, measured);
}
main(async () => {
  try {
    await execute();
  } catch (error) {
    if (!process.argv.slice(2).includes('--agent-report')) throw error;
    process.exitCode = 1;
    print(agentSummary({ result: 'FAIL', error: error.message }, 1));
  }
});
