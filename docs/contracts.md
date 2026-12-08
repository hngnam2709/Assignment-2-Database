# Hợp đồng SQL và web

Dùng MySQL 8.4 với Node, Express, mysql2 và EJS. Giữ đúng thứ tự tham số và tên cột trả về. PHP hay một backend khác cũng có thể dùng cùng hợp đồng SQL nếu nhóm quyết định đổi.

| Đối tượng | Đầu vào theo thứ tự | Kết quả web đọc / nghiệp vụ |
|---|---|---|
| `sp_Enrollment_Insert` | actor, student, group | Tạo đủ hàng trong nhóm. Trả các EnrollmentID, StudentID, SectionID, GroupID mới |
| `sp_Enrollment_Update` | actor, enrollment, newStatus | Đổi trạng thái cả nhóm liên quan. Web tải lại danh sách sau khi thành công |
| `sp_Enrollment_Delete` | actor, enrollment | Admin xóa ghi danh nhầm chưa có lịch sử. Chọn “rút” khi phải giữ kết quả |
| `sp_SearchEnrollments` | section hoặc NULL, keyword hoặc NULL, status hoặc NULL | `EnrollmentID, StudentCode, FullName, SectionCode, EnrollmentStatus` theo thứ tự này. Mặc định `ORDER BY EnrollmentID ASC` |
| `sp_SectionProgress` | semester hoặc NULL, section hoặc NULL, minStudents ≥ 0 | `SectionID, SectionCode, ActiveStudents, Capacity`. Lọc học kỳ/lớp ở WHERE, ngưỡng số đang học ở HAVING |
| `fn_AvgPublishedScore` | enrollment | Trả % trung bình điểm đã công bố. Mỗi hoạt động đóng góp một giá trị Score/MaxScore × 100 |
| `fn_LateSubmissionRate` | student, section | Trả % lượt SUBMITTED trễ. Đúng hạn được tính vào mẫu số, loại DRAFT. Cả hai hàm trả NULL khi tập rỗng |
| `sp_SubmitAssignment` | actor, assignment, files JSON | Lưu nhiều tệp trong một lần nộp, trả SubmissionID và AttemptNo. Ví dụ JSON `[{"FileName":"bai.sql","FileURL":"https://example.org/bai.sql","FileSize":128}]` |
| `sp_GradeSubmission` | actor, submission, score, publish | Giảng viên chính, điểm hợp lệ. Ghi Submission và Grade cùng giao dịch, trả GradeID, Score, IsPublished |
| `sp_StartQuizAttempt`, `sp_FinishQuizAttempt` | actor, quiz / actor, attempt | Tạo lượt bằng giờ UTC máy chủ, trả AttemptID và AttemptNo. Kết thúc lượt của chính actor, trả AttemptID và FinishedAt. |
| `sp_CreateFeedback`, `sp_UpdateFeedback` | actor, submission, parent hoặc NULL, content / actor, feedback, parent hoặc NULL, content | Kiểm quyền, quan hệ cha cùng bài và vòng tổ tiên. Trả FeedbackID. |
| `sp_StudentCourseGroups` | actor, group hoặc NULL | Trả mã, tên môn, khoa, học kỳ và các lớp mà sinh viên có ghi danh `ACTIVE` hoặc `COMPLETED` trong nhóm. |
| `sp_StudentCourseContent` | actor, group, tab | Lấy thông báo, tài liệu, quiz hoặc bài tập theo ghi danh `ACTIVE / COMPLETED` của chính sinh viên. Thông báo phải đến giờ đăng. Tài liệu phải đến giờ đăng và ngày mở. |
| `sp_StaffSections`, `sp_StaffSectionContent` | actor, section hoặc NULL / actor, section, tab | Giảng viên đọc lớp được phân công. Admin mở dữ liệu của một lớp cụ thể. |
| `sp_StaffSaveAnnouncement`, `sp_StaffSaveResource` | actor, section, id hoặc NULL, nội dung, cờ xóa | Thêm, sửa hoặc xóa nội dung theo lớp. Sửa tài liệu dùng chung sẽ tạo bản riêng cho lớp đang chỉnh. |
| `sp_SaveClassAssessment`, `sp_SaveAssignmentAttachment` | actor, section, assessment, cấu hình và cờ xóa / actor, section, assignment, URL cũ hoặc NULL, URL mới hoặc NULL | Ghi bài tập/quiz và URL đính kèm trong lớp. Chặn xóa hoạt động có bài nộp, lượt quiz hoặc điểm. |
| `sp_AdminBrowseData`, `sp_AdminChangeData` | actor, danh mục, từ khóa, limit, offset / actor, danh mục, thao tác, id hoặc NULL, metadata JSON | Tra cứu phân trang và cập nhật các danh mục được cấp quyền. Bảng tài khoản trả tên, email, vai trò, trạng thái và ID. |

