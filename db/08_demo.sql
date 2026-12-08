USE lms;
-- Sổ lệnh thực hành. Các SELECT đầu chỉ đọc fixture.
SELECT UserID, Email, RoleName FROM v_Login ORDER BY UserID;
SELECT e.EnrollmentID, e.StudentID, c.SectionCode, e.EnrollmentStatus
FROM Enrollment e JOIN CourseSection c ON c.SectionID = e.SectionID ORDER BY e.EnrollmentID;
CALL sp_MyAssignments(3);

-- Tìm ghi danh với bộ lọc rỗng và theo lớp, MSSV, trạng thái.
CALL sp_SearchEnrollments(NULL, NULL, NULL);
CALL sp_SearchEnrollments(101, 'DEMO03', 'ACTIVE');
CALL sp_SearchEnrollments(101, '', '');

-- Progress: semester 1 includes L01 (2 active), P01 (1 active), and the
-- intentionally empty L02. HAVING 2 keeps L01; HAVING 3 keeps no section.
CALL sp_SectionProgress(1, NULL, 0);
CALL sp_SectionProgress(1, NULL, 2);
CALL sp_SectionProgress(1, NULL, 3);

-- Kịch bản demo CRUD ghi danh theo nhóm, nộp bài nhiều tệp và tranh chấp hai phiên.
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
-- 4) Tranh chỗ cuối bằng 2 phiên độc lập (xem tự động hóa ở TC13 và TC26):
--    Phiên A & B cùng CALL sp_Enrollment_Insert(1, <SV_A/B>, <Group_con_1_cho>) -> chỉ 1 phiên thành công, phiên còn lại nhận E_CAPACITY_FULL.

-- Đối soát trên bài tập riêng, không sửa bài 501 hoặc ghi danh 701/702.
START TRANSACTION;
INSERT INTO Assessment (SectionID, StaffID, Title, Description, CreatedAt, MaxScore, MaxAttempts)
VALUES (101, 2, 'Đối soát bộ đếm', 'Đối soát trước và sau', UTC_TIMESTAMP(), 10, 2);
SET @demo_assignment = LAST_INSERT_ID();
INSERT INTO Assignment (AssessmentID, OpenDate, DueDate, AllowLateSubmission)
VALUES (@demo_assignment, '2032-02-02 09:00:00', '2032-02-02 10:00:00', FALSE);

SELECT 'Truoc khi nop' AS Buoc, 0 AS SubmissionRows, 0 AS FileRows, SubmissionCount
FROM Assignment WHERE AssessmentID = @demo_assignment;

-- Ca lỗi: chạy riêng câu INSERT bên dưới ngay sau phần tạo fixture.
-- INSERT INTO Submission (AssignmentID, StudentID, AttemptNo, SubmittedAt, SubmissionStatus)
-- VALUES (@demo_assignment, 3, 1, '2032-02-02 08:59:59', 'SUBMITTED');
-- Mong đợi E_SUBMISSION_NOT_OPEN; kiểm 0 Submission, 0 SubmissionFile, counter 0 (TC24).
INSERT INTO Submission (AssignmentID, StudentID, AttemptNo, SubmittedAt, SubmissionStatus)
VALUES (@demo_assignment, 3, 1, '2032-02-02 10:00:00', 'SUBMITTED');
SET @demo_submission = LAST_INSERT_ID();
INSERT INTO SubmissionFile (SubmissionID, FileNo, FileName, FileURL, FileSize, UploadedAt)
VALUES (@demo_submission, 1, 'demo.sql', 'https://example.org/demo.sql', 128, UTC_TIMESTAMP());

SELECT 'Sau khi nop' AS Buoc, (SELECT COUNT(*) FROM Submission WHERE AssignmentID = @demo_assignment) AS SubmissionRows,
       (SELECT COUNT(*) FROM SubmissionFile WHERE SubmissionID = @demo_submission) AS FileRows, SubmissionCount
FROM Assignment WHERE AssessmentID = @demo_assignment;

DELETE FROM SubmissionFile WHERE SubmissionID = @demo_submission;
DELETE FROM Submission WHERE SubmissionID = @demo_submission;
SELECT 'Sau khi xoa' AS Buoc, (SELECT COUNT(*) FROM Submission WHERE AssignmentID = @demo_assignment) AS SubmissionRows,
       (SELECT COUNT(*) FROM SubmissionFile WHERE SubmissionID = @demo_submission) AS FileRows, SubmissionCount
FROM Assignment WHERE AssessmentID = @demo_assignment;
ROLLBACK;

-- Danh sách bài có bộ đếm lệch; kết quả nghiệm thu là 0 dòng.
SELECT a.AssessmentID, a.SubmissionCount, COUNT(s.SubmissionID) AS ActualCount
FROM Assignment AS a LEFT JOIN Submission AS s ON s.AssignmentID = a.AssessmentID
GROUP BY a.AssessmentID, a.SubmissionCount
HAVING a.SubmissionCount <> COUNT(s.SubmissionID);

-- Xem TC40 để chạy luồng ghi danh, nộp bài, chấm điểm và báo cáo qua HTTP.
