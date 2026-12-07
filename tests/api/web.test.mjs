import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { parseEnv } from 'node:util';
import { runTV05Flow, runTV05Grading } from './tv05-flow.mjs';
import { PendingCase } from '../sql/harness.mjs';
const env = parseEnv(readFileSync(new URL('../../.env', import.meta.url), 'utf8'));
const base = process.env.LMS_WEB_BASE || 'http://127.0.0.1:' + (env.WEB_PORT || '3000');
const cookieOf = res => (res.headers.getSetCookie()[0] || '').split(';')[0];
async function login(as) {
  const entry = await fetch(base + '/login');
  assert.equal(entry.status,200);
  const csrf = (await entry.text()).match(/name="_csrf" value="([a-f0-9]+)"/)?.[1];
  assert.ok(csrf, 'Form đăng nhập có CSRF token');
  const result = await fetch(base + '/login', {method:'POST', redirect:'manual',
    headers:{Cookie:cookieOf(entry)}, body:new URLSearchParams({_csrf:csrf,email:as+'@lms.test',password:env.DEMO_PASSWORD})});
  assert.equal(result.status,303);
  const cookie = cookieOf(result);
  assert.ok(cookie, 'Phiên sau khi đăng nhập');
  return {Cookie:cookie};
}

test('HTTP /health xác nhận có kết nối MySQL', async () => {
  const res = await fetch(base + '/health');
  assert.equal(res.status,200); assert.deepEqual(await res.json(), {database:'up'});
});
test('Sinh viên xem bài tập, không mở được báo cáo Admin và không thể gửi lệnh chấm', async () => {
  const headers = await login('student');
  const page = await fetch(base+'/assignments',{headers,redirect:'manual'});
  assert.equal(page.status,200);
  const markup = await page.text();
  assert.match(markup,/Truy vấn ghi danh/);
  const csrf = markup.match(/name="_csrf" value="([a-f0-9]+)"/)?.[1];
  assert.ok(csrf);
  const forbidden = await fetch(base+'/reports',{headers}); assert.equal(forbidden.status,403);
  const gradePost = await fetch(base+'/grades',{method:'POST',headers,redirect:'manual',
    body:new URLSearchParams({_csrf:csrf,submission:'1',score:'8'})});
  assert.equal(gradePost.status,403); // Token hợp lệ, role STUDENT vẫn bị chặn.
});
test('Admin mở ghi danh và giảng viên mở danh sách chấm', async () => {
  for (const [user,url,expected] of [['admin','/enrollments','Đăng ký nhóm lớp'],['staff','/grades','Bài nộp của lớp phụ trách']]) {
    const res = await fetch(base+url,{headers:await login(user),redirect:'manual'});
    assert.equal(res.status,200); assert.ok((await res.text()).includes(expected));
  }
});

for (const [name, scenario] of [
  ['TV05 T28: quyền chấm, chưa công bố/công bố và D06 qua HTTP', runTV05Grading],
  ['TV05 TC40: ghi danh → nộp hai lần → chấm → công bố → báo cáo → chặn xóa lịch sử', runTV05Flow]
]) test(name, async t => {
    try { await scenario(); }
    catch (error) {
      // Cùng quy ước SQL CI: stub phụ thuộc là TODO, lỗi nghiệp vụ thật vẫn FAIL.
      if (error instanceof PendingCase || /TODO:T\d\d:/.test(error.message)) t.todo(error.message);
      throw error;
    }
  });
