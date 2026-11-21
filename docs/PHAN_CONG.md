# Phân công theo 30 task trên Notion

Mỗi người có 6 việc, có file mở đầu và người review. Các mã TC trỏ đến [danh mục kiểm thử](../tests/cases.json). Một số test dùng chung cho nhiều việc. Cột phụ thuộc lấy từ kế hoạch nhóm.

## TV01 · Schema và tích hợp

| Việc | Mở file | Phụ thuộc | Test liên quan |
|---|---|---|---|
| T01 Chốt D01–D06 và đóng băng hợp đồng SQL | [docs/rb-matrix.md](../docs/rb-matrix.md) | — | Review đầu ra |
| T02 Hiện thực 22 bảng gốc và constraint | [db/01_schema.sql](../db/01_schema.sql) | T01 | TC01, TC03, TC04 |
| T03 Viết sp_Enrollment_Delete có điều kiện xóa | [db/02_routines_enrollment.sql](../db/02_routines_enrollment.sql) | T02 | TC16, TC17 |
| T04 Bảo toàn tài khoản tổ chức và lịch học | [db/01_schema.sql](../db/01_schema.sql) · [db/04_triggers.sql](../db/04_triggers.sql) · [db/06_workflows.sql](../db/06_workflows.sql) | T02 | TC05, TC06, TC07, TC08, TC09, TC41 |
| T05 Dựng kết nối DB xác thực và quyền ứng dụng | [web/src/routes/auth.cjs](../web/src/routes/auth.cjs) | T01,T02 | TC10 |
| T06 Hợp nhất cài đặt báo cáo và gói nộp | [README.md](../README.md) · [docs/report/README.md](../docs/report/README.md) | T03,T04,T05,T18,T24,T30 | TC44 |

Reviewer theo kế hoạch là TV02.

## TV02 · Ghi danh và transaction

| Việc | Mở file | Phụ thuộc | Test liên quan |
|---|---|---|---|
| T07 Chốt đăng ký nhóm trạng thái và locking | [docs/rb-matrix.md](../docs/rb-matrix.md) · [db/06_workflows.sql](../db/06_workflows.sql) | T01 | TC42 |
| T08 Viết sp_Enrollment_Insert chống vượt sĩ số | [db/02_routines_enrollment.sql](../db/02_routines_enrollment.sql) | T02,T07 | TC11, TC12, TC14, TC42 |
| T09 Viết sp_Enrollment_Update chuyển trạng thái | [db/02_routines_enrollment.sql](../db/02_routines_enrollment.sql) | T02,T07 | TC15 |
| T10 Viết sp_SubmitAssignment giữ lịch sử và file | [db/06_workflows.sql](../db/06_workflows.sql) | T02,T07,T19 | TC26, TC27 |
| T11 Làm trang ghi danh gọi đủ ba procedure CRUD | [web/src/routes/enrollments.cjs](../web/src/routes/enrollments.cjs) · [web/src/views/enrollments.ejs](../web/src/views/enrollments.ejs) | T03,T05,T08,T09,T14 | TC38 |
| T12 Kiểm thử transaction và hai session | [tests/sql/TV02.mjs](../tests/sql/TV02.mjs) · [db/08_demo.sql](../db/08_demo.sql) | T03,T08,T09,T10 | TC13, TC26 |

Reviewer theo kế hoạch là TV03.

## TV03 · Dữ liệu mẫu và truy vấn

