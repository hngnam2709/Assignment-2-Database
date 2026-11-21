import { pending } from './harness.mjs';

export default {
  // TC20 · Tính trung bình điểm đã công bố
  TC20() {
    // TODO(T25/TV05) Fixture Grade 5/10 và 15/20 đã công bố, thêm điểm chưa công bố.
    // Mong đợi: Trả 62.5%; loại điểm chưa công bố; trong function có cursor, query, IF/LOOP.
    pending('TC20');
  },

  // TC21 · Tính tỷ lệ nộp trễ đúng mẫu số
  TC21() {
    // TODO(T26/TV05) Ba lần đã nộp đúng lớp, 1 trễ; thêm draft và bài lớp khác.
    // Mong đợi: Trả xấp xỉ 33.33% theo làm tròn đã chốt; bỏ draft/lớp khác; có cursor/IF/LOOP/query.
    pending('TC21');
  },

  // TC22 · Hai hàm xử lý input sai và dữ liệu rỗng
  TC22() {
    // TODO(T25/TV05) Gọi mỗi function với NULL/ID không tồn tại/không có điểm hoặc bài; thêm điểm 0.
    // Mong đợi: Input sai có lỗi nghĩa; không có dữ liệu trả NULL; 0 là điểm/tỷ lệ hợp lệ.
    pending('TC22');
  },

  // TC37 · Chấm đúng quyền và đồng bộ Grade
  TC37() {
    // TODO(T27/TV05) Teacher đúng/sai lớp, Student/Admin thử chấm; enrollment sai lớp/withdrawn; ghi rồi sửa điểm.
    // Mong đợi: Chỉ teacher active phụ trách nhận; Grade unique đúng lớp; rollback giữ điểm nhất quán.
    pending('TC37');
  },

  // TC40 · Luồng E2E từ dữ liệu sạch
  TC40() {
    // TODO(T30/TV05) Cài sạch → ghi danh → nộp hai lần → chấm → công bố → lọc báo cáo → thử xóa có lịch sử.
    // Mong đợi: Tất cả dùng cùng DB thật; dữ liệu/điểm/counter khớp; xóa sai bị chặn; log gắn commit.
    pending('TC40');
  }
};
