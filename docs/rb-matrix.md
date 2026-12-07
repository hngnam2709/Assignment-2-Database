# Sổ quyết định và 18 ràng buộc

Các chọn lựa dưới đây giúp mọi file dùng chung chữ ký và fixture. Cập nhật tài liệu này cùng lúc với SQL khi một quyết định đổi.

## Quyết định dùng chung D01–D06

Trạng thái: **Chốt** khi mọi bên phụ thuộc dùng cùng một cách tính; **Đang dùng** khi starter/TV01 đã cài nhưng chủ phần còn lại chưa xác nhận; **Chờ** khi chưa có phương án nào được cài. Cột "Ảnh hưởng" liệt kê bảng/hàm và TestID cần chạy lại nếu quyết định đổi.

| Mục | Giá trị đang dùng | Phương án chưa chốt | TV phụ trách | Bảng / hàm chịu ảnh hưởng | Ca thử | Trạng thái |
|---|---|---|---|---|---|---|
| D01 | `Assignment.SubmissionCount` bằng số dòng `Submission` của bài tập, kể cả nháp và từng lượt nộp lại. Trigger tăng khi INSERT, giảm khi DELETE, chuyển giữa hai bài khi UPDATE đổi `AssignmentID`. Backfill đếm lại mọi bài sau seed. | Nhóm cần xác nhận nếu muốn đánh giá lại dữ liệu lịch sử khi đổi hạn hoặc giới hạn lượt. Cách đang dùng giữ lượt đã gửi và chỉ áp quy tắc mới cho thao tác nộp tiếp theo. | TV04 (trigger T20, đối soát T24) | `Assignment`, `Submission`, `tr_Submission_*`, `sp_SubmitAssignment` | TC29–TC33 | Đang dùng |
| D02 | `SectionGroup` + `SectionGroupMember` lưu nhóm lớp ghép sẵn; `Enrollment.GroupID` lưu nhóm đã đăng ký; FK ghép của `Enrollment` buộc `(GroupID, SectionID)` thuộc `SectionGroupMember`. Đăng ký/xóa/đổi trạng thái luôn theo **cả nhóm**. `sp_Enrollment_Insert` kiểm nhóm có đúng 1 `THEORY` + tối đa 1 `PRACTICE` cùng `(CourseID, SemesterID)` và `OPEN`; khóa `CourseSection` theo `SectionID ASC` rồi kiểm trùng/sĩ số `ACTIVE`. `sp_Enrollment_Update` chỉ cho Admin ACTIVE chuyển `ACTIVE→WITHDRAWN`, `ACTIVE→COMPLETED`, `WITHDRAWN→ACTIVE` (kiểm lại sĩ số), đồng bộ cả nhóm. | Trọng số điểm tổng kết chung cấp môn giữa THEORY và PRACTICE chưa có thực thể lưu điểm tổng kết (điểm mở từ BTL1 mục 2). | TV01 + TV02 | `SectionGroup`, `SectionGroupMember`, `Enrollment`, `sp_Enrollment_Insert/Update/Delete` | TC11, TC14, TC15, TC16, TC17, TC42 | **Chốt phần nhóm** (điểm tổng kết môn còn mở) |
| D03 | `UserAccount.PasswordHash` dạng `scrypt$salt$key`. `ActorID` **chỉ lấy từ session** đã xác thực; mỗi yêu cầu nạp lại actor từ `v_Login` và hủy phiên nếu không còn `ACTIVE`. Đăng nhập luôn băm một lần để không lộ email tồn tại. Quyền Admin kiểm lại trong DB (`sp_Admin_*`, `sp_Enrollment_Delete`), không chỉ ở giao diện. | Session lưu trong bộ nhớ (chỉ phục vụ demo cục bộ); chưa có đổi/đặt lại mật khẩu, giới hạn số lần đăng nhập sai. | TV01 | `UserAccount`, `v_Login`, `sp_TouchLogin`, `routes/auth.cjs`, `routes/admin.cjs` | TC10, TC41 | **Chốt** (TV01 đã cài, chờ TV02 review) |
| D04 | Mỗi subtype có khóa chính kiêm FK tới cha. **Disjoint**: trigger `tr_*_ISA_BI/BU/BD` chặn gắn subtype thứ hai, đổi khóa hoặc xóa subtype. **Total**: MySQL không có ràng buộc hoãn, nên bảo đảm bằng (a) web chỉ gọi procedure (`lms_app` chỉ có `SELECT` trên `v_Login` và `EXECUTE`, xem `09_permissions.sql`), (b) `sp_Admin_CreateUser`, `sp_CreateAssignment`, `sp_CreateQuiz` ghi cha + subtype trong một giao dịch, (c) view `v_ISA_Violations` đối soát (kỳ vọng 0 hàng). Tài khoản/hoạt động chỉ khóa hoặc hủy, **không xóa**. Biến phiên `@lms_maintenance = 1` chỉ dùng để dọn dữ liệu thử. | DML trực tiếp bằng quyền cao (root) vẫn có thể để lại một cha thiếu subtype giữa hai câu lệnh; view đối soát là lớp phát hiện. | TV01 | `UserAccount`, `Student/Staff/Admin`, `Assessment`, `Assignment/Quiz`, `v_ISA_Violations`, `sp_Admin_CreateUser`, `sp_Create*` | TC05 | **Chốt** (TV01 đã cài, chờ TV02 review) |
| D05 | Fixture và mọi kiểm tra hiện tại dùng sức chứa và lịch **bình thường, không có ngoại lệ** (`ACTIVE < Capacity`). Lớp `CANCELLED` không chiếm lịch. | Phương án mở rộng tương lai: bảng `SectionException` do Admin active cấp cho ngoại lệ sĩ số/học chung (chưa cài ở bản nộp này). | TV02 + TV01 | `CourseSection`, `tr_CourseSection_Schedule_*`, `sp_Enrollment_Insert/Update` | TC08, TC13 | **Chốt** (dùng sức chứa bình thường) |
| D06 | TV05 chọn **lượt SUBMITTED có AttemptNo cao nhất** làm lượt cấp điểm cho `Grade`; DRAFT không tính. `sp_GradeSubmission` từ chối chấm lượt cũ, đồng bộ `Submission.Score` và `Grade` trong một transaction. Một `Grade` cho mỗi cặp `(EnrollmentID, AssessmentID)`; điểm từng lượt vẫn giữ trong `Submission.Score`. Khi có lượt mới chưa chấm, điểm cũ không hiển thị/tính trung bình như điểm hiện hành. | Kiểm thử tích hợp với đường ghi danh/nộp bài và trigger của TV02/TV04; đối chiếu chính sách tương ứng cho `QuizAttempt` khi hoàn thiện luồng quiz. | TV05 | `Grade`, `Submission`, `QuizAttempt`, `sp_GradeSubmission`, `sp_MyPublishedGrades`, `fn_AvgPublishedScore` | TC28, TC37, TC39, TC40 | TV05 đã triển khai và kiểm thử riêng; chờ tích hợp và review TV01 |

