USE lms;
DELIMITER $$

-- Dọn tên đối tượng của cơ sở dữ liệu đã dựng ở phiên bản trước.
DROP TRIGGER IF EXISTS tr_Assessment_TV04_BU$$
DROP TRIGGER IF EXISTS tr_TV05_Grade_BI$$
DROP TRIGGER IF EXISTS tr_TV05_Grade_BU$$
DROP TRIGGER IF EXISTS tr_TV05_Assessment_Grade_BU$$
DROP TRIGGER IF EXISTS tr_TV05_Enrollment_Grade_BU$$
DROP PROCEDURE IF EXISTS sp_TV05_ValidateGrade$$

-- Compose nạp trigger sau dữ liệu mẫu và đối soát bộ đếm.
-- Các trigger bảo vệ đường ghi trực tiếp và các procedure dùng chung.
DROP TRIGGER IF EXISTS tr_Submission_Validate_BI$$
CREATE TRIGGER tr_Submission_Validate_BI BEFORE INSERT ON Submission FOR EACH ROW
BEGIN
  DECLARE v_OpenDate DATETIME DEFAULT NULL;
  DECLARE v_DueDate DATETIME DEFAULT NULL;
  DECLARE v_AllowLate BOOLEAN DEFAULT FALSE;
  DECLARE v_SectionID INT UNSIGNED DEFAULT NULL;
  DECLARE v_EnrollmentID INT UNSIGNED DEFAULT NULL;
  DECLARE v_MaxAttempts INT UNSIGNED DEFAULT NULL;
  DECLARE v_MaxScore DECIMAL(8,2) DEFAULT NULL;

  SELECT a.OpenDate, a.DueDate, a.AllowLateSubmission,
        assessment.SectionID, assessment.MaxAttempts, assessment.MaxScore
    INTO v_OpenDate, v_DueDate, v_AllowLate,
        v_SectionID, v_MaxAttempts, v_MaxScore
  FROM Assignment AS a
  JOIN Assessment AS assessment
    ON assessment.AssessmentID = a.AssessmentID
  WHERE a.AssessmentID = NEW.AssignmentID
  FOR SHARE OF assessment;

  IF v_OpenDate IS NULL THEN
    SIGNAL SQLSTATE '45000'
      SET MESSAGE_TEXT = 'E_NOT_FOUND';
  END IF;

  SELECT e.EnrollmentID INTO v_EnrollmentID
  FROM Enrollment AS e
  JOIN UserAccount AS u ON u.UserID = e.StudentID
  WHERE e.StudentID = NEW.StudentID
    AND e.SectionID = v_SectionID
    AND e.EnrollmentStatus = 'ACTIVE'
    AND u.AccountStatus = 'ACTIVE'
  FOR SHARE;

  IF v_EnrollmentID IS NULL THEN
    SIGNAL SQLSTATE '45000'
      SET MESSAGE_TEXT = 'E_FORBIDDEN';
  END IF;

  IF NEW.SubmittedAt < v_OpenDate THEN
    SIGNAL SQLSTATE '45000'
      SET MESSAGE_TEXT = 'E_SUBMISSION_NOT_OPEN';
  END IF;

  IF NEW.SubmissionStatus = 'SUBMITTED'
    AND NEW.SubmittedAt > v_DueDate
    AND v_AllowLate = FALSE THEN
    SIGNAL SQLSTATE '45000'
      SET MESSAGE_TEXT = 'E_LATE_NOT_ALLOWED';
  END IF;

  IF v_MaxAttempts IS NOT NULL AND NEW.AttemptNo > v_MaxAttempts THEN
    SIGNAL SQLSTATE '45000'
      SET MESSAGE_TEXT = 'E_ATTEMPT_LIMIT';
  END IF;

  IF NEW.Score IS NOT NULL
    AND (NEW.Score < 0 OR NEW.Score > v_MaxScore) THEN
    SIGNAL SQLSTATE '45000'
      SET MESSAGE_TEXT = 'E_SCORE_RANGE';
  END IF;
END$$

DROP TRIGGER IF EXISTS tr_Submission_Validate_BU$$
CREATE TRIGGER tr_Submission_Validate_BU BEFORE UPDATE ON Submission FOR EACH ROW
BEGIN
  DECLARE v_OpenDate DATETIME DEFAULT NULL;
  DECLARE v_DueDate DATETIME DEFAULT NULL;
  DECLARE v_AllowLate BOOLEAN DEFAULT FALSE;
  DECLARE v_SectionID INT UNSIGNED DEFAULT NULL;
  DECLARE v_EnrollmentID INT UNSIGNED DEFAULT NULL;
  DECLARE v_MaxAttempts INT UNSIGNED DEFAULT NULL;
  DECLARE v_MaxScore DECIMAL(8,2) DEFAULT NULL;

  SELECT a.OpenDate, a.DueDate, a.AllowLateSubmission,
        assessment.SectionID, assessment.MaxAttempts, assessment.MaxScore
    INTO v_OpenDate, v_DueDate, v_AllowLate,
        v_SectionID, v_MaxAttempts, v_MaxScore
  FROM Assignment AS a
  JOIN Assessment AS assessment
    ON assessment.AssessmentID = a.AssessmentID
  WHERE a.AssessmentID = NEW.AssignmentID
  FOR SHARE OF assessment;

  IF v_OpenDate IS NULL THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'E_NOT_FOUND';
  END IF;

  -- Chấm điểm được phép trên lượt đã gửi. Một lượt gửi lại phải là dòng mới.
  IF OLD.SubmissionStatus = 'SUBMITTED'
     AND (NEW.AssignmentID <> OLD.AssignmentID
          OR NEW.StudentID <> OLD.StudentID
          OR NEW.AttemptNo <> OLD.AttemptNo
          OR NEW.SubmittedAt <> OLD.SubmittedAt
          OR NEW.SubmissionStatus <> OLD.SubmissionStatus) THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'E_INVALID_TRANSITION';
  END IF;

  IF NEW.AssignmentID <> OLD.AssignmentID
     OR NEW.SubmittedAt <> OLD.SubmittedAt
     OR NEW.SubmissionStatus <> OLD.SubmissionStatus
     OR NEW.StudentID <> OLD.StudentID
     OR NEW.AttemptNo <> OLD.AttemptNo THEN

    SELECT e.EnrollmentID INTO v_EnrollmentID
    FROM Enrollment AS e
    JOIN UserAccount AS u ON u.UserID = e.StudentID
    WHERE e.StudentID = NEW.StudentID
      AND e.SectionID = v_SectionID
      AND e.EnrollmentStatus = 'ACTIVE'
      AND u.AccountStatus = 'ACTIVE'
    FOR SHARE;

    IF v_EnrollmentID IS NULL THEN
      SIGNAL SQLSTATE '45000'
        SET MESSAGE_TEXT = 'E_FORBIDDEN';
    END IF;

    IF NEW.SubmittedAt < v_OpenDate THEN
      SIGNAL SQLSTATE '45000'
        SET MESSAGE_TEXT = 'E_SUBMISSION_NOT_OPEN';
    END IF;

    IF NEW.SubmissionStatus = 'SUBMITTED'
       AND NEW.SubmittedAt > v_DueDate
       AND v_AllowLate = FALSE THEN
      SIGNAL SQLSTATE '45000'
        SET MESSAGE_TEXT = 'E_LATE_NOT_ALLOWED';
    END IF;

    IF v_MaxAttempts IS NOT NULL AND NEW.AttemptNo > v_MaxAttempts THEN
      SIGNAL SQLSTATE '45000'
        SET MESSAGE_TEXT = 'E_ATTEMPT_LIMIT';
    END IF;
  END IF;

  IF NEW.Score IS NOT NULL
    AND (NEW.Score < 0 OR NEW.Score > v_MaxScore) THEN
    SIGNAL SQLSTATE '45000'
      SET MESSAGE_TEXT = 'E_SCORE_RANGE';
  END IF;
