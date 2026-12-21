import fs from 'node:fs';
import { print, writeJSON } from './lib.mjs';
import { agentSummary } from './agent-report.mjs';
import { finishRun } from './run-feedback.mjs';
import { exists } from './pipeline-runtime.mjs';
export async function finishPipeline(
  { report, state, stage, started, out, project, dest, options, seed, minimum, coverageBudget, journal },
  measured,
) {
  if (options['--ledger'] && !report.ledger)
    stage('ledger', 'BLOCKED', { reason: 'Local checks did not complete.' });
  report.warnings = [...new Set(report.warnings)];
  report.result = state.failed
    ? 'FAIL'
    : state.partial
      ? 'INCOMPLETE'
      : options['--compile-only']
        ? 'COMPILED_AND_TESTED'
        : 'PASS';
  if (!report.projectCases && report.generatedCases)
    report.warnings.push(
      'No project assertions were run. Review generated expectations before using them for regression tests.',
    );
  delete process.env.XAHAU_TEST_CAPTURE;
  if (measured && exists(journal)) {
    try {
      const { coverage } = await import('./test-coverage.mjs');
      const c = (report.coverage = await coverage({
        out,
        modules: measured,
        report,
        journal,
        budget: coverageBudget,
        minimum,
      }));
      stage('coverage', c.quality, { cases: c.added });
      if (c.gate === 'FAIL') {
        state.failed = true;
        report.result = 'FAIL';
        report.warnings.push('Baseline conditional coverage is unavailable or below ' + minimum + '%.');
      }
    } catch (error) {
      stage('coverage', 'INCOMPLETE', { error: error.message });
      report.warnings.push('Coverage unavailable. ' + error.message);
      if (minimum !== null) {
        state.failed = true;
        report.result = 'FAIL';
      }
    } finally {
      fs.rmSync(journal, { force: true });
    }
  }
  finishRun(report, Math.round(performance.now() - started));
  if (report.repair) {
    const plan = report.repair;
    if (plan.status === 'CANDIDATE')
      plan.status = report.result === 'PASS' && report.guard === 'PASS' ? 'VERIFIED_CANDIDATE' : 'FAILED_CANDIDATE';
    plan.pipelineResult = report.result;
    if(plan.diff){
      const repair={label:plan.label,diff:plan.diff,deployable:false};
      for(const item of [...(report.modules??[]),...(report.artifacts??[])])item.repair=repair;
      report.warnings.push(plan.label+' · '+plan.diff);
    }
    writeJSON(dest('repair.json'), plan);
    report.nextSteps.unshift(plan.status === 'VERIFIED_CANDIDATE'
      ? 'Review repair/review.diff and repair.json. Apply approved edits separately and rebuild without --repair.'
      : 'Review repair.json and the failing stage. No verified repair was produced.');
  }
  const compact = agentSummary(report, state.failed || state.partial ? 1 : 0);
  writeJSON(dest('report.json'), report);
  writeJSON(dest('agent-summary.json'), compact);
  const lines = [
    report.result + '  ' + project,
    'Guard  ' + report.guard,
    'Project cases  ' + report.projectCases + '  Failed cases  ' + report.failedProjectCases,
    'Generated cases  ' + report.generatedCases,
    ...report.stages.map(
      (s) =>
        s.name +
        '  ' +
        s.status +
        '  ' +
        [
          s.file,
          s.reason,
          s.error,
          s.checks && s.checks + ' checks',
          s.cases && s.cases + (s.cases === 1 ? ' case' : ' cases'),
          s.controls && s.controls + ' controls',
          s.scenarios && s.scenarios + ' scenarios',
          s.callbacks && s.callbacks + ' callbacks',
        ]
          .filter(Boolean)
          .join('  '),
    ),
    ...report.warnings,
    'Evidence  ' + out,
  ];
  if (report.coverage) {
    const c = report.coverage,
      ratio = (m) => (m.total ? m.covered + '/' + m.total : 'n/a');
    lines.push(
      'Mock WASM branch directions  ' +
        ratio(c.baseline) +
        '  With extra cases  ' +
        ratio(c.extended) +
        '  Ledger handlers  ' +
        c.ledgerHandlers +
        '/' +
        c.handlers +
        '  See coverage.md',
    );
  }
  if (report.properties)
    lines.push('Property seed  ' + seed + '  Regression replays  ' + (report.properties.regressions ?? 0));
  if (report.propertyLedger) lines.push('Additional network node  ' + report.propertyLedger.node);
  if (report.invariants) lines.push('Business rules  ' + report.businessRules);
  if (report.ledger)
    lines.push('Isolated node  ' + report.ledger.node + '  Deployment  ' + report.deployment);
  if (report.ledger?.scope === 'LOCAL_NETWORK')
    lines.push(
      'Accounts  ' +
        report.ledger.accounts +
        '  Installations  ' +
        report.ledger.installations +
        '  Emissions  ' +
        report.ledger.emissions +
        '  Generations  ' +
        report.ledger.generations +
        '  Callbacks  ' +
        report.ledger.callbacks,
    );
  lines.push(...report.nextSteps.map((step) => 'Next  ' + step), report.performance.summary);
  fs.writeFileSync(dest('summary.txt'), lines.join('\n') + '\n');
  process.stderr.write(lines.join('\n') + '\n');
  if (!options['--summary']) print(options['--agent-report'] ? compact : report);
  if (state.failed || state.partial) process.exitCode = 1;
}
