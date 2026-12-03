import { assert, mysql, queryRows, pending, expectSqlError } from './harness.mjs';
import { spawnSync } from 'node:child_process';
import { readdirSync, statSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseEnv } from 'node:util';
import { createRequire } from 'node:module';
const { makeDemoHash } = createRequire(import.meta.url)('../../web/src/password.cjs');
import { mysqlAsync } from '../../scripts/mysql.mjs';
import { readFileSync } from 'node:fs';
// LMS_EXPECTED_TABLES chỉ dùng để TC44 cố ý đưa expected sai và kiểm runner.
const expectedTables = JSON.parse(readFileSync(process.env.LMS_EXPECTED_TABLES || new URL('./tables.json', import.meta.url), 'utf8'));


// ---------- T04 ----------
// Dữ liệu thử: Email fxt04-*, CourseCode/SectionCode/Title/FacultyName bắt đầu bằng FXT04. Dọn bằng @lms_maintenance (chỉ phiên thử).
function cleanupT04() {
  mysql(`
    SET @lms_maintenance = 1;
    UPDATE Faculty SET HeadID = NULL WHERE FacultyName LIKE 'FXT04%';
    DELETE FROM Grade WHERE EnrollmentID IN (SELECT EnrollmentID FROM Enrollment WHERE StudentID IN (SELECT UserID FROM UserAccount WHERE Email LIKE 'fxt04-%'));
    DELETE FROM QuizAttempt WHERE StudentID IN (SELECT UserID FROM UserAccount WHERE Email LIKE 'fxt04-%');
    DELETE FROM Submission WHERE StudentID IN (SELECT UserID FROM UserAccount WHERE Email LIKE 'fxt04-%');
    DELETE FROM Enrollment WHERE StudentID IN (SELECT UserID FROM UserAccount WHERE Email LIKE 'fxt04-%');
    DELETE FROM Quiz WHERE AssessmentID IN (SELECT AssessmentID FROM Assessment WHERE Title LIKE 'FXT04%');
    DELETE FROM Assignment WHERE AssessmentID IN (SELECT AssessmentID FROM Assessment WHERE Title LIKE 'FXT04%');
    DELETE FROM Assessment WHERE Title LIKE 'FXT04%';
    DELETE FROM CourseSection WHERE SectionCode LIKE 'FXT04%';
    DELETE FROM CourseComponent WHERE CourseID IN (SELECT CourseID FROM Course WHERE CourseCode LIKE 'FXT04%');
    DELETE FROM Course WHERE CourseCode LIKE 'FXT04%';
    DELETE FROM Student WHERE UserID IN (SELECT UserID FROM UserAccount WHERE Email LIKE 'fxt04-%');
    DELETE FROM Staff WHERE UserID IN (SELECT UserID FROM UserAccount WHERE Email LIKE 'fxt04-%');
    DELETE FROM Admin WHERE UserID IN (SELECT UserID FROM UserAccount WHERE Email LIKE 'fxt04-%');
    DELETE FROM UserAccount WHERE Email LIKE 'fxt04-%';
    DELETE FROM Faculty WHERE FacultyName LIKE 'FXT04%';`);
}
// CALL một procedure và trả về hàng kết quả đầu tiên.
const call = sql => queryRows(sql)[0];
const createUser = (type, tag, faculty = 1, actor = 1) => Number(call(
  `CALL sp_Admin_CreateUser(${actor},'${type}','fxt04-${tag}@lms.test','HASH_${tag}','Fixture ${tag}',NULL,${faculty},${type === 'STUDENT' ? `'FXT04${tag}'` : 'NULL'});`)[0]);
const createCourse = (tag, practice = 'NULL') => call(`CALL sp_Admin_CreateCourse(1,'FXT04${tag}','Môn thử ${tag}',3,1,'FXT04 LT ${tag}',${practice});`).map(Number);
const isaViolations = () => count('SELECT COUNT(*) FROM v_ISA_Violations');


// ---------- HTTP (TC10) ----------
const webEnv = () => parseEnv(readFileSync(new URL('../../.env', import.meta.url), 'utf8'));
const cookieOf = res => (res.headers.getSetCookie()[0] || '').split(';')[0];
const csrfOf = html => html.match(/name="_csrf" value="([a-f0-9]+)"/)?.[1];
// Các lệnh MySQL đồng bộ giữa các request có thể kéo dài hơn thời gian giữ kết nối HTTP.
const webHeaders = (cookie = '') => ({ Connection: 'close', ...(cookie ? { Cookie: cookie } : {}) });
async function webLogin(base, email, password) {
  const entry = await fetch(base + '/login', { headers: webHeaders() });
  const token = csrfOf(await entry.text());
  assert.ok(token, 'Form đăng nhập thiếu CSRF');
  const res = await fetch(base + '/login', { method: 'POST', redirect: 'manual', headers: webHeaders(cookieOf(entry)),
    body: new URLSearchParams({ _csrf: token, email, password }) });
  return { status: res.status, headers: webHeaders(cookieOf(res)) };
}
async function webSession(base, email, password) {
  const login = await webLogin(base, email, password);
  assert.equal(login.status, 303, 'Đăng nhập ' + email + ' thất bại (' + login.status + ')');
  const home = await fetch(base + '/', { headers: login.headers, redirect: 'manual' });
  const csrf = csrfOf(await home.text());
  assert.ok(csrf, 'Trang chủ phải có form đăng xuất mang CSRF');
  return { headers: login.headers, csrf };
}
const postForm = (base, session, path, fields) => fetch(base + path, { method: 'POST', redirect: 'manual', headers: session.headers,
  body: new URLSearchParams({ _csrf: session.csrf, ...fields }) });

// Dữ liệu thử dùng ID 9xxx để không đụng fixture gốc (3/4, 101/102, 701/702, 501/502).
const FIX_USERS = '9101,9102';
function cleanupFixture() {
  mysql(`
    SET @lms_maintenance = 1;
    DELETE FROM Grade WHERE EnrollmentID IN (SELECT EnrollmentID FROM Enrollment WHERE StudentID IN (${FIX_USERS}));
    DELETE FROM QuizAttempt WHERE StudentID IN (${FIX_USERS}) OR QuizID IN (9201,9301);
    DELETE FROM Submission WHERE StudentID IN (${FIX_USERS});
    DELETE FROM Enrollment WHERE StudentID IN (${FIX_USERS});
    DELETE FROM Student WHERE UserID IN (${FIX_USERS});
    DELETE FROM Faculty WHERE FacultyID = 9901;
    DELETE FROM Staff WHERE UserID = 9103;
    DELETE FROM UserAccount WHERE UserID IN (${FIX_USERS},9103);
    DELETE FROM Quiz WHERE AssessmentID IN (9201,9301);
    DELETE FROM Assignment WHERE AssessmentID IN (9301);
    DELETE FROM Assessment WHERE AssessmentID IN (9201,9301,9302);`);
}
function makeStudent(id) {
  mysql(`INSERT INTO UserAccount (UserID,Email,FullName,AvatarURL,PasswordHash) VALUES (${id},'fx${id}@lms.test','Fixture ${id}','/avatar.svg','NO_LOGIN');
         INSERT INTO Student (UserID,FacultyID,StudentCode) VALUES (${id},1,'FX${id}');`);
}
// Ghi danh nguyên nhóm 1001 (lớp 101 LT + 102 TH). EnrollmentID = base (LT) và base+1 (TH).
function enrollGroup(student, base) {
  mysql(`INSERT INTO Enrollment (EnrollmentID,StudentID,SectionID,GroupID,EnrollmentStatus)
         VALUES (${base},${student},101,1001,'ACTIVE'),(${base + 1},${student},102,1001,'ACTIVE');`);
}
const count = sql => Number(queryRows(sql)[0][0]);
function expectMysqlError(sql, pattern, note) {
  let error;
  try { mysql(sql); } catch (err) { error = err; }
  assert.ok(error, 'Chờ lỗi (' + note + ') nhưng lệnh thành công');
  assert.match(error.message, pattern, note + ': ' + error.message);
}

