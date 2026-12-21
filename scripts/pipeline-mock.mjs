import fs from 'node:fs';
import path from 'node:path';
import { jsonFile, writeJSON } from './lib.mjs';
import { installationSeeds, seedsFor, singleCases } from './project-cases.mjs';
import { exists, read } from './pipeline-runtime.mjs';
const option = (k, v) => (v ? [k, v] : []);
export async function runMockTests(
  { options, state, project, local, dest, report, check, run, stage, limit, journal },
  { names, multi },
  { modules, build, emitters, properties, repairedSource },
) {
  state.current = 'mock';
  const wasm = modules[0].wasm,
    asyncBuild = multi ? ['--build', build] : ['--wasm', wasm];
  const tests = local('tests'),
    files = exists(tests)
      ? fs
          .readdirSync(tests)
          .filter((f) => f.endsWith('.json'))
          .sort()
      : [];
  const networkFile = files.includes('network.json');
  let asyncSupplied = false,
    routing,
    context;
  if (multi && exists(path.join(tests, 'context.json'))) context = path.join(tests, 'context.json');
  if (multi && exists(path.join(tests, 'routing.json'))) routing = path.join(tests, 'routing.json');
  const reached = new Set();
  function observe(runs) {
    for (const [name] of runs) reached.add(name);
  }
  function asyncStats(folder, origin) {
    const r = jsonFile(path.join(folder, 'report.json'));
    for (const [i, s] of r.scenarios.entries()) {
      for (const t of jsonFile(path.join(folder, 'trace-' + (i + 1) + '.json')).trace) observe(t.runs);
      if (s.unexercisedCallbackFaults.length) report.warnings.push('Callback fault not reached in ' + s.name);
    }
    report[origin] += r.scenarios.length;
    return {
      scenarios: r.scenarios.length,
      children: r.scenarios.reduce((n, s) => n + s.children, 0),
      callbacks: r.scenarios.reduce((n, s) => n + s.callbacks, 0),
    };
  }

  // Project fixtures take precedence over generated input.
  async function runFixtures() {
    for (const [i, file] of files.entries()) {
      const label = 'project-' + (i + 1),
        input = path.join(tests, file),
        folder = dest(label);
      await check(
        label,
        async () => {
          const data = jsonFile(input);
          if (file === 'network.json') {
            if (
              ['--payment', '--params', '--hook-params', '--retry-params', '--target'].some(
                (k) => options[k] !== undefined,
              )
            )
              throw new Error(
                'Set routes and parameters in tests/network.json instead of passing generator overrides',
              );
            if (files.includes('ledger.json')) throw new Error('Select either network.json or ledger.json');
            const { network, simulate } = await import('./payment-network.mjs');
            const result = await simulate(network(data, build, names, !!options['--ledger']));
            writeJSON(dest('network.json'), { plan: data, names, ...result });
            for (const t of result.trace) for (const r of t.runs) reached.add(r.name);
            report.projectCases += result.trace.length;
            stage(label, 'PASS', { file, cases: result.trace.length });
          } else if (file === 'ledger.json') {
            stage(label, 'CONFIG', { file });
          } else if (multi && (file === 'context.json' || file === 'routing.json')) {
            if (file === 'routing.json' && !Array.isArray(data?.hooks))
              throw new Error('Expected hooks array for routing');
            stage(label, 'CONFIG', { file });
          } else if (Array.isArray(data?.scenarios)) {
            asyncSupplied = true;
            const frozen = Object.hasOwn(data, 'expected');
            run(label, 'test-async', [
              ...asyncBuild,
              frozen ? '--suite' : '--record',
              input,
              '--out',
              folder,
            ]);
            stage(label, frozen ? 'PASS' : 'OBSERVED', {
              file,
              ...asyncStats(folder, frozen ? 'projectCases' : 'generatedCases'),
            });
          } else if (Array.isArray(data?.cases) && data.hooks) {
            if (!multi) throw new Error('Chain suite requires multiple handlers');
            if (!routing || (file === 'chain.json' && path.basename(routing) !== 'routing.json'))
              routing = input;
            if (!context && file === 'chain.json' && (data.initialState || data.account || data.peer))
              context = input;
            run(label, 'test-chain', ['--suite', input, '--build', build, '--out', folder + '.json']);
            const r = jsonFile(folder + '.json');
            for (const c of r.results) observe(c.runs);
            report.projectCases += r.results.length;
            stage(label, 'PASS', { file, cases: r.results.length });
          } else if (Array.isArray(data?.cases) && !multi) {
            run(label, 'mock-hook', [
              '--wasm',
              wasm,
              '--cases',
              input,
              '--out',
              folder + '.json',
              '--timeout-ms',
              '3000',
            ]);
            reached.add(names[0]);
            report.projectCases += data.cases.length;
            stage(label, 'PASS', { file, cases: data.cases.length });
          } else if (
            ['chain.json', 'async.json', 'mock.json', 'async-input.json'].includes(file) ||
            file.endsWith('.mock.json')
          )
            throw new Error('Unrecognized test format in ' + file);
          else stage(label, 'SKIPPED', { file, reason: 'Unrecognized JSON format' });
        },
        file,
      );
    }
  }
  await runFixtures();
  state.current = 'invariants-mock';
  const ruleFile = local('protocol', 'invariants.json');
  const rules = exists(ruleFile) ? jsonFile(ruleFile) : undefined;

  async function selectNetwork() {
    let supplementalTimeline = false;
    const explicit = options['--discover-network'];
    const auto =
      (properties || !!rules?.payments) &&
      emitters.some(
        (m) =>
          m.hints.triggers.includes('PAYMENT') || (!m.hints.triggers.length && m.imports.includes('prepare')),
      ) &&
      !asyncSupplied &&
      !routing &&
      !context &&
      !files.includes('ledger.json') &&
      !options['--retry-params'];
    const discover = !networkFile && (explicit || auto);
    if (
      explicit &&
      (networkFile ||
        files.includes('ledger.json') ||
        routing ||
        context ||
        asyncSupplied ||
        options['--retry-params'] ||
        options['--target'])
    )
      throw new Error(
        'Discovery needs a project without declared network, ledger, routing, context or async fixtures and without retry or target options.',
      );
    if (discover && !state.failed)
      await check('network-discovery', async () => {
        const { discoverNetwork } = await import('./discover-network.mjs');
        const log = {};
        try {
          // Speculative search attempts do not count toward the baseline.
          delete process.env.XAHAU_TEST_CAPTURE;
          let result;
          try {
            result = await discoverNetwork(modules, build, options, log);
          } finally {
            process.env.XAHAU_TEST_CAPTURE = journal;
          }
          const { network, simulate } = await import('./payment-network.mjs');
          await simulate(network(result.plan, build, names, !!options['--ledger']));
          supplementalTimeline =
            !explicit &&
            !multi &&
            result.trace.length === 2 &&
            modules[0].callback &&
            modules[0].installation.parameters.some((p) => p.capacity === 20) &&
            !result.plan.payments[0].params;
          writeJSON(dest('network.json'), result);
          writeJSON(dest('network.candidate.json'), result.plan);
          for (const t of result.trace) for (const r of t.runs) reached.add(r.name);
          report.generatedCases += result.trace.length;
          report.warnings.push(
            'Discovered payment routes and amounts are observations. Review network.candidate.json before adopting it as tests/network.json.',
          );
          stage('network-discovery', 'OBSERVED', {
            cases: result.trace.length,
            attempts: log.attempts,
            accounts: log.accounts,
          });
        } finally {
          writeJSON(dest('network-discovery.json'), log);
        }
      });

    return networkFile || (discover && !supplementalTimeline);
  }
  async function generateCases(useNetwork) {
    if (useNetwork) {
      stage('generation', 'SKIPPED', {
        reason: networkFile
          ? 'Using project payment network with WASM replay.'
          : 'Network discovery selected.',
      });
    } else if (emitters.length) {
      if (!asyncSupplied)
        await check('async', () => {
          if (emitters.length > 1)
            throw new Error(
              'Provide tests/async-input.json with per-handler child IDs for multiple emitters.',
            );
          const m = emitters[0],
            installation = installationSeeds(m, options['--hook-params']);
          const { cases } = seedsFor(m, options['--params'], limit);
          const payment =
            options['--payment'] ?? (m.hints.triggers.includes('PAYMENT') ? '1000000' : undefined);
          const seed = payment
            ? options['--params']
            : Object.entries(cases[0]?.params ?? {})
                .map(([k, v]) => k + '=' + v)
                .join(',');
          const folder = dest('async');
          run('async', 'test-async', [
            ...asyncBuild,
            '--generate',
            ...(multi ? ['--emitter', m.name, ...option('--routing', routing)] : []),
            ...option('--params', seed),
            ...option('--hook-params', installation),
            ...option('--payment', payment),
            ...option('--retry-params', options['--retry-params']),
            '--out',
            folder,
          ]);
          stage('async', 'OBSERVED', asyncStats(folder, 'generatedCases'));
        });
      stage('generation', 'SKIPPED', {
        reason: 'Emissions require timeline fixtures. Synchronous project suites still run.',
      });
    } else {
      if (!asyncSupplied) stage('async', 'NOT_APPLICABLE', { reason: 'No emit import' });
      if (multi && options['--hook-params'])
        report.warnings.push(
          'Synchronous multi-Hook generation uses transaction parameters. Supply hookParameters in project fixtures for installation values.',
        );
      if (!multi)
        await check('generation', async () => {
          const m = modules[0],
            generated = await singleCases(
              m,
              options['--params'],
              limit,
              installationSeeds(m, options['--hook-params']),
            );
          const input = dest('generated.json');
          writeJSON(input, { cases: generated.cases });
          run('generation', 'mock-hook', [
            '--wasm',
            wasm,
            '--cases',
            input,
            '--out',
            dest('verification.json'),
            '--timeout-ms',
            '3000',
          ]);
          report.warnings.push(...generated.warnings);
          report.generatedCases += generated.cases.length;
          reached.add(m.name);
          stage('generation', 'OBSERVED', { cases: generated.cases.length });
        });
      else {
        const common = [
          ...option('--source', repairedSource),
          '--project',
          project,
          '--build',
          build,
          '--max-cases',
          String(limit),
          ...option('--routing', routing),
          ...option('--params', options['--params']),
        ];
        const dependent =
          modules.some((m) => m.imports.includes('state')) &&
          modules.some((m) => m.imports.includes('state_set'));
        for (const name of ['generation', 'prepare', 'sequence']) {
          const search = name !== 'generation';
          if (search && !dependent) {
            stage(name, 'NOT_APPLICABLE', { reason: 'No local state producer and reader pair' });
            continue;
          }
          await check(name, () => {
            const folder = dest(name);
            const searchArgs = search
              ? [
                  '--' + name,
                  ...option('--context', context),
                  ...option('--depth', options['--depth']),
                  ...option('--budget', options['--budget']),
                  ...(name === 'prepare' ? option('--target', options['--target']) : []),
                ]
              : [];
            try {
              run(name, 'generate-chain', [...common, ...searchArgs, '--out', folder]);
            } catch (error) {
              const r = read(path.join(folder, 'report.json'));
              if (!['NO_SETUP_FOUND', 'NO_SEQUENCE_FOUND'].includes(r?.result)) throw error;
              stage(name, r.result, { discovery: r.discovery });
              if (r.discovery.exhausted || (name === 'prepare' && options['--target'])) state.partial = true;
              return;
            }
            const r = jsonFile(path.join(folder, 'report.json'));
            for (const c of r.coverage) if (c.executions) reached.add(c.name);
            report.generatedCases += r.cases;
            report.warnings.push(...r.warnings);
            stage(name, 'OBSERVED', {
              cases: r.cases,
              controls: r.controls ?? 0,
              coverage: r.coverage,
              discovery: r.discovery,
            });
          });
        }
      }
    }
  }
  await generateCases(await selectNetwork());
  report.unreached = names.filter((n) => !reached.has(n));
  if (report.unreached.length || (!report.generatedCases && !report.projectCases)) state.partial = true;
  if (report.unreached.length)
    report.warnings.push('No completed test reached ' + report.unreached.join(', '));
  if (!multi) stage('dependencies', 'NOT_APPLICABLE', { reason: 'Single module' });
  return rules;
}
