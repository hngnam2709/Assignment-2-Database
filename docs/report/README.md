# Báo cáo BTL2

> Các ô **____** nhóm điền sau khi chạy thật. Không điền kết quả khi chưa chạy.

## 1. Phạm vi và thay đổi sau BTL1

Mapping BTL1 có 22 quan hệ (Bảng 3). BTL2 bổ sung (G0): `SectionGroup`, `SectionGroupMember`, `Enrollment.GroupID` (đơn vị đăng ký là nhóm lớp, RB04); `UserAccount.PasswordHash` (D03). Chi tiết D01–D06 và trạng thái chốt ở [rb-matrix.md](../rb-matrix.md).

Thay đổi ràng buộc của TV01 so với khung ban đầu, không đổi tên cột hay kiểu dữ liệu:

| Thay đổi | Lý do | Test |
|---|---|---|
| `Staff UNIQUE(UserID, FacultyID)` và FK ghép `Faculty(HeadID, FacultyID) → Staff(UserID, FacultyID)` | RB18: trưởng khoa là Staff của chính khoa đó, một trưởng khoa một khoa | TC06 |
| `Semester UNIQUE(AcademicYear, TermNo)`, `CHECK TermNo 1–3` | Không trùng học kỳ, miền hợp lệ | TC04 |
| `CourseSection UNIQUE(ComponentID, SemesterID, SectionCode)` | Mã lớp không trùng | TC03 |
| `Feedback UNIQUE(FeedbackID, SubmissionID)` + FK ghép cha→con | RB16: phản hồi cha cùng bài nộp | TC35 (TV04) |
| View `v_ISA_Violations`, `v_Course_MissingTheory` | Đối soát ISA total và RB06 (kỳ vọng 0 hàng) | TC05, TC07 |

## 2. Bảng, khóa, ràng buộc, số hàng seed

Dùng log `node tests/sql/run.mjs TC01` (cấu trúc) và `TC02` (đếm hàng từng bảng). Kết quả: **____**.

## 3. Đối tượng SQL của TV01 (tác giả, đầu vào, kết quả, ca lỗi)

| Đối tượng | Tác giả | Đầu vào → kết quả | Ca lỗi chính | RB / việc | TestID | Commit | Kết quả thực tế |
|---|---|---|---|---|---|---|---|
| `sp_Enrollment_Delete(actor, enrollment)` | TV01 | Admin active + ghi danh hợp lệ → xóa cả nhóm của sinh viên, trả `StudentID, GroupID, DeletedCount` | `E_FORBIDDEN`, `E_NOT_FOUND`, `E_DELETE_HAS_HISTORY` (Grade/Submission/QuizAttempt ở bất kỳ lớp nào của nhóm) | T03 | TC16, TC17 | ____ | ____ |
| `sp_Admin_CreateUser`, `sp_Admin_SetAccountStatus` | TV01 | Admin active → tạo cha + subtype trong một giao dịch; khóa/mở khóa | `E_FORBIDDEN`, `E_INVALID_INPUT`, `E_NOT_FOUND`, `E_INVALID_TRANSITION` (tự khóa) | RB01, RB07, D04 | TC05, TC41, TC10 | ____ | ____ |
| `sp_Admin_CreateCourse`, `UpdateCourse`, `AddComponent`, `DeleteComponent` | TV01 | Admin active → môn kèm đúng một THEORY, tối đa một PRACTICE | `E_FORBIDDEN`, `E_DUPLICATE_COMPONENT`, `E_THEORY_REQUIRED` | RB06, RB08 | TC07, TC41 | ____ | ____ |
| `sp_Admin_CreateSection`, `sp_ClaimSection`, `sp_Admin_ReassignInstructor` | TV01 | Tạo/nhận/đổi giảng viên chính của lớp | `E_SCHEDULE_CONFLICT`, `E_ALREADY_ASSIGNED`, `E_FORBIDDEN` | RB02, RB05 | TC08, TC09 | ____ | ____ |
| `sp_Admin_SetFacultyHead` | TV01 | Gán/gỡ trưởng khoa | `E_FACULTY_MISMATCH`, `E_ALREADY_HEAD` | RB18 | TC06 | ____ | ____ |
| `sp_CreateAssignment`, `sp_CreateQuiz` | TV01 | Cán bộ phụ trách lớp → Assessment + subtype nguyên tử | `E_FORBIDDEN`, `E_NOT_FOUND`, `E_INVALID_INPUT` | D04 | TC05 | ____ | ____ |
| Trigger `tr_{Student,Staff,Admin,Assignment,Quiz}_ISA_{BI,BU,BD}` | TV01 | Chặn subtype thứ hai, đổi khóa, xóa subtype | `E_ISA_VIOLATION` | D04 | TC05 | ____ | ____ |
| Trigger `tr_CourseComponent_{BI,BU,BD}` | TV01 | THEORY/PRACTICE | `E_THEORY_REQUIRED`, `E_DUPLICATE_COMPONENT` | RB06 | TC07 | ____ | ____ |
| Trigger `tr_CourseSection_Schedule_{BI,BU}` | TV01 | Không trùng phòng/giảng viên; không ghi đè giảng viên chính | `E_SCHEDULE_CONFLICT`, `E_ALREADY_ASSIGNED` | RB02, RB05 | TC08, TC09 | ____ | ____ |
| Trigger `tr_Faculty_Head_{BI,BU}`, `tr_Staff_Faculty_BU` | TV01 | Trưởng khoa đúng khoa, duy nhất | `E_FACULTY_MISMATCH`, `E_ALREADY_HEAD` | RB18 | TC06 | ____ | ____ |