END$$

DROP TRIGGER IF EXISTS tr_Submission_Count_AI$$
CREATE TRIGGER tr_Submission_Count_AI AFTER INSERT ON Submission FOR EACH ROW
BEGIN
  UPDATE Assignment
  SET SubmissionCount = SubmissionCount + 1
  WHERE AssessmentID = NEW.AssignmentID;
END$$

DROP TRIGGER IF EXISTS tr_Submission_Count_AD$$
CREATE TRIGGER tr_Submission_Count_AD AFTER DELETE ON Submission FOR EACH ROW
BEGIN
  UPDATE Assignment
  SET SubmissionCount = SubmissionCount - 1
  WHERE AssessmentID = OLD.AssignmentID;
END$$

DROP TRIGGER IF EXISTS tr_Submission_Count_AU$$
CREATE TRIGGER tr_Submission_Count_AU AFTER UPDATE ON Submission FOR EACH ROW
BEGIN
  IF OLD.AssignmentID <> NEW.AssignmentID THEN
    UPDATE Assignment
    SET SubmissionCount = SubmissionCount - 1
    WHERE AssessmentID = OLD.AssignmentID;

    UPDATE Assignment
    SET SubmissionCount = SubmissionCount + 1
    WHERE AssessmentID = NEW.AssignmentID;
  END IF;
END$$

-- Khởi tạo đúng counter khi cài trigger sau dữ liệu mẫu. Chạy khi DB thực hành không có người đang ghi.
UPDATE Assignment a SET SubmissionCount = (
  SELECT COUNT(*) FROM Submission s WHERE s.AssignmentID = a.AssessmentID
)$$

-- Bảo vệ lớp và miền điểm của các lượt đã ghi khi sửa Assessment.
DROP TRIGGER IF EXISTS tr_Assessment_Attempt_BU$$
CREATE TRIGGER tr_Assessment_Attempt_BU BEFORE UPDATE ON Assessment FOR EACH ROW
BEGIN
  IF NEW.SectionID <> OLD.SectionID AND (
    EXISTS (SELECT 1 FROM Submission WHERE AssignmentID = OLD.AssessmentID FOR SHARE)
    OR EXISTS (SELECT 1 FROM QuizAttempt WHERE QuizID = OLD.AssessmentID FOR SHARE)
  ) THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'E_INVALID_TRANSITION';
  END IF;

  IF NEW.MaxScore < OLD.MaxScore AND (
    EXISTS (SELECT 1 FROM Submission
            WHERE AssignmentID = OLD.AssessmentID AND Score > NEW.MaxScore FOR SHARE)
    OR EXISTS (SELECT 1 FROM QuizAttempt
               WHERE QuizID = OLD.AssessmentID AND Score > NEW.MaxScore FOR SHARE)
  ) THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'E_SCORE_RANGE';
  END IF;

  IF NEW.MaxAttempts IS NOT NULL
     AND NOT (NEW.MaxAttempts <=> OLD.MaxAttempts)
     AND EXISTS (SELECT 1 FROM QuizAttempt
                 WHERE QuizID = OLD.AssessmentID AND AttemptNo > NEW.MaxAttempts FOR SHARE) THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'E_ATTEMPT_LIMIT';
  END IF;
END$$

-- Thêm và sửa lượt quiz dùng chung quy tắc kiểm tra.
DROP TRIGGER IF EXISTS tr_QuizAttempt_Validate_BI$$
DROP TRIGGER IF EXISTS tr_QuizAttempt_Validate_BU$$
DROP PROCEDURE IF EXISTS sp_Internal_ValidateQuizAttempt$$
CREATE PROCEDURE sp_Internal_ValidateQuizAttempt(
  IN p_QuizID INT UNSIGNED, IN p_StudentID INT UNSIGNED, IN p_AttemptNo INT UNSIGNED,
  IN p_StartedAt DATETIME, IN p_FinishedAt DATETIME, IN p_Score DECIMAL(8,2),
  IN p_NewAttempt BOOLEAN, IN p_CheckAccess BOOLEAN)
