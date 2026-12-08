import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { parseEnv } from 'node:util';
import { runTV05Flow, runTV05Grading } from './tv05-flow.mjs';
import { PendingCase } from '../sql/harness.mjs';
import { queryRows } from '../../scripts/mysql.mjs';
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
  assert.equal(result.headers.get('location'), as === 'student' ? '/courses' : '/');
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
    const headers = await login(user);
    const res = await fetch(base+url,{headers,redirect:'manual'});
    assert.equal(res.status,200); assert.ok((await res.text()).includes(expected));
    const home = await fetch(base+'/', {headers, redirect:'manual'});
    assert.equal(home.status, 200);
    assert.match(await home.text(), /<h1>Bảng điều khiển<\/h1>/);
  }
});

test('Sinh viên xem môn, mở bốn tab và chỉ đọc nội dung của lớp đã ghi danh', async () => {
  const headers = await login('student');
  const get = path => fetch(base + path, {headers, redirect:'manual'});
  for (const path of ['/', '/courses', '/courses?q=he+co+so+du+lieu', '/courses?scope=open&student=13']) {
    const list = await get(path);
    assert.equal(list.status, 200, path);
    const classes = await list.text();
    assert.match(classes, /<h1>Môn học của tôi<\/h1>/);
    assert.match(classes, /href="\/courses\/1001"/);
    assert.doesNotMatch(classes, /Bảng điều khiển|href="\/courses\/2001"/);
  }

  for (const [tab, content] of [
    ['announcements', /Thong bao thuc hanh/],
    ['resources', /<h2 id="course-content">Tài liệu<\/h2>/],
    ['quiz', /Quiz khóa và ràng buộc/],
    ['assignments', /Truy vấn ghi danh/]
  ]) {
    const response = await get('/courses/1001?tab=' + tab);
    assert.equal(response.status, 200, tab);
    const html = await response.text();
    assert.ok(html.includes('href="/courses/1001?tab=' + tab + '" aria-current="page"'));
    assert.match(html, content);
  }
  const assignment = await get('/assignments?assignment=501');
  assert.match(await assignment.text(), /<option value="501" selected>/);

  const otherCourse = await get('/courses/2001?tab=announcements');
  assert.equal(otherCourse.status, 404);
  assert.doesNotMatch(await otherCourse.text(), /Tai lieu mach dien|href="\/enrollments\?group=2001"/);
  assert.equal((await get('/courses/4294967295')).status, 404);
  assert.equal((await fetch(base + '/courses/1001', {headers:await login('staff')})).status, 403);
});

function sessionClient(headers, html) {
  const csrf = html.match(/name="_csrf" value="([a-f0-9]+)"/)?.[1];
  assert.ok(csrf);
  return {
    async read(path, status = 200) {
      const res = await fetch(base + path, { headers, redirect: 'manual' });
      const content = await res.text();
      assert.equal(res.status, status, path);
      return content;
    },
    async write(path, fields, status = 303) {
      const res = await fetch(base + path, { method: 'POST', headers, redirect: 'manual',
        body: new URLSearchParams({ ...fields, _csrf: csrf }) });
      const content = await res.text();
      const error = content.match(/<p[^>]*>([^<]*(?:E_[A-Z_]+|Mã|quyền|lỗi)[^<]*)<\/p>/)?.[1];
      assert.equal(res.status, status, [path, error].filter(Boolean).join(' '));
      return content;
    }
  };
}

