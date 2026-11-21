# Sổ quyết định và 18 ràng buộc

Trong cột bằng chứng nhóm điền commit/test sau khi chạy. Các chọn lựa dưới đây giúp mọi file dùng chung chữ ký và fixture.

| Mục G0 | Phương án dùng trong starter | Phần cần chốt |
|---|---|---|
| D01 | Assignment.SubmissionCount đếm số dòng Submission, kể cả draft và từng lần nộp lại | TV04 hoàn thiện trigger INSERT/DELETE/UPDATE khi đổi cha, đối chiếu COUNT |
| D02 | SectionGroup, SectionGroupMember và Enrollment.GroupID lưu đúng nhóm đã đăng ký | TV01/02 xác nhận ghép LT/TH, môn bắt buộc thực hành, trọng số tổng kết chung |
| D03 | UserAccount.PasswordHash với scrypt. ActorID từ session đã xác thực | TV01 kiểm luồng khóa/mở tài khoản và các phiên đang hoạt động |
| D04 | Mỗi subtype có khóa chính kiêm FK vào cha. v_Login chỉ nhận user thuộc đúng một subtype | TV01 bổ sung bảo đảm tổng và rời nhau ở cả UserAccount và Assessment |
| D05 | Fixture dùng sức chứa/lịch bình thường | TV02 thống nhất cách lưu và cấp quyền ngoại lệ sĩ số hoặc phòng/lịch học chung |
| D06 | Điểm công bố nằm ở Grade | TV05 chốt cách chọn lần nộp và đồng bộ điểm Submission/QuizAttempt trong cùng transaction |

| RB | Điều phải bảo toàn | Nơi hoàn thiện | Test |
|---|---|---|---|
| 01 | Active mới dùng được chức năng bảo vệ | auth.cjs, quyền actor trong SQL | TC10 |
| 02 | Lớp có tối đa một giảng viên chính, không nhận đè lúc tranh lớp | 01, 04, 06 | TC09 |
| 03 | Không vượt Capacity trừ ngoại lệ hợp lệ, kể cả ghi danh lại | 02, transaction hai session | TC13, TC15 |
| 04 | Nhóm lớp cùng môn/học kỳ, ghi danh nguyên nhóm, tổng kết chung | 01, 02, 06 và D02 | TC11, TC14, TC42 |
| 05 | Không trùng giờ giảng viên/phòng, xử lý ngoại lệ học chung | 04, 06 và D05 | TC08 |
| 06 | Đúng một THEORY và tối đa một PRACTICE | UNIQUE và routine/trigger ở 01, 04, 06 | TC07 |
| 07 | Chỉ Admin active quản lý tài khoản | 06, auth.cjs | TC41 |
| 08 | Chỉ Admin active tạo/sửa môn học | 06, auth.cjs | TC41 |
| 09 | Sinh viên active và đang học đúng lớp mới được nộp/làm quiz | 04, 06 | TC23, TC34 |
| 10 | Nộp từ thời điểm mở, sau hạn cần AllowLate | 04 | TC24, TC25, TC33 |
| 11 | AttemptNo từ 1 tăng từng lần, không vượt giới hạn và không mất lịch sử | UNIQUE ở 01, transaction/trigger ở 04, 06 | TC26 |
| 12 | Score trong [0, MaxScore], kiểm cả khi giảm MaxScore | 01, 04, 06 | TC28 |
| 13 | Đúng giảng viên phụ trách mới được chấm | 06 và learning.cjs | TC37, TC39 |
| 14 | Khung thời gian, thời lượng quiz, thứ tự mốc attempt | 01, 04 | TC04, TC34 |
| 15 | Ghi danh và hoạt động cùng lớp, không withdrawn, một Grade cho mỗi cặp | 01, 04, 06 | TC37 |
| 16 | Phản hồi cùng bài, đúng tác giả, chuỗi cha không có vòng | 04, 06 | TC35 |
| 17 | Người đăng tài liệu phụ trách tất cả lớp chia sẻ | 04 | TC36 |
| 18 | Một trưởng khoa duy nhất, công tác đúng khoa này | UNIQUE/FK ở 01 và trigger 04 | TC06 |

Các số 01–06 chỉ file SQL tương ứng trong thư mục `db/`. Với điều kiện trên một hàng, ưu tiên `CHECK / NOT NULL / UNIQUE / FK`. Với quy tắc liên bảng, liệt kê các DML có thể gây vi phạm ở cả bảng con và bảng cha.
