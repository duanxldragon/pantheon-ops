const { execFileSync } = require('child_process');
const cwd = 'D:/workspace/go/pantheon-platform/pantheon-ops';
const run = (args) => execFileSync('git', args, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
run(['add', '-A']);
const out = run(['commit', '-m', 'fix(sonar): clear first batch of SonarCloud code smells (TS/CSS + Go)', '-m', 'Refactor frontend/backend SonarCloud findings: nested ternaries/templates, optional chaining, complexity, duplicate literals, shadowed identifiers, context fields, too-many-parameters, fixed waits, and test skips with documented reasons.']);
console.log(out);
