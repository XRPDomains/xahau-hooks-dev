// Use the same renderer for static HTML, offline reading and hosted data refreshes.
export function evidence(report, repo, summary) {
  const esc = value => String(value).replaceAll('&','&amp;').replaceAll('<','&lt;')
    .replaceAll('>','&gt;').replaceAll('"','&quot;');
  const ci = report.githubActions;
  const corpus = ci.corpus;
  const auto = corpus.automatic;
  const count = n => {
    if (!Number.isInteger(n) || n < 0) throw Error('Invalid report count');
    return n.toLocaleString('en-US');
  };
  if (!report.version || !/^[a-f0-9]{40}$/.test(report.commit) ||
      !/^[a-f0-9]{40}$/.test(corpus.revision) || !ci.url.startsWith(repo + '/actions/runs/'))
    throw Error('Invalid report provenance');
  const installed = count(ci.installed.pass)+' / '+count(ci.installed.tests);
  const guarded = count(auto.guarded)+' / '+count(corpus.original[0]);
  const breakdown = count(auto.unchanged)+' unchanged and '+count(auto.repaired)+' repaired on copies';
  const version = esc(report.version);
  if (summary) {
    return `<h2 id="results">Test snapshot · ${version}</h2>
      <div class="stats"><div><b>${installed}</b>Installed tests passed</div>
      <div><b>${guarded}</b>Examples passed Guard</div>
      <div><b>${count(ci.invariants)}</b>Shared-state rule checks</div></div>
      <p>Guard checks the compiled program against Xahau execution rules. Of the examples, ${breakdown}. Repairs changed only temporary copies of the source. <a href="evidence.html">See the results and limits →</a></p>`;
  }
  const cells = (row,tag) => row.map(value=>'<'+tag+'>'+esc(value)+'</'+tag+'>').join('');
  const table = (columns,rows) => '<div class="scroll"><table><thead><tr>'+cells(columns,'th')+
    '</tr></thead><tbody>'+rows.map(row=>'<tr>'+cells(row,'td')+'</tr>').join('')+'</tbody></table></div>';
  return [
    '<p>This snapshot covers <strong>v'+version+'</strong> on xahaud '+esc(ci.sharedState.version)+
      '. Check the <a href="'+repo+'">GitHub repository</a> for current installation instructions.</p>',
    '<h2 id="checks">What passed</h2>',
    table(['Check','Result','Scope'],[
      ['Installed suite',installed,count(ci.installed.skipped)+' skipped with dependencies installed'],
      ['Source-only job',count(ci.source.pass)+' / '+count(ci.source.tests),count(ci.source.skipped)+' skipped without optional tools'],
      ['Automatic Guard comparison',guarded,breakdown],
      ['Reviewed ledger baseline',count(corpus.verifiedExecutions)+' executions',count(corpus.accepted)+' accepts and '+count(corpus.rollbacks)+' expected rollbacks'],
      ['Shared-state ledger',count(ci.sharedState.cases)+' cases',count(ci.invariants)+' rule checks and '+count(ci.sharedState.rollbacks)+' rollbacks']
    ]),
    '<p>The <a href="https://github.com/Handy4ndy/XahauHooks101/tree/'+corpus.revision+'">pinned examples</a> included '+
      count(corpus.original[1])+' successful builds and '+count(corpus.original[2])+' Guard passes before repair. The full ledger run used a separate reviewed copy. Its '+
      count(corpus.settledChildren)+' settled child transactions belong to that baseline.</p>',
    '<h2 id="repairs">Guard repairs</h2>',
    '<p>The automatic Guard candidates also ran separately on a local node. Checks included '+count(auto.guardCases)+
      ' mock cases and '+count(auto.settledMints)+' settled mints. Estimated instruction counts were '+
      auto.guardProjects.map(p=>count(p.verifiedCounts[0])+' for '+esc(p.trigger)).join(' and ')+
      '. Review the <a href="build-diagnostics.html#guard-aware-repair">repair limits</a> before adopting edits.</p>',
    '<h2 id="coverage">Coverage by starter</h2>',
    table(['Project','Baseline','With extra mock probes'],ci.starters.map(s=>[s.starter,s.baseline+'/'+s.total,s.extended+'/'+s.total])),
    '<p>'+esc(ci.coverageScope)+' This cannot establish complete business coverage or production readiness.</p>',
    '<h2 id="trials">Package trials</h2>',
    table(['Run','Seconds','Cases','Node','Coverage quality'],report.trials.map(t=>[t.name,t.seconds,t.ledger.cases,t.ledger.node,t.quality])),
    '<p>Host · '+esc(report.host)+'. Timings describe one host. Check inferred payment routes before adopting them. Client-specific agent behavior was outside these checks.</p>',
    '<p><a href="evidence.json">Report data</a> · <a href="'+esc(ci.url)+'">CI run</a> · <a href="'+repo+'/commit/'+report.commit+'">Tested commit</a></p>'
  ].join('');
}
