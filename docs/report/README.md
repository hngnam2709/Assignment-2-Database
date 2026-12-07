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

## 7. Phần TV03: seed và báo cáo

### 7.1. Cách chạy lại

Sau khi dựng DB sạch, chạy các lệnh sau trong thư mục repo:

```sh
node scripts/db.mjs 03
node scripts/db.mjs 04
node tests/sql/run.mjs TC02
node tests/sql/run.mjs TC18
node tests/sql/run.mjs TC19
node scripts/db.mjs demo
```

`07_seed.sql` được nạp sau `07_sample.sql`, vì vậy các ID fixture `701`, `702`, `101`, `102` và `501` vẫn giữ nguyên. Seed tạo thêm lớp `103` không có ghi danh để kiểm tra `LEFT JOIN`, đồng thời có lớp `101` với 2 ghi danh ACTIVE.

Bảng số dòng mong đợi sau khi cài sạch (trước các thao tác thử ghi):

| Bảng | Số dòng | Bảng | Số dòng |
|---|---:|---|---:|
| Faculty | 5 | UserAccount | 15 |
| Admin | 5 | Staff | 5 |
| Student | 5 | Semester | 5 |
| Course | 5 | CourseComponent | 10 |
| CourseSection | 7 | SectionGroup | 5 |
| SectionGroupMember | 6 | Enrollment | 6 |
| Announcement | 5 | LearningResource | 5 |
| Section_Resource | 5 | Assessment | 10 |
| Assignment | 5 | AssignmentAttachment | 5 |
| Quiz | 5 | Submission | 5 |
| SubmissionFile | 5 | QuizAttempt | 5 |
| Grade | 5 | Feedback | 5 |

### 7.2. Kết quả mong đợi

| Lệnh | Đầu vào | Kết quả mong đợi |
|---|---|---|
| `sp_SearchEnrollments` | `(101, 'DEMO03', 'ACTIVE')` | `701, DEMO03, Chi • Sinh viên, L01, ACTIVE` |
| `sp_SearchEnrollments` | `(101, '', '')` | Các ghi danh của L01, theo `EnrollmentID ASC` |
| `sp_SectionProgress` | `(1, NULL, 0)` | L01 = 2, P01 = 1, L02 = 0 |
| `sp_SectionProgress` | `(1, NULL, 2)` | Chỉ còn L01 |
| `sp_SectionProgress` | `(1, NULL, 3)` | Tập rỗng |

`sp_SectionProgress` lọc học kỳ/lớp trong `WHERE`, lọc ngưỡng trong `HAVING`, đếm `EnrollmentID` sau khi đưa điều kiện `ACTIVE` vào `LEFT JOIN`, và sắp xếp ổn định theo `SectionID ASC`.

### 7.3. Bằng chứng nghiệm thu

| TestID | Nội dung | Thực tế | Commit |
|---|---|---|---|
| TC02 | Mỗi bảng có ít nhất 5 dòng; Admin/Staff/Student tách biệt | ____ | ____ |
| TC18 | Tìm ghi danh với bộ lọc riêng/kết hợp/rỗng | ____ | ____ |
| TC19 | Lớp rỗng, `ACTIVE`, `HAVING` và không nhân đếm | ____ | ____ |
| TC36 | Quyền chia sẻ tài liệu theo uploader/giảng viên | ____ | ____ |
| TC43 | Form báo cáo, placeholder, input và thông báo rỗng | ____ | ____ |

Ảnh form và log JSON sinh ra từ các lệnh trên được đính kèm vào phần Tệp nộp sau khi chạy trên DB sạch. Các truy vấn demo đầy đủ nằm trong [db/08_demo.sql](../../db/08_demo.sql).

## 8. Phần TV05: thống kê, chấm và công bố điểm

Xem [đối tượng SQL, quy tắc D06 và kết quả](evidence-TV05.md).
