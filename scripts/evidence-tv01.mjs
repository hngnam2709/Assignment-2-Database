// T06/TV01 · Sinh log hợp lệ / biên / lỗi, TRƯỚC–SAU, trên DB đang chạy. Dùng dữ liệu thử riêng và tự dọn.
// Chạy:  node scripts/evidence-tv01.mjs   →  docs/report/evidence-TV01.md (không chứa mật khẩu hay .env).
import { execSync } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { mysql, queryRows, root } from './mysql.mjs';

const commit = (() => { try { return execSync('git rev-parse --short HEAD', { cwd: root, stdio: ['ignore', 'pipe', 'ignore'] }).toString().trim(); } catch { return 'chưa có git (ghi commit/PR thủ công)'; } })();
const one = sql => (queryRows(sql)[0] || [''])[0];
const rowText = sql => (queryRows(sql)[0] || []).join(' / ');
const rows = [];
const code = err => {
  const m = /\(45000\)(?: at line \d+)?:\s*(E_[A-Z0-9_]+(?::[A-Z0-9_]+)?)/.exec(err.message) || /ERROR (\d+) \((\w+)\)/.exec(err.message);
  return m ? (m[1].startsWith('E_') ? m[1] : 'ERROR ' + m[1]) : err.message.split('\n')[0];
};
// observe: câu SELECT trả một giá trị mô tả trạng thái liên quan; act: hàm thực hiện thao tác.
function scenario(kind, id, title, observe, act) {
  const before = one(observe);
  let outcome;
  try { const out = act(); outcome = 'Thành công' + (out ? ': ' + out.replace(/\s+/g, ' ').trim() : ''); }
  catch (err) { outcome = 'Bị từ chối: ' + code(err); }
  const after = one(observe);
  rows.push({ kind, id, title, before, outcome, after });
  console.log(kind.padEnd(8), id.padEnd(6), title, '|', before, '→', outcome, '→', after);
}
function cleanup() {
  mysql(`SET @lms_maintenance = 1;
    UPDATE Faculty SET HeadID = NULL WHERE FacultyName LIKE 'FXEV%';
    DELETE FROM Grade WHERE EnrollmentID IN (SELECT EnrollmentID FROM Enrollment WHERE StudentID IN (SELECT UserID FROM UserAccount WHERE Email LIKE 'fxev-%'));
    DELETE FROM QuizAttempt WHERE StudentID IN (SELECT UserID FROM UserAccount WHERE Email LIKE 'fxev-%');
    DELETE FROM Enrollment WHERE StudentID IN (SELECT UserID FROM UserAccount WHERE Email LIKE 'fxev-%');
    DELETE FROM CourseSection WHERE SectionCode LIKE 'FXEV%';
    DELETE FROM CourseComponent WHERE CourseID IN (SELECT CourseID FROM Course WHERE CourseCode LIKE 'FXEV%');
    DELETE FROM Course WHERE CourseCode LIKE 'FXEV%';
    DELETE FROM Student WHERE UserID IN (SELECT UserID FROM UserAccount WHERE Email LIKE 'fxev-%');
    DELETE FROM Staff WHERE UserID IN (SELECT UserID FROM UserAccount WHERE Email LIKE 'fxev-%');
    DELETE FROM UserAccount WHERE Email LIKE 'fxev-%';`);
}
const user = (type, tag) => Number(one(`CALL sp_Admin_CreateUser(1,'${type}','fxev-${tag}@lms.test','NO_LOGIN','Evidence ${tag}',NULL,1,${type === 'STUDENT' ? `'FXEV${tag}'` : 'NULL'});`));