test('Giảng viên mở lớp được phân công và quản lý tài liệu sinh viên nhìn thấy', async () => {
  const headers = await login('staff');
  const home = await (await fetch(base + '/', { headers })).text();
  const staff = sessionClient(headers, home);
  assert.match(home, /href="\/teaching\/101/);
  assert.doesNotMatch(home, /href="\/teaching\/201/);
  await staff.read('/teaching/201', 404);
  await staff.write('/teaching/201/announcements', { intent: 'save', title: 'Thông báo', content: 'Nội dung' }, 403);

  const students = await login('student');
  assert.equal((await fetch(base + '/teaching/101', { headers: students })).status, 403);
  const title = 'QA-resource-' + Date.now();
  const page = '/teaching/101?tab=resources';
  const route = '/teaching/101/resources';
  const input = { intent: 'save', title, type: 'DOCUMENT', url: 'https://example.org/material', start: '2026-01-01', order: '0' };
  await staff.write(route, input);
  const [[item]] = queryRows(`SELECT ResourceID FROM LearningResource WHERE Title = '${title}'`);
  try {
    assert.ok((await staff.read(page)).includes(title));
    await staff.write('/teaching/102/resources', { intent: 'delete', item }, 404);
    await staff.write(route, { ...input, item, title: title + '-edited' });
    const student = await fetch(base + '/courses/1001?tab=resources', { headers: students });
    assert.ok((await student.text()).includes(title + '-edited'));
  } finally {
    await staff.write(route, { intent: 'delete', item });
  }
  assert.ok(!(await staff.read(page)).includes(title));
});

test('Quản lý bài tập trong lớp, tệp đính kèm và chặn xóa bài đã có lịch sử', async () => {
  const headers = await login('staff');
  const page = '/teaching/101?tab=assignments';
  const route = '/teaching/101/assignments';
  const client = sessionClient(headers, await (await fetch(base + page, { headers })).text());
  const title = 'QA-assignment-' + Date.now();
  const input = { intent: 'save', title, maxScore: '10', attempts: '2', open: '2026-01-01T00:00', close: '2030-01-01T00:00' };
  assert.match(await client.write(route, { intent: 'delete', item: '501' }, 409), /E_RECORD_HAS_HISTORY/);
  await client.write(route, input);
  const [[item]] = queryRows(`SELECT AssessmentID FROM Assessment WHERE Title = '${title}'`);
  try {
    await client.write(route, { ...input, item, title: title + '-edited' });
    const url = 'https://example.org/qa-instructions';
    await client.write('/teaching/101/attachments', { intent: 'save', assignment: item, url });
    assert.ok((await client.read(page)).includes(url));
    const student = await fetch(base + '/courses/1001?tab=assignments', { headers: await login('student') });
    const markup = await student.text();
    assert.ok(markup.includes(title + '-edited'));
    assert.ok(markup.includes(url));
  } finally {
    await client.write(route, { intent: 'delete', item });
  }
  assert.ok(!(await client.read(page)).includes(title));
});

test('Admin tra cứu danh mục, CRUD khoa và vô hiệu hóa tài khoản giữ lịch sử', async () => {
  const headers = await login('admin');
  const page = '/admin/data';
  const getPage = await fetch(base + page + '?q=student%40lms.test', { headers });
  assert.equal(getPage.status, 200);
  const html = await getPage.text();
  assert.match(html, /student@lms\.test/);
  assert.doesNotMatch(html, /PasswordHash/);
  assert.equal((await fetch(base + page, { headers: await login('staff') })).status, 403);
  const admin = sessionClient(headers, html);
  for (const [, dataset] of html.matchAll(/<option value="([a-z-]+)"(?: selected)?>/g)) {
    await admin.read(page + '?table=' + dataset);
  }

  const name = 'QA-faculty-' + Date.now();
  const route = '/admin/data/faculties';
  await admin.write(route, { intent: 'create', name });
  const [[id]] = queryRows(`SELECT FacultyID FROM Faculty WHERE FacultyName = '${name}'`);
  try {
    assert.ok((await admin.read(page + '?table=faculties&q=' + name + '&edit=' + id)).includes(name));
    await admin.write(route, { intent: 'update', id, name: name + '-edited' });
    assert.ok((await admin.read(page + '?table=faculties&q=' + name)).includes(name + '-edited'));
  } finally {
    await admin.write(route, { intent: 'delete', id });
  }
  assert.ok(!(await admin.read(page + '?table=faculties')).includes(name));
  assert.match(await admin.write('/admin/data/groups', { intent: 'delete', id: '1001' }, 409), /E_RECORD_HAS_HISTORY/);

  const studentHeaders = await login('student');
  const historyQuery = 'SELECT EnrollmentID FROM Enrollment WHERE StudentID = 3 ORDER BY EnrollmentID';
  const history = queryRows(historyQuery);
  const [[fullName]] = queryRows('SELECT FullName FROM UserAccount WHERE UserID = 3');
  const profile = { intent: 'update', id: '3', email: 'student@lms.test', name: fullName };
  await admin.write('/admin/data/accounts', { ...profile, status: 'DISABLED' });
  try {
    const denied = await fetch(base + '/courses', { headers: studentHeaders, redirect: 'manual' });
    assert.equal(denied.status, 303);
    assert.equal(denied.headers.get('location'), '/login');
    assert.deepEqual(queryRows(historyQuery), history);
  } finally {
    await admin.write('/admin/data/accounts', { ...profile, status: 'ACTIVE' });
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