| Việc | Mở file | Phụ thuộc | Test liên quan |
|---|---|---|---|
| T13 Tạo seed có nghĩa ít nhất 5 hàng mỗi bảng | [db/07_seed.sql](../db/07_seed.sql) | T02 | TC02 |
| T14 Viết sp_SearchEnrollments JOIN WHERE ORDER BY | [db/03_routines_reports.sql](../db/03_routines_reports.sql) | T02 | TC18 |
| T15 Viết sp_SectionProgress có GROUP BY HAVING | [db/03_routines_reports.sql](../db/03_routines_reports.sql) | T02 | TC19 |
| T16 Bảo toàn quyền đăng và chia sẻ tài liệu | [db/04_triggers.sql](../db/04_triggers.sql) | T02 | TC36 |
| T17 Làm danh sách tìm kiếm và báo cáo lớp | [web/src/routes/reports.cjs](../web/src/routes/reports.cjs) · [web/src/views/reports.ejs](../web/src/views/reports.ejs) | T05,T14,T15,T25,T26 | TC43 |
| T18 Bàn giao seed truy vấn và kịch bản báo cáo | [db/08_demo.sql](../db/08_demo.sql) · [docs/report/README.md](../docs/report/README.md) | T13,T14,T15,T16,T17 | Review đầu ra |

Reviewer theo kế hoạch là TV04.

## TV04 · Trigger và nộp bài

| Việc | Mở file | Phụ thuộc | Test liên quan |
|---|---|---|---|
| T19 Viết trigger nghiệp vụ cho Submission | [db/04_triggers.sql](../db/04_triggers.sql) | T02 | TC23, TC24, TC25, TC28, TC33 |
| T20 Viết trigger tính Assignment.SubmissionCount | [db/04_triggers.sql](../db/04_triggers.sql) | T01,T02 | TC29, TC30, TC31, TC32 |
| T21 Bảo toàn quiz attempt và chuỗi feedback | [db/04_triggers.sql](../db/04_triggers.sql) · [db/06_workflows.sql](../db/06_workflows.sql) | T02 | TC33, TC34, TC35 |
| T22 Làm trang bài tập nộp file và lịch sử | [web/src/routes/learning.cjs](../web/src/routes/learning.cjs) · [web/src/views/assignments.ejs](../web/src/views/assignments.ejs) | T05,T10,T19,T20 | TC39 |
| T23 Chạy negative test trigger và tác động bảng cha | [tests/sql/TV04.mjs](../tests/sql/TV04.mjs) · [db/08_demo.sql](../db/08_demo.sql) | T19,T20,T21 | Review đầu ra |
| T24 Bàn giao trigger và cập nhật mapping dẫn xuất | [db/08_demo.sql](../db/08_demo.sql) · [docs/rb-matrix.md](../docs/rb-matrix.md) | T19,T20,T21,T22,T23 | Review đầu ra |

Reviewer theo kế hoạch là TV05.

## TV05 · Hàm, chấm điểm và kiểm thử

| Việc | Mở file | Phụ thuộc | Test liên quan |
|---|---|---|---|
| T25 Viết fn_AvgPublishedScore có cursor | [db/05_functions.sql](../db/05_functions.sql) | T02 | TC20, TC22 |
| T26 Viết fn_LateSubmissionRate có cursor | [db/05_functions.sql](../db/05_functions.sql) | T02 | TC21, TC22 |
| T27 Viết sp_GradeSubmission và bảo toàn Grade | [db/06_workflows.sql](../db/06_workflows.sql) · [db/04_triggers.sql](../db/04_triggers.sql) | T02 | TC28, TC37, TC42 |
| T28 Làm chấm điểm và hiển thị điểm đúng quyền | [web/src/routes/learning.cjs](../web/src/routes/learning.cjs) · [web/src/views/grades.ejs](../web/src/views/grades.ejs) | T05,T25,T26,T27 | TC39 |
| T29 Chuẩn bị runner regression và bằng chứng | [tests/sql/run.mjs](../tests/sql/run.mjs) · [tests/sql/TV05.mjs](../tests/sql/TV05.mjs) | T02,T13 | TC44 |
| T30 Chạy E2E và tập demo vấn đáp 5 người | [tests/api/web.test.mjs](../tests/api/web.test.mjs) · [db/08_demo.sql](../db/08_demo.sql) | T11,T12,T17,T22,T28,T29 | TC40 |

Reviewer theo kế hoạch là TV01.
