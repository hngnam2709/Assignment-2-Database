import { assert, queryRows, pending } from './harness.mjs';
import { readFileSync } from 'node:fs';
const expectedTables = JSON.parse(readFileSync(new URL('./tables.json', import.meta.url), 'utf8'));

export default {
  // TC01 · Đủ bảng và dựng DB từ đầu
  TC01() {
    const names = queryRows("SELECT TABLE_NAME FROM INFORMATION_SCHEMA.TABLES WHERE TABLE_SCHEMA=DATABASE() AND TABLE_TYPE='BASE TABLE'").flat();
    assert.deepEqual(expectedTables.filter(t => !names.includes(t)), [], 'Thiếu bảng theo mapping');
    const kinds = queryRows("SELECT DISTINCT CONSTRAINT_TYPE FROM INFORMATION_SCHEMA.TABLE_CONSTRAINTS WHERE TABLE_SCHEMA=DATABASE()").flat();
    for (const kind of ['PRIMARY KEY','FOREIGN KEY','UNIQUE','CHECK']) assert.ok(kinds.includes(kind), 'Thiếu ' + kind);
    const heads = queryRows("SELECT REFERENCED_TABLE_NAME FROM INFORMATION_SCHEMA.KEY_COLUMN_USAGE WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='Faculty' AND COLUMN_NAME='HeadID' AND REFERENCED_TABLE_NAME='Staff'");
    assert.equal(heads.length, 1, 'Thiếu FK Faculty.HeadID → Staff');
  },

  // TC03 · Chặn khóa trùng và FK mồ côi
  TC03() {
    // TODO(T02/TV01) INSERT trùng PK/StudentCode/(StudentID,SectionID); INSERT FK không tồn tại.
    // Mong đợi: DB từ chối đúng constraint; dữ liệu gốc không đổi.
    pending('TC03');
  },

  // TC04 · CHECK kiểm miền và mốc thời gian
  TC04() {
    // TODO(T02/TV01) Thử Capacity=0, MaxScore<=0, duration<=0, MaxAttempts<=0, Open>=Due, Started>Finished.
    // Mong đợi: Các vi phạm một dòng bị CHECK/NOT NULL chặn, không cần trigger thay thế.
    pending('TC04');
  },

  // TC05 · ISA total và disjoint
  TC05() {
    // TODO(T04/TV01) Tạo user/assessment qua procedure; thử gắn hai subtype, subtype sai loại, bỏ parent chưa có subtype.
    // Mong đợi: Không có trạng thái cuối vi phạm; transaction lỗi rollback cả cha/con.
    pending('TC05');
  },

  // TC06 · Trưởng khoa phải cùng khoa
  TC06() {
    // TODO(T04/TV01) Gán HeadID của Staff khoa khác; cho một Staff đứng đầu hai khoa; chuyển FacultyID của trưởng khoa.
    // Mong đợi: Sai khoa/đứng đầu hai khoa bị chặn; ca hợp lệ thành công.
    pending('TC06');
  },

  // TC07 · Đúng một THEORY cho mỗi Course
  TC07() {
    // TODO(T04/TV01) Tạo môn+THEORY; thêm THEORY thứ hai; xóa/đổi THEORY cuối; thử tạo PRACTICE lặp.
    // Mong đợi: Không trùng loại; mỗi môn hoàn tất có đúng 1 THEORY; không còn parent thiếu bắt buộc.
    pending('TC07');
  },

  // TC08 · Không trùng lịch giảng viên hoặc phòng
  TC08() {
    // TODO(T04/TV01) Hai lớp cùng ngày/học kỳ có giao giờ; thử giáp ranh End=Start và UPDATE đổi phòng/teacher.
    // Mong đợi: Giao khoảng bị chặn theo chính sách; giáp ranh hợp lệ; ngoại lệ chỉ có khi đã mô hình hóa.
    pending('TC08');
  },

  // TC09 · Hai giảng viên giành một lớp
  TC09() {
    // TODO(T04/TV01) Hai kết nối đồng thời nhận cùng lớp chưa có PrimaryInstructor.
    // Mong đợi: Chỉ một người thành công; lớp không bị ghi đè phụ trách ngoài quy trình.
    pending('TC09');
  },

  // TC10 · Khóa tài khoản giữa phiên
  TC10() {
    // TODO(T05/TV01) Đăng nhập active, khóa user rồi gọi lại route nộp/chấm/ghi danh bằng phiên cũ.
    // Mong đợi: Yêu cầu bảo vệ bị từ chối; không phát sinh dữ liệu.
    pending('TC10');
  },

  // TC16 · Xóa ghi danh nhầm chưa có lịch sử
  TC16() {
    // TODO(T03/TV01) Admin active xóa fixture nhóm chưa có Submission/QuizAttempt/Grade.
    // Mong đợi: Xóa đúng phạm vi nhóm atomic, trả kết quả rõ; FK không mồ côi.
    pending('TC16');
  },

  // TC17 · Không xóa được ghi danh có lịch sử
  TC17() {
    // TODO(T03/TV01) Tạo lần lượt submission/quizattempt/grade; CALL delete; thử actor không phải Admin.
    // Mong đợi: E_DELETE_HAS_HISTORY hoặc E_FORBIDDEN; dữ liệu trước/sau giữ nguyên.
    pending('TC17');
  },

  // TC41 · Quyền Admin quản lý tài khoản và môn
  TC41() {
    // TODO(T04/TV01) Admin active/locked, Staff/Student thử tạo/sửa môn và khóa/mở khóa user.
    // Mong đợi: Chỉ Admin active được phép; lỗi cụ thể; không dựa ẩn nút UI.
    pending('TC41');
  },

  // TC44 · Runner và gói bàn giao chạy lại được
  TC44() {
    // TODO(T06/TV01) Máy/DB sạch chạy README và suite; cố ý đổi một expected trong fixture test để kiểm runner.
    // Mong đợi: Exit code phản ánh lỗi; log đủ TestID/commit; gói không secret; đủ SQL tác giả 5/5.
    pending('TC44');
  }
};