Report chỉ SELECT. Web truyền biến qua placeholder. Mọi INSERT/UPDATE/DELETE của màn hình ghi danh phải đi qua ba procedure. Mã actor lấy từ session phía server. Đầu vào cho procedure và các SELECT chức năng vẫn cần validate trong DB.

## Quy ước

- StudentID và StaffID là UserID của subtype tương ứng. MSSV hiển thị là StudentCode.
- Trạng thái ghi danh `ACTIVE / WITHDRAWN / COMPLETED`. Trạng thái nộp `DRAFT / SUBMITTED`. Mọi DATETIME là UTC.
- Mã lỗi gửi từ SQL dùng `SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'E_CAPACITY_FULL'`. Các mã và thông báo tiếng Việt ở [errors.cjs](../web/src/errors.cjs). Thêm mã cùng lúc ở SQL, web và test.
- Mỗi routine ghi giữ transaction của nó. Khóa hàng theo thứ tự xác định, xử lý lỗi bằng ROLLBACK/RESIGNAL, COMMIT toàn bộ. Kiểm ca hai session độc lập cho RB03 và RB11.
- Thứ tự Compose là schema → procedure/hàm → dữ liệu demo → hash login → seed bài tập → trigger và backfill → quyền lms_app. Trong DB mới, seed ban đầu chạy trước khi cài trigger, nên phải kiểm tính hợp lệ bằng test. Kiểm bộ đếm sau backfill bằng TC32 và lệnh demo.
- Account ứng dụng chỉ SELECT trên v_Login và EXECUTE routine. SQL của nhóm không cần bật quyền ghi bảng cho account web.
- Tổng điểm môn (RB04) là quyết định riêng của nhóm. Điểm % từ function thống kê hoạt động đã công bố có ý nghĩa khác.

## D06 · Lượt cấp điểm (TV05)

- Lượt hiện hành của một cặp `(AssignmentID, StudentID)` là lượt `SUBMITTED` có `AttemptNo` cao nhất. Bản nháp mới hơn không thay lượt này.
- `sp_GradeSubmission` chỉ chấm lượt hiện hành; chấm lượt cũ hoặc DRAFT trả `E_INVALID_TRANSITION`. Tái chấm/công bố cập nhật cùng `GradeID`, không thêm Grade thứ hai.
- Actor phải là giảng viên ACTIVE phụ trách lớp; ghi danh phải tồn tại đúng lớp và không WITHDRAWN. Điểm NULL/ngoài `[0, MaxScore]` trả `E_SCORE_RANGE`; `publish` phải là 0 hoặc 1.
- `Submission.Score`, `StaffID` và `Grade` được ghi nguyên tử. Lỗi ở bước Grade rollback cả thay đổi Submission. Lịch sử và điểm từng lượt cũ vẫn giữ nguyên.
- Nếu lượt SUBMITTED mới chưa chấm, Grade cũ được giữ trong DB nhưng tạm ẩn khỏi `sp_MyPublishedGrades` và `fn_AvgPublishedScore`; sau khi chấm và công bố lượt mới, điểm mới xuất hiện. Grade của hoạt động không có Submission vẫn theo hợp đồng Grade đã công bố (ví dụ quiz).

## Tạo một DB thực hành mới

Để thử migration/seed từ đầu mà giữ DB cũ, giải nén/copy **mã nguồn** vào thư mục mới có tên khác, chạy `node scripts/setup.mjs` tại đó, đổi `MYSQL_PORT` và `WEB_PORT` trong file `.env` mới (ví dụ 3308 và 3001), rồi chạy `docker compose up --build -d`. Compose dùng project và volume theo tên thư mục. Chạy lệnh test từ chính thư mục mới.

Với MySQL Workbench, kết nối host `127.0.0.1`, port `MYSQL_PORT`. Dùng tài khoản web `lms_app` với `DB_PASSWORD` để thử CALL. Để nạp SQL với quyền quản trị trong môi trường Compose, dùng `node scripts/db.mjs 02` v.v. File chứa nhiều procedure sẽ thay thế tất cả định nghĩa trong file. SQL DDL của MySQL không rollback toàn file khi một CREATE lỗi. Sửa lỗi báo ở dòng tương ứng, nạp lại và chạy test.

Tham khảo [stored programs](https://dev.mysql.com/doc/refman/8.4/en/stored-programs-defining.html) và [giới hạn hàm, trigger](https://dev.mysql.com/doc/refman/8.4/en/stored-program-restrictions.html).