### Quy ước mã lỗi bổ sung (T04/T05)

Thông điệp `E_*` đặt trong `MESSAGE_TEXT` với `SQLSTATE '45000'`, có thể kèm hậu tố `:CHI_TIET`. Web lấy phần trước dấu `:` để ánh xạ trong `web/src/errors.cjs`.

| Mã | HTTP | Khi nào |
|---|---|---|
| `E_SCHEDULE_CONFLICT[:ROOM\|:INSTRUCTOR]` | 409 | Trùng giờ phòng hoặc giảng viên cùng học kỳ (RB05). Giáp ranh End = Start hợp lệ. |
| `E_ALREADY_ASSIGNED` | 409 | Lớp đã có giảng viên chính, hoặc ghi đè ngoài `sp_Admin_ReassignInstructor` (RB02). |
| `E_THEORY_REQUIRED` | 409 | Xóa/đổi THEORY, hoặc thêm PRACTICE khi môn chưa có THEORY (RB06). |
| `E_DUPLICATE_COMPONENT` | 409 | Thành phần thứ hai cùng loại trong một môn (RB06). |
| `E_ISA_VIOLATION[:...]` | 409 | Subtype thứ hai, đổi khóa subtype, xóa subtype (D04). |
| `E_FACULTY_MISMATCH[:HEAD]` | 409 | Trưởng khoa không thuộc khoa đó, hoặc trưởng khoa đang tại chức mà chuyển khoa (RB18). |
| `E_ALREADY_HEAD` | 409 | Cán bộ đã là trưởng khoa khác (RB18). |

