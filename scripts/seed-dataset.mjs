import assert from 'node:assert/strict';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { parseEnv } from 'node:util';
import { mysql, queryRows, root } from './mysql.mjs';
import { buildDataset, datasetColumns, datasetDomain, firstDatasetId, roleCounts } from './dataset-model.mjs';
import passwordTools from '../web/src/password.cjs';

const mode = process.argv[2] ?? '--load';
const parentOfKey = {
  UserID: 'UserAccount',
  GroupID: 'SectionGroup',
  SectionID: 'CourseSection',
  AssessmentID: 'Assessment',
  SubmissionID: 'Submission'
};
const output = resolve(root, 'local', 'lms-dataset-1000.sql');
const totalAccounts = Object.values(roleCounts).reduce((total, count) => total + count, 0);
const lastAccount = firstDatasetId + totalAccounts - 1;

function accountCounts() {
  return queryRows(`SELECT COALESCE(v.RoleName, 'INVALID'), COUNT(*)
    FROM UserAccount u LEFT JOIN v_Login v ON v.UserID = u.UserID
    WHERE u.Email LIKE '%@${datasetDomain}' OR u.UserID BETWEEN ${firstDatasetId} AND ${lastAccount}
    GROUP BY v.RoleName ORDER BY v.RoleName;`);
}

function range(count) {
  return `BETWEEN ${firstDatasetId} AND ${firstDatasetId + count - 1}`;
}

function verifyDataset(spec, freshlyLoaded) {
  const roles = Object.fromEntries(accountCounts().map(([role, count]) => [role.toLowerCase(), Number(count)]));
  assert.deepEqual(roles, roleCounts, 'Số lượng tài khoản theo vai trò');
  const checks = Object.entries(datasetColumns).map(([table, fields]) => {
    const [key] = fields.split(' ');
    return `SELECT '${table}', COUNT(*) FROM ${table} WHERE ${key} ${range(spec.counts[parentOfKey[key] ?? table])}`;
  });
  const counts = Object.fromEntries(queryRows(checks.join('\nUNION ALL\n') + ';').map(([table, count]) => [table, Number(count)]));
  if (freshlyLoaded) assert.deepEqual(counts, spec.counts, 'Số dòng thực tế sau khi nạp');

  const audit = queryRows(`
    SELECT 'Lệch bộ đếm', COUNT(*)
    FROM Assignment a WHERE a.AssessmentID ${range(spec.counts.Assessment)}
      AND a.SubmissionCount <> (SELECT COUNT(*) FROM Submission s WHERE s.AssignmentID = a.AssessmentID)
    UNION ALL
    SELECT 'Vượt sĩ số', COUNT(*)
    FROM CourseSection cs WHERE cs.SectionID ${range(spec.counts.CourseSection)}
      AND cs.Capacity < (SELECT COUNT(*) FROM Enrollment e
                         WHERE e.SectionID = cs.SectionID AND e.EnrollmentStatus = 'ACTIVE');`);
  for (const [label, count] of audit) assert.equal(Number(count), 0, label);

  console.log(JSON.stringify({
    accounts: roles,
    rows: counts,
    fullGroup: spec.fullGroup,
    emptyGroup: spec.emptyGroup,
    checks: Object.fromEntries(audit.map(([label, count]) => [label, Number(count)]))
  }, null, 2));
}

try {
  if (!['--load', '--verify'].includes(mode)) throw new Error('Cách dùng: node scripts/seed-dataset.mjs [--load|--verify]');
  const existing = accountCounts().reduce((total, [, count]) => total + Number(count), 0);
  if (existing && existing !== totalAccounts) {
    throw new Error('Dải tài khoản QA đã có dữ liệu không đủ 1.000 bản ghi. Dùng DB thử mới để nạp.');
  }
  if (mode === '--verify' && !existing) throw new Error('Chưa tìm thấy dataset QA trong DB hiện tại.');

  const willLoad = mode === '--load' && !existing;
  const [[utc]] = queryRows("SELECT DATE_FORMAT(UTC_TIMESTAMP(), '%Y-%m-%d %H:%i:%s');");
  let hash = '';
  if (willLoad) {
    const env = parseEnv(readFileSync(resolve(root, '.env'), 'utf8'));
    if (!env.DEMO_PASSWORD) throw new Error('Thiếu DEMO_PASSWORD trong .env. Chạy node scripts/setup.mjs.');
    hash = passwordTools.makeDemoHash(env.DEMO_PASSWORD);
  }
  const dataset = buildDataset(utc, hash);
  if (willLoad) mysql(dataset.sql);
  verifyDataset(dataset, willLoad);
  if (willLoad) {
    mkdirSync(resolve(root, 'local'), { recursive: true });
    writeFileSync(output, dataset.sql, { encoding: 'utf8', mode: 0o600 });
    console.log('SQL đã lưu tại ' + output);
  } else if (mode === '--load') {
    console.log('Dataset QA đang có trong DB. Đã kiểm tra và giữ dữ liệu hiện có.');
  }
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
