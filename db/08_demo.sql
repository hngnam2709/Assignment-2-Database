USE lms;
-- Sổ lệnh thực hành. Các SELECT đầu chỉ đọc fixture.
SELECT UserID, Email, RoleName FROM v_Login ORDER BY UserID;
SELECT e.EnrollmentID, e.StudentID, c.SectionCode, e.EnrollmentStatus
FROM Enrollment e JOIN CourseSection c ON c.SectionID = e.SectionID ORDER BY e.EnrollmentID;
CALL sp_MyAssignments(3);

-- TV03 reports. Each CALL is a separate result set so the output can be
-- copied directly into docs/report/README.md after a clean installation.
-- Search: no filters, combined section/MSSV/status, and blank strings.
CALL sp_SearchEnrollments(NULL, NULL, NULL);
CALL sp_SearchEnrollments(101, 'DEMO03', 'ACTIVE');
CALL sp_SearchEnrollments(101, '', '');

-- Progress: semester 1 includes L01 (2 active), P01 (1 active), and the
-- intentionally empty L02. HAVING 2 keeps L01; HAVING 3 keeps no section.
CALL sp_SectionProgress(1, NULL, 0);
CALL sp_SectionProgress(1, NULL, 2);
CALL sp_SectionProgress(1, NULL, 3);

-- T12/TV02: Kịch bản demo CRUD ghi danh theo nhóm, nộp bài nhiều tệp và tranh chấp hai phiên.
-- 1) Ghi danh nguyên nhóm 1001 cho SV 4 (tạo cả L01 và P01 trong 1 transaction):
-- CALL sp_Enrollment_Insert(1, 4, 1001);
-- 2) Rút môn cả nhóm rồi kích hoạt lại (kiểm tra lại Capacity); sau đó xóa khi chưa có lịch sử:
-- CALL sp_Enrollment_Update(1, <EnrollmentID_mới>, 'WITHDRAWN');
-- CALL sp_Enrollment_Update(1, <EnrollmentID_mới>, 'ACTIVE');
-- CALL sp_Enrollment_Delete(1, <EnrollmentID_mới>);
-- 3) Nộp bài kèm nhiều tệp (nếu tệp 2 có FileSize = -1, toàn bộ bài nộp và tệp 1 bị rollback):
-- CALL sp_SubmitAssignment(3, 501, JSON_ARRAY(
--   JSON_OBJECT('FileName','bai1.sql','FileURL','https://example.org/bai1.sql','FileSize',128),
--   JSON_OBJECT('FileName','bai2.sql','FileURL','https://example.org/bai2.sql','FileSize',256)));
-- 4) Tranh chỗ cuối bằng 2 phiên độc lập (xem tự động hóa ở tests/sql/TV02.mjs: TC13, TC26):
--    Phiên A & B cùng CALL sp_Enrollment_Insert(1, <SV_A/B>, <Group_con_1_cho>) -> chỉ 1 phiên thành công, phiên còn lại nhận E_CAPACITY_FULL.

-- T23/TV04: demo trên bài tập riêng, không sửa bài 501 hoặc ghi danh 701/702.
START TRANSACTION;
INSERT INTO Assessment (SectionID, StaffID, Title, Description, CreatedAt, MaxScore, MaxAttempts)
VALUES (101, 2, 'Demo TV04', 'Đối soát trước và sau', UTC_TIMESTAMP(), 10, 2);
SET @tv04_assignment = LAST_INSERT_ID();
INSERT INTO Assignment (AssessmentID, OpenDate, DueDate, AllowLateSubmission)
VALUES (@tv04_assignment, '2032-02-02 09:00:00', '2032-02-02 10:00:00', FALSE);

SELECT 'Truoc khi nop' AS Buoc, 0 AS SubmissionRows, 0 AS FileRows, SubmissionCount
FROM Assignment WHERE AssessmentID = @tv04_assignment;

-- Ca lỗi: chạy riêng câu INSERT bên dưới ngay sau phần tạo fixture.
-- INSERT INTO Submission (AssignmentID, StudentID, AttemptNo, SubmittedAt, SubmissionStatus)
-- VALUES (@tv04_assignment, 3, 1, '2032-02-02 08:59:59', 'SUBMITTED');
-- Mong đợi E_SUBMISSION_NOT_OPEN; kiểm 0 Submission, 0 SubmissionFile, counter 0 (TC24).
INSERT INTO Submission (AssignmentID, StudentID, AttemptNo, SubmittedAt, SubmissionStatus)
VALUES (@tv04_assignment, 3, 1, '2032-02-02 10:00:00', 'SUBMITTED');
SET @tv04_submission = LAST_INSERT_ID();
INSERT INTO SubmissionFile (SubmissionID, FileNo, FileName, FileURL, FileSize, UploadedAt)
VALUES (@tv04_submission, 1, 'demo.sql', 'https://example.org/demo.sql', 128, UTC_TIMESTAMP());

SELECT 'Sau khi nop' AS Buoc, (SELECT COUNT(*) FROM Submission WHERE AssignmentID = @tv04_assignment) AS SubmissionRows,
       (SELECT COUNT(*) FROM SubmissionFile WHERE SubmissionID = @tv04_submission) AS FileRows, SubmissionCount
FROM Assignment WHERE AssessmentID = @tv04_assignment;

DELETE FROM SubmissionFile WHERE SubmissionID = @tv04_submission;
DELETE FROM Submission WHERE SubmissionID = @tv04_submission;
SELECT 'Sau khi xoa' AS Buoc, (SELECT COUNT(*) FROM Submission WHERE AssignmentID = @tv04_assignment) AS SubmissionRows,
       (SELECT COUNT(*) FROM SubmissionFile WHERE SubmissionID = @tv04_submission) AS FileRows, SubmissionCount
FROM Assignment WHERE AssessmentID = @tv04_assignment;
ROLLBACK;

-- T24/TV04: danh sách bài có bộ đếm lệch; kết quả nghiệm thu là 0 dòng.
SELECT a.AssessmentID, a.SubmissionCount, COUNT(s.SubmissionID) AS ActualCount
FROM Assignment AS a LEFT JOIN Submission AS s ON s.AssignmentID = a.AssessmentID
GROUP BY a.AssessmentID, a.SubmissionCount
HAVING a.SubmissionCount <> COUNT(s.SubmissionID);
-- T30/TV05: chạy `node tests/sql/run.mjs TC40` trên DB thử mới và web cùng DB.
-- Kịch bản thật ở tests/api/tv05-flow.mjs: đăng nhập 5 tài khoản fixture riêng,
-- admin ghi danh nhóm -> SV nộp 2 lần -> chấm chưa công bố -> công bố -> xem/báo cáo
-- -> từ chối xóa E_DELETE_HAS_HISTORY. Đối chiếu AttemptNo, tệp, counter, Grade và quyền.
-- Fixture tự dọn khi kết thúc; không thay đổi SV 3/4 hay ghi danh 701/702.
-- Nếu phần phụ thuộc vẫn là stub, runner ghi TODO đúng bước bị chặn, không ghi PASS.