Phần TV02–TV05 (hàm, procedure, trigger của từng người): **____**. Mỗi đối tượng ghi cùng các cột như bảng trên.

**Giới hạn đã biết (nêu thẳng khi vấn đáp).** ISA "total" không ép được bằng DB trong MySQL; bảo đảm bằng procedure ghi nguyên tử, quyền EXECUTE của `lms_app` và view đối soát. Ngoại lệ sĩ số/lịch (D05) và lượt nộp cấp điểm (D06) chưa chốt.

## 4. Ứng dụng: form → route → CALL → dữ liệu trước/sau

| Form / route | Procedure | Quyền | Minh chứng |
|---|---|---|---|
| Ghi danh › Xóa — `POST /enrollments/:id/delete` | `sp_Enrollment_Delete(actor, id)` | Admin | TC16/TC17, [evidence-TV01.md](evidence-TV01.md) T03-* |
| Quản trị › Khóa/mở khóa — `POST /admin/accounts/status` | `sp_Admin_SetAccountStatus` | Admin | TC10, TC41 |
| Quản trị › Tạo tài khoản — `POST /admin/accounts` | `sp_Admin_CreateUser` | Admin | TC05, TC41 |
| Quản trị › Tạo môn — `POST /admin/courses` | `sp_Admin_CreateCourse` | Admin | TC07, TC41 |

Actor luôn lấy từ session; mỗi yêu cầu nạp lại actor và hủy phiên nếu tài khoản không còn `ACTIVE` (TC10). Quyền Admin được kiểm lại trong procedure.

## 5. Kiểm thử

Chạy: `node tests/sql/run.mjs TV01` (đã bật web để TC10 chạy). Điền bảng sau từ file JSON trong `test-results/`.

| TestID | Người chạy | Commit | Thực tế | Mong đợi | Bằng chứng |
|---|---|---|---|---|---|
| TC01, TC03, TC04 | ____ | ____ | ____ | PASS | `test-results/run-*.json` |
| TC05–TC09 | ____ | ____ | ____ | PASS | như trên |
| TC10 | ____ | ____ | ____ | PASS (cần web đang chạy) | như trên |
| TC16, TC17 | ____ | ____ | ____ | TC17 PASS khi T19 của TV04 xong | như trên |
| TC41 | ____ | ____ | ____ | PASS | như trên |
| TC44 | ____ | ____ | ____ | PASS khi `docs/contributions.md` đủ 5/5 | như trên |

Log hợp lệ/biên/lỗi trước–sau: sinh bằng `node scripts/evidence-tv01.mjs` rồi đính kèm [evidence-TV01.md](evidence-TV01.md) (đã có phiên bản/commit).

Kiểm runner: TC44 cố ý đưa danh sách bảng sai vào TC01 và xác nhận runner trả mã thoát 1 kèm đúng TestID; với expected đúng runner trả mã 0.

## 6. Bảng đóng góp và hướng dẫn cài

Bảng đóng góp: [contributions.md](../contributions.md). Hướng dẫn dựng sạch và nghiệm thu: mục "Dựng sạch và nghiệm thu" trong [README.md](../../README.md).