BEGIN
  DECLARE v_SectionID INT UNSIGNED DEFAULT NULL;
  DECLARE v_EnrollmentID INT UNSIGNED DEFAULT NULL;
  DECLARE v_LastAttempt INT UNSIGNED;
  DECLARE v_OpenTime DATETIME;
  DECLARE v_CloseTime DATETIME;
  DECLARE v_Duration INT UNSIGNED;
  DECLARE v_MaxAttempts INT UNSIGNED;
  DECLARE v_MaxScore DECIMAL(8,2);

  SELECT a.SectionID, q.OpenTime, q.CloseTime, q.DurationMinutes, a.MaxAttempts, a.MaxScore
    INTO v_SectionID, v_OpenTime, v_CloseTime, v_Duration, v_MaxAttempts, v_MaxScore
  FROM Quiz q JOIN Assessment a ON a.AssessmentID = q.AssessmentID
  WHERE q.AssessmentID = p_QuizID FOR SHARE;

  IF v_SectionID IS NULL THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'E_NOT_FOUND';
  END IF;

  IF p_CheckAccess THEN
    -- Một ghi danh là điểm khóa chung cho các lượt của cùng sinh viên trong lớp.
    SELECT e.EnrollmentID INTO v_EnrollmentID
    FROM Enrollment e JOIN UserAccount u ON u.UserID = e.StudentID
    WHERE e.StudentID = p_StudentID AND e.SectionID = v_SectionID
      AND e.EnrollmentStatus = 'ACTIVE' AND u.AccountStatus = 'ACTIVE'
    FOR UPDATE OF e FOR SHARE OF u;
    IF v_EnrollmentID IS NULL THEN
      SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'E_FORBIDDEN';
    END IF;
  END IF;

  IF p_NewAttempt THEN
    IF v_MaxAttempts IS NOT NULL AND p_AttemptNo > v_MaxAttempts THEN
      SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'E_ATTEMPT_LIMIT';
    END IF;
    SELECT COALESCE(MAX(AttemptNo), 0) INTO v_LastAttempt FROM QuizAttempt
    WHERE QuizID = p_QuizID AND StudentID = p_StudentID FOR SHARE;
    IF p_AttemptNo <> v_LastAttempt + 1 THEN
      SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'E_INVALID_INPUT:QUIZ_ATTEMPT_NO';
    END IF;
  END IF;

  IF p_StartedAt < v_OpenTime OR p_StartedAt > v_CloseTime
     OR (p_FinishedAt IS NOT NULL AND
         (p_FinishedAt < p_StartedAt OR p_FinishedAt > v_CloseTime
          OR p_FinishedAt > TIMESTAMPADD(MINUTE, v_Duration, p_StartedAt))) THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'E_INVALID_INPUT:QUIZ_TIME';
  END IF;

  IF p_Score IS NOT NULL AND (p_Score < 0 OR p_Score > v_MaxScore) THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'E_SCORE_RANGE';
  END IF;
END$$

CREATE TRIGGER tr_QuizAttempt_Validate_BI BEFORE INSERT ON QuizAttempt FOR EACH ROW
BEGIN
  CALL sp_Internal_ValidateQuizAttempt(NEW.QuizID, NEW.StudentID, NEW.AttemptNo,
    NEW.StartedAt, NEW.FinishedAt, NEW.Score, TRUE, TRUE);
END$$

CREATE TRIGGER tr_QuizAttempt_Validate_BU BEFORE UPDATE ON QuizAttempt FOR EACH ROW
BEGIN
  IF NEW.QuizID <> OLD.QuizID OR NEW.StudentID <> OLD.StudentID
     OR NEW.AttemptNo <> OLD.AttemptNo OR NEW.StartedAt <> OLD.StartedAt
     OR (OLD.FinishedAt IS NOT NULL AND NOT (NEW.FinishedAt <=> OLD.FinishedAt)) THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'E_INVALID_TRANSITION';
  END IF;
  CALL sp_Internal_ValidateQuizAttempt(NEW.QuizID, NEW.StudentID, NEW.AttemptNo,
    NEW.StartedAt, NEW.FinishedAt, NEW.Score, FALSE, NOT (NEW.FinishedAt <=> OLD.FinishedAt));
END$$

DROP TRIGGER IF EXISTS tr_Quiz_ProtectAttempts_BU$$
CREATE TRIGGER tr_Quiz_ProtectAttempts_BU BEFORE UPDATE ON Quiz FOR EACH ROW
BEGIN
  IF (NEW.OpenTime <> OLD.OpenTime OR NEW.CloseTime <> OLD.CloseTime
      OR NEW.DurationMinutes <> OLD.DurationMinutes) AND EXISTS (
    SELECT 1 FROM QuizAttempt qa WHERE qa.QuizID = OLD.AssessmentID
      AND (qa.StartedAt < NEW.OpenTime OR qa.StartedAt > NEW.CloseTime
           OR qa.FinishedAt > NEW.CloseTime
           OR qa.FinishedAt > TIMESTAMPADD(MINUTE, NEW.DurationMinutes, qa.StartedAt))
    FOR SHARE
  ) THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'E_INVALID_INPUT:QUIZ_TIME';
  END IF;
END$$

-- Cha phản hồi phải cùng bài nộp. Khóa bài nộp trước khi duyệt tổ tiên.
DROP TRIGGER IF EXISTS tr_Feedback_Validate_BI$$
DROP TRIGGER IF EXISTS tr_Feedback_Validate_BU$$
DROP PROCEDURE IF EXISTS sp_Internal_ValidateFeedback$$
CREATE PROCEDURE sp_Internal_ValidateFeedback(
  IN p_FeedbackID INT UNSIGNED, IN p_SubmissionID INT UNSIGNED,
  IN p_UserID INT UNSIGNED, IN p_ParentID INT UNSIGNED)
BEGIN
  DECLARE v_StudentID INT UNSIGNED DEFAULT NULL;
  DECLARE v_InstructorID INT UNSIGNED DEFAULT NULL;
  DECLARE v_ActiveID INT UNSIGNED DEFAULT NULL;
  DECLARE v_CurrentID INT UNSIGNED DEFAULT NULL;
  DECLARE v_NextID INT UNSIGNED DEFAULT NULL;
  DECLARE v_ParentSubmissionID INT UNSIGNED DEFAULT NULL;
  DECLARE v_Remaining INT UNSIGNED;

  SELECT s.StudentID, c.PrimaryInstructorID INTO v_StudentID, v_InstructorID
  FROM Submission s
  JOIN Assessment a ON a.AssessmentID = s.AssignmentID
  JOIN CourseSection c ON c.SectionID = a.SectionID
  WHERE s.SubmissionID = p_SubmissionID FOR UPDATE OF s FOR SHARE OF a, c;
  IF v_StudentID IS NULL THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'E_NOT_FOUND';
  END IF;

  SELECT UserID INTO v_ActiveID FROM UserAccount
  WHERE UserID = p_UserID AND AccountStatus = 'ACTIVE' FOR SHARE;
  IF v_ActiveID IS NULL OR (p_UserID <> v_StudentID AND NOT (p_UserID <=> v_InstructorID)) THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'E_FORBIDDEN';
  END IF;

  IF p_ParentID IS NOT NULL THEN
    SELECT COUNT(*) INTO v_Remaining FROM Feedback
    WHERE SubmissionID = p_SubmissionID FOR SHARE;
    SET v_CurrentID = p_ParentID;
    WHILE v_CurrentID IS NOT NULL DO
      IF v_CurrentID = p_FeedbackID THEN
        SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'E_INVALID_TRANSITION:FEEDBACK_CYCLE';
      END IF;
      SET v_ParentSubmissionID = NULL;
      SELECT SubmissionID, ParentFeedbackID INTO v_ParentSubmissionID, v_NextID
      FROM Feedback WHERE FeedbackID = v_CurrentID FOR SHARE;
      IF v_ParentSubmissionID IS NULL OR v_ParentSubmissionID <> p_SubmissionID THEN
        SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'E_INVALID_INPUT:FEEDBACK_PARENT';
      END IF;
      IF v_Remaining = 0 THEN
        SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'E_INVALID_TRANSITION:FEEDBACK_CYCLE';
      END IF;
      SET v_CurrentID = v_NextID;
      SET v_Remaining = v_Remaining - 1;
    END WHILE;
  END IF;
