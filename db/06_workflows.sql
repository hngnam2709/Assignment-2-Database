USE lms;
DELIMITER $$

-- Hai procedure ghi dưới đây là phần thành viên tự hiện thực.
DROP PROCEDURE IF EXISTS sp_SubmitAssignment$$
CREATE PROCEDURE sp_SubmitAssignment(IN p_ActorID INT UNSIGNED, IN p_AssignmentID INT UNSIGNED, IN p_Files JSON)
SQL SECURITY DEFINER
BEGIN
  DECLARE EXIT HANDLER FOR SQLEXCEPTION
  BEGIN
    ROLLBACK;
    RESIGNAL;
  END;
  START TRANSACTION;
  -- TODO(T10/TV02) Lấy StudentID từ actor. Khóa hàng Enrollment đúng lớp trước khi cấp AttemptNo. Kiểm MaxAttempts, ghi bài + các file trong cùng transaction. Tự lấy UTC_TIMESTAMP().
  -- Kết quả theo hợp đồng: SELECT SubmissionID, AttemptNo. p_Files là mảng {FileName, FileURL, FileSize}.
  SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'TODO:T10:sp_SubmitAssignment';
  COMMIT;
END$$

DROP PROCEDURE IF EXISTS sp_GradeSubmission$$
CREATE PROCEDURE sp_GradeSubmission(IN p_ActorID INT UNSIGNED, IN p_SubmissionID INT UNSIGNED, IN p_Score DECIMAL(8,2), IN p_Publish BOOLEAN)
SQL SECURITY DEFINER
BEGIN
  DECLARE EXIT HANDLER FOR SQLEXCEPTION
  BEGIN
    ROLLBACK;
    RESIGNAL;
  END;
  START TRANSACTION;
  -- TODO(T27/TV05) Đúng giảng viên phụ trách active, đúng lớp/ghi danh và điểm trong miền. Cập nhật Submission + Grade nguyên tử theo D06.
  -- Kết quả theo hợp đồng: SELECT GradeID, Score, IsPublished.
  SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'TODO:T27:sp_GradeSubmission';
  COMMIT;
END$$

-- Đường đọc và đăng nhập mẫu để thử web ngay. Tất cả nhận ActorID từ session phía server.
DROP PROCEDURE IF EXISTS sp_TouchLogin$$
CREATE PROCEDURE sp_TouchLogin(IN p_ActorID INT UNSIGNED)
UPDATE UserAccount SET LastAccessAt = UTC_TIMESTAMP() WHERE UserID = p_ActorID AND AccountStatus = 'ACTIVE'$$

DROP PROCEDURE IF EXISTS sp_MyAssignments$$
CREATE PROCEDURE sp_MyAssignments(IN p_ActorID INT UNSIGNED)
SELECT x.AssessmentID AS AssignmentID, x.Title, c.SectionCode, a.DueDate, a.SubmissionCount
FROM Enrollment e JOIN CourseSection c ON c.SectionID = e.SectionID
JOIN Assessment x ON x.SectionID = c.SectionID JOIN Assignment a ON a.AssessmentID = x.AssessmentID
WHERE e.StudentID = p_ActorID AND e.EnrollmentStatus = 'ACTIVE'
ORDER BY a.DueDate, x.AssessmentID$$

DROP PROCEDURE IF EXISTS sp_MySubmissions$$
CREATE PROCEDURE sp_MySubmissions(IN p_ActorID INT UNSIGNED)
SELECT s.SubmissionID, s.AssignmentID, s.AttemptNo, s.SubmittedAt, s.SubmissionStatus,
       (s.SubmittedAt > a.DueDate) AS IsLate
FROM Submission s JOIN Assignment a ON a.AssessmentID = s.AssignmentID
WHERE s.StudentID = p_ActorID ORDER BY s.SubmittedAt DESC, s.SubmissionID DESC$$

DROP PROCEDURE IF EXISTS sp_StaffInbox$$
CREATE PROCEDURE sp_StaffInbox(IN p_ActorID INT UNSIGNED)
SELECT s.SubmissionID, x.Title, c.SectionCode, s.StudentID, s.AttemptNo, x.MaxScore, s.Score
FROM Submission s JOIN Assessment x ON x.AssessmentID = s.AssignmentID
JOIN CourseSection c ON c.SectionID = x.SectionID
WHERE c.PrimaryInstructorID = p_ActorID AND s.SubmissionStatus = 'SUBMITTED'
ORDER BY s.SubmittedAt DESC, s.SubmissionID DESC$$

DROP PROCEDURE IF EXISTS sp_MyPublishedGrades$$
CREATE PROCEDURE sp_MyPublishedGrades(IN p_ActorID INT UNSIGNED)
SELECT x.Title, c.SectionCode, g.Score, x.MaxScore, ROUND(g.Score / x.MaxScore * 100, 2) AS ScorePercent
FROM Grade g JOIN Enrollment e ON e.EnrollmentID = g.EnrollmentID
JOIN Assessment x ON x.AssessmentID = g.AssessmentID AND x.SectionID = e.SectionID
JOIN CourseSection c ON c.SectionID = e.SectionID
WHERE e.StudentID = p_ActorID AND e.EnrollmentStatus <> 'WITHDRAWN' AND g.IsPublished = TRUE
ORDER BY g.GradedAt DESC, g.GradeID DESC$$

-- TODO(T07/TV02) Thống nhất chính sách nhóm, ngoại lệ sĩ số và point-in-time khi khóa nhiều lớp.
-- TODO(T04/TV01) Bổ sung routine quản trị user/môn và tạo đầy đủ các subtype theo D04.
-- TODO(T21/TV04) Bổ sung đường ghi quiz và feedback, kiểm quyền và vòng cha/con.

DELIMITER ;
