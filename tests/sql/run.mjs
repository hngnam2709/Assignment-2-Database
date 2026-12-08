import { readFileSync, mkdirSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { spawnSync } from 'node:child_process';
import { mysql, root } from '../../scripts/mysql.mjs';
import schemaAndAdmin from './schema-and-admin.mjs';
import enrollmentAndSubmission from './enrollment-and-submission.mjs';
import seedAndReports from './seed-and-reports.mjs';
import learningIntegrity from './learning-integrity.mjs';
import gradingAndStatistics from './grading-and-statistics.mjs';
const catalog = JSON.parse(readFileSync(new URL('../cases.json', import.meta.url),'utf8'));
const cases = { ...schemaAndAdmin, ...enrollmentAndSubmission, ...seedAndReports, ...learningIntegrity, ...gradingAndStatistics };
const argument = process.argv[2] || '';
const filter = argument === '--ci' ? '' : argument.toUpperCase();
const selected = catalog.filter(c => !filter || c.id === filter);
if (!selected.length) { console.error('Chọn một mã kiểm thử từ TC01 đến TC44.'); process.exit(2); }
try { mysql('SELECT 1;'); } catch (err) { console.error('Chưa chạy test vì DB chưa sẵn sàng.\n' + err.message); process.exit(2); }
const gitHead = spawnSync('git', ['rev-parse', 'HEAD'], { cwd: root, encoding: 'utf8' });
const gitStatus = spawnSync('git', ['status', '--porcelain'], { cwd: root, encoding: 'utf8' });
const report = {
  ranAt: new Date().toISOString(),
  commit: process.env.GITHUB_SHA || (gitHead.status === 0 ? gitHead.stdout.trim() : null),
  workingTreeDirty: gitStatus.status === 0 ? Boolean(gitStatus.stdout.trim()) : null,
  scope: process.env.LMS_TEST_SCOPE || 'integration',
  databaseVersion: mysql('SELECT VERSION();'),
  results: []
};
for (const c of selected) {
  let result = 'PASS', detail = '';
  try { await cases[c.id](); }
  catch (err) {
    result = 'FAIL';
    detail = err.message;
  }
  console.log(result.padEnd(4), c.id, c.name, detail ? '\n     ' + detail : '');
  report.results.push({ id: c.id, result, detail });
}
const dir = resolve(root, 'test-results');
mkdirSync(dir,{recursive:true});
const name = 'run-' + report.ranAt.replace(/[:.]/g,'-') + '.json';
writeFileSync(resolve(dir,name),JSON.stringify(report,null,2)+'\n');
console.log('Log: test-results/' + name);
if (report.results.some(r => r.result === 'FAIL')) process.exitCode = 1;
