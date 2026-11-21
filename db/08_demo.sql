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
-- TODO(T23/TV04) Chuẩn bị DML thử trigger, ghi STATE trước/sau và mã lỗi mong đợi.
-- TODO(T24/TV04) Đối chiếu counter: 
-- SELECT a.AssessmentID, a.SubmissionCount, COUNT(s.SubmissionID) AS ActualCount
-- FROM Assignment a LEFT JOIN Submission s ON s.AssignmentID=a.AssessmentID
-- GROUP BY a.AssessmentID,a.SubmissionCount;
-- TODO(T30/TV05) Gắn TC40: từ ghi danh đến công bố điểm, chạy lại từ DB thử riêng.
