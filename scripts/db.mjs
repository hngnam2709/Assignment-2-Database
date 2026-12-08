import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { mysql, root } from './mysql.mjs';
const files = {
  '02': '02_routines_enrollment.sql', '03': '03_routines_reports.sql',
  '04': '04_triggers.sql', '05': '05_functions.sql', '06': '06_workflows.sql',
  '10': '10_student_courses.sql', '11': '11_teaching.sql', '12': '12_admin_console.sql', demo: '08_demo.sql'
};
const key = process.argv[2];
if (!Object.hasOwn(files, key)) {
  console.error('Cách dùng: node scripts/db.mjs 02|03|04|05|06|10|11|12|demo');
  process.exitCode = 2;
} else {
  try {
    const out = mysql(readFileSync(resolve(root, 'db', files[key]), 'utf8'));
    if (out) console.log(out);
    console.log('MySQL đã thực thi ' + files[key]);
  } catch (e) { console.error(e.message); process.exitCode = 1; }
}