END$$

CREATE TRIGGER tr_Feedback_Validate_BI BEFORE INSERT ON Feedback FOR EACH ROW
BEGIN
  CALL sp_Internal_ValidateFeedback(NEW.FeedbackID, NEW.SubmissionID, NEW.UserID, NEW.ParentFeedbackID);
END$$

CREATE TRIGGER tr_Feedback_Validate_BU BEFORE UPDATE ON Feedback FOR EACH ROW
BEGIN
  IF NEW.FeedbackID <> OLD.FeedbackID OR NEW.SubmissionID <> OLD.SubmissionID
     OR NEW.UserID <> OLD.UserID THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'E_INVALID_TRANSITION';
  END IF;
  CALL sp_Internal_ValidateFeedback(NEW.FeedbackID, NEW.SubmissionID, NEW.UserID, NEW.ParentFeedbackID);
END$$

-- RB17: tài liệu chỉ được chia sẻ vào lớp mà uploader đang là giảng viên chính.
-- Kiểm tra ở cả hai phía để UPDATE uploader/giảng viên không làm hỏng liên kết hiện có.
DROP TRIGGER IF EXISTS tr_Section_Resource_Staff_BI$$
CREATE TRIGGER tr_Section_Resource_Staff_BI BEFORE INSERT ON Section_Resource FOR EACH ROW
BEGIN
  DECLARE v_StaffID INT UNSIGNED DEFAULT NULL;
  DECLARE v_InstructorID INT UNSIGNED DEFAULT NULL;
  SELECT r.StaffID, s.PrimaryInstructorID
    INTO v_StaffID, v_InstructorID
    FROM LearningResource AS r
    JOIN CourseSection AS s ON s.SectionID = NEW.SectionID
   WHERE r.ResourceID = NEW.ResourceID FOR SHARE;
  IF v_InstructorID IS NULL OR NOT (v_StaffID <=> v_InstructorID) THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'E_FORBIDDEN';
  END IF;
END$$

DROP TRIGGER IF EXISTS tr_Section_Resource_Staff_BU$$
CREATE TRIGGER tr_Section_Resource_Staff_BU BEFORE UPDATE ON Section_Resource FOR EACH ROW
BEGIN
  DECLARE v_StaffID INT UNSIGNED DEFAULT NULL;
  DECLARE v_InstructorID INT UNSIGNED DEFAULT NULL;
  SELECT r.StaffID, s.PrimaryInstructorID
    INTO v_StaffID, v_InstructorID
    FROM LearningResource AS r
    JOIN CourseSection AS s ON s.SectionID = NEW.SectionID
   WHERE r.ResourceID = NEW.ResourceID FOR SHARE;
  IF v_InstructorID IS NULL OR NOT (v_StaffID <=> v_InstructorID) THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'E_FORBIDDEN';
  END IF;
END$$

DROP TRIGGER IF EXISTS tr_LearningResource_Staff_BU$$
CREATE TRIGGER tr_LearningResource_Staff_BU BEFORE UPDATE ON LearningResource FOR EACH ROW
BEGIN
  DECLARE v_BadLinks INT UNSIGNED DEFAULT 0;
  SELECT COUNT(*) INTO v_BadLinks
    FROM Section_Resource AS sr
    JOIN CourseSection AS s ON s.SectionID = sr.SectionID
   WHERE sr.ResourceID = NEW.ResourceID
     AND NOT (s.PrimaryInstructorID <=> NEW.StaffID) FOR SHARE;
  IF v_BadLinks > 0 THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'E_FORBIDDEN';
  END IF;
END$$

DROP TRIGGER IF EXISTS tr_CourseSection_Resource_BU$$
CREATE TRIGGER tr_CourseSection_Resource_BU BEFORE UPDATE ON CourseSection FOR EACH ROW
BEGIN
  DECLARE v_BadLinks INT UNSIGNED DEFAULT 0;
  SELECT COUNT(*) INTO v_BadLinks
    FROM Section_Resource AS sr
    JOIN LearningResource AS r ON r.ResourceID = sr.ResourceID
   WHERE sr.SectionID = NEW.SectionID
     AND NOT (r.StaffID <=> NEW.PrimaryInstructorID) FOR SHARE;
  IF v_BadLinks > 0 THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'E_FORBIDDEN';
  END IF;
END$$
-- Kiểm tra dùng chung cho thao tác thêm hoặc cập nhật điểm.
DROP PROCEDURE IF EXISTS sp_Internal_ValidateGrade$$
CREATE PROCEDURE sp_Internal_ValidateGrade(IN p_EnrollmentID INT UNSIGNED,IN p_AssessmentID INT UNSIGNED,
  IN p_StaffID INT UNSIGNED,IN p_Score DECIMAL(8,2),IN p_Published BOOLEAN)
