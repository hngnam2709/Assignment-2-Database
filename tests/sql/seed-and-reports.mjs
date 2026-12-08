import { assert, queryRows, expectSqlError } from './harness.mjs';
import {readFileSync} from 'node:fs';
import {parseEnv} from 'node:util';

export default {
  // TC02 · Mỗi bảng có ít nhất 5 hàng
  TC02() {
    const tables = queryRows("SELECT TABLE_NAME FROM INFORMATION_SCHEMA.TABLES WHERE TABLE_SCHEMA=DATABASE() AND TABLE_TYPE='BASE TABLE'").flat();
    const counts = tables.map(t => {
      const escaped = t.replaceAll('\u0060', '\u0060\u0060');
      return "SELECT '" + t.replaceAll("'", "''") + "' AS tbl, COUNT(*) AS n FROM \u0060" + escaped + "\u0060";
    });
    const rows = queryRows(counts.join(' UNION ALL ') + ';');
    const missing = rows.filter(([, n]) => Number(n) < 5).map(([t, n]) => t + '=' + n);
    assert.equal(missing.length, 0, 'Bảng dưới 5 hàng: ' + missing.join(', '));
    assert.deepEqual(queryRows(`
      SELECT e.StudentID, e.GroupID FROM Enrollment e
      GROUP BY e.StudentID, e.GroupID
      HAVING COUNT(*) <> (SELECT COUNT(*) FROM SectionGroupMember gm WHERE gm.GroupID = e.GroupID);
    `), [], 'Seed có ghi danh thiếu lớp trong nhóm');
    assert.deepEqual(queryRows(`
      SELECT qa.AttemptID FROM QuizAttempt qa JOIN Quiz q ON q.AssessmentID = qa.QuizID
      WHERE qa.StartedAt < q.OpenTime OR qa.StartedAt > q.CloseTime
         OR qa.FinishedAt > q.CloseTime
         OR qa.FinishedAt > qa.StartedAt + INTERVAL q.DurationMinutes MINUTE;
    `), [], 'Seed có lượt quiz ngoài khung giờ hoặc thời lượng');
  },

  // TC18 · Search từ JOIN với WHERE và ORDER BY
  TC18() {
    const populated = queryRows("CALL sp_SearchEnrollments(101,'DEMO03','ACTIVE');");
    assert.equal(populated.length, 1, 'Ghi danh DEMO03 ở L01 là duy nhất');
    assert.deepEqual(populated[0], ['701','DEMO03','Chi • Sinh viên','L01','ACTIVE']);
    assert.deepEqual(queryRows("CALL sp_SearchEnrollments(101,'NoStudent913248','ACTIVE');"), []);
    const inClass = queryRows("CALL sp_SearchEnrollments(101,NULL,'ACTIVE');");
    const rank = inClass.map(row => Number(row[0]));
    assert.deepEqual(rank, [...rank].sort((a,b) => a-b), 'Thứ tự mặc định theo EnrollmentID tăng dần');
  },

  // TC19 · Aggregate GROUP BY HAVING không nhân đếm
  TC19() {
    const [[actual]] = queryRows("SELECT COUNT(*) FROM Enrollment WHERE SectionID=101 AND EnrollmentStatus='ACTIVE';");
    const atThreshold = queryRows("CALL sp_SectionProgress(1,101," + Number(actual) + ");");
    assert.equal(atThreshold.length, 1);
    assert.equal(atThreshold[0][0], '101');
    assert.equal(Number(atThreshold[0][2]), Number(actual));
    const above = queryRows("CALL sp_SectionProgress(1,101," + (Number(actual)+1) + ");");
    assert.deepEqual(above, []);
  },

  // TC36 · Quyền chia sẻ ở cả quan hệ và các bảng cha.
  TC36() {
    const shared = `INSERT INTO Section_Resource
      (SectionID,ResourceID,PostedAt,DisplayOrder,StartDate)
      VALUES (102,601,UTC_TIMESTAMP(),1,UTC_DATE());`;
    assert.deepEqual(queryRows('START TRANSACTION;' + shared +
      'SELECT SectionID FROM Section_Resource WHERE ResourceID=601 ORDER BY SectionID; ROLLBACK;'),
      [['101'],['102']]);
    expectSqlError(shared.replace('(102,601','(201,601'), 'E_FORBIDDEN');
    expectSqlError('UPDATE Section_Resource SET SectionID=201 WHERE SectionID=101 AND ResourceID=601;', 'E_FORBIDDEN');
    expectSqlError('UPDATE LearningResource SET StaffID=5 WHERE ResourceID=601;', 'E_FORBIDDEN');
    expectSqlError('CALL sp_Admin_ReassignInstructor(1,101,5);', 'E_FORBIDDEN');
    assert.deepEqual(queryRows('SELECT StaffID,PrimaryInstructorID FROM LearningResource JOIN CourseSection ON SectionID=101 WHERE ResourceID=601;'), [['2','2']]);
  },

  async TC43() {
    const env = parseEnv(readFileSync(new URL('../../.env', import.meta.url), 'utf8'));
    const base = 'http://127.0.0.1:' + (env.WEB_PORT || '3000');
    const csrf = html => html.match(/name="_csrf" value="([a-f0-9]+)"/)?.[1];
    const headers = response => ({
      Connection:'close', Cookie:response.headers.getSetCookie()[0].split(';')[0]
    });
    const entry = await fetch(base + '/login',{headers:{Connection:'close'}});
    const login = await fetch(base + '/login',{
      method:'POST',redirect:'manual',headers:headers(entry),
      body:new URLSearchParams({_csrf:csrf(await entry.text()),email:'admin@lms.test',password:env.DEMO_PASSWORD})
    });
    assert.equal(login.status,303);
    const get = route => fetch(base + route,{headers:headers(login),redirect:'manual'});
    const emptyClass = await get('/reports?mode=sections&semester=1&section=103&minimum=0');
    assert.equal(emptyClass.status,200);
    assert.match(await emptyClass.text(), /<td>103<\/td><td>L02<\/td><td>0<\/td>/);
    const above = await get('/reports?mode=sections&semester=1&section=103&minimum=1');
    assert.equal(above.status,200);
    assert.match(await above.text(), /Không lớp nào đạt ngưỡng/);
    assert.equal((await get('/reports?mode=sections&minimum=-1')).status,422);

    const filtered = await get('/enrollments?search=1&section=101&status=ACTIVE&keyword=DEMO03');
    assert.equal(filtered.status,200);
    const html = await filtered.text();
    assert.match(html, /<td>DEMO03<\/td>/);
    const literal = await get('/enrollments?search=1&keyword=' + encodeURIComponent("x' OR '1'='1"));
    assert.equal(literal.status,200);
    assert.doesNotMatch(await literal.text(), /<td>DEMO03<\/td>/);
    const missing = await fetch(base + '/enrollments/4294967295/delete',{
      method:'POST',redirect:'manual',headers:headers(login),
      body:new URLSearchParams({_csrf:csrf(html)})
    });
    assert.equal(missing.status,404);
    assert.match(await missing.text(), /E_NOT_FOUND/);
  }
};