### Quyết định thiết kế của TV01 (để giải thích khi vấn đáp)

1. **RB18 bằng FK ghép.** `Faculty(HeadID, FacultyID) → Staff(UserID, FacultyID)` thay cho FK đơn: một ràng buộc khai báo đủ hai vế "là Staff" và "cùng khoa", `HeadID` NULL nghĩa là khoa chưa có trưởng khoa. Trigger chỉ thêm mã lỗi dễ đọc.
2. **Khóa hàng cha trước khi kiểm tra liên bảng.** Trigger ISA khóa dòng `UserAccount`/`Assessment`; trigger lịch khóa dòng `Semester`; `sp_ClaimSection` khóa `Semester` rồi `CourseSection`. Nhờ đó hai phiên song song bị xếp hàng và phiên sau thấy kết quả của phiên trước (kiểm tra bằng `FOR SHARE`/`FOR UPDATE`, không dùng đọc nhất quán).
3. **Xóa ghi danh theo nhóm.** Một lịch sử (Grade, Submission hoặc QuizAttempt) ở **bất kỳ** lớp nào của nhóm thì giữ cả nhóm; muốn thôi học phải dùng thao tác rút môn của T09.
4. **Admin không tự khóa mình** (`E_INVALID_TRANSITION`) để không mất toàn bộ quyền quản trị.
5. **D05 dùng sức chứa và lịch thông thường.** Ngoại lệ lịch/sĩ số là phương án mở rộng.

## 18 ràng buộc nghiệp vụ

Cột "Bằng chứng" nhóm điền commit/PR và kết quả `node tests/sql/run.mjs` sau khi chạy. Ghi chú trong ngoặc cho biết nơi TV01 đã cài.