SQL SECURITY DEFINER
BEGIN
  DECLARE v_Section INT UNSIGNED DEFAULT NULL;
  DECLARE v_EnrollmentSection INT UNSIGNED DEFAULT NULL;
  DECLARE v_MaxScore DECIMAL(8,2);
  DECLARE v_Status VARCHAR(12);
  DECLARE v_Instructor INT UNSIGNED DEFAULT NULL;
  DECLARE v_Staff INT UNSIGNED DEFAULT NULL;
  SELECT SectionID,EnrollmentStatus INTO v_EnrollmentSection,v_Status FROM Enrollment
    WHERE EnrollmentID=p_EnrollmentID FOR SHARE;
  SELECT SectionID,MaxScore INTO v_Section,v_MaxScore FROM Assessment
    WHERE AssessmentID=p_AssessmentID FOR SHARE;
  IF v_Section IS NULL OR v_EnrollmentSection IS NULL THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='E_NOT_FOUND';
  END IF;
  IF v_Section<>v_EnrollmentSection OR v_Status='WITHDRAWN' THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='E_INVALID_TRANSITION';
  END IF;
  SELECT PrimaryInstructorID INTO v_Instructor FROM CourseSection WHERE SectionID=v_Section FOR SHARE;
  SELECT s.UserID INTO v_Staff FROM Staff s JOIN UserAccount u ON u.UserID=s.UserID
    WHERE s.UserID=p_StaffID AND u.AccountStatus='ACTIVE' FOR SHARE;
  IF v_Staff IS NULL OR v_Instructor IS NULL OR v_Instructor<>p_StaffID THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='E_FORBIDDEN';
  END IF;
  IF p_Score IS NULL OR p_Score<0 OR p_Score>v_MaxScore THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='E_SCORE_RANGE';
  END IF;
  IF p_Published IS NULL OR p_Published NOT IN (0,1) THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='E_INVALID_INPUT';
  END IF;
END$$

DROP TRIGGER IF EXISTS tr_Grade_Validate_BI$$
CREATE TRIGGER tr_Grade_Validate_BI BEFORE INSERT ON Grade FOR EACH ROW
BEGIN
  CALL sp_Internal_ValidateGrade(NEW.EnrollmentID,NEW.AssessmentID,NEW.StaffID,NEW.Score,NEW.IsPublished);
END$$
DROP TRIGGER IF EXISTS tr_Grade_Validate_BU$$
CREATE TRIGGER tr_Grade_Validate_BU BEFORE UPDATE ON Grade FOR EACH ROW
BEGIN
  CALL sp_Internal_ValidateGrade(NEW.EnrollmentID,NEW.AssessmentID,NEW.StaffID,NEW.Score,NEW.IsPublished);
END$$
DROP TRIGGER IF EXISTS tr_Assessment_Grade_BU$$
CREATE TRIGGER tr_Assessment_Grade_BU BEFORE UPDATE ON Assessment FOR EACH ROW
BEGIN
  DECLARE v_Invalid INT UNSIGNED DEFAULT 0;
  IF NEW.MaxScore<OLD.MaxScore THEN
    SELECT COUNT(*) INTO v_Invalid FROM Grade WHERE AssessmentID=OLD.AssessmentID AND Score>NEW.MaxScore FOR SHARE;
    IF v_Invalid>0 THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='E_SCORE_RANGE'; END IF;
  END IF;
  IF NEW.SectionID<>OLD.SectionID THEN
    SELECT COUNT(*) INTO v_Invalid FROM Grade WHERE AssessmentID=OLD.AssessmentID FOR SHARE;
    IF v_Invalid>0 THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='E_INVALID_TRANSITION'; END IF;
  END IF;
END$$
DROP TRIGGER IF EXISTS tr_Enrollment_Grade_BU$$
CREATE TRIGGER tr_Enrollment_Grade_BU BEFORE UPDATE ON Enrollment FOR EACH ROW
BEGIN
  DECLARE v_Grades INT UNSIGNED DEFAULT 0;
  IF NEW.StudentID<>OLD.StudentID OR NEW.SectionID<>OLD.SectionID THEN
    SELECT COUNT(*) INTO v_Grades FROM Grade WHERE EnrollmentID=OLD.EnrollmentID FOR SHARE;
    IF v_Grades>0 THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='E_INVALID_TRANSITION'; END IF;
  END IF;
END$$

-- =====================================================================
-- Tổ chức, phân quyền và lịch (RB02, RB05, RB06, RB18, D04)
-- Mã lỗi: E_ISA_VIOLATION, E_THEORY_REQUIRED, E_DUPLICATE_COMPONENT, E_SCHEDULE_CONFLICT[:ROOM|:INSTRUCTOR],
--         E_ALREADY_ASSIGNED, E_FACULTY_MISMATCH[:HEAD], E_ALREADY_HEAD  (đã thêm vào web/src/errors.cjs).
-- Biến phiên bảo trì/ngoại lệ (chỉ routine hoặc test đặt, web chỉ có quyền EXECUTE):
--   @lms_maintenance = 1        cho phép xóa cặp cha/subtype qua routine quản trị hoặc khi dọn fixture.
--   @lms_reassign_section = ID  cho phép đổi/gỡ PrimaryInstructorID của đúng lớp đó (sp_Admin_ReassignInstructor).
-- Mọi kiểm tra tồn tại dùng khóa đọc (FOR SHARE/UPDATE) để thấy dữ liệu mới nhất của giao dịch khác,
-- và khóa hàng cha trước (UserAccount/Assessment/Semester) để hai phiên ghi song song bị xếp hàng.
-- =====================================================================

-- ISA UserAccount: disjoint. Student không được trùng subtype khác của cùng UserID.
DROP TRIGGER IF EXISTS tr_Student_ISA_BI$$
CREATE TRIGGER tr_Student_ISA_BI BEFORE INSERT ON Student FOR EACH ROW
BEGIN
  DECLARE v_Id INT UNSIGNED DEFAULT NULL;
  DECLARE v_Cnt INT UNSIGNED DEFAULT 0;
  SELECT UserID INTO v_Id FROM UserAccount WHERE UserID = NEW.UserID FOR UPDATE;
  SELECT COUNT(*) INTO v_Cnt FROM Staff WHERE UserID = NEW.UserID FOR SHARE;
  IF v_Cnt > 0 THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'E_ISA_VIOLATION:STAFF'; END IF;
  SELECT COUNT(*) INTO v_Cnt FROM Admin WHERE UserID = NEW.UserID FOR SHARE;
  IF v_Cnt > 0 THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'E_ISA_VIOLATION:ADMIN'; END IF;
END$$

DROP TRIGGER IF EXISTS tr_Student_ISA_BU$$
CREATE TRIGGER tr_Student_ISA_BU BEFORE UPDATE ON Student FOR EACH ROW
BEGIN
  -- Đổi khóa chính là chuyển danh tính sang cha khác: làm cha cũ mất subtype (total) và có thể trùng subtype (disjoint).
  IF NOT (NEW.UserID <=> OLD.UserID) THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'E_ISA_VIOLATION:KEY'; END IF;
