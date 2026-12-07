import { readFileSync } from 'node:fs';
import { parseEnv } from 'node:util';
import { assert, queryRows, PendingCase } from '../sql/harness.mjs';
import { createFixture, cleanupFixture, value, addSubmission } from '../sql/tv05-fixture.mjs';

const csrfOf = html => html.match(/name="_csrf" value="([a-f0-9]+)"/)?.[1];
const cookieOf = res => (res.headers.getSetCookie()[0] || '').split(';')[0];

async function checked(response, status, step) {
  const html = await response.text();
  if (response.status === 501) {
    const dependency = html.match(/(?:sp|fn|tr)_[A-Za-z_]+ chờ T\d\d trong [^<]+/);
    throw new PendingCase('TC40: ' + step + ' bị chặn bởi ' + (dependency?.[0] || 'phần phụ thuộc chưa triển khai'));
  }
  assert.equal(response.status, status, step + ': HTTP ' + response.status + ' ' + html.slice(-1200));
  return html;
}

// Cùng một kịch bản được gọi từ SQL runner TC40 và bộ HTTP, không mock procedure.
export const runTV05Flow = () => exerciseFlow(false);
// Kiểm riêng T28: fixture dựng bằng DML, thao tác chấm/công bố/xem vẫn qua HTTP thật.
export const runTV05Grading = () => exerciseFlow(true);

