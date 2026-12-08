# Ràng buộc và quyết định thiết kế

## Chính sách áp dụng

| Mã | Quy tắc | Ca kiểm thử |
|---|---|---|
| D01 | `Assignment.SubmissionCount` đếm tất cả dòng Submission, gồm nháp và các lượt nộp lại. Trigger cập nhật khi thêm, xóa hoặc chuyển bài tập. | TC29–TC33 |
| D02 | Một nhóm gồm đúng một lớp lý thuyết và tối đa một lớp thực hành cùng môn, học kỳ. Ghi danh và đổi trạng thái theo cả nhóm. Ghi danh có điểm, bài nộp hoặc lượt quiz được giữ lại. | TC11–TC17, TC42 |
| D03 | Mật khẩu lưu dạng scrypt. Actor lấy từ session, được kiểm tra lại ở mỗi yêu cầu. Tài khoản chuyển khỏi `ACTIVE` mất quyền truy cập ngay tại yêu cầu kế tiếp. | TC10, TC41 |
| D04 | Mỗi tài khoản và hoạt động đánh giá có đúng một subtype. Procedure ghi nguyên tử, trigger bảo vệ quan hệ và view đối soát phát hiện dữ liệu thiếu subtype. | TC05, TC07 |
| D05 | Lớp kiểm tra sức chứa và xung đột lịch theo học kỳ. Lớp `CANCELLED` được loại khỏi kiểm tra xung đột lịch. | TC08, TC13, TC15 |
| D06 | Lượt `SUBMITTED` có `AttemptNo` cao nhất là lượt cấp điểm. Mỗi cặp ghi danh và hoạt động có tối đa một Grade. Nếu lượt mới chưa chấm, điểm cũ tạm ẩn khỏi danh sách công bố và điểm trung bình. | TC20, TC28, TC37, TC39, TC40 |

Các lượt đã gửi giữ bài tập, sinh viên, số lượt và mốc gửi. Thao tác sửa hoạt động kiểm những giới hạn có thể làm dữ liệu đã ghi mất hợp lệ. Điểm thống kê là trung bình phần trăm của hoạt động đã công bố. Hệ thống chưa lưu trọng số quy đổi thành điểm tổng kết môn theo lý thuyết và thực hành.

## 18 ràng buộc nghiệp vụ

| RB | Quy tắc | Vị trí | Ca kiểm thử |
|---|---|---|---|
| 01 | Tài khoản phải active để thực hiện thao tác có bảo vệ. | Session và các routine kiểm actor | TC10 |
| 02 | Lớp có tối đa một giảng viên chính. Hai phiên tranh lớp được tuần tự hóa. | `sp_ClaimSection`, `tr_CourseSection_Schedule_BU` | TC09 |
| 03 | Số ghi danh active trong lớp không vượt sức chứa, kể cả khi kích hoạt lại. | Procedure ghi danh và khóa lớp | TC13, TC15 |
| 04 | Ghi danh xử lý nguyên nhóm cùng môn và học kỳ. | `SectionGroupMember`, khóa ngoại Enrollment, procedure ghi danh | TC11, TC14, TC42 |
| 05 | Giảng viên và phòng không trùng lịch trong cùng học kỳ. | Trigger lịch lớp | TC08 |
| 06 | Một môn có đúng một thành phần lý thuyết, tối đa một thành phần thực hành. | UNIQUE, trigger và procedure tạo môn | TC07 |
| 07 | Chỉ Admin active quản lý tài khoản. | `sp_Admin_*` và quyền phiên | TC41 |
| 08 | Chỉ Admin active tạo hoặc chỉnh danh mục môn. | Procedure quản trị môn | TC41 |
| 09 | Sinh viên active, đang học đúng lớp mới được nộp bài hoặc làm quiz. | Trigger và procedure nộp bài, quiz | TC23, TC34 |
| 10 | Nộp từ giờ mở trở đi. Nộp sau hạn cần cho phép nộp trễ. | Trigger Submission | TC24, TC25, TC33 |
| 11 | Lượt nộp bắt đầu từ 1, tăng dần và tuân theo giới hạn. | UNIQUE, trigger và procedure nộp | TC26 |
| 12 | Điểm từ 0 đến điểm tối đa, kiểm cả khi sửa điểm tối đa. | CHECK và trigger Assessment, Grade, Submission, QuizAttempt | TC28 |
| 13 | Chỉ giảng viên chính của lớp được chấm. | `sp_GradeSubmission` và trigger Grade | TC37, TC39 |
| 14 | Lượt quiz đúng khung giờ, thứ tự mốc và thời lượng. | CHECK và trigger QuizAttempt | TC04, TC34 |
| 15 | Điểm thuộc ghi danh và hoạt động của cùng lớp. Ghi danh còn quyền nhận điểm. | FK, UNIQUE và kiểm tra Grade | TC37 |
| 16 | Phản hồi cùng bài nộp, đúng quyền và không có vòng tổ tiên. | FK ghép và trigger Feedback | TC35 |
| 17 | Tài liệu chỉ chia sẻ vào lớp do người đăng phụ trách. | Trigger Section_Resource và LearningResource | TC36 |
| 18 | Trưởng khoa là giảng viên thuộc chính khoa đó và chỉ giữ chức ở một khoa. | FK ghép, UNIQUE và trigger Faculty | TC06 |

Các quy tắc trên một hàng dùng CHECK, NOT NULL, UNIQUE hoặc khóa ngoại khi phù hợp. Các quy tắc liên bảng dùng trigger hoặc procedure và khóa các hàng liên quan để kiểm tra nhất quán.