END$$

DROP TRIGGER IF EXISTS tr_Student_ISA_BD$$
CREATE TRIGGER tr_Student_ISA_BD BEFORE DELETE ON Student FOR EACH ROW
BEGIN
  -- Total: xóa subtype sẽ để lại UserAccount không thuộc loại nào. Tài khoản/hoạt động được khóa hoặc hủy, không xóa.
  IF NOT (@lms_maintenance <=> 1) THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'E_ISA_VIOLATION:DELETE'; END IF;
END$$

-- ISA UserAccount: disjoint. Staff không được trùng subtype khác của cùng UserID.
DROP TRIGGER IF EXISTS tr_Staff_ISA_BI$$
CREATE TRIGGER tr_Staff_ISA_BI BEFORE INSERT ON Staff FOR EACH ROW
BEGIN
  DECLARE v_Id INT UNSIGNED DEFAULT NULL;
  DECLARE v_Cnt INT UNSIGNED DEFAULT 0;
  SELECT UserID INTO v_Id FROM UserAccount WHERE UserID = NEW.UserID FOR UPDATE;
  SELECT COUNT(*) INTO v_Cnt FROM Student WHERE UserID = NEW.UserID FOR SHARE;
  IF v_Cnt > 0 THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'E_ISA_VIOLATION:STUDENT'; END IF;
  SELECT COUNT(*) INTO v_Cnt FROM Admin WHERE UserID = NEW.UserID FOR SHARE;
  IF v_Cnt > 0 THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'E_ISA_VIOLATION:ADMIN'; END IF;
END$$

DROP TRIGGER IF EXISTS tr_Staff_ISA_BU$$
CREATE TRIGGER tr_Staff_ISA_BU BEFORE UPDATE ON Staff FOR EACH ROW
BEGIN
  -- Đổi khóa chính là chuyển danh tính sang cha khác: làm cha cũ mất subtype (total) và có thể trùng subtype (disjoint).
  IF NOT (NEW.UserID <=> OLD.UserID) THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'E_ISA_VIOLATION:KEY'; END IF;
END$$

DROP TRIGGER IF EXISTS tr_Staff_ISA_BD$$
CREATE TRIGGER tr_Staff_ISA_BD BEFORE DELETE ON Staff FOR EACH ROW
BEGIN
  -- Total: xóa subtype sẽ để lại UserAccount không thuộc loại nào. Tài khoản/hoạt động được khóa hoặc hủy, không xóa.
  IF NOT (@lms_maintenance <=> 1) THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'E_ISA_VIOLATION:DELETE'; END IF;
END$$

-- ISA UserAccount: disjoint. Admin không được trùng subtype khác của cùng UserID.
DROP TRIGGER IF EXISTS tr_Admin_ISA_BI$$
CREATE TRIGGER tr_Admin_ISA_BI BEFORE INSERT ON Admin FOR EACH ROW
BEGIN
  DECLARE v_Id INT UNSIGNED DEFAULT NULL;
  DECLARE v_Cnt INT UNSIGNED DEFAULT 0;
  SELECT UserID INTO v_Id FROM UserAccount WHERE UserID = NEW.UserID FOR UPDATE;
  SELECT COUNT(*) INTO v_Cnt FROM Student WHERE UserID = NEW.UserID FOR SHARE;
  IF v_Cnt > 0 THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'E_ISA_VIOLATION:STUDENT'; END IF;
  SELECT COUNT(*) INTO v_Cnt FROM Staff WHERE UserID = NEW.UserID FOR SHARE;
  IF v_Cnt > 0 THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'E_ISA_VIOLATION:STAFF'; END IF;
END$$

DROP TRIGGER IF EXISTS tr_Admin_ISA_BU$$
CREATE TRIGGER tr_Admin_ISA_BU BEFORE UPDATE ON Admin FOR EACH ROW
BEGIN
  -- Đổi khóa chính là chuyển danh tính sang cha khác: làm cha cũ mất subtype (total) và có thể trùng subtype (disjoint).
  IF NOT (NEW.UserID <=> OLD.UserID) THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'E_ISA_VIOLATION:KEY'; END IF;
END$$

DROP TRIGGER IF EXISTS tr_Admin_ISA_BD$$
CREATE TRIGGER tr_Admin_ISA_BD BEFORE DELETE ON Admin FOR EACH ROW
BEGIN
  -- Total: xóa subtype sẽ để lại UserAccount không thuộc loại nào. Tài khoản/hoạt động được khóa hoặc hủy, không xóa.
  IF NOT (@lms_maintenance <=> 1) THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'E_ISA_VIOLATION:DELETE'; END IF;
END$$

-- ISA Assessment: disjoint. Assignment không được trùng subtype khác của cùng AssessmentID.
DROP TRIGGER IF EXISTS tr_Assignment_ISA_BI$$
CREATE TRIGGER tr_Assignment_ISA_BI BEFORE INSERT ON Assignment FOR EACH ROW
BEGIN
  DECLARE v_Id INT UNSIGNED DEFAULT NULL;
  DECLARE v_Cnt INT UNSIGNED DEFAULT 0;
  SELECT AssessmentID INTO v_Id FROM Assessment WHERE AssessmentID = NEW.AssessmentID FOR UPDATE;
  SELECT COUNT(*) INTO v_Cnt FROM Quiz WHERE AssessmentID = NEW.AssessmentID FOR SHARE;
  IF v_Cnt > 0 THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'E_ISA_VIOLATION:QUIZ'; END IF;
END$$

DROP TRIGGER IF EXISTS tr_Assignment_ISA_BU$$
CREATE TRIGGER tr_Assignment_ISA_BU BEFORE UPDATE ON Assignment FOR EACH ROW
BEGIN
  -- Đổi khóa chính là chuyển danh tính sang cha khác: làm cha cũ mất subtype (total) và có thể trùng subtype (disjoint).
  IF NOT (NEW.AssessmentID <=> OLD.AssessmentID) THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'E_ISA_VIOLATION:KEY'; END IF;
END$$