async function exerciseFlow(gradingOnly) {
  const env = parseEnv(readFileSync(new URL('../../.env', import.meta.url), 'utf8'));
  const base = process.env.LMS_WEB_BASE || 'http://127.0.0.1:' + (env.WEB_PORT || 3000);
  const f = createFixture({ enroll: gradingOnly });
  let failure;
  try {
    assert.equal(value(`SELECT COUNT(*) FROM Submission WHERE AssignmentID=${f.assignment};`), '0');
    async function login(who) {
      const entry = await fetch(base + '/login', { redirect: 'manual', signal: AbortSignal.timeout(10000) });
      const token = csrfOf(await checked(entry, 200, 'Mở đăng nhập'));
      assert.ok(token, 'Form đăng nhập có CSRF');
      const result = await fetch(base + '/login', { method: 'POST', redirect: 'manual',
        headers: { Cookie: cookieOf(entry), Connection: 'close' }, signal: AbortSignal.timeout(10000),
        body: new URLSearchParams({ _csrf: token, email: f.email(who), password: f.password }) });
      await checked(result, 303, 'Đăng nhập ' + who);
      const session = { cookie: cookieOf(result) };
      assert.ok(session.cookie, 'Đăng nhập cấp session mới');
      const home = await get(session, '/'); session.csrf = csrfOf(home);
      assert.ok(session.csrf, 'Phiên có token cho yêu cầu ghi');
      return session;
    }
    async function get(session, path) {
      const response = await fetch(base + path, { headers: { Cookie: session.cookie, Connection: 'close' },
        redirect: 'manual', signal: AbortSignal.timeout(10000) });
      return checked(response, 200, 'GET ' + path);
    }
    async function post(session, path, fields, status = 303) {
      const response = await fetch(base + path, { method: 'POST', redirect: 'manual',
        headers: { Cookie: session.cookie, Connection: 'close' }, signal: AbortSignal.timeout(10000),
        body: new URLSearchParams({ _csrf: session.csrf, ...fields }) });
      return checked(response, status, 'POST ' + path);
    }
    const admin = await login('admin');
    const student = await login('student');
    const teacher = await login('teacher');
    const peer = await login('peer');
    const outsider = await login('outsider');
    if (!gradingOnly) await post(admin, '/enrollments', { student: f.student, group: f.group });
    const enrollments = queryRows(`SELECT EnrollmentID,SectionID,EnrollmentStatus FROM Enrollment
      WHERE StudentID=${f.student} AND GroupID=${f.group} ORDER BY SectionID;`);
    assert.deepEqual(enrollments.map(r => [Number(r[1]),r[2]]), [[f.section,'ACTIVE'],[f.otherSection,'ACTIVE']]);
    const enrollment = Number(enrollments[0][0]);
    for (const attempt of [1,2]) {
      if (gradingOnly) addSubmission(f, { attempt, offset: -604810 + attempt });
      else await post(student, '/submissions', { assignment: f.assignment, fileName: `tv05-${attempt}.sql`,
          fileURL: `https://example.org/${f.tag}/${attempt}.sql`, fileSize: attempt * 128,
          actor: f.outsider, student: f.peer }); // Hai trường giả phải bị bỏ qua.
    }
    const attempts = queryRows(`SELECT SubmissionID,AttemptNo,StudentID FROM Submission
      WHERE AssignmentID=${f.assignment} ORDER BY AttemptNo;`);
    assert.equal(attempts.length, 2);
    assert.deepEqual(attempts.map(r => [r[1],Number(r[2])]), [['1',f.student],['2',f.student]]);
    const counterBeforeGrade = value(`SELECT SubmissionCount FROM Assignment WHERE AssessmentID=${f.assignment};`);
    if (!gradingOnly) {
      assert.equal(counterBeforeGrade, '2');
      assert.deepEqual(queryRows(`SELECT sf.FileName,sf.FileSize FROM SubmissionFile sf JOIN Submission s
        ON s.SubmissionID=sf.SubmissionID WHERE s.AssignmentID=${f.assignment} ORDER BY s.AttemptNo,sf.FileNo;`),
      [['tv05-1.sql','128'],['tv05-2.sql','256']]);
    }
    const history = await get(student, '/assignments');
    for (const [id,attempt] of attempts) {
      assert.match(history, new RegExp(`<td>${id}</td>\\s*<td>${f.assignment}</td>\\s*<td>${attempt}</td>`), 'Web hiện riêng từng lượt trong lịch sử');
    }
    const [first,latest] = attempts.map(r => Number(r[0]));
    await post(student, '/grades', { submission: latest, score: 10, publish: 1 }, 403);
    await post(outsider, '/grades', { submission: latest, score: 10, publish: 1 }, 403);
    await post(teacher, '/grades', { submission: latest, score: 8, actor: f.admin });
    assert.deepEqual(queryRows(`SELECT Score,IsPublished FROM Grade WHERE EnrollmentID=${enrollment};`), [['8.00','0']]);
    const title = f.tag + '-assignment';
    assert.ok(!(await get(student, '/grades')).includes(title), 'Chưa công bố: chủ bài chưa thấy điểm');
    assert.ok(!(await get(peer, '/grades')).includes(title), 'Sinh viên khác không thấy điểm');
    assert.ok((await get(teacher, '/grades')).includes(title), 'Giảng viên thấy bài thuộc lớp mình');
    assert.ok(!(await get(outsider, '/grades')).includes(title), 'Giảng viên khác không thấy bài');
    await post(teacher, '/grades', { submission: first, score: 10, publish: 1 }, 409);
    await post(teacher, '/grades', { submission: latest, score: 8, publish: 1 });
    assert.ok((await get(student, '/grades')).includes(title), 'Công bố: chủ bài thấy điểm');
    assert.ok(!(await get(peer, '/grades')).includes(title), 'Công bố không làm lộ điểm cho SV khác');
    assert.equal(value(`SELECT COUNT(*) FROM Grade WHERE EnrollmentID=${enrollment} AND AssessmentID=${f.assignment};`), '1');
    assert.deepEqual(queryRows(`SELECT s.Score,g.Score,g.IsPublished FROM Submission s JOIN Grade g
      ON g.AssessmentID=s.AssignmentID WHERE s.SubmissionID=${latest} AND g.EnrollmentID=${enrollment};`), [['8.00','8.00','1']]);
    assert.equal(value(`SELECT Score FROM Submission WHERE SubmissionID=${first};`), 'NULL');
    assert.match(await get(admin, `/reports?mode=score&enrollment=${enrollment}`), /80(?:\.00)?%/);
    assert.match(await get(admin, `/reports?mode=late&student=${f.student}&section=${f.section}`), /0(?:\.00)?%/);
    if (!gradingOnly) {
      const report = await get(admin, `/reports?mode=sections&semester=${f.semester}&section=${f.section}&minimum=2`);
      assert.ok(report.includes(f.tag + 'LT'), 'Báo cáo giữ lớp đúng ngưỡng');
      assert.ok(!(await get(admin, `/reports?mode=sections&semester=${f.semester}&section=${f.section}&minimum=3`)).includes(`<td>${f.tag}LT</td>`));
    }
    assert.match(await post(admin, `/enrollments/${enrollment}/delete`, {}, 409), /E_DELETE_HAS_HISTORY/);
    assert.equal(value(`SELECT COUNT(*) FROM Enrollment WHERE StudentID=${f.student} AND GroupID=${f.group};`), '2');
    assert.equal(value(`SELECT COUNT(*) FROM Submission WHERE AssignmentID=${f.assignment};`), '2');
    assert.equal(value(`SELECT SubmissionCount FROM Assignment WHERE AssessmentID=${f.assignment};`), counterBeforeGrade, 'Chấm/công bố không làm tăng bộ đếm');
  } catch (error) { failure = error; throw error; }
  finally { cleanupFixture(f, failure); }
}
