import { assert, mysql, queryRows, pending, expectSqlError } from './harness.mjs';
import { mysqlAsync } from '../../scripts/mysql.mjs';
import { readFileSync } from 'node:fs';
import { parseEnv } from 'node:util';
import { createRequire } from 'node:module';

const { makeDemoHash } = createRequire(import.meta.url)('../../web/src/password.cjs');

const call = sql => queryRows(sql)[0];
const count = sql => Number(queryRows(sql)[0][0]);

function cleanupT02() {
  mysql(`
    SET @lms_maintenance = 1;
    DELETE FROM Feedback WHERE SubmissionID IN (SELECT SubmissionID FROM Submission WHERE StudentID IN (SELECT UserID FROM UserAccount WHERE Email LIKE 'fxt02-%'));
    DELETE FROM SubmissionFile WHERE SubmissionID IN (SELECT SubmissionID FROM Submission WHERE StudentID IN (SELECT UserID FROM UserAccount WHERE Email LIKE 'fxt02-%'));
    DELETE FROM Grade WHERE EnrollmentID IN (SELECT EnrollmentID FROM Enrollment WHERE StudentID IN (SELECT UserID FROM UserAccount WHERE Email LIKE 'fxt02-%'));
    DELETE FROM QuizAttempt WHERE StudentID IN (SELECT UserID FROM UserAccount WHERE Email LIKE 'fxt02-%');
    DELETE FROM Submission WHERE StudentID IN (SELECT UserID FROM UserAccount WHERE Email LIKE 'fxt02-%');
    DELETE FROM Enrollment WHERE StudentID IN (SELECT UserID FROM UserAccount WHERE Email LIKE 'fxt02-%');
    DELETE FROM SectionGroupMember WHERE GroupID IN (SELECT GroupID FROM SectionGroup WHERE GroupCode LIKE 'FXT02%');
    DELETE FROM SectionGroup WHERE GroupCode LIKE 'FXT02%';
    DELETE FROM Quiz WHERE AssessmentID IN (SELECT AssessmentID FROM Assessment WHERE Title LIKE 'FXT02%');
    DELETE FROM Assignment WHERE AssessmentID IN (SELECT AssessmentID FROM Assessment WHERE Title LIKE 'FXT02%');
    DELETE FROM Assessment WHERE Title LIKE 'FXT02%';
    DELETE FROM CourseSection WHERE SectionCode LIKE 'FXT02%';
    DELETE FROM CourseComponent WHERE CourseID IN (SELECT CourseID FROM Course WHERE CourseCode LIKE 'FXT02%');
    DELETE FROM Course WHERE CourseCode LIKE 'FXT02%';
    DELETE FROM Semester WHERE AcademicYear LIKE '209%';
    DELETE FROM Student WHERE UserID IN (SELECT UserID FROM UserAccount WHERE Email LIKE 'fxt02-%');
    DELETE FROM Staff WHERE UserID IN (SELECT UserID FROM UserAccount WHERE Email LIKE 'fxt02-%');
    DELETE FROM Admin WHERE UserID IN (SELECT UserID FROM UserAccount WHERE Email LIKE 'fxt02-%');
    DELETE FROM UserAccount WHERE Email LIKE 'fxt02-%';`);
}

function makeStudent(tag, passwordHash = `HASH_${tag}`) {
  return Number(call(
    `CALL sp_Admin_CreateUser(1,'STUDENT','fxt02-${tag}@lms.test','${passwordHash}','FXT02 SV ${tag}',NULL,1,'FXT02${tag}');`
  )[0]);
}

function makeCourseWithGroup(tag, theoryCap = 30, practiceCap = 30, withPractice = true, dayBase = 4) {
  const [courseId, theoryComp, practiceComp] = call(
    `CALL sp_Admin_CreateCourse(1,'FXT02${tag}','Môn thử T02 ${tag}',3,1,'FXT02 LT ${tag}',${withPractice ? `'FXT02 TH ${tag}'` : 'NULL'});`
  ).map(Number);

  const secTheory = Number(call(
    `CALL sp_Admin_CreateSection(1,${theoryComp},1,'FXT02L${tag}',${theoryCap},${dayBase},'13:00','14:00','FXT02-R${tag}A',NULL);`
  )[0]);

  let secPractice = null;
  if (withPractice) {
    secPractice = Number(call(
      `CALL sp_Admin_CreateSection(1,${practiceComp},1,'FXT02P${tag}',${practiceCap},${dayBase},'14:00','15:00','FXT02-R${tag}B',NULL);`
    )[0]);
  }

  mysql(`INSERT INTO SectionGroup (CourseID, SemesterID, GroupCode) VALUES (${courseId}, 1, 'FXT02G${tag}');`);
  const groupId = Number(call(`SELECT GroupID FROM SectionGroup WHERE GroupCode = 'FXT02G${tag}';`)[0]);
  mysql(`INSERT INTO SectionGroupMember (GroupID, SectionID) VALUES (${groupId}, ${secTheory});`);
  if (secPractice) {
    mysql(`INSERT INTO SectionGroupMember (GroupID, SectionID) VALUES (${groupId}, ${secPractice});`);
  }
  return { courseId, theoryComp, practiceComp, secTheory, secPractice, groupId };
}