DROP TRIGGER IF EXISTS tr_Assignment_ISA_BD$$
CREATE TRIGGER tr_Assignment_ISA_BD BEFORE DELETE ON Assignment FOR EACH ROW
BEGIN
  -- Total: xóa subtype sẽ để lại Assessment không thuộc loại nào. Tài khoản/hoạt động được khóa hoặc hủy, không xóa.
  IF NOT (@lms_maintenance <=> 1) THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'E_ISA_VIOLATION:DELETE'; END IF;
END$$

-- ISA Assessment: disjoint. Quiz không được trùng subtype khác của cùng AssessmentID.
DROP TRIGGER IF EXISTS tr_Quiz_ISA_BI$$
CREATE TRIGGER tr_Quiz_ISA_BI BEFORE INSERT ON Quiz FOR EACH ROW
BEGIN
  DECLARE v_Id INT UNSIGNED DEFAULT NULL;
  DECLARE v_Cnt INT UNSIGNED DEFAULT 0;
  SELECT AssessmentID INTO v_Id FROM Assessment WHERE AssessmentID = NEW.AssessmentID FOR UPDATE;
  SELECT COUNT(*) INTO v_Cnt FROM Assignment WHERE AssessmentID = NEW.AssessmentID FOR SHARE;
  IF v_Cnt > 0 THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'E_ISA_VIOLATION:ASSIGNMENT'; END IF;
END$$

DROP TRIGGER IF EXISTS tr_Quiz_ISA_BU$$
CREATE TRIGGER tr_Quiz_ISA_BU BEFORE UPDATE ON Quiz FOR EACH ROW
BEGIN
  -- Đổi khóa chính là chuyển danh tính sang cha khác: làm cha cũ mất subtype (total) và có thể trùng subtype (disjoint).
  IF NOT (NEW.AssessmentID <=> OLD.AssessmentID) THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'E_ISA_VIOLATION:KEY'; END IF;
END$$

DROP TRIGGER IF EXISTS tr_Quiz_ISA_BD$$
CREATE TRIGGER tr_Quiz_ISA_BD BEFORE DELETE ON Quiz FOR EACH ROW
BEGIN
  -- Total: xóa subtype sẽ để lại Assessment không thuộc loại nào. Tài khoản/hoạt động được khóa hoặc hủy, không xóa.
  IF NOT (@lms_maintenance <=> 1) THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'E_ISA_VIOLATION:DELETE'; END IF;
END$$

-- RB18: trưởng khoa phải là Staff của chính khoa, một Staff chỉ đứng đầu một khoa.
-- FK ghép Faculty(HeadID, FacultyID) → Staff(UserID, FacultyID) và UNIQUE(HeadID) là lớp bảo vệ cuối; trigger trả mã lỗi rõ.
DROP TRIGGER IF EXISTS tr_Faculty_Head_BI$$
CREATE TRIGGER tr_Faculty_Head_BI BEFORE INSERT ON Faculty FOR EACH ROW
BEGIN
  DECLARE v_Cnt INT UNSIGNED DEFAULT 0;
  IF NEW.HeadID IS NOT NULL THEN
    SELECT COUNT(*) INTO v_Cnt FROM Faculty WHERE HeadID = NEW.HeadID FOR SHARE;
    IF v_Cnt > 0 THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'E_ALREADY_HEAD'; END IF;
    SELECT COUNT(*) INTO v_Cnt FROM Staff WHERE UserID = NEW.HeadID AND FacultyID = NEW.FacultyID FOR SHARE;
    IF v_Cnt = 0 THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'E_FACULTY_MISMATCH'; END IF;
  END IF;
END$$

DROP TRIGGER IF EXISTS tr_Faculty_Head_BU$$
CREATE TRIGGER tr_Faculty_Head_BU BEFORE UPDATE ON Faculty FOR EACH ROW
BEGIN
  DECLARE v_Cnt INT UNSIGNED DEFAULT 0;
  IF NEW.HeadID IS NOT NULL AND NOT (NEW.HeadID <=> OLD.HeadID) THEN
    SELECT COUNT(*) INTO v_Cnt FROM Faculty WHERE HeadID = NEW.HeadID AND FacultyID <> NEW.FacultyID FOR SHARE;
    IF v_Cnt > 0 THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'E_ALREADY_HEAD'; END IF;
    SELECT COUNT(*) INTO v_Cnt FROM Staff WHERE UserID = NEW.HeadID AND FacultyID = NEW.FacultyID FOR SHARE;
    IF v_Cnt = 0 THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'E_FACULTY_MISMATCH'; END IF;
  END IF;
END$$

DROP TRIGGER IF EXISTS tr_Staff_Faculty_BU$$
CREATE TRIGGER tr_Staff_Faculty_BU BEFORE UPDATE ON Staff FOR EACH ROW
BEGIN
  DECLARE v_Cnt INT UNSIGNED DEFAULT 0;
  IF NOT (NEW.FacultyID <=> OLD.FacultyID) THEN
    SELECT COUNT(*) INTO v_Cnt FROM Faculty WHERE HeadID = OLD.UserID FOR UPDATE;
    IF v_Cnt > 0 THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'E_FACULTY_MISMATCH:HEAD'; END IF;
  END IF;
END$$

-- RB06: mỗi môn đúng một THEORY (tạo kèm môn bằng sp_Admin_CreateCourse) và tối đa một PRACTICE.
DROP TRIGGER IF EXISTS tr_CourseComponent_BI$$
CREATE TRIGGER tr_CourseComponent_BI BEFORE INSERT ON CourseComponent FOR EACH ROW
BEGIN
  DECLARE v_Id INT UNSIGNED DEFAULT NULL;
  DECLARE v_Cnt INT UNSIGNED DEFAULT 0;
  SELECT CourseID INTO v_Id FROM Course WHERE CourseID = NEW.CourseID FOR UPDATE;
  SELECT COUNT(*) INTO v_Cnt FROM CourseComponent WHERE CourseID = NEW.CourseID AND ComponentType = NEW.ComponentType FOR SHARE;
  IF v_Cnt > 0 THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'E_DUPLICATE_COMPONENT'; END IF;
  IF NEW.ComponentType = 'PRACTICE' THEN
    SELECT COUNT(*) INTO v_Cnt FROM CourseComponent WHERE CourseID = NEW.CourseID AND ComponentType = 'THEORY' FOR SHARE;
    IF v_Cnt = 0 THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'E_THEORY_REQUIRED'; END IF;
  END IF;
END$$

