# Báo cáo kỹ thuật LMS BTL2

## Mô hình dữ liệu

MySQL lưu 24 bảng cho tài khoản, tổ chức lớp, ghi danh, nội dung, bài nộp, quiz và điểm. `SectionGroup` và `SectionGroupMember` ghép lớp lý thuyết với lớp thực hành. `Enrollment.GroupID` lưu nhóm đã đăng ký, đồng thời khóa ngoại ghép xác nhận lớp thuộc nhóm.

Khóa chính, khóa ngoại, `UNIQUE` và `CHECK` bảo vệ dữ liệu cơ bản. Ví dụ, khóa ngoại ghép của `Faculty(HeadID, FacultyID)` đảm bảo trưởng khoa là giảng viên thuộc chính khoa đó. Việc tạo tài khoản hoặc hoạt động đánh giá ghi bản ghi cha và subtype trong cùng một giao dịch. Hai view đối soát `v_ISA_Violations` và `v_Course_MissingTheory` giúp kiểm tra tính nhất quán.

## Xử lý nghiệp vụ

| Luồng | Cách triển khai | Kiểm thử |
|---|---|---|
| Ghi danh | Khóa các lớp của nhóm trước khi kiểm sĩ số. Tạo, chuyển trạng thái hoặc xóa ghi danh cả nhóm trong một giao dịch. Giữ ghi danh đã có lịch sử học tập. | TC11–TC17, TC38, TC42 |
| Nộp bài | Kiểm đúng lớp, giờ mở, hạn nộp và số lượt. Bài nộp và metadata tệp được ghi cùng giao dịch. Trigger đối soát bộ đếm theo từng dòng bài nộp. | TC23–TC33, TC39 |
| Quiz và phản hồi | Kiểm thời gian, thời lượng, lượt làm quiz và quyền ghi. Phản hồi cha và con thuộc cùng bài, chuỗi phản hồi không có vòng. | TC34, TC35 |
| Chấm và công bố | Chỉ giảng viên chính được chấm lượt `SUBMITTED` hiện hành. Điểm trên Submission và Grade được cập nhật cùng giao dịch. | TC37, TC39, TC40 |
| Truy vấn và thống kê | Procedure lọc ghi danh và tổng hợp sĩ số. Hàm thống kê tính phần trăm điểm công bố và tỷ lệ nộp trễ. | TC18–TC22, TC43 |
| Tài khoản và danh mục | Session xác định actor. Procedure kiểm tra quyền và trạng thái tài khoản trước khi ghi. Tài khoản vô hiệu hóa vẫn giữ liên kết với lịch sử. | TC10, TC41 và bộ HTTP |

Tài khoản MySQL của web chỉ đọc `v_Login` và chạy procedure. Tham số truy vấn được truyền qua placeholder. Với thay đổi dữ liệu, procedure kiểm tra quyền trong DB và rollback khi gặp lỗi. Các quyết định triển khai nằm trong [ma trận ràng buộc](../rb-matrix.md).

## Kịch bản minh họa

1. Admin mở **Ghi danh** và lọc lớp `101`, MSSV `DEMO03`, trạng thái `ACTIVE`. Tìm ghi danh `701`.
2. Mở **Báo cáo** và lọc học kỳ `1`. Với dữ liệu mới cài, ngưỡng sĩ số `2` giữ lớp `L01`, ngưỡng `3` trả danh sách rỗng.
3. Sinh viên mở bài `501`, gửi tệp theo URL HTTPS và xem lịch sử. Giảng viên mở tab **Bài nộp** của lớp tương ứng để chấm và công bố.
4. Chạy `node scripts/db.mjs demo` để đối chiếu bộ đếm trước khi nộp, sau khi nộp và sau khi xóa. Giao dịch demo rollback khi kết thúc. Truy vấn cuối sẽ trả 0 bài lệch bộ đếm trên dữ liệu nhất quán.

Để tái lập kết quả, chạy bộ [kiểm thử](../../tests/README.md) trên DB mới. Báo cáo SQL do runner sinh chứa mã ca, kết quả, phiên bản MySQL và commit.