| RB | Điều phải bảo toàn | Nơi hoàn thiện | Test | Bằng chứng (commit / kết quả) |
|---|---|---|---|---|
| 01 | Active mới dùng được chức năng bảo vệ | auth.cjs, quyền actor trong SQL | TC10 | Cài: `auth.cjs` (nạp lại actor mỗi yêu cầu), `sp_Admin_*`, `sp_Enrollment_Delete`. Commit: ____ |
| 02 | Lớp có tối đa một giảng viên chính, không nhận đè lúc tranh lớp | 01, 04, 06 | TC09 | Cài: `sp_ClaimSection`, `tr_CourseSection_Schedule_BU` (chặn ghi đè). Commit: ____ |
| 03 | Không vượt Capacity trừ ngoại lệ hợp lệ, kể cả ghi danh lại | 02, transaction hai session | TC13, TC15 |  |
| 04 | Nhóm lớp cùng môn/học kỳ, ghi danh nguyên nhóm, tổng kết chung | 01, 02, 06 và D02 | TC11, TC14, TC42 |  |
| 05 | Không trùng giờ giảng viên/phòng, xử lý ngoại lệ học chung | 04, 06 và D05 | TC08 | Cài: `tr_CourseSection_Schedule_BI/BU`, `sp_Admin_CreateSection`. Ngoại lệ D05 chưa cài. Commit: ____ |
| 06 | Đúng một THEORY và tối đa một PRACTICE | UNIQUE và routine/trigger ở 01, 04, 06 | TC07 | Cài: `UNIQUE(CourseID, ComponentType)`, `tr_CourseComponent_*`, `sp_Admin_CreateCourse`. Commit: ____ |
| 07 | Chỉ Admin active quản lý tài khoản | 06, auth.cjs | TC41 | Cài: `sp_Admin_SetAccountStatus`, `sp_Admin_CreateUser`, `routes/admin.cjs`. Commit: ____ |
| 08 | Chỉ Admin active tạo/sửa môn học | 06, auth.cjs | TC41 | Cài: `sp_Admin_CreateCourse`, `sp_Admin_UpdateCourse`, `sp_Admin_AddComponent`. Commit: ____ |
| 09 | Sinh viên active và đang học đúng lớp mới được nộp/làm quiz | 04, 06 | TC23, TC34 |  |
| 10 | Nộp từ thời điểm mở, sau hạn cần AllowLate | 04 | TC24, TC25, TC33 |  |
| 11 | AttemptNo từ 1 tăng từng lần, không vượt giới hạn và không mất lịch sử | UNIQUE ở 01, transaction/trigger ở 04, 06 | TC26 |  |
| 12 | Score trong [0, MaxScore], kiểm cả khi giảm MaxScore | 01, 04, 06 | TC28 |  |
| 13 | Đúng giảng viên phụ trách mới được chấm | 06 và learning.cjs | TC37, TC39 |  |
| 14 | Khung thời gian, thời lượng quiz, thứ tự mốc attempt | 01, 04 | TC04, TC34 |  |
| 15 | Ghi danh và hoạt động cùng lớp, không withdrawn, một Grade cho mỗi cặp | 01, 04, 06 | TC37 |  |
| 16 | Phản hồi cùng bài, đúng tác giả, chuỗi cha không có vòng | 04, 06 | TC35 |  |
| 17 | Người đăng tài liệu phụ trách tất cả lớp chia sẻ | 04 | TC36 |  |
| 18 | Một trưởng khoa duy nhất, công tác đúng khoa này | UNIQUE/FK ở 01 và trigger 04 | TC06 | Cài: FK ghép `fk_faculty_head`, `UNIQUE(HeadID)`, `tr_Faculty_Head_*`, `tr_Staff_Faculty_BU`, `sp_Admin_SetFacultyHead`. Commit: ____ |

Các số 01–06 chỉ file SQL tương ứng trong thư mục `db/`. Với điều kiện trên một hàng, ưu tiên `CHECK / NOT NULL / UNIQUE / FK`. Với quy tắc liên bảng, liệt kê các DML có thể gây vi phạm ở cả bảng con và bảng cha.

## Chính sách TV04 đang dùng

- Lượt Assignment đã gửi giữ sinh viên, bài tập, số lượt, giờ gửi và trạng thái. Chấm điểm vẫn kiểm miền điểm. Sửa hạn, giảm số lượt hoặc rút lớp áp dụng cho lượt gửi tiếp theo. Cần nhóm xác nhận nếu muốn xét lại lịch sử. Flag hiển thị nộp trễ hiện được tính từ hạn đang lưu.
- Có lượt nộp hoặc lượt quiz thì chặn chuyển Assessment sang lớp khác. Chặn giảm MaxScore dưới điểm Submission/QuizAttempt đã ghi. Bảo vệ Grade khi đổi MaxScore thuộc T27 của TV05.
- Quiz áp dụng giờ mở/đóng và thời lượng. Chặn đổi lịch nếu làm lượt đã ghi nằm ngoài khung mới. Không hạ MaxAttempts của quiz thấp hơn số lượt đã ghi.
- Phản hồi trên bài nộp cho phép sinh viên sở hữu bài và giảng viên chính của lớp khi tài khoản đang active. Tác giả mới được sửa phản hồi của mình. Quyền của vai trò khác cần nhóm xác nhận nếu muốn mở rộng.
- Chạy `node scripts/db.mjs demo` để xem các bước trước nộp, sau nộp, sau xóa, rồi kiểm danh sách counter lệch có 0 dòng. Các ca bị từ chối chạy bằng `node tests/sql/run.mjs TV04`.
