import { pending } from './harness.mjs';

export default {
  // TC11 · Ghi danh nhóm hợp lệ
  TC11() {
    // TODO(T08/TV02) CALL sp_Enrollment_Insert với nhóm cùng môn/học kỳ còn chỗ.
    // Mong đợi: Tạo đủ Enrollment các thành phần trong 1 transaction; trả ID đúng.
    pending('TC11');
  },

  // TC12 · Trùng ghi danh hoặc nhóm sai
  TC12() {
    // TODO(T08/TV02) Ghi danh lại cùng nhóm; chọn group không tồn tại/sai học kỳ; tài khoản khóa.
    // Mong đợi: Lỗi cụ thể; không thêm hàng, không tạo nhóm dở.
    pending('TC12');
  },

  // TC13 · Tranh chỗ cuối bằng hai kết nối
  TC13() {
    // TODO(T12/TV02) Fixture Capacity còn 1 chỗ; hai session cùng CALL ghi danh; chạy cả đường reactivate.
    // Mong đợi: Chỉ một session chiếm chỗ; tổng đang học ≤Capacity; rollback không mất chỗ.
    pending('TC13');
  },

  // TC14 · Một lớp trong nhóm đầy phải rollback cả nhóm
  TC14() {
    // TODO(T08/TV02) Nhóm THEORY còn chỗ/PRACTICE đầy; CALL insert.
    // Mong đợi: Không có Enrollment lẻ ở THEORY hoặc PRACTICE.
    pending('TC14');
  },

  // TC15 · Cập nhật trạng thái và kích hoạt lại
  TC15() {
    // TODO(T09/TV02) Rút nhóm theo policy; reactivate lúc đầy; thử chuyển trạng thái không hợp lệ.
    // Mong đợi: Chuyển hợp lệ đồng bộ nhóm; reactivate đầy bị chặn; giữ lịch sử kết quả.
    pending('TC15');
  },

  // TC26 · AttemptNo và MaxAttempts khi nộp đồng thời
  TC26() {
    // TODO(T10/TV02) Nộp lần 1/2, limit 2, thử lần3; MaxAttempts NULL; hai kết nối cùng nộp.
    // Mong đợi: Giữ lịch sử; thứ tự tăng 1; không trùng, không vượt limit kể cả concurrent.
    pending('TC26');
  },

  // TC27 · File lỗi làm rollback toàn bộ bài nộp
  TC27() {
    // TODO(T10/TV02) Gọi nộp có 2 file, file thứ 2 vi phạm metadata/FK/size; đối chiếu trước/sau.
    // Mong đợi: Không còn Submission hoặc SubmissionFile ghi dở; counter không tăng sai.
    pending('TC27');
  },

  // TC38 · Web CRUD gọi stored procedure thật
  TC38() {
    // TODO(T11/TV02) Tạo/sửa/xóa từ UI; search; xem route/query log và SELECT kiểm DB sau reload.
    // Mong đợi: Cả 3 thao tác gọi procedure 2.1; danh sách dùng procedure 2.3; không mock hoặc DML thay thế.
    pending('TC38');
  },

  // TC42 · Đăng ký nhóm và chính sách điểm chung đã chốt
  TC42() {
    // TODO(T07/TV02) Sau G0 tạo nhóm THEORY/PRACTICE đúng cấu trúc; đăng ký/rút; đối chiếu trọng số và tổng hợp theo chính sách.
    // Mong đợi: Không nhóm sai môn/học kỳ; transaction atomic; chỉ báo đã đủ RB04 khi quy tắc điểm chung đã hiện thực.
    pending('TC42');
  }
};
