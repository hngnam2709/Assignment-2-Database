USE lms;
-- Sổ lệnh thực hành. Các SELECT đầu chỉ đọc fixture.
SELECT UserID, Email, RoleName FROM v_Login ORDER BY UserID;
SELECT e.EnrollmentID, e.StudentID, c.SectionCode, e.EnrollmentStatus
FROM Enrollment e JOIN CourseSection c ON c.SectionID = e.SectionID ORDER BY e.EnrollmentID;
CALL sp_MyAssignments(3);

-- TODO(T18/TV03) Sau khi hoàn tất routine, chọn chạy lần lượt và ghi kết quả.
-- CALL sp_SearchEnrollments(101, 'DEMO03', 'ACTIVE');
-- CALL sp_SectionProgress(1, NULL, 1);
-- SELECT fn_AvgPublishedScore(701), fn_LateSubmissionRate(3, 101);

-- TODO(T12/TV02) Mở hai phiên để thử tranh chỗ cuối, song song nộp cùng bài.
-- CALL sp_Enrollment_Insert(1, 4, 1001);
-- CALL sp_Enrollment_Update(1, <ID_mới>, 'WITHDRAWN');
-- CALL sp_Enrollment_Delete(1, <ID_mới>);
-- CALL sp_SubmitAssignment(3,501,JSON_ARRAY(JSON_OBJECT(
--   'FileName','bai.sql','FileURL','https://example.org/bai.sql','FileSize',128)));
-- CALL sp_GradeSubmission(2,<SubmissionID>,8.50,TRUE);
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
-- TODO(T30/TV05) Gắn TC40: từ ghi danh đến công bố điểm, chạy lại từ DB thử riêng.