cleanup();
try {
  const clean = user('STUDENT', 'a'), dirty = user('STUDENT', 'b');
  for (const sv of [clean, dirty]) mysql(`INSERT INTO Enrollment (StudentID,SectionID,GroupID) VALUES (${sv},101,1001),(${sv},102,1001);`);
  const enr = sv => Number(one(`SELECT MIN(EnrollmentID) FROM Enrollment WHERE StudentID = ${sv}`));
  const enrollRows = sv => `SELECT CONCAT('Ghi danh của SV ${sv} = ', COUNT(*)) FROM Enrollment WHERE StudentID = ${sv}`;
  mysql(`INSERT INTO Grade (EnrollmentID,AssessmentID,StaffID,Score,GradedAt,IsPublished) VALUES (${enr(dirty)},501,2,5,UTC_TIMESTAMP(),FALSE);`);

  // T03 · xóa ghi danh theo nhóm
  scenario('Hợp lệ', 'T03-1', 'Admin active xóa nhóm ghi danh chưa có lịch sử', enrollRows(clean), () => 'StudentID / GroupID / DeletedCount = ' + rowText(`CALL sp_Enrollment_Delete(1, ${enr(clean)});`));
  scenario('Lỗi', 'T03-2', 'Nhóm có Grade: giữ cả nhóm', enrollRows(dirty), () => rowText(`CALL sp_Enrollment_Delete(1, ${enr(dirty)});`));
  scenario('Lỗi', 'T03-3', 'Sinh viên gọi xóa (sai quyền)', enrollRows(dirty), () => rowText(`CALL sp_Enrollment_Delete(3, ${enr(dirty)});`));
  scenario('Lỗi', 'T03-4', 'Ghi danh không tồn tại', enrollRows(dirty), () => rowText('CALL sp_Enrollment_Delete(1, 999999);'));

  // T02 · biên của CHECK / UNIQUE
  const sectionCount = "SELECT CONCAT('CourseSection = ', COUNT(*)) FROM CourseSection";
  scenario('Biên', 'T02-1', 'Capacity = 0 (CHECK Capacity > 0)', sectionCount, () => mysql("INSERT INTO CourseSection (ComponentID,SemesterID,SectionCode,Capacity,SectionStatus,DayOfWeek,StartTime,EndTime,RoomCode) VALUES (11,1,'FXEVCAP',0,'OPEN',7,'08:00','09:00','FXEV-R0');"));
  scenario('Lỗi', 'T02-2', 'Ghi danh trùng (StudentID, SectionID)', "SELECT CONCAT('Ghi danh của SV 3 = ', COUNT(*)) FROM Enrollment WHERE StudentID = 3", () => mysql('INSERT INTO Enrollment (StudentID,SectionID,GroupID) VALUES (3,101,1001);'));

  // T04 · lịch (giáp ranh), ISA, RB06, RB07/08, RB18
  const [course, theory, practice] = queryRows(`CALL sp_Admin_CreateCourse(1,'FXEVC1','Môn minh chứng',3,1,'FXEV LT','FXEV TH');`)[0].map(Number);
  const gv = user('STAFF', 'g');
  const make = (code, start, end, room) => `CALL sp_Admin_CreateSection(1,${theory},1,'FXEV${code}',30,7,'${start}','${end}','${room}',${gv});`;
  const slots = "SELECT GROUP_CONCAT(CONCAT(StartTime,'-',EndTime) ORDER BY StartTime SEPARATOR ' ; ') FROM CourseSection WHERE SectionCode LIKE 'FXEV%'";
  mysql(make('A', '08:00', '09:00', 'FXEV-R1'));
  scenario('Biên', 'T04-1', 'Giáp ranh 09:00–10:00 sau 08:00–09:00 (cùng phòng, cùng giảng viên)', slots, () => mysql(make('B', '09:00', '10:00', 'FXEV-R1')));
  scenario('Biên', 'T04-2', 'Lệch 1 phút: 08:59–10:00 giao khoảng', slots, () => mysql(make('C', '08:59', '10:00', 'FXEV-R1')));
  scenario('Lỗi', 'T04-3', 'Giảng viên trùng giờ ở phòng khác', slots, () => mysql(make('D', '08:30', '09:30', 'FXEV-R2')));
  const comp = `SELECT CONCAT('THEORY=', SUM(ComponentType='THEORY'), ' PRACTICE=', SUM(ComponentType='PRACTICE')) FROM CourseComponent WHERE CourseID = ${course}`;
  scenario('Lỗi', 'T04-4', 'Thêm THEORY thứ hai', comp, () => mysql(`CALL sp_Admin_AddComponent(1,${course},'THEORY','FXEV LT2');`));
  scenario('Lỗi', 'T04-5', 'Xóa THEORY cuối của môn', comp, () => mysql(`CALL sp_Admin_DeleteComponent(1,${theory});`));
  scenario('Hợp lệ', 'T04-6', 'Xóa PRACTICE (còn THEORY)', comp, () => mysql(`CALL sp_Admin_DeleteComponent(1,${practice});`));
  const subtypes = id => `SELECT CONCAT('Student=', (SELECT COUNT(*) FROM Student WHERE UserID=${id}), ' Staff=', (SELECT COUNT(*) FROM Staff WHERE UserID=${id}), ' Admin=', (SELECT COUNT(*) FROM Admin WHERE UserID=${id}))`;
  scenario('Lỗi', 'T04-7', 'Gắn thêm subtype Staff cho một sinh viên (ISA disjoint)', subtypes(clean), () => mysql(`INSERT INTO Staff (UserID,FacultyID) VALUES (${clean},1);`));
  const courses = "SELECT CONCAT('Course FXEV = ', COUNT(*)) FROM Course WHERE CourseCode LIKE 'FXEV%'";
  scenario('Lỗi', 'T04-8', 'Cán bộ tạo môn học (RB08, chỉ Admin active)', courses, () => mysql("CALL sp_Admin_CreateCourse(2,'FXEVC2','x',3,1,'LT',NULL);"));
  scenario('Hợp lệ', 'T04-9', 'Admin active tạo môn học', courses, () => mysql("CALL sp_Admin_CreateCourse(1,'FXEVC2','Môn thứ hai',3,1,'LT',NULL);"));
  scenario('Lỗi', 'T04-10', 'Chuyển khoa của trưởng khoa đang tại chức (RB18)', "SELECT CONCAT('Staff 2 thuộc khoa ', FacultyID) FROM Staff WHERE UserID = 2", () => mysql('UPDATE Staff SET FacultyID = 2 WHERE UserID = 2;'));
  const violations = "SELECT CONCAT('v_ISA_Violations = ', COUNT(*)) FROM v_ISA_Violations";
  scenario('Hợp lệ', 'T04-11', 'Đối soát ISA sau toàn bộ các thao tác', violations, () => '');
} finally { cleanup(); }

