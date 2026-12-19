import path from 'node:path';
import { writeJSON } from './lib.mjs';
import { invoke } from './pipeline-runtime.mjs';
async function invariants({ state, report, dest, stage, options }, phase, rules, work) {
  const evidence = { phase, policy: rules ?? null, checks: [], observations: [], result: 'FAIL' };
  state.current = 'invariants-' + phase;
  try {
    await work(evidence);
    evidence.result = evidence.checks.length ? 'PASS' : 'OBSERVED';
  } catch (error) {
    evidence.error = error.message;
    throw error;
  } finally {
    const file = state.current + '.json';
    writeJSON(dest(file), evidence);
    report.invariants ??= {};
    report.invariants[phase] = {
      file,
      result: evidence.result,
      checks: evidence.checks.length,
      generated: evidence.generated ?? 0,
    };
    if (evidence.result !== 'FAIL')
      stage(state.current, evidence.result, { checks: evidence.checks.length, cases: evidence.generated });
    if (evidence.candidate)
      report.warnings.push(
        'Review ' + evidence.candidate + ' against the contract. Inferred rules are not enforced.',
      );
    if (evidence.generated) report.generatedCases += evidence.generated;
    if (rules !== undefined)
      report.businessRules =
        evidence.result === 'PASS'
          ? phase === 'mock' && options['--ledger']
            ? 'MOCK_ONLY'
            : 'DECLARED_CHECKS_PASS'
          : evidence.result;
  }
}
export async function runProperties(
  { state, project, out, dest, options, report, seed, runs, stage },
  { build, modules, properties, explore },
  rules,
) {
  if (!state.failed && !state.partial && (properties || rules !== undefined)) {
    const { prepareBusiness } = await import('./business-invariants.mjs');
    await invariants({ state, report, dest, stage, options }, 'mock', rules, (e) =>
      prepareBusiness({ project, out, build, modules, rules, report: e }),
    );
  }
  if (properties && !state.failed && !state.partial) {
    state.current = 'properties';
    const trial = (report.properties = { result: 'FAIL', seed });
    try {
      await explore({
        project,
        out,
        build,
        modules,
        rules,
        seed,
        runs,
        native: !!options['--ledger'],
        report: trial,
      });
      trial.result = trial.cases || trial.regressions ? (trial.checks ? 'PASS' : 'OBSERVED') : 'SKIPPED';
      report.generatedCases += trial.cases ?? 0;
      if (trial.requested > trial.cases)
        report.warnings.push(
          'Explored ' +
            trial.cases +
            ' of ' +
            trial.requested +
            ' requested inputs. See properties.json for coverage limits.',
        );
      stage(state.current, trial.result, { cases: trial.cases, checks: trial.checks, reason: trial.reason });
    } catch (error) {
      trial.error = error.message;
      if (trial.failure) report.businessRules = 'FAIL';
      throw error;
    } finally {
      writeJSON(dest('properties.json'), trial);
    }
  }
}

// Only checked artifacts and completed local tests can start a disposable node.
export async function runLedger(
  { state, project, out, dest, options, report, stage },
  { modules, build },
  wsl,
  rules,
) {
  state.current = 'ledger';
  report.ledger = { node: 'NOT_STARTED', networkId: 2133900 };
  if (
    state.failed ||
    state.partial ||
    report.guard !== 'PASS' ||
    report.artifacts.some((r) => r.structure !== 'PASS')
  ) {
    stage('ledger', 'BLOCKED', {
      reason: 'Resolve build, policy, guard and test failures before deployment.',
    });
    state.failed = true;
  } else {
    try {
      const { projectLedger } = await import('./project-ledger.mjs');
      await projectLedger({
        project,
        out,
        build,
        modules,
        flags: options,
        wsl: wsl[1],
        invoke,
        status: report.ledger,
      });
      if (report.ledger.child || report.ledger.emissions) report.nativeSettlement = 'PASS';
      stage('ledger', 'PASS', { cases: report.ledger.cases });
      const { verifyBusiness } = await import('./business-invariants.mjs');
      await invariants({ state, report, dest, stage, options }, 'ledger', rules, (e) =>
        verifyBusiness(out, e, rules),
      );
      if (report.properties?.selected) {
        state.current = 'property-ledger';
        const folder = dest('property-network');
        const status = (report.propertyLedger = { node: 'NOT_STARTED', networkId: 2133900 });
        await projectLedger({
          project,
          out: folder,
          build,
          modules,
          flags: options,
          wsl: wsl[1],
          invoke,
          status,
          afterShutdown: report.ledger.node === 'STOPPED',
        });
        const evidence = { checks: [], observations: [] };
        try {
          verifyBusiness(folder, evidence, rules);
          evidence.result = 'PASS';
        } catch (error) {
          evidence.result = 'FAIL';
          evidence.error = error.message;
          if (rules) report.businessRules = 'FAIL';
          throw error;
        } finally {
          writeJSON(path.join(folder, 'invariants-ledger.json'), evidence);
        }
        stage(state.current, 'PASS', { cases: status.cases, checks: evidence.checks.length });
      }
    } finally {
      if (report.ledger.installHash) report.deployment = 'LOCAL_STANDALONE';
    }
  }
}