// ---------- HTTP helpers (TC38) ----------
const webEnv = () => parseEnv(readFileSync(new URL('../../.env', import.meta.url), 'utf8'));
const cookieOf = res => (res.headers.getSetCookie()[0] || '').split(';')[0];
const csrfOf = html => html.match(/name="_csrf" value="([a-f0-9]+)"/)?.[1];
const webHeaders = (cookie = '') => ({ Connection: 'close', ...(cookie ? { Cookie: cookie } : {}) });

async function webSession(base, email, password) {
  const entry = await fetch(base + '/login', { headers: webHeaders() });
  const token = csrfOf(await entry.text());
  assert.ok(token, 'Form đăng nhập thiếu CSRF');
  const login = await fetch(base + '/login', {
    method: 'POST', redirect: 'manual', headers: webHeaders(cookieOf(entry)),
    body: new URLSearchParams({ _csrf: token, email, password })
  });
  assert.equal(login.status, 303, 'Đăng nhập ' + email + ' thất bại (' + login.status + ')');
  const headers = webHeaders(cookieOf(login));
  const home = await fetch(base + '/', { headers, redirect: 'manual' });
  const csrf = csrfOf(await home.text());
  assert.ok(csrf, 'Trang chủ phải có form đăng xuất mang CSRF');
  return { headers, csrf };
}

const postForm = (base, session, path, fields) => fetch(base + path, {
  method: 'POST', redirect: 'manual', headers: session.headers,
  body: new URLSearchParams({ _csrf: session.csrf, ...fields })
});

