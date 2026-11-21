import assert from 'node:assert/strict';
import { mysql, queryRows } from '../../scripts/mysql.mjs';

export { assert, mysql, queryRows };
export class PendingCase extends Error {}
export function pending(id) { throw new PendingCase(id + ' chưa có phần chạy và assertion.'); }
export function expectSqlError(sql, expectedCode) {
  let error;
  try { mysql(sql); } catch (err) { error = err; }
  assert.ok(error, 'Chờ lỗi ' + expectedCode + ' nhưng lệnh lại thành công');
  assert.match(error.message, /\(45000\)/, 'SQLSTATE phải là lỗi nghiệp vụ');
  const actual = error.message.match(/\(45000\)(?: at line \d+)?:\s*(E_[A-Z0-9_]+)(?=[:\s]|$)/)?.[1];
  assert.equal(actual, expectedCode, 'Sai mã lỗi nghiệp vụ: ' + error.message);
}
