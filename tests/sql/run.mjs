import { readFileSync, mkdirSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { mysql, root } from '../../scripts/mysql.mjs';
import { PendingCase } from './harness.mjs';
import tv01 from './TV01.mjs';
import tv02 from './TV02.mjs';
import tv03 from './TV03.mjs';
import tv04 from './TV04.mjs';
import tv05 from './TV05.mjs';
const catalog = JSON.parse(readFileSync(new URL('../cases.json', import.meta.url),'utf8'));
const cases = { ...tv01, ...tv02, ...tv03, ...tv04, ...tv05 };
const argument = process.argv[2] || '';
const ci = argument === '--ci';
const filter = ci ? '' : argument.toUpperCase();
// Seed completion and the final submission checklist are required for releases.
const submissionChecks = new Set(['TC02', 'TC44']);
const selected = catalog.filter(c => !filter || c.id === filter || c.owner === filter);
if (!selected.length) { console.error('Chọn một TestID (TC01–TC44) hoặc TV01–TV05.'); process.exit(2); }
try { mysql('SELECT 1;'); } catch (err) { console.error('Chưa chạy test vì DB chưa sẵn sàng.\n' + err.message); process.exit(2); }
const report = { ranAt: new Date().toISOString(), commit: process.env.GITHUB_SHA ?? null, results: [] };
for (const c of selected) {
  let result = 'PASS', detail = '';
  if (ci && submissionChecks.has(c.id)) {
    result = 'SKIP';
    detail = 'Chạy bắt buộc trong bộ kiểm thử phát hành.';
  } else {
    try { await cases[c.id](); }
    catch (err) {
      result = err instanceof PendingCase || /TODO:T\d\d:/.test(err.message) ? 'TODO' : 'FAIL';
      detail = err.message;
    }
  }
  console.log(result.padEnd(4), c.id, c.name, detail ? '\n     ' + detail : '');
  report.results.push({ id: c.id, result, detail });
}
const dir = resolve(root, 'test-results');
mkdirSync(dir,{recursive:true});
const name = 'run-' + report.ranAt.replace(/[:.]/g,'-') + '.json';
writeFileSync(resolve(dir,name),JSON.stringify(report,null,2)+'\n');
console.log('Log: test-results/' + name);
if (report.results.some(r => r.result === 'FAIL' || (!ci && r.result !== 'PASS'))) process.exitCode = 1;