export default {
  // TC01 · Đủ bảng và dựng DB từ đầu
  TC01() {
    const names = queryRows("SELECT TABLE_NAME FROM INFORMATION_SCHEMA.TABLES WHERE TABLE_SCHEMA=DATABASE() AND TABLE_TYPE='BASE TABLE'").flat();
    const missing = expectedTables.filter(t => !names.includes(t));
    assert.deepEqual(missing, [], 'Thiếu bảng theo mapping: ' + missing.join(', '));
    const kinds = queryRows("SELECT DISTINCT CONSTRAINT_TYPE FROM INFORMATION_SCHEMA.TABLE_CONSTRAINTS WHERE TABLE_SCHEMA=DATABASE()").flat();
    for (const kind of ['PRIMARY KEY','FOREIGN KEY','UNIQUE','CHECK']) assert.ok(kinds.includes(kind), 'Thiếu ' + kind);
    const heads = queryRows("SELECT REFERENCED_TABLE_NAME FROM INFORMATION_SCHEMA.KEY_COLUMN_USAGE WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='Faculty' AND COLUMN_NAME='HeadID' AND REFERENCED_TABLE_NAME='Staff'");
    assert.equal(heads.length, 1, 'Thiếu FK Faculty.HeadID → Staff');
  },

  // TC03 · Chặn khóa trùng và FK mồ côi
  TC03() {
    cleanupFixture();
    try {
      makeStudent(9101);
      // Tài khoản 9102 chưa có subtype: dùng để thử UNIQUE/FK của Student mà không dính PK trùng.
      mysql("INSERT INTO UserAccount (UserID,Email,FullName,AvatarURL,PasswordHash) VALUES (9102,'fx9102@lms.test','Fixture 9102','/avatar.svg','NO_LOGIN');");
      mysql("INSERT INTO Faculty (FacultyID,FacultyName) VALUES (9901,'Khoa thử');");
      mysql("INSERT INTO UserAccount (UserID,Email,FullName,AvatarURL,PasswordHash) VALUES (9103,'fx9103@lms.test','Staff thử','/avatar.svg','NO_LOGIN'); INSERT INTO Staff (UserID,FacultyID) VALUES (9103,1);");
      const snapshot = () => ['Faculty','UserAccount','Student','Enrollment','SubmissionFile']
        .map(t => count('SELECT COUNT(*) FROM ' + t)).join(',');
      const before = snapshot();
      // Trùng khóa
      expectMysqlError("INSERT INTO Faculty (FacultyID,FacultyName) VALUES (1,'Trùng PK');", /ERROR 1062/, 'Trùng PK Faculty');
      expectMysqlError("INSERT INTO UserAccount (UserID,Email,FullName,AvatarURL,PasswordHash) VALUES (9103,'student@lms.test','x','/a','x');", /ERROR 1062/, 'Trùng Email');
      expectMysqlError("INSERT INTO Student (UserID,FacultyID,StudentCode) VALUES (9102,1,'DEMO03');", /ERROR 1062/, 'Trùng StudentCode');
      expectMysqlError('INSERT INTO Enrollment (StudentID,SectionID,GroupID) VALUES (3,101,1001);', /ERROR 1062/, 'Trùng (StudentID,SectionID)');
      // FK mồ côi
      expectMysqlError("INSERT INTO Student (UserID,FacultyID,StudentCode) VALUES (9102,999999,'ORPHAN1');", /ERROR 1452/, 'Student FK Faculty không tồn tại');
      expectMysqlError('INSERT INTO Enrollment (StudentID,SectionID,GroupID) VALUES (999999,101,1001);', /ERROR 1452/, 'Enrollment FK Student không tồn tại');
      expectMysqlError('INSERT INTO Enrollment (StudentID,SectionID,GroupID) VALUES (9101,101,999999);', /ERROR 1452/, 'Enrollment sai nhóm (GroupID,SectionID)');
      expectMysqlError("INSERT INTO SubmissionFile (SubmissionID,FileNo,FileName,FileURL,FileSize,UploadedAt) VALUES (999999,1,'a','https://x.test/a',1,UTC_TIMESTAMP());", /ERROR 1452/, 'SubmissionFile FK Submission không tồn tại');
      // Trưởng khoa phải là Staff cùng khoa (RB18, FK ghép): Staff 2 thuộc khoa 1.
      // Staff 9103 thuộc khoa 1, chưa là trưởng khoa; gán làm trưởng khoa 9901 phải bị FK ghép chặn.
      expectSqlError('UPDATE Faculty SET HeadID = 9103 WHERE FacultyID = 9901;', 'E_FACULTY_MISMATCH');
      // Một Staff chỉ thuộc một khoa nên FK ghép đồng thời chặn việc làm trưởng hai khoa; UNIQUE(HeadID) là lớp bảo vệ thứ hai.
      // Trưởng khoa hiện tại (Staff 2, khoa 1) không được chuyển sang khoa khác khi còn tại chức.
      expectSqlError('UPDATE Staff SET FacultyID = 9901 WHERE UserID = 2;', 'E_FACULTY_MISMATCH');
      assert.equal(snapshot(), before, 'Dữ liệu gốc bị đổi sau các lệnh bị từ chối');
    } finally { cleanupFixture(); }
  },

  // TC04 · CHECK kiểm miền và mốc thời gian
  TC04() {
    cleanupFixture();
    try {
      // Cha hợp lệ để mỗi INSERT con chỉ vi phạm đúng một CHECK.
      mysql("INSERT INTO Assessment (AssessmentID,SectionID,StaffID,Title,Description,CreatedAt,MaxScore,MaxAttempts) VALUES (9301,101,2,'fx','fx',UTC_TIMESTAMP(),10,NULL);");
      const check = /ERROR 3819/;
      const cs = cap => `INSERT INTO CourseSection (ComponentID,SemesterID,SectionCode,Capacity,SectionStatus,DayOfWeek,StartTime,EndTime,RoomCode) VALUES (11,1,'FXCAP',${cap},'OPEN',2,'08:00','09:00','Z9');`;
      expectMysqlError(cs(0), check, 'Capacity = 0');
      expectMysqlError("INSERT INTO Assessment (SectionID,StaffID,Title,Description,CreatedAt,MaxScore) VALUES (101,2,'x','x',UTC_TIMESTAMP(),0);", check, 'MaxScore = 0');
      expectMysqlError("INSERT INTO Assessment (SectionID,StaffID,Title,Description,CreatedAt,MaxScore) VALUES (101,2,'x','x',UTC_TIMESTAMP(),-1);", check, 'MaxScore < 0');
      expectMysqlError("INSERT INTO Assessment (SectionID,StaffID,Title,Description,CreatedAt,MaxScore,MaxAttempts) VALUES (101,2,'x','x',UTC_TIMESTAMP(),10,0);", check, 'MaxAttempts = 0');
      expectMysqlError("INSERT INTO Quiz (AssessmentID,OpenTime,CloseTime,DurationMinutes) VALUES (9301,'2026-10-01 08:00:00','2026-10-02 08:00:00',0);", check, 'DurationMinutes = 0');
      expectMysqlError("INSERT INTO Quiz (AssessmentID,OpenTime,CloseTime,DurationMinutes) VALUES (9301,'2026-10-02 08:00:00','2026-10-02 08:00:00',30);", check, 'OpenTime = CloseTime');
      expectMysqlError("INSERT INTO Assignment (AssessmentID,OpenDate,DueDate) VALUES (9301,'2026-10-02 08:00:00','2026-10-02 08:00:00');", check, 'OpenDate = DueDate');
      // QuizAttempt/Submission có trigger nghiệp vụ (BEFORE INSERT chạy trước CHECK), nên chấp nhận CHECK hoặc lỗi nghiệp vụ.
      expectMysqlError("INSERT INTO QuizAttempt (QuizID,StudentID,AttemptNo,StartedAt,FinishedAt) VALUES (502,3,9,'2026-10-02 09:00:00','2026-10-02 08:00:00');", /ERROR (3819|1644)/, 'StartedAt > FinishedAt');
      expectMysqlError("INSERT INTO Semester (AcademicYear,TermNo,StartDate,EndDate) VALUES ('2030-2031',1,'2030-12-01','2030-09-01');", check, 'Semester Start >= End');
      // Ca hợp lệ ở biên: MaxAttempts NULL (không giới hạn) được nhận.
      mysql("INSERT INTO Assessment (AssessmentID,SectionID,StaffID,Title,Description,CreatedAt,MaxScore,MaxAttempts) VALUES (9302,101,2,'fx','fx',UTC_TIMESTAMP(),10,NULL);");
      assert.equal(count('SELECT COUNT(*) FROM Assessment WHERE AssessmentID = 9302 AND MaxAttempts IS NULL'), 1);
      // FinishedAt/Score/MaxAttempts cho phép NULL theo mapping (lần làm dở, không giới hạn lần).
      const nullable = (t, c) => queryRows(`SELECT IS_NULLABLE FROM INFORMATION_SCHEMA.COLUMNS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='${t}' AND COLUMN_NAME='${c}'`)[0][0];
      for (const [t, c] of [['QuizAttempt','FinishedAt'],['QuizAttempt','Score'],['Assessment','MaxAttempts'],['Submission','Score'],['Submission','StaffID'],['Faculty','HeadID'],['CourseSection','PrimaryInstructorID'],['Feedback','ParentFeedbackID']])
        assert.equal(nullable(t, c), 'YES', t + '.' + c + ' phải cho NULL');
    } finally { cleanupFixture(); }
  },

  // TC05 · ISA total và disjoint
  TC05() {
    cleanupT04();
    try {
      assert.equal(isaViolations(), 0, 'Dữ liệu gốc đã vi phạm ISA trước khi thử');
      const accounts = () => count('SELECT COUNT(*) FROM UserAccount');
      const before = accounts();
      // Tạo cha + subtype nguyên tử, đúng một subtype.
      const sid = createUser('STUDENT', 's1');
      const aid = createUser('ADMIN', 'a1');
      const tid = createUser('STAFF', 't1');
      for (const [id, table] of [[sid, 'Student'], [aid, 'Admin'], [tid, 'Staff']]) {
        assert.equal(count(`SELECT COUNT(*) FROM ${table} WHERE UserID = ${id}`), 1, 'Thiếu subtype ' + table);
        assert.equal(count(`SELECT (SELECT COUNT(*) FROM Student WHERE UserID=${id}) + (SELECT COUNT(*) FROM Staff WHERE UserID=${id}) + (SELECT COUNT(*) FROM Admin WHERE UserID=${id})`), 1);
      }
      // Disjoint: gắn thêm subtype thứ hai bằng DML trực tiếp bị chặn (cả hai chiều).
      expectSqlError(`INSERT INTO Staff (UserID,FacultyID) VALUES (${sid},1);`, 'E_ISA_VIOLATION');
      expectSqlError(`INSERT INTO Admin (UserID) VALUES (${sid});`, 'E_ISA_VIOLATION');
      expectSqlError(`INSERT INTO Student (UserID,FacultyID,StudentCode) VALUES (${tid},1,'FXT04X1');`, 'E_ISA_VIOLATION');
      // Đổi danh tính subtype hoặc xóa subtype (để lại cha không loại) bị chặn.
      expectSqlError(`UPDATE Student SET UserID = ${tid} WHERE UserID = ${sid};`, 'E_ISA_VIOLATION');
      expectSqlError(`DELETE FROM Student WHERE UserID = ${sid};`, 'E_ISA_VIOLATION');
      // Subtype sai loại / thiếu dữ liệu: không tạo gì cả (cha không sống sót mà thiếu con).
      const mid = accounts();
      expectSqlError("CALL sp_Admin_CreateUser(1,'TEACHER','fxt04-bad1@lms.test','H','Bad',NULL,1,NULL);", 'E_INVALID_INPUT');
      expectSqlError("CALL sp_Admin_CreateUser(1,'STUDENT','fxt04-bad2@lms.test','H','Bad',NULL,1,NULL);", 'E_INVALID_INPUT');
      expectSqlError("CALL sp_Admin_CreateUser(1,'STAFF','fxt04-bad3@lms.test','H','Bad',NULL,999999,NULL);", 'E_NOT_FOUND');
      expectSqlError("CALL sp_Admin_CreateUser(1,'STUDENT','fxt04-bad4@lms.test','H','Bad',NULL,1,'DEMO03');", 'E_INVALID_INPUT');
      assert.equal(accounts(), mid, 'Có tài khoản mồ côi sau lỗi');
      // Parent bị bỏ lại không subtype được view đối soát phát hiện; sau khi dọn thì sạch.
      mysql("INSERT INTO UserAccount (Email,FullName,AvatarURL,PasswordHash) VALUES ('fxt04-bare@lms.test','Bare','/a','x');");
      assert.equal(isaViolations(), 1, 'v_ISA_Violations phải thấy parent thiếu subtype');
      mysql("DELETE FROM UserAccount WHERE Email = 'fxt04-bare@lms.test';");
      // Assessment: cha + đúng một subtype, và không thể gắn subtype còn lại.
      const a = Number(call("CALL sp_CreateAssignment(2,101,'FXT04 bài tập','m',10,NULL,'2026-10-01 00:00:00','2026-10-08 00:00:00',FALSE);")[0]);
      const q = Number(call("CALL sp_CreateQuiz(2,101,'FXT04 quiz','m',10,2,'2026-10-01 00:00:00','2026-10-08 00:00:00',30);")[0]);
      assert.equal(count(`SELECT (SELECT COUNT(*) FROM Assignment WHERE AssessmentID=${a}) + (SELECT COUNT(*) FROM Quiz WHERE AssessmentID=${a})`), 1);
      assert.equal(count(`SELECT (SELECT COUNT(*) FROM Assignment WHERE AssessmentID=${q}) + (SELECT COUNT(*) FROM Quiz WHERE AssessmentID=${q})`), 1);
      expectSqlError(`INSERT INTO Quiz (AssessmentID,OpenTime,CloseTime,DurationMinutes) VALUES (${a},'2026-10-01','2026-10-02',30);`, 'E_ISA_VIOLATION');
      expectSqlError(`INSERT INTO Assignment (AssessmentID,OpenDate,DueDate) VALUES (${q},'2026-10-01','2026-10-02');`, 'E_ISA_VIOLATION');
      expectSqlError(`DELETE FROM Quiz WHERE AssessmentID = ${q};`, 'E_ISA_VIOLATION');
      // Lỗi giữa chừng: dữ liệu con sai → không còn Assessment cha.
      const assessments = () => count('SELECT COUNT(*) FROM Assessment');
      const n = assessments();
      expectSqlError("CALL sp_CreateQuiz(2,101,'FXT04 sai','m',10,2,'2026-10-08 00:00:00','2026-10-01 00:00:00',30);", 'E_INVALID_INPUT');
      expectSqlError("CALL sp_CreateAssignment(3,101,'FXT04 sv','m',10,NULL,'2026-10-01 00:00:00','2026-10-08 00:00:00',FALSE);", 'E_FORBIDDEN');
      expectSqlError("CALL sp_CreateAssignment(2,999999,'FXT04 x','m',10,NULL,'2026-10-01 00:00:00','2026-10-08 00:00:00',FALSE);", 'E_NOT_FOUND');
      assert.equal(assessments(), n, 'Assessment cha còn sót sau lỗi');
      assert.equal(isaViolations(), 0, 'Trạng thái cuối vi phạm ISA');
      assert.equal(accounts(), before + 3, 'Số tài khoản cuối không đúng');
    } finally { cleanupT04(); }
  },

  // TC06 · Trưởng khoa phải cùng khoa
  TC06() {
    cleanupT04();
    try {
      const headOfFaculty1 = () => queryRows('SELECT HeadID FROM Faculty WHERE FacultyID = 1')[0][0];
      const goc = headOfFaculty1();
      mysql("INSERT INTO Faculty (FacultyName) VALUES ('FXT04 khoa A'),('FXT04 khoa B');");
      const [fa, fb] = queryRows("SELECT FacultyID FROM Faculty WHERE FacultyName LIKE 'FXT04 khoa%' ORDER BY FacultyID").map(r => Number(r[0]));
      const headOf = f => queryRows(`SELECT COALESCE(HeadID,'NULL') FROM Faculty WHERE FacultyID = ${f}`)[0][0];
      const a1 = createUser('STAFF', 'ha1', fa);   // khoa A
      const a2 = createUser('STAFF', 'ha2', fa);   // khoa A, không phải trưởng khoa
      const b1 = createUser('STAFF', 'hb1', fb);   // khoa B
      // Hợp lệ: gán trưởng khoa cùng khoa.
      call(`CALL sp_Admin_SetFacultyHead(1,${fa},${a1});`);
      assert.equal(headOf(fa), String(a1));
      // Sai khoa: Staff khoa A làm trưởng khoa B.
      expectSqlError(`CALL sp_Admin_SetFacultyHead(1,${fb},${a2});`, 'E_FACULTY_MISMATCH');
      expectSqlError(`UPDATE Faculty SET HeadID = ${a2} WHERE FacultyID = ${fb};`, 'E_FACULTY_MISMATCH');
      // Một Staff không đứng đầu hai khoa (đường DML trực tiếp cũng bị chặn).
      expectSqlError(`UPDATE Faculty SET HeadID = ${a1} WHERE FacultyID = ${fb};`, 'E_ALREADY_HEAD');
      expectSqlError(`UPDATE Faculty SET HeadID = ${a1} WHERE FacultyID = 1;`, 'E_ALREADY_HEAD');
      assert.equal(headOf(fb), 'NULL');
      assert.equal(headOfFaculty1(), goc, 'Trưởng khoa gốc bị đổi');
      // Chuyển FacultyID của trưởng khoa đang tại chức bị chặn; Staff thường chuyển được.
      expectSqlError(`UPDATE Staff SET FacultyID = ${fb} WHERE UserID = ${a1};`, 'E_FACULTY_MISMATCH');
      mysql(`UPDATE Staff SET FacultyID = ${fb} WHERE UserID = ${a2};`);
      assert.equal(count(`SELECT FacultyID FROM Staff WHERE UserID = ${a2}`), fb);
      // Quyền: chỉ Admin active.
      expectSqlError(`CALL sp_Admin_SetFacultyHead(2,${fb},${b1});`, 'E_FORBIDDEN');
      expectSqlError(`CALL sp_Admin_SetFacultyHead(3,${fb},${b1});`, 'E_FORBIDDEN');
      expectSqlError(`CALL sp_Admin_SetFacultyHead(1,999999,${b1});`, 'E_NOT_FOUND');
      // Khoa chưa có trưởng khoa vẫn hợp lệ; gỡ rồi gán lại; trưởng khoa cũ được chuyển sau khi gỡ.
      call(`CALL sp_Admin_SetFacultyHead(1,${fb},${b1});`);
      assert.equal(headOf(fb), String(b1));
      call(`CALL sp_Admin_SetFacultyHead(1,${fa},NULL);`);
      assert.equal(headOf(fa), 'NULL');
      mysql(`UPDATE Staff SET FacultyID = ${fb} WHERE UserID = ${a1};`);
      assert.equal(count(`SELECT FacultyID FROM Staff WHERE UserID = ${a1}`), fb);
    } finally { cleanupT04(); }
  },

  // TC07 · Đúng một THEORY cho mỗi Course
  TC07() {
    cleanupT04();
    try {
      const comps = (course, type) => count(`SELECT COUNT(*) FROM CourseComponent WHERE CourseID=${course} AND ComponentType='${type}'`);
      // Tạo môn + THEORY (không PRACTICE), rồi môn có cả hai.
      const [c1, t1] = createCourse('C1');
      assert.equal(comps(c1, 'THEORY'), 1); assert.equal(comps(c1, 'PRACTICE'), 0);
      const [c2, t2, p2] = createCourse('C2', "'FXT04 TH C2'");
      assert.equal(comps(c2, 'THEORY'), 1); assert.equal(comps(c2, 'PRACTICE'), 1);
      // THEORY thứ hai, PRACTICE lặp: bị chặn (procedure và DML trực tiếp).
      expectSqlError(`CALL sp_Admin_AddComponent(1,${c1},'THEORY','FXT04 LT2');`, 'E_DUPLICATE_COMPONENT');
      expectSqlError(`INSERT INTO CourseComponent (CourseID,ComponentType,ComponentName) VALUES (${c2},'THEORY','FXT04 LT2');`, 'E_DUPLICATE_COMPONENT');
      expectSqlError(`CALL sp_Admin_AddComponent(1,${c2},'PRACTICE','FXT04 TH2');`, 'E_DUPLICATE_COMPONENT');
      // PRACTICE thêm sau cho môn chưa có: hợp lệ; sau đó lặp lại bị chặn.
      call(`CALL sp_Admin_AddComponent(1,${c1},'PRACTICE','FXT04 TH C1');`);
      assert.equal(comps(c1, 'PRACTICE'), 1);
      expectSqlError(`CALL sp_Admin_AddComponent(1,${c1},'PRACTICE','FXT04 TH C1b');`, 'E_DUPLICATE_COMPONENT');
      // Xóa/đổi THEORY cuối: bị chặn; xóa PRACTICE được.
      expectSqlError(`CALL sp_Admin_DeleteComponent(1,${t1});`, 'E_THEORY_REQUIRED');
      expectSqlError(`DELETE FROM CourseComponent WHERE ComponentID = ${t2};`, 'E_THEORY_REQUIRED');
      expectSqlError(`UPDATE CourseComponent SET ComponentType = 'PRACTICE' WHERE ComponentID = ${t2};`, 'E_THEORY_REQUIRED');
      expectSqlError(`UPDATE CourseComponent SET CourseID = ${c1} WHERE ComponentID = ${t2};`, 'E_THEORY_REQUIRED');
      expectSqlError(`UPDATE CourseComponent SET ComponentType = 'THEORY' WHERE ComponentID = ${p2};`, 'E_DUPLICATE_COMPONENT');
      call(`CALL sp_Admin_DeleteComponent(1,${p2});`);
      assert.equal(comps(c2, 'PRACTICE'), 0);
      // PRACTICE cho môn chưa có THEORY (môn dựng bằng DML trực tiếp) bị chặn.
      mysql("INSERT INTO Course (CourseCode,CourseName,Credits,FacultyID,AdminID) VALUES ('FXT04C3','Môn trần',3,1,1);");
      const c3 = Number(call("SELECT CourseID FROM Course WHERE CourseCode='FXT04C3';")[0]);
      expectSqlError(`INSERT INTO CourseComponent (CourseID,ComponentType,ComponentName) VALUES (${c3},'PRACTICE','FXT04 mồ côi');`, 'E_THEORY_REQUIRED');
      assert.equal(count('SELECT COUNT(*) FROM v_Course_MissingTheory WHERE CourseCode = \'FXT04C3\''), 1, 'View phải thấy môn thiếu THEORY');
      mysql("DELETE FROM Course WHERE CourseCode='FXT04C3';");
      // Quyền + dữ liệu vào sai: không tạo môn nào.
      const courses = () => count("SELECT COUNT(*) FROM Course WHERE CourseCode LIKE 'FXT04%'");
      const n = courses();
      expectSqlError("CALL sp_Admin_CreateCourse(2,'FXT04C9','x',3,1,'LT',NULL);", 'E_FORBIDDEN');
      expectSqlError("CALL sp_Admin_CreateCourse(1,'FXT04C9','x',0,1,'LT',NULL);", 'E_INVALID_INPUT');
      expectSqlError("CALL sp_Admin_CreateCourse(1,'FXT04C9','x',3,999999,'LT',NULL);", 'E_NOT_FOUND');
      expectSqlError("CALL sp_Admin_CreateCourse(1,'FXT04C1','x',3,1,'LT',NULL);", 'E_INVALID_INPUT');
      assert.equal(courses(), n);
      assert.equal(count("SELECT COUNT(*) FROM v_Course_MissingTheory WHERE CourseCode LIKE 'FXT04%'"), 0, 'Còn môn thiếu THEORY');
    } finally { cleanupT04(); }
  },

  // TC08 · Không trùng lịch giảng viên hoặc phòng
  TC08() {
    cleanupT04();
    try {
      const [course, theory, practice] = createCourse('S1', "'FXT04 TH S1'");
      const gv = createUser('STAFF', 'g1'), gv2 = createUser('STAFF', 'g2');
      const make = (code, start, end, room, who, comp = theory, dow = 7) =>
        `CALL sp_Admin_CreateSection(1,${comp},1,'FXT04${code}',30,${dow},'${start}','${end}','${room}',${who});`;
      const sections = () => count("SELECT COUNT(*) FROM CourseSection WHERE SectionCode LIKE 'FXT04%'");
      const s1 = Number(call(make('A', '08:00', '09:00', 'FXT04-R1', gv))[0]);
      assert.equal(sections(), 1);
      // Giao khoảng: trùng phòng, trùng giảng viên.
      expectSqlError(make('B', '08:30', '09:30', 'FXT04-R1', 'NULL', practice), 'E_SCHEDULE_CONFLICT');
      expectSqlError(make('C', '08:30', '09:30', 'FXT04-R2', gv, practice), 'E_SCHEDULE_CONFLICT');
      expectSqlError(make('D', '07:00', '08:01', 'FXT04-R1', gv2, practice), 'E_SCHEDULE_CONFLICT');
      assert.equal(sections(), 1, 'Có lớp sót sau lỗi');
      // Giáp ranh End = Start hợp lệ (phòng và giảng viên); khác ngày hợp lệ.
      const s2 = Number(call(make('E', '09:00', '10:00', 'FXT04-R1', gv, practice))[0]);
      Number(call(make('F', '08:00', '09:00', 'FXT04-R1', gv, practice, 6))[0]);
      assert.equal(sections(), 3);
      // UPDATE đổi giờ/phòng/giảng viên làm giao khoảng bị chặn.
      expectSqlError(`UPDATE CourseSection SET StartTime = '08:59' WHERE SectionID = ${s2};`, 'E_SCHEDULE_CONFLICT');
      expectSqlError(`UPDATE CourseSection SET RoomCode = 'FXT04-R1', StartTime = '08:30', EndTime = '09:30' WHERE SectionID = ${s2};`, 'E_SCHEDULE_CONFLICT');
      const s3 = Number(call(make('G', '08:00', '09:00', 'FXT04-R3', gv2, practice))[0]);
      expectSqlError(`UPDATE CourseSection SET RoomCode = 'FXT04-R1' WHERE SectionID = ${s3};`, 'E_SCHEDULE_CONFLICT');
      expectSqlError(`CALL sp_Admin_ReassignInstructor(1,${s3},${gv});`, 'E_SCHEDULE_CONFLICT');
      assert.equal(count(`SELECT StartTime = '09:00:00' FROM CourseSection WHERE SectionID = ${s2}`), 1, 'Giờ bị đổi dù lỗi');
      assert.equal(count(`SELECT PrimaryInstructorID FROM CourseSection WHERE SectionID = ${s3}`), gv2);
      // Lớp CANCELLED không chiếm lịch.
      mysql(`UPDATE CourseSection SET SectionStatus = 'CANCELLED' WHERE SectionID = ${s3};`);
      Number(call(make('H', '08:00', '09:00', 'FXT04-R3', gv2, theory))[0]);   // cùng phòng/giảng viên/giờ với s3 đã hủy
      assert.equal(count(`SELECT COUNT(*) FROM CourseSection WHERE SectionID = ${s1} AND PrimaryInstructorID = ${gv}`), 1);
      // Quyền và đầu vào.
      expectSqlError(make('X', '10:00', '11:00', 'FXT04-R9', 'NULL').replace('(1,', '(2,'), 'E_FORBIDDEN');
      expectSqlError(make('Y', '11:00', '10:00', 'FXT04-R9', 'NULL'), 'E_INVALID_INPUT');
    } finally { cleanupT04(); }
  },

  // TC09 · Hai giảng viên giành một lớp
  async TC09() {
    cleanupT04();
    try {
      const [course, theory] = createCourse('R1');
      const a = createUser('STAFF', 'r1'), b = createUser('STAFF', 'r2');
      const section = Number(call(`CALL sp_Admin_CreateSection(1,${theory},1,'FXT04R',30,7,'14:00','15:00','FXT04-R9',NULL);`)[0]);
      const owner = () => queryRows(`SELECT COALESCE(PrimaryInstructorID,'NULL') FROM CourseSection WHERE SectionID = ${section}`)[0][0];
      assert.equal(owner(), 'NULL');
      // Phiên L giữ khóa lớp 4 giây để A và B cùng xếp hàng, rồi cả hai chạy song song.
      const holder = mysqlAsync(`START TRANSACTION; SELECT SectionID FROM CourseSection WHERE SectionID = ${section} FOR UPDATE; SELECT SLEEP(4); COMMIT;`);
      await new Promise(resolve => setTimeout(resolve, 1000));
      const [ra, rb] = await Promise.all([
        mysqlAsync(`CALL sp_ClaimSection(${a},${section});`),
        mysqlAsync(`CALL sp_ClaimSection(${b},${section});`)
      ]);
      await holder;
      const ok = [ra, rb].filter(r => r.status === 0);
      const fail = [ra, rb].filter(r => r.status !== 0);
      assert.equal(ok.length, 1, 'Phải có đúng một người nhận được lớp: ' + JSON.stringify([ra, rb]));
      assert.equal(fail.length, 1);
      assert.match(fail[0].stderr, /\(45000\)(?: at line \d+)?:\s*E_ALREADY_ASSIGNED/, 'Người thua phải nhận E_ALREADY_ASSIGNED: ' + fail[0].stderr);
      const winner = ra.status === 0 ? a : b;
      assert.equal(owner(), String(winner), 'Lớp không thuộc người thắng');
      // Ghi đè ngoài quy trình bị chặn; nhận lại lớp đã có người bị chặn; chỉ Admin được đổi qua procedure.
      const loser = winner === a ? b : a;
      expectSqlError(`UPDATE CourseSection SET PrimaryInstructorID = ${loser} WHERE SectionID = ${section};`, 'E_ALREADY_ASSIGNED');
      expectSqlError(`UPDATE CourseSection SET PrimaryInstructorID = NULL WHERE SectionID = ${section};`, 'E_ALREADY_ASSIGNED');
      expectSqlError(`CALL sp_ClaimSection(${loser},${section});`, 'E_ALREADY_ASSIGNED');
      expectSqlError(`CALL sp_ClaimSection(3,${section});`, 'E_FORBIDDEN');
      expectSqlError(`CALL sp_Admin_ReassignInstructor(${winner},${section},${loser});`, 'E_FORBIDDEN');
      assert.equal(owner(), String(winner));
      call(`CALL sp_Admin_ReassignInstructor(1,${section},${loser});`);
      assert.equal(owner(), String(loser));
      expectSqlError(`UPDATE CourseSection SET PrimaryInstructorID = ${winner} WHERE SectionID = ${section};`, 'E_ALREADY_ASSIGNED');
    } finally { cleanupT04(); }
  },

  // TC10 · Khóa tài khoản giữa phiên
  async TC10() {
    cleanupT04();
    const base = 'http://127.0.0.1:' + (webEnv().WEB_PORT || '3000');
    const password = 'Tc10-' + Math.random().toString(36).slice(2, 12);
    const hash = makeDemoHash(password);
    const mk = (type, tag) => Number(call(`CALL sp_Admin_CreateUser(1,'${type}','fxt04-${tag}@lms.test','${hash}','Fixture ${tag}',NULL,1,${type === 'STUDENT' ? `'FXT04${tag}'` : 'NULL'});`)[0]);
    const email = tag => `fxt04-${tag}@lms.test`;
    const lock = id => call(`CALL sp_Admin_SetAccountStatus(1,${id},'LOCKED');`);
    const unlock = id => call(`CALL sp_Admin_SetAccountStatus(1,${id},'ACTIVE');`);
    try {
      const sv = mk('STUDENT', 'w1'), gv = mk('STAFF', 'w2'), ad = mk('ADMIN', 'w3'), victim = mk('STUDENT', 'w4');
      mysql(`INSERT INTO Enrollment (StudentID,SectionID,GroupID) VALUES (${victim},101,1001),(${victim},102,1001);`);
      const victimEnrollment = Number(queryRows(`SELECT MIN(EnrollmentID) FROM Enrollment WHERE StudentID = ${victim}`)[0][0]);
      const snapshot = () => ['Enrollment','Submission','SubmissionFile','Grade','QuizAttempt','Course','UserAccount']
        .map(t => `${t}=${count('SELECT COUNT(*) FROM ' + t)}`).join(' ');
      const statusOf = id => queryRows(`SELECT AccountStatus FROM UserAccount WHERE UserID = ${id}`)[0][0];

      // Mỗi vai trò: phiên hợp lệ → khóa tài khoản → dùng lại phiên cũ để gọi route GHI. Phải bị đẩy về /login, dữ liệu giữ nguyên.
      const roles = [
        { tag: 'w1', id: sv, page: '/assignments', writes: [
          ['/enrollments', { group: '1001' }], ['/submissions', { assignment: '501', fileName: 'a.sql', fileURL: 'https://example.org/a.sql', fileSize: '10' }] ] },
        { tag: 'w2', id: gv, page: '/grades', writes: [['/grades', { submission: '1', score: '5', publish: '1' }]] },
        { tag: 'w3', id: ad, page: '/enrollments', writes: [
          [`/enrollments/${victimEnrollment}/delete`, {}], ['/admin/courses', { code: 'FXT04WEB', name: 'x', credits: '3', faculty: '1', theory: 'LT' }],
          ['/admin/accounts/status', { user: String(victim), status: 'LOCKED' }] ] }
      ];
      for (const role of roles) {
        const session = await webSession(base, email(role.tag), password);
        const ok = await fetch(base + role.page, { headers: session.headers, redirect: 'manual' });
        assert.equal(ok.status, 200, role.tag + ': trang bảo vệ phải mở được khi tài khoản ACTIVE');
        lock(role.id);
        assert.equal(statusOf(role.id), 'LOCKED');
        const before = snapshot();
        // Yêu cầu đầu tiên bằng phiên cũ là một POST ghi với CSRF hợp lệ: phải bị chuyển về /login, không vào tới procedure.
        const [firstPath, firstFields] = role.writes[0];
        const first = await postForm(base, session, firstPath, firstFields);
        assert.equal(first.status, 303, role.tag + ': POST đầu bằng phiên cũ phải bị chuyển hướng (' + first.status + ')');
        assert.match(first.headers.get('location') || '', /\/login$/);
        assert.equal(snapshot(), before, role.tag + ': dữ liệu đổi sau POST đầu');
        const page = await fetch(base + role.page, { headers: session.headers, redirect: 'manual' });
        assert.equal(page.status, 303, role.tag + ': GET bằng phiên cũ phải bị chuyển hướng');
        assert.match(page.headers.get('location') || '', /\/login$/);
        // Phiên đã bị hủy: mọi POST ghi tiếp theo bằng cookie cũ đều bị từ chối.
        for (const [path, fields] of role.writes) {
          const res = await postForm(base, session, path, fields);
          assert.ok([303, 401, 403].includes(res.status), `${role.tag} POST ${path} trả ${res.status}`);
          assert.notEqual(res.status, 200);
        }
        assert.equal(snapshot(), before, role.tag + ': có dữ liệu thay đổi sau khi tài khoản bị khóa');
        // Đăng nhập lại khi còn khóa bị từ chối; mở khóa thì đăng nhập được.
        assert.equal((await webLogin(base, email(role.tag), password)).status, 401, role.tag + ': tài khoản khóa không được đăng nhập');
        unlock(role.id);
        const again = await webSession(base, email(role.tag), password);
        assert.equal((await fetch(base + role.page, { headers: again.headers, redirect: 'manual' })).status, 200);
      }
      // Dữ liệu đối tượng của Admin bị khóa còn nguyên.
      assert.equal(count(`SELECT COUNT(*) FROM Enrollment WHERE StudentID = ${victim}`), 2, 'Ghi danh bị xóa bởi Admin đã khóa');
      assert.equal(count("SELECT COUNT(*) FROM Course WHERE CourseCode = 'FXT04WEB'"), 0);
      assert.equal(statusOf(victim), 'ACTIVE');
      // Vai trò sai với phiên hợp lệ: sinh viên không mở được /admin và không gửi được lệnh quản trị (kể cả giả ID người thao tác).
      const student = await webSession(base, email('w1'), password);
      assert.equal((await fetch(base + '/admin', { headers: student.headers, redirect: 'manual' })).status, 403);
      const before = snapshot();
      const forged = await postForm(base, student, '/admin/accounts/status', { user: String(victim), status: 'LOCKED', actor: '1', ActorID: '1' });
      assert.equal(forged.status, 403);
      assert.equal(snapshot(), before);
      assert.equal(statusOf(victim), 'ACTIVE');
      // Admin hợp lệ qua web: khóa rồi mở khóa; Admin không tự khóa mình.
      const admin = await webSession(base, email('w3'), password);
      assert.equal((await postForm(base, admin, '/admin/accounts/status', { user: String(victim), status: 'LOCKED' })).status, 303);
      assert.equal(statusOf(victim), 'LOCKED');
      assert.equal((await postForm(base, admin, '/admin/accounts/status', { user: String(victim), status: 'ACTIVE' })).status, 303);
      assert.equal(statusOf(victim), 'ACTIVE');
      const self = await postForm(base, admin, '/admin/accounts/status', { user: String(ad), status: 'LOCKED' });
      assert.equal(self.status, 409);
      assert.equal(statusOf(ad), 'ACTIVE');
    } finally { cleanupT04(); }
  },

  // TC16 · Xóa ghi danh nhầm chưa có lịch sử
  TC16() {
    cleanupFixture();
    try {
      makeStudent(9102); enrollGroup(9102, 9103);
      const gốc = count('SELECT COUNT(*) FROM Enrollment WHERE StudentID = 3');
      assert.equal(count('SELECT COUNT(*) FROM Enrollment WHERE StudentID = 9102'), 2, 'Fixture phải có 2 ghi danh');
      // Admin 1 (active) xóa qua EnrollmentID của lớp thực hành: cả nhóm biến mất.
      const [[student, group, deleted]] = queryRows('CALL sp_Enrollment_Delete(1, 9104);');
      assert.deepEqual([student, group, deleted], ['9102', '1001', '2'], 'Kết quả trả về sai');
      assert.equal(count('SELECT COUNT(*) FROM Enrollment WHERE StudentID = 9102'), 0, 'Còn ghi danh sau khi xóa');
      assert.equal(count('SELECT COUNT(*) FROM Enrollment WHERE StudentID = 3'), gốc, 'Xóa lấn sang sinh viên khác');
      assert.equal(count('SELECT COUNT(*) FROM Enrollment e LEFT JOIN Student s ON s.UserID = e.StudentID LEFT JOIN CourseSection c ON c.SectionID = e.SectionID WHERE s.UserID IS NULL OR c.SectionID IS NULL'), 0, 'Có ghi danh mồ côi');
      // Xóa lần hai: không còn bản ghi.
      expectSqlError('CALL sp_Enrollment_Delete(1, 9104);', 'E_NOT_FOUND');
    } finally { cleanupFixture(); }
  },

  // TC17 · Không xóa được ghi danh có lịch sử
  TC17() {
    cleanupFixture();
    try {
      makeStudent(9101); enrollGroup(9101, 9101);
      // Quiz riêng ở lớp THỰC HÀNH (102) để chứng minh lịch sử ở thành phần khác vẫn giữ cả nhóm.
      mysql(`INSERT INTO Assessment (AssessmentID,SectionID,StaffID,Title,Description,CreatedAt,MaxScore,MaxAttempts)
               VALUES (9201,102,2,'fx quiz TH','fx',UTC_TIMESTAMP(),10,NULL);
             INSERT INTO Quiz (AssessmentID,OpenTime,CloseTime,DurationMinutes)
               VALUES (9201,UTC_TIMESTAMP() - INTERVAL 1 DAY,UTC_TIMESTAMP() + INTERVAL 1 DAY,30);`);
      const rows = () => count('SELECT COUNT(*) FROM Enrollment WHERE StudentID = 9101');
      // Không phải Admin, Admin không tồn tại, ID rỗng.
      for (const actor of [2, 3, 999999]) expectSqlError(`CALL sp_Enrollment_Delete(${actor}, 9101);`, 'E_FORBIDDEN');
      assert.equal(rows(), 2, 'Sai quyền nhưng dữ liệu đã đổi');
      expectSqlError('CALL sp_Enrollment_Delete(1, 999999);', 'E_NOT_FOUND');
      // Admin bị khóa cũng không được xóa.
      mysql("UPDATE UserAccount SET AccountStatus='LOCKED' WHERE UserID=1;");
      try { expectSqlError('CALL sp_Enrollment_Delete(1, 9101);', 'E_FORBIDDEN'); }
      finally { mysql("UPDATE UserAccount SET AccountStatus='ACTIVE' WHERE UserID=1;"); }
      assert.equal(rows(), 2);
      // Từng loại lịch sử riêng lẻ phải chặn, xóa qua ghi danh LT (9101); lịch sử Quiz nằm ở lớp TH.
      const histories = [
        ['Grade', "INSERT INTO Grade (EnrollmentID,AssessmentID,StaffID,Score,GradedAt,IsPublished) VALUES (9101,501,2,5,UTC_TIMESTAMP(),FALSE);", 'DELETE FROM Grade WHERE EnrollmentID IN (9101,9102);'],
        ['QuizAttempt ở lớp TH', "INSERT INTO QuizAttempt (QuizID,StudentID,AttemptNo,StartedAt,FinishedAt,Score) VALUES (9201,9101,1,UTC_TIMESTAMP(),UTC_TIMESTAMP(),5);", 'DELETE FROM QuizAttempt WHERE StudentID = 9101;'],
        ['Submission', "INSERT INTO Submission (AssignmentID,StudentID,AttemptNo,SubmittedAt,SubmissionStatus) VALUES (501,9101,1,UTC_TIMESTAMP(),'SUBMITTED');", 'DELETE FROM Submission WHERE StudentID = 9101;']
      ];
      for (const [name, insert, remove] of histories) {
        mysql(insert);   // Submission cần trigger T19/T20 xong; nếu chưa, lỗi TODO:T19 được runner tính là TODO.
        try {
          expectSqlError('CALL sp_Enrollment_Delete(1, 9101);', 'E_DELETE_HAS_HISTORY');
          expectSqlError('CALL sp_Enrollment_Delete(1, 9102);', 'E_DELETE_HAS_HISTORY');
          assert.equal(rows(), 2, 'Có lịch sử ' + name + ' nhưng ghi danh đã bị xóa');
        } finally { mysql(remove); }
      }
      // Sạch lịch sử: xóa được.
      const [[, , deleted]] = queryRows('CALL sp_Enrollment_Delete(1, 9101);');
      assert.equal(deleted, '2');
      assert.equal(rows(), 0);
    } finally { cleanupFixture(); }
  },

  // TC41 · Quyền Admin quản lý tài khoản và môn
  TC41() {
    cleanupT04();
    try {
      const status = id => queryRows(`SELECT AccountStatus FROM UserAccount WHERE UserID = ${id}`)[0][0];
      const courseName = code => queryRows(`SELECT CourseName FROM Course WHERE CourseCode = '${code}'`)[0]?.[0];
      // Admin active: tạo/sửa môn, khóa/mở khóa user.
      const [course] = createCourse('P1');
      call(`CALL sp_Admin_UpdateCourse(1,${course},'Tên mới',4,1);`);
      assert.equal(courseName('FXT04P1'), 'Tên mới');
      const sv = createUser('STUDENT', 'p1');
      call(`CALL sp_Admin_SetAccountStatus(1,${sv},'LOCKED');`);
      assert.equal(status(sv), 'LOCKED');
      call(`CALL sp_Admin_SetAccountStatus(1,${sv},'ACTIVE');`);
      assert.equal(status(sv), 'ACTIVE');
      // Staff / Student không có quyền; trạng thái và dữ liệu giữ nguyên.
      for (const actor of [2, 3]) {
        expectSqlError(`CALL sp_Admin_CreateCourse(${actor},'FXT04P2','x',3,1,'LT',NULL);`, 'E_FORBIDDEN');
        expectSqlError(`CALL sp_Admin_UpdateCourse(${actor},${course},'Hack',9,1);`, 'E_FORBIDDEN');
        expectSqlError(`CALL sp_Admin_SetAccountStatus(${actor},${sv},'LOCKED');`, 'E_FORBIDDEN');
        expectSqlError(`CALL sp_Admin_CreateUser(${actor},'ADMIN','fxt04-hack@lms.test','H','Hack',NULL,NULL,NULL);`, 'E_FORBIDDEN');
      }
      assert.equal(courseName('FXT04P1'), 'Tên mới');
      assert.equal(courseName('FXT04P2'), undefined);
      assert.equal(status(sv), 'ACTIVE');
      assert.equal(count("SELECT COUNT(*) FROM UserAccount WHERE Email = 'fxt04-hack@lms.test'"), 0);
      // Admin bị khóa mất quyền ngay; mở khóa thì có lại.
      const adm = createUser('ADMIN', 'ad');
      call(`CALL sp_Admin_CreateCourse(${adm},'FXT04P3','x',3,1,'LT',NULL);`);
      call(`CALL sp_Admin_SetAccountStatus(1,${adm},'LOCKED');`);
      expectSqlError(`CALL sp_Admin_CreateCourse(${adm},'FXT04P4','x',3,1,'LT',NULL);`, 'E_FORBIDDEN');
      expectSqlError(`CALL sp_Admin_SetAccountStatus(${adm},${sv},'LOCKED');`, 'E_FORBIDDEN');
      call(`CALL sp_Admin_SetAccountStatus(1,${adm},'DISABLED');`);
      expectSqlError(`CALL sp_Admin_CreateCourse(${adm},'FXT04P4','x',3,1,'LT',NULL);`, 'E_FORBIDDEN');
      call(`CALL sp_Admin_SetAccountStatus(1,${adm},'ACTIVE');`);
      call(`CALL sp_Admin_CreateCourse(${adm},'FXT04P4','x',3,1,'LT',NULL);`);
      assert.equal(courseName('FXT04P4'), 'x');
      // Lỗi cụ thể: không tồn tại, trạng thái sai, tự khóa mình, actor không tồn tại/NULL.
      expectSqlError("CALL sp_Admin_SetAccountStatus(1,999999,'LOCKED');", 'E_NOT_FOUND');
      expectSqlError(`CALL sp_Admin_SetAccountStatus(1,${sv},'BANNED');`, 'E_INVALID_INPUT');
      expectSqlError('CALL sp_Admin_SetAccountStatus(1,1,\'LOCKED\');', 'E_INVALID_TRANSITION');
      expectSqlError(`CALL sp_Admin_SetAccountStatus(999999,${sv},'LOCKED');`, 'E_FORBIDDEN');
      expectSqlError(`CALL sp_Admin_SetAccountStatus(NULL,${sv},'LOCKED');`, 'E_FORBIDDEN');
      assert.equal(status(1), 'ACTIVE', 'Admin gốc phải còn ACTIVE');
    } finally { cleanupT04(); }
  },

  // TC44 · Runner và gói bàn giao chạy lại được
  TC44() {
    const root = fileURLToPath(new URL('../../', import.meta.url));
    // (1) .gitignore giữ secret ngoài gói nộp.
    const ignored = readFileSync(join(root, '.gitignore'), 'utf8').split(/\r?\n/);
    for (const entry of ['.env', 'local/', 'node_modules/', 'test-results/']) assert.ok(ignored.includes(entry), '.gitignore thiếu ' + entry);
    // (2) Không tệp nào của gói chứa giá trị secret trong .env của máy này.
    const env = parseEnv(readFileSync(join(root, '.env'), 'utf8'));
    const secrets = ['DB_ROOT_PASSWORD', 'DB_PASSWORD', 'SESSION_SECRET', 'DEMO_PASSWORD'].map(k => env[k]).filter(v => v && v.length >= 8);
    assert.ok(secrets.length >= 3, '.env thiếu secret: chạy node scripts/setup.mjs');
    const skip = /^(node_modules|\.git|local|test-results)([\\/]|$)|^\.env$|\.(png|jpe?g|gif|ico|zip|woff2?)$/;
    const leaks = [];
    for (const rel of readdirSync(root, { recursive: true })) {
      if (skip.test(rel) || !statSync(join(root, rel)).isFile()) continue;
      const body = readFileSync(join(root, rel), 'utf8');
      if (secrets.some(secret => body.includes(secret))) leaks.push(rel);
    }
    assert.deepEqual(leaks, [], 'Secret xuất hiện trong: ' + leaks.join(', '));
    // (3) Đủ SQL tác giả 5/5: mỗi dòng TV có họ tên, SQL và PR/commit.
    const rows = readFileSync(join(root, 'docs/contributions.md'), 'utf8').split('\n').filter(l => /^\| TV0[1-5] /.test(l))
      .map(l => l.split('|').slice(1, -1).map(c => c.trim()));
    assert.equal(rows.length, 5, 'contributions.md phải có 5 dòng TV01–TV05');
    const incomplete = rows.filter(r => !r[1] || !r[2] || !r[3]).map(r => r[0]);
    assert.deepEqual(incomplete, [], 'Thiếu họ tên/SQL/PR-commit của: ' + incomplete.join(', '));
    // (4) Báo cáo và README không còn TODO(T06).
    for (const file of ['README.md', 'docs/report/README.md', 'docs/rb-matrix.md'])
      assert.ok(!/TODO\(T0[16]\/TV01\)/.test(readFileSync(join(root, file), 'utf8')), file + ' còn TODO của TV01');
    // (5) Runner phản ánh lỗi bằng exit code: expected cố ý sai → mã 1 và nêu đúng TestID; expected đúng → mã 0.
    const dir = mkdtempSync(join(tmpdir(), 'lms-tc44-'));
    const wrong = join(dir, 'tables.json');
    writeFileSync(wrong, JSON.stringify([...expectedTables, 'BangKhongTonTai']));
    const run = extra => spawnSync(process.execPath, [join(root, 'tests/sql/run.mjs'), 'TC01'], { cwd: root, encoding: 'utf8', env: { ...process.env, ...extra } });
    const bad = run({ LMS_EXPECTED_TABLES: wrong });
    assert.equal(bad.status, 1, 'Runner phải trả mã 1 khi expected sai: ' + bad.stdout + bad.stderr);
    assert.match(bad.stdout, /FAIL\s+TC01/);
    assert.match(bad.stdout, /BangKhongTonTai/);
    const good = run({});
    assert.equal(good.status, 0, 'Runner phải trả mã 0 khi expected đúng: ' + good.stdout + good.stderr);
    assert.match(good.stdout, /PASS\s+TC01/);
  }
};