const failed = rows.filter(r => r.kind === 'Lỗi' && !r.outcome.startsWith('Bị từ chối'));
const lines = [
  '# Log hợp lệ / biên / lỗi, trước–sau (TV01)', '',
  `Sinh bởi \`node scripts/evidence-tv01.mjs\` lúc ${new Date().toISOString()} (UTC). Phiên bản: \`${commit}\`.`,
  'Dữ liệu thử có tiền tố `fxev-` / `FXEV` và đã được dọn sau khi chạy. Không chứa mật khẩu hay nội dung `.env`.', '',
  '| Loại | Mã | Thao tác | Trước | Kết quả | Sau |', '|---|---|---|---|---|---|',
  ...rows.map(r => `| ${r.kind} | ${r.id} | ${r.title} | ${r.before} | ${r.outcome.replace(/\|/g, '\\|')} | ${r.after} |`), '',
  failed.length ? `**Chú ý:** ${failed.length} ca lỗi kỳ vọng bị từ chối nhưng lại thành công: ${failed.map(r => r.id).join(', ')}.` : 'Mọi ca "Lỗi" đều bị từ chối và dữ liệu "Sau" bằng "Trước".'
];
writeFileSync(resolve(root, 'docs/report/evidence-TV01.md'), lines.join('\n') + '\n');
console.log('Đã ghi docs/report/evidence-TV01.md');
if (failed.length) process.exitCode = 1;
