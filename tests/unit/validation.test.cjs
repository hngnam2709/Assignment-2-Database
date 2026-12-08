const test = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const path = require('node:path');
const { integer, status, score, fileMetadata } = require('../../web/src/input.cjs');
const { makeDemoHash, verifyPassword } = require('../../web/src/password.cjs');
const { publicError } = require('../../web/src/errors.cjs');

test('Khóa nhập qua form phân biệt NULL, 0 và ID ngoài phạm vi', () => {
  assert.equal(integer('', 'ID', {optional:true}), null);
  assert.equal(integer('0', 'sĩ số', {min:0}), 0);
  for (const v of ['0', '01a', '1.2', '4294967296', ['2']]) assert.throws(() => integer(v,'ID'));
  assert.equal(integer('701','ID'), 701);
  assert.equal(status('', true), null);
  assert.throws(() => status('LOCKED'));
});
test('Nhập điểm và metadata tệp giữ số 0, chặn dữ liệu thiếu', () => {
  assert.equal(score('0.00'), '0.00');
  assert.throws(() => score(''));
  assert.throws(() => score('-0.01'));
  assert.throws(() => score('1.001'));
  assert.deepEqual(fileMetadata({fileName:'a.sql',fileURL:'https://example.org/a',fileSize:'0'}),
    [{FileName:'a.sql',FileURL:'https://example.org/a',FileSize:0}]);
  assert.throws(() => fileMetadata({fileName:'a.sql',fileURL:'urn:example:a',fileSize:'9'}));
});
test('Mật khẩu demo kiểm tra bằng đúng định dạng mà setup ghi vào DB', async () => {
  const hash = makeDemoHash('example-test-only');
  assert.equal(await verifyPassword('example-test-only', hash), true);
  assert.equal(await verifyPassword('other', hash), false);
  assert.equal(await verifyPassword('example-test-only', 'DISABLED_UNTIL_SETUP'), false);
});
test('Lỗi SQL nghiệp vụ có mã HTTP và thông báo phù hợp', () => {
  assert.equal(publicError({sqlState:'45000',sqlMessage:'E_CAPACITY_FULL'}).status,409);
  assert.equal(publicError({sqlState:'45000',sqlMessage:'E_FORBIDDEN'}).status,403);
  assert.match(publicError({sqlState:'45000',sqlMessage:'E_INVALID_INPUT:DETAIL'}).message, /\(E_INVALID_INPUT\)$/);
});
test('Mọi CALL/SELECT hàm trong adapter web có đúng tên và số tham số SQL', () => {
  const root = path.resolve(__dirname, '../..');
  const adapter = readFileSync(path.join(root, 'web/src/db.cjs'), 'utf8');
  const sql = ['02_routines_enrollment','03_routines_reports','05_functions','06_workflows',
    '10_student_courses','11_teaching','12_admin_console']
    .map(f => readFileSync(path.join(root, 'db', f + '.sql'),'utf8')).join('\n');
  const signatures = new Map([...sql.matchAll(/CREATE (?:PROCEDURE|FUNCTION)\s+(\w+)\s*\(((?:[^()]|\([^()]*\))*)\)/gi)]
    .map(m => [m[1], (m[2].match(/\bp_\w+/gi) || []).length]));
  const calls = [...adapter.matchAll(/(?:CALL|SELECT)\s+((?:sp|fn)_\w+)\(([^)]*)\)/g)];
  assert.ok(calls.length >= 9);
  for (const [,name,params] of calls) assert.equal(signatures.get(name),(params.match(/\?/g)||[]).length,name);
});
