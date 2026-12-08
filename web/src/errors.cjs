const { InputError } = require('./input.cjs');
const taskFiles = {
  T03: 'db/02_routines_enrollment.sql', T08: 'db/02_routines_enrollment.sql', T09: 'db/02_routines_enrollment.sql',
  T14: 'db/03_routines_reports.sql', T15: 'db/03_routines_reports.sql',
  T19: 'db/04_triggers.sql', T20: 'db/04_triggers.sql', T25: 'db/05_functions.sql', T26: 'db/05_functions.sql',
  T10: 'db/06_workflows.sql', T27: 'db/06_workflows.sql'
};
const messages = {
  E_FORBIDDEN: [403, 'Tài khoản không có quyền thực hiện thao tác này.'],
  E_NOT_FOUND: [404, 'Không tìm thấy bản ghi đã chọn.'],
  E_ASSIGN_INSTRUCTOR: [409, 'Hãy phân công giảng viên cho lớp trước khi thêm nội dung.'],
  E_INVALID_INPUT: [422, 'Tham số không hợp lệ. Kiểm tra mã và giá trị đã nhập.'],
  E_CAPACITY_FULL: [409, 'Lớp đã hết chỗ. Hãy chọn nhóm lớp khác.'],
  E_DUPLICATE_ENROLLMENT: [409, 'Sinh viên đã ghi danh vào lớp này.'],
  E_DELETE_HAS_HISTORY: [409, 'Ghi danh đã có lịch sử học tập và không thể xóa.'],
  E_RECORD_HAS_HISTORY: [409, 'Thao tác sẽ ảnh hưởng đến lịch sử học tập đã ghi nhận.'],
  E_SUBMISSION_NOT_OPEN: [409, 'Bài tập chưa mở để nhận bài.'],
  E_LATE_NOT_ALLOWED: [409, 'Đã hết hạn và bài tập không cho nộp muộn.'],
  E_ATTEMPT_LIMIT: [409, 'Đã đạt giới hạn số lần nộp.'],
  E_SCORE_RANGE: [422, 'Điểm nằm ngoài khoảng từ 0 đến điểm tối đa.'],
  E_INVALID_TRANSITION: [409, 'Không thể chuyển sang trạng thái đã chọn.'],
  E_SCHEDULE_CONFLICT: [409, 'Trùng lịch học của giảng viên hoặc trùng phòng trong cùng học kỳ.'],
  E_ALREADY_ASSIGNED: [409, 'Lớp đã có giảng viên phụ trách chính.'],
  E_THEORY_REQUIRED: [409, 'Mỗi môn học phải có đúng một thành phần lý thuyết.'],
  E_DUPLICATE_COMPONENT: [409, 'Môn học đã có thành phần cùng loại.'],
  E_ISA_VIOLATION: [409, 'Bản ghi phải thuộc đúng một loại (không được thiếu hoặc trùng loại).'],
  E_FACULTY_MISMATCH: [409, 'Trưởng khoa phải là cán bộ công tác tại chính khoa đó.'],
  E_ALREADY_HEAD: [409, 'Cán bộ này đã là trưởng khoa của một khoa khác.']
};
function publicError(error) {
  if (error instanceof InputError) return { status: error.status, message: error.message };
  if (error.sqlState === '45000') {
    const value = error.sqlMessage || '';
    const [, task, object] = /^TODO:(T\d\d):([A-Za-z_0-9]+)$/.exec(value) || [];
    if (task && taskFiles[task]) return { status: 501, message: object + ' chờ ' + task + ' trong ' + taskFiles[task] + '.' };
    const code = value.split(':', 1)[0];
    const [status, message] = Object.hasOwn(messages, code) ? messages[code] : [422, 'Dữ liệu không thỏa quy tắc nghiệp vụ.'];
    return { status, message: message + (/^E_[A-Z_]+$/.test(code) ? ' (' + code + ')' : '') };
  }
  if (error.code === 'ER_ROW_IS_REFERENCED_2') return { status: 409, message: 'Bản ghi đang được sử dụng trong dữ liệu liên quan.' };
  if (error.code === 'ER_NO_REFERENCED_ROW_2') return { status: 422, message: 'Mã liên kết không tồn tại.' };
  if (error.code === 'ER_DUP_ENTRY') return { status: 409, message: 'Giá trị đã có trong hệ thống.' };
  if (error.code === 'ER_CHECK_CONSTRAINT_VIOLATED') return { status: 422, message: 'Dữ liệu ngoài phạm vi cho phép.' };
  if (['ECONNREFUSED', 'ENOTFOUND','ETIMEDOUT','ER_ACCESS_DENIED_ERROR','PROTOCOL_CONNECTION_LOST'].includes(error.code)) {
    return { status: 503, message: 'Chưa kết nối được MySQL. Kiểm tra docker compose ps và cấu hình kết nối.' };
  }
  return { status: 500, message: 'Có lỗi khi xử lý yêu cầu. Xem log của web để kiểm tra.' };
}
module.exports = { publicError };