export default {
  // TC11 · Ghi danh nhóm hợp lệ
  TC11() {
    cleanupT02();
    try {
      const s1 = makeStudent('11A');
      const s2 = makeStudent('11B');
      const { secTheory, secPractice, groupId } = makeCourseWithGroup('11', 30, 30, true, 4);
      const { secTheory: secOnly, groupId: groupOnly } = makeCourseWithGroup('11T', 30, 30, false, 5);

      // Admin ghi danh nhóm có LT + TH
      const rows1 = queryRows(`CALL sp_Enrollment_Insert(1, ${s1}, ${groupId});`);
      assert.equal(rows1.length, 2, 'Phải trả về 2 hàng Enrollment cho nhóm LT+TH');
      assert.deepEqual(rows1.map(r => r.slice(1).map(Number)), [
        [s1, secTheory, groupId],
        [s1, secPractice, groupId]
      ]);
      assert.equal(count(`SELECT COUNT(*) FROM Enrollment WHERE StudentID=${s1} AND GroupID=${groupId} AND EnrollmentStatus='ACTIVE'`), 2);

      // Sinh viên tự ghi danh cho chính mình
      const rows2 = queryRows(`CALL sp_Enrollment_Insert(${s2}, ${s2}, ${groupId});`);
      assert.equal(rows2.length, 2, 'Sinh viên tự ghi danh nhóm LT+TH phải tạo đủ 2 hàng');

      // Nhóm chỉ có THEORY
      const rows3 = queryRows(`CALL sp_Enrollment_Insert(1, ${s1}, ${groupOnly});`);
      assert.equal(rows3.length, 1);
      assert.deepEqual(rows3[0].slice(1).map(Number), [s1, secOnly, groupOnly]);
    } finally { cleanupT02(); }
  },

  // TC12 · Trùng ghi danh hoặc nhóm sai
  TC12() {
    cleanupT02();
    try {
      const s1 = makeStudent('12A');
      const s2 = makeStudent('12B');
      const s3 = makeStudent('12C');
      const g = makeCourseWithGroup('12', 30, 30, true, 4);

      // Ghi danh lần đầu thành công, ghi danh lại bị chặn
      queryRows(`CALL sp_Enrollment_Insert(1, ${s1}, ${g.groupId});`);
      expectSqlError(`CALL sp_Enrollment_Insert(1, ${s1}, ${g.groupId});`, 'E_DUPLICATE_ENROLLMENT');
      assert.equal(count(`SELECT COUNT(*) FROM Enrollment WHERE StudentID=${s1}`), 2);

      // Nhóm không tồn tại / sinh viên không tồn tại / tham số NULL
      expectSqlError(`CALL sp_Enrollment_Insert(1, ${s2}, 999999);`, 'E_NOT_FOUND');
      expectSqlError(`CALL sp_Enrollment_Insert(1, 999999, ${g.groupId});`, 'E_NOT_FOUND');
      expectSqlError(`CALL sp_Enrollment_Insert(1, NULL, ${g.groupId});`, 'E_INVALID_INPUT');

      // Sai quyền: SV đăng ký hộ SV khác; Staff đăng ký; tài khoản bị khóa
      expectSqlError(`CALL sp_Enrollment_Insert(${s1}, ${s2}, ${g.groupId});`, 'E_FORBIDDEN');
      expectSqlError(`CALL sp_Enrollment_Insert(2, ${s2}, ${g.groupId});`, 'E_FORBIDDEN');
      call(`CALL sp_Admin_SetAccountStatus(1, ${s2}, 'LOCKED');`);
      expectSqlError(`CALL sp_Enrollment_Insert(${s2}, ${s2}, ${g.groupId});`, 'E_FORBIDDEN');
      expectSqlError(`CALL sp_Enrollment_Insert(1, ${s2}, ${g.groupId});`, 'E_FORBIDDEN');
      assert.equal(count(`SELECT COUNT(*) FROM Enrollment WHERE StudentID=${s2}`), 0);

      // Nhóm sai học kỳ (SectionGroup thuộc kỳ 1 nhưng chứa lớp kỳ khác)
      mysql("INSERT INTO Semester (AcademicYear, TermNo, StartDate, EndDate) VALUES ('2099-2100', 1, '2099-09-01', '2100-01-31');");
      const sem2 = Number(call("SELECT SemesterID FROM Semester WHERE AcademicYear='2099-2100' AND TermNo=1;")[0]);
      const secOtherSem = Number(call(
        `CALL sp_Admin_CreateSection(1,${g.theoryComp},${sem2},'FXT02S2',30,5,'08:00','09:00','FXT02-RS2',NULL);`
      )[0]);
      mysql(`INSERT INTO SectionGroup (CourseID, SemesterID, GroupCode) VALUES (${g.courseId}, 1, 'FXT02GBADSEM');`);
      const badGroup = Number(call("SELECT GroupID FROM SectionGroup WHERE GroupCode='FXT02GBADSEM';")[0]);
      mysql(`INSERT INTO SectionGroupMember (GroupID, SectionID) VALUES (${badGroup}, ${secOtherSem});`);

      expectSqlError(`CALL sp_Enrollment_Insert(1, ${s3}, ${badGroup});`, 'E_INVALID_INPUT');
      assert.equal(count(`SELECT COUNT(*) FROM Enrollment WHERE StudentID=${s3}`), 0, 'Không được tạo ghi danh dở khi nhóm sai học kỳ');
    } finally { cleanupT02(); }
  },

  // TC13 · Tranh chỗ cuối bằng hai kết nối
  async TC13() {
    cleanupT02();
    try {
      const a = makeStudent('13A');
      const b = makeStudent('13B');
      const { secTheory, secPractice, groupId } = makeCourseWithGroup('13', 1, 1, true, 4);

      // (1) Hai phiên song song cùng INSERT tranh 1 chỗ cuối
      const holder1 = mysqlAsync(`START TRANSACTION; SELECT SectionID FROM CourseSection WHERE SectionID=${secTheory} FOR UPDATE; SELECT SLEEP(3); COMMIT;`);
      await new Promise(r => setTimeout(r, 800));
      const [r1, r2] = await Promise.all([
        mysqlAsync(`CALL sp_Enrollment_Insert(1, ${a}, ${groupId});`),
        mysqlAsync(`CALL sp_Enrollment_Insert(1, ${b}, ${groupId});`)
      ]);
      await holder1;

      const ok1 = [r1, r2].filter(r => r.status === 0);
      const fail1 = [r1, r2].filter(r => r.status !== 0);
      assert.equal(ok1.length, 1, 'Phải có đúng 1 phiên ghi danh thành công: ' + JSON.stringify([r1, r2]));
      assert.equal(fail1.length, 1);
      assert.match(fail1[0].stderr, /\(45000\)(?: at line \d+)?:\s*E_CAPACITY_FULL/, 'Phiên thua phải nhận E_CAPACITY_FULL: ' + fail1[0].stderr);
      assert.equal(count(`SELECT COUNT(*) FROM Enrollment WHERE SectionID=${secTheory} AND EnrollmentStatus='ACTIVE'`), 1);
      assert.equal(count(`SELECT COUNT(*) FROM Enrollment WHERE SectionID=${secPractice} AND EnrollmentStatus='ACTIVE'`), 1);
      const loser1 = r1.status === 0 ? b : a;
      assert.equal(count(`SELECT COUNT(*) FROM Enrollment WHERE StudentID=${loser1}`), 0, 'Người thua không được có hàng lẻ');

      // (2) Chuẩn bị cả 2 SV đều ở trạng thái WITHDRAWN, rồi 2 phiên cùng kích hoạt lại (reactivate) tranh 1 chỗ cuối
      const winner1 = r1.status === 0 ? a : b;
      const eWin = Number(call(`SELECT MIN(EnrollmentID) FROM Enrollment WHERE StudentID=${winner1} AND GroupID=${groupId};`)[0]);
      call(`CALL sp_Enrollment_Update(1, ${eWin}, 'WITHDRAWN');`);
      const [[eLose]] = queryRows(`CALL sp_Enrollment_Insert(1, ${loser1}, ${groupId});`);
      call(`CALL sp_Enrollment_Update(1, ${eLose}, 'WITHDRAWN');`);
      assert.equal(count(`SELECT COUNT(*) FROM Enrollment WHERE GroupID=${groupId} AND EnrollmentStatus='ACTIVE'`), 0);

      const holder2 = mysqlAsync(`START TRANSACTION; SELECT SectionID FROM CourseSection WHERE SectionID=${secTheory} FOR UPDATE; SELECT SLEEP(3); COMMIT;`);
      await new Promise(r => setTimeout(r, 800));
      const [u1, u2] = await Promise.all([
        mysqlAsync(`CALL sp_Enrollment_Update(1, ${eWin}, 'ACTIVE');`),
        mysqlAsync(`CALL sp_Enrollment_Update(1, ${eLose}, 'ACTIVE');`)
      ]);
      await holder2;

      const ok2 = [u1, u2].filter(r => r.status === 0);
      const fail2 = [u1, u2].filter(r => r.status !== 0);
      assert.equal(ok2.length, 1, 'Chỉ 1 phiên reactivate được thành công: ' + JSON.stringify([u1, u2]));
      assert.equal(fail2.length, 1);
      assert.match(fail2[0].stderr, /\(45000\)(?: at line \d+)?:\s*E_CAPACITY_FULL/, 'Phiên reactivate thua phải nhận E_CAPACITY_FULL');
      assert.equal(count(`SELECT COUNT(*) FROM Enrollment WHERE SectionID=${secTheory} AND EnrollmentStatus='ACTIVE'`), 1);
      assert.equal(count(`SELECT COUNT(*) FROM Enrollment WHERE SectionID=${secPractice} AND EnrollmentStatus='ACTIVE'`), 1);
      assert.equal(count(`SELECT COUNT(*) FROM Enrollment WHERE GroupID=${groupId} AND EnrollmentStatus='WITHDRAWN'`), 2);
    } finally { cleanupT02(); }
  },

  // TC14 · Một lớp trong nhóm đầy phải rollback cả nhóm
  TC14() {
    cleanupT02();
    try {
      const s1 = makeStudent('14A');
      const s2 = makeStudent('14B');
      // THEORY còn nhiều chỗ (5), PRACTICE chỉ có 1 chỗ
      const { secTheory, secPractice, groupId } = makeCourseWithGroup('14', 5, 1, true, 4);
      queryRows(`CALL sp_Enrollment_Insert(1, ${s1}, ${groupId});`);

      expectSqlError(`CALL sp_Enrollment_Insert(1, ${s2}, ${groupId});`, 'E_CAPACITY_FULL');
      assert.equal(count(`SELECT COUNT(*) FROM Enrollment WHERE StudentID=${s2}`), 0, 'Không được có ghi danh lẻ ở THEORY khi PRACTICE đầy');
      assert.equal(count(`SELECT COUNT(*) FROM Enrollment WHERE SectionID=${secTheory} AND EnrollmentStatus='ACTIVE'`), 1);
      assert.equal(count(`SELECT COUNT(*) FROM Enrollment WHERE SectionID=${secPractice} AND EnrollmentStatus='ACTIVE'`), 1);
    } finally { cleanupT02(); }
  },

  // TC15 · Cập nhật trạng thái và kích hoạt lại
  TC15() {
    cleanupT02();
    try {
      const s1 = makeStudent('15A');
      const s2 = makeStudent('15B');
      const { secTheory, groupId } = makeCourseWithGroup('15', 1, 1, true, 4);
      const rows = queryRows(`CALL sp_Enrollment_Insert(1, ${s1}, ${groupId});`);
      const eTheory = Number(rows[0][0]);

      // Thêm 1 bản ghi Grade để kiểm chứng rút môn không làm mất lịch sử
      call(`CALL sp_Admin_ReassignInstructor(1, ${secTheory}, 2);`);
      const assessId = Number(call(`CALL sp_CreateAssignment(2,${secTheory},'FXT02 BT15','m',10,3,
        UTC_TIMESTAMP()-INTERVAL 1 HOUR,UTC_TIMESTAMP()+INTERVAL 1 DAY,TRUE);`)[0]);
      mysql(`INSERT INTO Grade (EnrollmentID,AssessmentID,StaffID,Score,GradedAt,IsPublished) VALUES (${eTheory},${assessId},2,8.5,UTC_TIMESTAMP(),TRUE);`);

      // Sai quyền / tham số sai / không tồn tại
      expectSqlError(`CALL sp_Enrollment_Update(${s1}, ${eTheory}, 'WITHDRAWN');`, 'E_FORBIDDEN');
      expectSqlError(`CALL sp_Enrollment_Update(2, ${eTheory}, 'WITHDRAWN');`, 'E_FORBIDDEN');
      expectSqlError(`CALL sp_Enrollment_Update(1, ${eTheory}, 'PAUSED');`, 'E_INVALID_INPUT');
      expectSqlError(`CALL sp_Enrollment_Update(1, 999999, 'WITHDRAWN');`, 'E_NOT_FOUND');

      // Rút môn đồng bộ cả 2 lớp trong nhóm và giữ nguyên Grade
      const [[, , stW, cntW]] = queryRows(`CALL sp_Enrollment_Update(1, ${eTheory}, 'WITHDRAWN');`);
      assert.equal(stW, 'WITHDRAWN');
      assert.equal(Number(cntW), 2);
      assert.equal(count(`SELECT COUNT(*) FROM Enrollment WHERE StudentID=${s1} AND GroupID=${groupId} AND EnrollmentStatus='WITHDRAWN'`), 2);
      assert.equal(count(`SELECT COUNT(*) FROM Grade WHERE EnrollmentID=${eTheory}`), 1, 'Rút môn không được xóa lịch sử Grade');

      // Chuyển trạng thái không hợp lệ từ WITHDRAWN
      expectSqlError(`CALL sp_Enrollment_Update(1, ${eTheory}, 'COMPLETED');`, 'E_INVALID_TRANSITION');
      expectSqlError(`CALL sp_Enrollment_Update(1, ${eTheory}, 'WITHDRAWN');`, 'E_INVALID_TRANSITION');

      // SV2 chiếm mất chỗ cuối -> kích hoạt lại SV1 bị chặn với E_CAPACITY_FULL
      const [[e2]] = queryRows(`CALL sp_Enrollment_Insert(1, ${s2}, ${groupId});`);
      expectSqlError(`CALL sp_Enrollment_Update(1, ${eTheory}, 'ACTIVE');`, 'E_CAPACITY_FULL');
      assert.equal(count(`SELECT COUNT(*) FROM Enrollment WHERE StudentID=${s1} AND EnrollmentStatus='WITHDRAWN'`), 2);

      // Rút SV2 -> kích hoạt lại SV1 thành công -> chuyển COMPLETED -> chặn mọi chuyển từ COMPLETED
      call(`CALL sp_Enrollment_Update(1, ${e2}, 'WITHDRAWN');`);
      call(`CALL sp_Enrollment_Update(1, ${eTheory}, 'ACTIVE');`);
      assert.equal(count(`SELECT COUNT(*) FROM Enrollment WHERE StudentID=${s1} AND EnrollmentStatus='ACTIVE'`), 2);

      call(`CALL sp_Enrollment_Update(1, ${eTheory}, 'COMPLETED');`);
      assert.equal(count(`SELECT COUNT(*) FROM Enrollment WHERE StudentID=${s1} AND EnrollmentStatus='COMPLETED'`), 2);
      expectSqlError(`CALL sp_Enrollment_Update(1, ${eTheory}, 'ACTIVE');`, 'E_INVALID_TRANSITION');
      expectSqlError(`CALL sp_Enrollment_Update(1, ${eTheory}, 'WITHDRAWN');`, 'E_INVALID_TRANSITION');
    } finally { cleanupT02(); }
  },

  // TC26 · AttemptNo và MaxAttempts khi nộp đồng thời
  async TC26() {
    cleanupT02();
    try {
      const s1 = makeStudent('26A');
      const s2 = makeStudent('26B');
      const { secTheory, groupId } = makeCourseWithGroup('26', 10, 10, false, 4);
      // Gán giảng viên 2 để tạo bài tập qua procedure
      call(`CALL sp_Admin_ReassignInstructor(1, ${secTheory}, 2);`);
      queryRows(`CALL sp_Enrollment_Insert(1, ${s1}, ${groupId});`);

      const aLim = Number(call(`CALL sp_CreateAssignment(2,${secTheory},'FXT02 Limit2','m',10,2,UTC_TIMESTAMP()-INTERVAL 1 HOUR,UTC_TIMESTAMP()+INTERVAL 1 DAY,FALSE);`)[0]);
      const aUnlim = Number(call(`CALL sp_CreateAssignment(2,${secTheory},'FXT02 Unlim','m',10,NULL,UTC_TIMESTAMP()-INTERVAL 1 HOUR,UTC_TIMESTAMP()+INTERVAL 1 DAY,TRUE);`)[0]);
      const aFuture = Number(call(`CALL sp_CreateAssignment(2,${secTheory},'FXT02 Future','m',10,2,UTC_TIMESTAMP()+INTERVAL 1 DAY,UTC_TIMESTAMP()+INTERVAL 2 DAY,FALSE);`)[0]);
      const aClosed = Number(call(`CALL sp_CreateAssignment(2,${secTheory},'FXT02 Closed','m',10,2,UTC_TIMESTAMP()-INTERVAL 2 DAY,UTC_TIMESTAMP()-INTERVAL 1 HOUR,FALSE);`)[0]);

      const oneFile = `JSON_ARRAY(JSON_OBJECT('FileName','bai.sql','FileURL','https://example.org/bai.sql','FileSize',128))`;

      // Kiểm tra lỗi quyền & khung thời gian trước
      expectSqlError(`CALL sp_SubmitAssignment(${s2}, ${aLim}, ${oneFile});`, 'E_FORBIDDEN');
      expectSqlError(`CALL sp_SubmitAssignment(2, ${aLim}, ${oneFile});`, 'E_FORBIDDEN');
      expectSqlError(`CALL sp_SubmitAssignment(${s1}, ${aFuture}, ${oneFile});`, 'E_SUBMISSION_NOT_OPEN');
      expectSqlError(`CALL sp_SubmitAssignment(${s1}, ${aClosed}, ${oneFile});`, 'E_LATE_NOT_ALLOWED');

      // Nộp lần 1 và lần 2 trên bài giới hạn 2 lần; lần 3 bị từ chối
      const [sub1, att1] = call(`CALL sp_SubmitAssignment(${s1}, ${aLim}, ${oneFile});`).map(Number);
      const [sub2, att2] = call(`CALL sp_SubmitAssignment(${s1}, ${aLim}, ${oneFile});`).map(Number);
      assert.equal(att1, 1);
      assert.equal(att2, 2);
      assert.ok(sub2 > sub1);
      expectSqlError(`CALL sp_SubmitAssignment(${s1}, ${aLim}, ${oneFile});`, 'E_ATTEMPT_LIMIT');
      assert.equal(count(`SELECT COUNT(*) FROM Submission WHERE AssignmentID=${aLim} AND StudentID=${s1}`), 2);

      // Hai kết nối cùng nộp đồng thời trên bài MaxAttempts = NULL -> AttemptNo tăng tuần tự 1, 2 (không trùng)
      const holder = mysqlAsync(`START TRANSACTION; SELECT EnrollmentID FROM Enrollment WHERE StudentID=${s1} AND SectionID=${secTheory} FOR UPDATE; SELECT SLEEP(3); COMMIT;`);
      await new Promise(r => setTimeout(r, 800));
      const [c1, c2] = await Promise.all([
        mysqlAsync(`CALL sp_SubmitAssignment(${s1}, ${aUnlim}, ${oneFile});`),
        mysqlAsync(`CALL sp_SubmitAssignment(${s1}, ${aUnlim}, ${oneFile});`)
      ]);
      await holder;
      assert.equal(c1.status, 0, 'Nộp đồng thời phiên 1 lỗi: ' + c1.stderr);
      assert.equal(c2.status, 0, 'Nộp đồng thời phiên 2 lỗi: ' + c2.stderr);
      const [, att3] = call(`CALL sp_SubmitAssignment(${s1}, ${aUnlim}, ${oneFile});`).map(Number);
      assert.equal(att3, 3);
      const attempts = queryRows(`SELECT AttemptNo FROM Submission WHERE AssignmentID=${aUnlim} AND StudentID=${s1} ORDER BY AttemptNo`).map(r => Number(r[0]));
      assert.deepEqual(attempts, [1, 2, 3]);
    } finally { cleanupT02(); }
  },

  // TC27 · File lỗi làm rollback toàn bộ bài nộp
  TC27() {
    cleanupT02();
    try {
      const s1 = makeStudent('27A');
      const { secTheory, groupId } = makeCourseWithGroup('27', 10, 10, false, 4);
      call(`CALL sp_Admin_ReassignInstructor(1, ${secTheory}, 2);`);
      queryRows(`CALL sp_Enrollment_Insert(1, ${s1}, ${groupId});`);
      const aId = Number(call(`CALL sp_CreateAssignment(2,${secTheory},'FXT02 Rollback','m',10,3,UTC_TIMESTAMP()-INTERVAL 1 HOUR,UTC_TIMESTAMP()+INTERVAL 1 DAY,TRUE);`)[0]);

      // Thử nộp thành công 1 lần trước để xác nhận trigger Submission hoạt động (nếu chưa có T19, runner nhận diện TODO)
      const okFiles = `JSON_ARRAY(JSON_OBJECT('FileName','ok1.sql','FileURL','https://example.org/ok1.sql','FileSize',0),JSON_OBJECT('FileName','ok2.sql','FileURL','https://example.org/ok2.sql','FileSize',200))`;
      const [subOk, attOk] = call(`CALL sp_SubmitAssignment(${s1}, ${aId}, ${okFiles});`).map(Number);
      assert.equal(attOk, 1);
      assert.equal(count(`SELECT COUNT(*) FROM SubmissionFile WHERE SubmissionID=${subOk}`), 2);

      const subBefore = count(`SELECT COUNT(*) FROM Submission WHERE AssignmentID=${aId}`);
      const fileBefore = count(`SELECT COUNT(*) FROM SubmissionFile sf JOIN Submission s ON s.SubmissionID=sf.SubmissionID WHERE s.AssignmentID=${aId}`);
      const cntBefore = count(`SELECT SubmissionCount FROM Assignment WHERE AssessmentID=${aId}`);

      // Tệp 1 hợp lệ, tệp 2 có FileSize = -1 -> rollback sạch cả Submission lẫn tệp 1 và bộ đếm
      const badSize = `JSON_ARRAY(JSON_OBJECT('FileName','a.sql','FileURL','https://example.org/a.sql','FileSize',64),JSON_OBJECT('FileName','b.sql','FileURL','https://example.org/b.sql','FileSize',-1))`;
      expectSqlError(`CALL sp_SubmitAssignment(${s1}, ${aId}, ${badSize});`, 'E_INVALID_INPUT');

      // Tệp 2 sai URL
      const badUrl = `JSON_ARRAY(JSON_OBJECT('FileName','a.sql','FileURL','https://example.org/a.sql','FileSize',64),JSON_OBJECT('FileName','b.sql','FileURL','http://bad.test/b','FileSize',10))`;
      expectSqlError(`CALL sp_SubmitAssignment(${s1}, ${aId}, ${badUrl});`, 'E_INVALID_INPUT');
      const noName = `JSON_ARRAY(JSON_OBJECT('FileURL','https://example.org/missing.sql','FileSize',0))`;
      expectSqlError(`CALL sp_SubmitAssignment(${s1}, ${aId}, ${noName});`, 'E_INVALID_INPUT');

      assert.equal(count(`SELECT COUNT(*) FROM Submission WHERE AssignmentID=${aId}`), subBefore, 'Submission bị ghi dở sau rollback');
      assert.equal(count(`SELECT COUNT(*) FROM SubmissionFile sf JOIN Submission s ON s.SubmissionID=sf.SubmissionID WHERE s.AssignmentID=${aId}`), fileBefore, 'SubmissionFile bị ghi dở sau rollback');
      assert.equal(count(`SELECT SubmissionCount FROM Assignment WHERE AssessmentID=${aId}`), cntBefore, 'SubmissionCount bị lệch sau rollback');
    } finally { cleanupT02(); }
  },

  // TC38 · Web CRUD gọi stored procedure thật
  async TC38() {
    cleanupT02();
    const env = webEnv();
    const base = 'http://127.0.0.1:' + (env.WEB_PORT || '3000');
    const svPass = 'Tc38-' + Math.random().toString(36).slice(2, 10);
    const svHash = makeDemoHash(svPass);
    try {
      const svId = makeStudent('38A', svHash);
      const { secTheory, groupId } = makeCourseWithGroup('38', 10, 10, true, 4);
      const admin = await webSession(base, 'admin@lms.test', env.DEMO_PASSWORD);
      const student = await webSession(base, 'fxt02-38A@lms.test', svPass);

      // (1) Admin tạo ghi danh qua POST /enrollments -> 303 & có 2 dòng trong DB
      const addRes = await postForm(base, admin, '/enrollments', { student: String(svId), group: String(groupId) });
      assert.equal(addRes.status, 303, 'POST /enrollments phải redirect 303');
      assert.equal(count(`SELECT COUNT(*) FROM Enrollment WHERE StudentID=${svId} AND GroupID=${groupId} AND EnrollmentStatus='ACTIVE'`), 2);
      const enrollId = Number(call(`SELECT MIN(EnrollmentID) FROM Enrollment WHERE StudentID=${svId} AND GroupID=${groupId};`)[0]);

      // (2) Ghi danh trùng -> 409 E_DUPLICATE_ENROLLMENT
      const dupRes = await postForm(base, admin, '/enrollments', { student: String(svId), group: String(groupId) });
      assert.equal(dupRes.status, 409);
      assert.match(await dupRes.text(), /E_DUPLICATE_ENROLLMENT/);

      // Ghi điểm khi sinh viên còn học, bằng đúng giảng viên phụ trách lớp.
      call(`CALL sp_Admin_ReassignInstructor(1, ${secTheory}, 2);`);
      const assessId = Number(call(`CALL sp_CreateAssignment(2,${secTheory},'FXT02 BT38','m',10,3,
        UTC_TIMESTAMP()-INTERVAL 1 HOUR,UTC_TIMESTAMP()+INTERVAL 1 DAY,TRUE);`)[0]);
      mysql(`INSERT INTO Grade (EnrollmentID,AssessmentID,StaffID,Score,GradedAt,IsPublished)
        VALUES (${enrollId},${assessId},2,9.0,UTC_TIMESTAMP(),TRUE);`);

      // (3) Admin cập nhật trạng thái -> 303 & cả 2 dòng thành WITHDRAWN
      const updRes = await postForm(base, admin, `/enrollments/${enrollId}/update`, { status: 'WITHDRAWN' });
      assert.equal(updRes.status, 303);
      assert.equal(count(`SELECT COUNT(*) FROM Enrollment WHERE StudentID=${svId} AND GroupID=${groupId} AND EnrollmentStatus='WITHDRAWN'`), 2);

      // (4) SV không được gọi /update hoặc /delete -> 403
      assert.equal((await postForm(base, student, `/enrollments/${enrollId}/update`, { status: 'ACTIVE' })).status, 403);
      assert.equal((await postForm(base, student, `/enrollments/${enrollId}/delete`, {})).status, 403);

      // (5) Xóa ghi danh có lịch sử Grade -> 409 E_DELETE_HAS_HISTORY, DB vẫn giữ nguyên 2 dòng
      const delHist = await postForm(base, admin, `/enrollments/${enrollId}/delete`, {});
      assert.equal(delHist.status, 409);
      assert.match(await delHist.text(), /E_DELETE_HAS_HISTORY/);
      assert.equal(count(`SELECT COUNT(*) FROM Enrollment WHERE StudentID=${svId} AND GroupID=${groupId}`), 2);

      // (6) Xóa lịch sử rồi xóa ghi danh qua UI -> 303 & DB còn 0 dòng
      mysql(`DELETE FROM Grade WHERE EnrollmentID=${enrollId};`);
      const delOk = await postForm(base, admin, `/enrollments/${enrollId}/delete`, {});
      assert.equal(delOk.status, 303);
      assert.equal(count(`SELECT COUNT(*) FROM Enrollment WHERE StudentID=${svId} AND GroupID=${groupId}`), 0);

      // (7) Sinh viên tự đăng ký cho chính mình qua POST /enrollments (bỏ qua student giả mạo)
      const selfRes = await postForm(base, student, '/enrollments', { student: '4', group: String(groupId) });
      assert.equal(selfRes.status, 303);
      assert.match(selfRes.headers.get('location') || '', /\/assignments$/);
      assert.equal(count(`SELECT COUNT(*) FROM Enrollment WHERE StudentID=${svId} AND GroupID=${groupId}`), 2);

      // (8) Đối chiếu danh sách tìm kiếm (sp_SearchEnrollments của TV03/T14)
      const searchRes = await fetch(base + `/enrollments?search=1&keyword=FXT0238A`, { headers: admin.headers, redirect: 'manual' });
      const searchHtml = await searchRes.text();
      if (searchRes.status === 501 && searchHtml.includes('T14')) {
        pending('TC38: CRUD TV02 đã pass; chờ TV03 hoàn thiện T14 (sp_SearchEnrollments)');
      }
      assert.equal(searchRes.status, 200);
      assert.match(searchHtml, /FXT0238A/);
    } finally { cleanupT02(); }
  },

  // TC42 · Đăng ký nhóm và chính sách điểm chung đã chốt
  TC42() {
    cleanupT02();
    try {
      const s1 = makeStudent('42A');
      const g1 = makeCourseWithGroup('42A', 20, 20, true, 4);
      const g2 = makeCourseWithGroup('42B', 20, 20, true, 5);

      // Nhóm chứa lớp khác môn -> bị từ chối
      mysql(`INSERT INTO SectionGroup (CourseID, SemesterID, GroupCode) VALUES (${g1.courseId}, 1, 'FXT02G42MIX');`);
      const gMix = Number(call("SELECT GroupID FROM SectionGroup WHERE GroupCode='FXT02G42MIX';")[0]);
      mysql(`INSERT INTO SectionGroupMember (GroupID, SectionID) VALUES (${gMix}, ${g1.secTheory}), (${gMix}, ${g2.secPractice});`);
      expectSqlError(`CALL sp_Enrollment_Insert(1, ${s1}, ${gMix});`, 'E_INVALID_INPUT');

      // Nhóm thiếu THEORY (chỉ có PRACTICE) -> bị từ chối
      mysql(`INSERT INTO SectionGroup (CourseID, SemesterID, GroupCode) VALUES (${g1.courseId}, 1, 'FXT02G42NOTH');`);
      const gNoTh = Number(call("SELECT GroupID FROM SectionGroup WHERE GroupCode='FXT02G42NOTH';")[0]);
      mysql(`INSERT INTO SectionGroupMember (GroupID, SectionID) VALUES (${gNoTh}, ${g1.secPractice});`);
      expectSqlError(`CALL sp_Enrollment_Insert(1, ${s1}, ${gNoTh});`, 'E_INVALID_INPUT');
      assert.equal(count(`SELECT COUNT(*) FROM Enrollment WHERE StudentID=${s1}`), 0);

      // Nhóm hợp lệ THEORY+PRACTICE: đăng ký và rút đồng bộ cả nhóm
      const rows = queryRows(`CALL sp_Enrollment_Insert(1, ${s1}, ${g1.groupId});`);
      assert.equal(rows.length, 2);
      call(`CALL sp_Enrollment_Update(1, ${rows[0][0]}, 'WITHDRAWN');`);
      assert.equal(count(`SELECT COUNT(*) FROM Enrollment WHERE StudentID=${s1} AND GroupID=${g1.groupId} AND EnrollmentStatus='WITHDRAWN'`), 2);

      // Kiểm tra tài liệu quyết định D02/D05 và không còn TODO(T07/TV02)
      const rb = readFileSync(new URL('../../docs/rb-matrix.md', import.meta.url), 'utf8');
      const wf = readFileSync(new URL('../../db/06_workflows.sql', import.meta.url), 'utf8');
      assert.ok(!/TODO\(T07\/TV02\)/.test(wf), 'db/06_workflows.sql vẫn còn TODO(T07/TV02)');
      assert.match(rb, /D02/, 'rb-matrix.md thiếu mục D02');
      assert.match(rb, /D05/, 'rb-matrix.md thiếu mục D05');
    } finally { cleanupT02(); }
  }
};