DROP TRIGGER IF EXISTS tr_CourseComponent_BU$$
CREATE TRIGGER tr_CourseComponent_BU BEFORE UPDATE ON CourseComponent FOR EACH ROW
BEGIN
  DECLARE v_Cnt INT UNSIGNED DEFAULT 0;
  IF OLD.ComponentType = 'THEORY' AND (NEW.ComponentType <> 'THEORY' OR NEW.CourseID <> OLD.CourseID) THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'E_THEORY_REQUIRED';
  END IF;
  IF OLD.ComponentType = 'PRACTICE' AND NEW.ComponentType = 'THEORY' THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'E_DUPLICATE_COMPONENT';
  END IF;
  IF OLD.ComponentType = 'PRACTICE' AND NEW.CourseID <> OLD.CourseID THEN
    SELECT COUNT(*) INTO v_Cnt FROM CourseComponent WHERE CourseID = NEW.CourseID AND ComponentType = 'PRACTICE' FOR SHARE;
    IF v_Cnt > 0 THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'E_DUPLICATE_COMPONENT'; END IF;
  END IF;
END$$

DROP TRIGGER IF EXISTS tr_CourseComponent_BD$$
CREATE TRIGGER tr_CourseComponent_BD BEFORE DELETE ON CourseComponent FOR EACH ROW
BEGIN
  IF OLD.ComponentType = 'THEORY' AND NOT (@lms_maintenance <=> 1) THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'E_THEORY_REQUIRED';
  END IF;
END$$

-- RB02 + RB05: lớp có tối đa một giảng viên chính (không ghi đè ngoài quy trình); cùng học kỳ không trùng giờ
-- giảng viên hoặc phòng. Giáp ranh (End = Start) hợp lệ. Lớp CANCELLED không tính. Ngoại lệ "học chung" (D05)
-- chưa được mô hình hóa nên chưa có ngoại lệ. Khóa hàng Semester để xếp hàng các ghi lịch cùng học kỳ.
DROP TRIGGER IF EXISTS tr_CourseSection_Schedule_BI$$
CREATE TRIGGER tr_CourseSection_Schedule_BI BEFORE INSERT ON CourseSection FOR EACH ROW
BEGIN
  DECLARE v_Id INT UNSIGNED DEFAULT NULL;
  DECLARE v_Cnt INT UNSIGNED DEFAULT 0;
  IF NEW.SectionStatus <> 'CANCELLED' THEN
    SELECT SemesterID INTO v_Id FROM Semester WHERE SemesterID = NEW.SemesterID FOR UPDATE;
    SELECT COUNT(*) INTO v_Cnt FROM CourseSection s
     WHERE s.SemesterID = NEW.SemesterID AND s.DayOfWeek = NEW.DayOfWeek AND s.SectionStatus <> 'CANCELLED'
       AND s.RoomCode = NEW.RoomCode AND s.StartTime < NEW.EndTime AND NEW.StartTime < s.EndTime FOR SHARE;
    IF v_Cnt > 0 THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'E_SCHEDULE_CONFLICT:ROOM'; END IF;
    IF NEW.PrimaryInstructorID IS NOT NULL THEN
      SELECT COUNT(*) INTO v_Cnt FROM CourseSection s
       WHERE s.SemesterID = NEW.SemesterID AND s.DayOfWeek = NEW.DayOfWeek AND s.SectionStatus <> 'CANCELLED'
         AND s.PrimaryInstructorID = NEW.PrimaryInstructorID AND s.StartTime < NEW.EndTime AND NEW.StartTime < s.EndTime FOR SHARE;
      IF v_Cnt > 0 THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'E_SCHEDULE_CONFLICT:INSTRUCTOR'; END IF;
    END IF;
  END IF;
END$$

DROP TRIGGER IF EXISTS tr_CourseSection_Schedule_BU$$
CREATE TRIGGER tr_CourseSection_Schedule_BU BEFORE UPDATE ON CourseSection FOR EACH ROW
BEGIN
  DECLARE v_Id INT UNSIGNED DEFAULT NULL;
  DECLARE v_Cnt INT UNSIGNED DEFAULT 0;
  -- RB02: không ghi đè hoặc gỡ giảng viên chính đã có, trừ khi đi qua sp_Admin_ReassignInstructor.
  IF OLD.PrimaryInstructorID IS NOT NULL AND NOT (NEW.PrimaryInstructorID <=> OLD.PrimaryInstructorID)
     AND NOT (@lms_reassign_section <=> NEW.SectionID) THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'E_ALREADY_ASSIGNED';
  END IF;
  IF NEW.SectionStatus <> 'CANCELLED' AND NOT (
       NEW.SemesterID <=> OLD.SemesterID AND NEW.DayOfWeek <=> OLD.DayOfWeek AND NEW.StartTime <=> OLD.StartTime
       AND NEW.EndTime <=> OLD.EndTime AND NEW.RoomCode <=> OLD.RoomCode
       AND NEW.PrimaryInstructorID <=> OLD.PrimaryInstructorID AND NEW.SectionStatus <=> OLD.SectionStatus) THEN
    SELECT SemesterID INTO v_Id FROM Semester WHERE SemesterID = NEW.SemesterID FOR UPDATE;
    SELECT COUNT(*) INTO v_Cnt FROM CourseSection s
     WHERE s.SectionID <> NEW.SectionID AND s.SemesterID = NEW.SemesterID AND s.DayOfWeek = NEW.DayOfWeek
       AND s.SectionStatus <> 'CANCELLED' AND s.RoomCode = NEW.RoomCode
       AND s.StartTime < NEW.EndTime AND NEW.StartTime < s.EndTime FOR SHARE;
    IF v_Cnt > 0 THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'E_SCHEDULE_CONFLICT:ROOM'; END IF;
    IF NEW.PrimaryInstructorID IS NOT NULL THEN
      SELECT COUNT(*) INTO v_Cnt FROM CourseSection s
       WHERE s.SectionID <> NEW.SectionID AND s.SemesterID = NEW.SemesterID AND s.DayOfWeek = NEW.DayOfWeek
         AND s.SectionStatus <> 'CANCELLED' AND s.PrimaryInstructorID = NEW.PrimaryInstructorID
         AND s.StartTime < NEW.EndTime AND NEW.StartTime < s.EndTime FOR SHARE;
      IF v_Cnt > 0 THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'E_SCHEDULE_CONFLICT:INSTRUCTOR'; END IF;
    END IF;
  END IF;
END$$

DELIMITER ;
