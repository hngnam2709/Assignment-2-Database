USE lms;
DELIMITER $$

-- Hai procedure ghi dưới đây là phần thành viên tự hiện thực.
DROP PROCEDURE IF EXISTS sp_SubmitAssignment$$
CREATE PROCEDURE sp_SubmitAssignment(
  IN p_ActorID INT UNSIGNED,
  IN p_AssignmentID INT UNSIGNED,
  IN p_Files JSON
)
SQL SECURITY DEFINER
BEGIN
  DECLARE v_IsStudent INT UNSIGNED DEFAULT 0;
  DECLARE v_SectionID INT UNSIGNED DEFAULT NULL;
  DECLARE v_MaxAttempts INT UNSIGNED DEFAULT NULL;
  DECLARE v_OpenDate DATETIME DEFAULT NULL;
  DECLARE v_DueDate DATETIME DEFAULT NULL;
  DECLARE v_AllowLate BOOLEAN DEFAULT FALSE;
  DECLARE v_EnrollmentID INT UNSIGNED DEFAULT NULL;
  DECLARE v_EnrollStatus VARCHAR(12) DEFAULT NULL;

  DECLARE v_Now DATETIME;
  DECLARE v_AttemptNo INT UNSIGNED DEFAULT 0;
  DECLARE v_SubmissionID INT UNSIGNED DEFAULT NULL;

  DECLARE v_FileCount INT UNSIGNED DEFAULT 0;
  DECLARE v_Idx INT UNSIGNED DEFAULT 0;
  DECLARE v_Item JSON;
  DECLARE v_FileName TEXT;
  DECLARE v_FileURL TEXT;
  DECLARE v_FileSizeRaw JSON;
  DECLARE v_FileSizeSigned BIGINT;

  DECLARE EXIT HANDLER FOR SQLEXCEPTION
  BEGIN
    ROLLBACK;
    RESIGNAL;
  END;

  -- (0) Validate tham số cơ bản và cấu trúc mảng JSON p_Files
  IF p_ActorID IS NULL OR p_AssignmentID IS NULL OR p_Files IS NULL
     OR JSON_TYPE(p_Files) <> 'ARRAY' OR JSON_LENGTH(p_Files) = 0 THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'E_INVALID_INPUT:FILES';
  END IF;

  START TRANSACTION;

  -- (1) StudentID lấy từ p_ActorID: phải là Student đang ACTIVE (RB01, RB09)
  SELECT COUNT(*) INTO v_IsStudent
  FROM Student s
  JOIN UserAccount u ON u.UserID = s.UserID
  WHERE s.UserID = p_ActorID AND u.AccountStatus = 'ACTIVE'
  FOR SHARE;

  IF v_IsStudent = 0 THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'E_FORBIDDEN';
  END IF;

  -- (2) Đọc thông tin Assignment và Assessment cha
  SELECT x.SectionID, x.MaxAttempts, a.OpenDate, a.DueDate, a.AllowLateSubmission
  INTO v_SectionID, v_MaxAttempts, v_OpenDate, v_DueDate, v_AllowLate
  FROM Assessment x
  JOIN Assignment a ON a.AssessmentID = x.AssessmentID
  WHERE a.AssessmentID = p_AssignmentID;

  IF v_SectionID IS NULL THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'E_NOT_FOUND:ASSIGNMENT';
  END IF;

  -- (3) Khóa hàng Enrollment của sinh viên đúng lớp trước khi cấp AttemptNo (chống race condition TC26)
  SELECT EnrollmentID, EnrollmentStatus
  INTO v_EnrollmentID, v_EnrollStatus
  FROM Enrollment
  WHERE StudentID = p_ActorID AND SectionID = v_SectionID
  FOR UPDATE;

  IF v_EnrollmentID IS NULL OR v_EnrollStatus <> 'ACTIVE' THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'E_FORBIDDEN:NOT_ENROLLED';
  END IF;

  -- (4) Kiểm tra thời điểm nộp theo UTC (RB10)
  SET v_Now = UTC_TIMESTAMP();
  IF v_Now < v_OpenDate THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'E_SUBMISSION_NOT_OPEN';
  END IF;
  IF v_Now > v_DueDate AND v_AllowLate = FALSE THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'E_LATE_NOT_ALLOWED';
  END IF;

  -- (5) Cấp AttemptNo tăng dần từ 1 và kiểm tra MaxAttempts (RB11)
  SELECT COALESCE(MAX(AttemptNo), 0) + 1 INTO v_AttemptNo
  FROM Submission
  WHERE AssignmentID = p_AssignmentID AND StudentID = p_ActorID
  FOR UPDATE;

  IF v_MaxAttempts IS NOT NULL AND v_AttemptNo > v_MaxAttempts THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'E_ATTEMPT_LIMIT';
  END IF;

  -- (6) Ghi Submission
  INSERT INTO Submission (AssignmentID, StudentID, StaffID, AttemptNo, SubmittedAt, SubmissionStatus, Score)
  VALUES (p_AssignmentID, p_ActorID, NULL, v_AttemptNo, v_Now, 'SUBMITTED', NULL);
  SET v_SubmissionID = LAST_INSERT_ID();

  -- (7) Duyệt và ghi từng SubmissionFile trong cùng transaction; lỗi ở bất kỳ tệp nào sẽ ROLLBACK toàn bộ
  SET v_FileCount = JSON_LENGTH(p_Files);
  SET v_Idx = 0;

  WHILE v_Idx < v_FileCount DO
    SET v_Item = JSON_EXTRACT(p_Files, CONCAT('$[', v_Idx, ']'));
    IF v_Item IS NULL OR JSON_TYPE(v_Item) <> 'OBJECT' THEN
      SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'E_INVALID_INPUT:FILE_OBJECT';
    END IF;

    IF NOT (JSON_TYPE(JSON_EXTRACT(v_Item, '$.FileName')) <=> 'STRING')
       OR NOT (JSON_TYPE(JSON_EXTRACT(v_Item, '$.FileURL')) <=> 'STRING') THEN
      SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'E_INVALID_INPUT:FILE_META';
    END IF;

    SET v_FileName = JSON_UNQUOTE(JSON_EXTRACT(v_Item, '$.FileName'));
    SET v_FileURL  = JSON_UNQUOTE(JSON_EXTRACT(v_Item, '$.FileURL'));
    SET v_FileSizeRaw = JSON_EXTRACT(v_Item, '$.FileSize');

    IF TRIM(v_FileName) = '' OR CHAR_LENGTH(v_FileName) > 200
       OR TRIM(v_FileURL) = '' OR CHAR_LENGTH(v_FileURL) > 500
       OR NOT REGEXP_LIKE(v_FileURL, '^https://[^/?#[:space:]]+[^[:space:]]*$', 'i') THEN
      SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'E_INVALID_INPUT:FILE_META';
    END IF;

    IF v_FileSizeRaw IS NULL OR JSON_TYPE(v_FileSizeRaw) NOT IN ('INTEGER', 'UNSIGNED INTEGER') THEN
      SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'E_INVALID_INPUT:FILE_SIZE';
    END IF;

    SET v_FileSizeSigned = CAST(JSON_UNQUOTE(v_FileSizeRaw) AS SIGNED);
    IF v_FileSizeSigned < 0 OR v_FileSizeSigned > 4294967295 THEN
      SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'E_INVALID_INPUT:FILE_SIZE';
    END IF;

    INSERT INTO SubmissionFile (SubmissionID, FileNo, FileName, FileURL, FileSize, UploadedAt)
    VALUES (v_SubmissionID, v_Idx + 1, v_FileName, v_FileURL, v_FileSizeSigned, v_Now);

    SET v_Idx = v_Idx + 1;
  END WHILE;

  COMMIT;

  -- Hợp đồng trả về: SubmissionID, AttemptNo
  SELECT v_SubmissionID AS SubmissionID, v_AttemptNo AS AttemptNo;
END$$

DROP PROCEDURE IF EXISTS sp_GradeSubmission$$
CREATE PROCEDURE sp_GradeSubmission(IN p_ActorID INT UNSIGNED, IN p_SubmissionID INT UNSIGNED, IN p_Score DECIMAL(8,2), IN p_Publish BOOLEAN)
SQL SECURITY DEFINER
BEGIN
  DECLARE v_Actor INT UNSIGNED DEFAULT NULL;
  DECLARE v_Assignment INT UNSIGNED DEFAULT NULL;
  DECLARE v_Student INT UNSIGNED DEFAULT NULL;
  DECLARE v_Enrollment INT UNSIGNED DEFAULT NULL;
  DECLARE v_EnrollmentStatus VARCHAR(12);
  DECLARE v_EnrollmentSection INT UNSIGNED DEFAULT NULL;
  DECLARE v_Section INT UNSIGNED DEFAULT NULL;
  DECLARE v_Instructor INT UNSIGNED DEFAULT NULL;
  DECLARE v_MaxScore DECIMAL(8,2);
  DECLARE v_Latest INT UNSIGNED DEFAULT NULL;
  DECLARE v_Submission INT UNSIGNED DEFAULT NULL;
  DECLARE v_Grade INT UNSIGNED DEFAULT NULL;
  DECLARE v_StudentStatus VARCHAR(12);
  DECLARE EXIT HANDLER FOR SQLEXCEPTION
  BEGIN
    ROLLBACK;
    RESIGNAL;
  END;
  START TRANSACTION;
  -- T27/TV05. Quyền actor kiểm trong DB, không tin RoleName/actor do form gửi.
  SELECT s.UserID INTO v_Actor FROM Staff s JOIN UserAccount u ON u.UserID=s.UserID
    WHERE s.UserID=p_ActorID AND u.AccountStatus='ACTIVE' FOR SHARE;
  IF v_Actor IS NULL THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='E_FORBIDDEN'; END IF;
  IF p_SubmissionID IS NULL OR p_SubmissionID=0 OR p_Publish IS NULL OR p_Publish NOT IN (0,1) THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='E_INVALID_INPUT';
  END IF;
  SELECT AssignmentID,StudentID INTO v_Assignment,v_Student FROM Submission WHERE SubmissionID=p_SubmissionID;
  IF v_Assignment IS NULL THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='E_NOT_FOUND'; END IF;
  SELECT SectionID,MaxScore INTO v_Section,v_MaxScore FROM Assessment WHERE AssessmentID=v_Assignment;
  SET v_EnrollmentSection=v_Section;
  -- Cùng T10: khóa Enrollment trước khi khóa tập lượt nộp để tuần tự hóa nộp/chấm.
  SELECT EnrollmentID,EnrollmentStatus INTO v_Enrollment,v_EnrollmentStatus FROM Enrollment
    WHERE StudentID=v_Student AND SectionID=v_Section FOR UPDATE;
  IF v_Enrollment IS NULL OR v_EnrollmentStatus='WITHDRAWN' THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='E_INVALID_TRANSITION';
  END IF;
  SELECT SectionID,MaxScore INTO v_Section,v_MaxScore FROM Assessment WHERE AssessmentID=v_Assignment FOR SHARE;
  IF v_Section<>v_EnrollmentSection THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='E_INVALID_TRANSITION'; END IF;
  SELECT PrimaryInstructorID INTO v_Instructor FROM CourseSection WHERE SectionID=v_Section FOR SHARE;
  IF v_Instructor IS NULL OR v_Instructor<>p_ActorID THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='E_FORBIDDEN';
  END IF;
  SELECT AccountStatus INTO v_StudentStatus FROM UserAccount WHERE UserID=v_Student FOR SHARE;
  IF v_StudentStatus<>'ACTIVE' THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='E_INVALID_TRANSITION'; END IF;
  IF p_Score IS NULL OR p_Score<0 OR p_Score>v_MaxScore THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='E_SCORE_RANGE';
  END IF;
  SELECT SubmissionID INTO v_Submission FROM Submission
    WHERE SubmissionID=p_SubmissionID AND AssignmentID=v_Assignment AND StudentID=v_Student
      AND SubmissionStatus='SUBMITTED' FOR UPDATE;
  IF v_Submission IS NULL THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='E_INVALID_TRANSITION'; END IF;
  -- D06: mới nhất = AttemptNo cao nhất trong các lượt SUBMITTED; DRAFT không thay lượt cấp điểm.
  SELECT SubmissionID INTO v_Latest FROM Submission
    WHERE AssignmentID=v_Assignment AND StudentID=v_Student AND SubmissionStatus='SUBMITTED'
    ORDER BY AttemptNo DESC LIMIT 1 FOR UPDATE;
  IF v_Latest<>p_SubmissionID THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='E_INVALID_TRANSITION'; END IF;
  UPDATE Submission SET Score=p_Score,StaffID=p_ActorID WHERE SubmissionID=p_SubmissionID;
  SELECT GradeID INTO v_Grade FROM Grade
    WHERE EnrollmentID=v_Enrollment AND AssessmentID=v_Assignment FOR UPDATE;
  IF v_Grade IS NULL THEN
    INSERT INTO Grade(EnrollmentID,AssessmentID,StaffID,Score,GradedAt,IsPublished)
      VALUES(v_Enrollment,v_Assignment,p_ActorID,p_Score,UTC_TIMESTAMP(),p_Publish);
    SET v_Grade=LAST_INSERT_ID();
  ELSE
    UPDATE Grade SET StaffID=p_ActorID,Score=p_Score,GradedAt=UTC_TIMESTAMP(),IsPublished=p_Publish
      WHERE GradeID=v_Grade;
  END IF;
  COMMIT;
  SELECT v_Grade AS GradeID,p_Score AS Score,p_Publish AS IsPublished;
END$$

-- T27/TV05: validation dùng chung cho trigger Grade INSERT/UPDATE, không ghi dữ liệu.
DROP PROCEDURE IF EXISTS sp_TV05_ValidateGrade$$
CREATE PROCEDURE sp_TV05_ValidateGrade(IN p_EnrollmentID INT UNSIGNED,IN p_AssessmentID INT UNSIGNED,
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
  -- T28/D06: không hiển thị Grade cũ như điểm hiện hành của lượt mới chưa chấm.
  AND NOT EXISTS (
    SELECT 1 FROM Submission s WHERE s.StudentID=e.StudentID AND s.AssignmentID=g.AssessmentID
      AND s.SubmissionStatus='SUBMITTED'
      AND NOT EXISTS (SELECT 1 FROM Submission newer
        WHERE newer.AssignmentID=s.AssignmentID AND newer.StudentID=s.StudentID
          AND newer.SubmissionStatus='SUBMITTED' AND newer.AttemptNo>s.AttemptNo)
      AND (s.Score IS NULL OR NOT (s.Score <=> g.Score) OR NOT (s.StaffID <=> g.StaffID))
  )
ORDER BY g.GradedAt DESC, g.GradeID DESC$$

-- T07/TV02: Đơn vị đăng ký là GroupID (1 THEORY + tối đa 1 PRACTICE cùng CourseID, SemesterID, trạng thái OPEN).
-- Chuyển trạng thái (chỉ Admin ACTIVE): ACTIVE->WITHDRAWN, ACTIVE->COMPLETED, WITHDRAWN->ACTIVE (kiểm lại Capacity).
-- Khóa CourseSection theo SectionID ASC rồi mới khóa Enrollment để tránh deadlock; dùng Capacity bình thường (D05).
-- T04/TV01: routine quản trị user/môn/lớp/trưởng khoa và tạo hoạt động đánh giá nằm ở khối sp_Admin_* / sp_Create* bên dưới.
-- T21/TV04: Actor lấy từ phiên máy chủ. Trigger kiểm cả đường DML trực tiếp.
DROP PROCEDURE IF EXISTS sp_StartQuizAttempt$$
CREATE PROCEDURE sp_StartQuizAttempt(IN p_ActorID INT UNSIGNED, IN p_QuizID INT UNSIGNED)
SQL SECURITY DEFINER
BEGIN
  DECLARE v_SectionID INT UNSIGNED DEFAULT NULL;
  DECLARE v_EnrollmentID INT UNSIGNED DEFAULT NULL;
  DECLARE v_AttemptNo INT UNSIGNED;
  DECLARE v_AttemptID INT UNSIGNED;
  DECLARE EXIT HANDLER FOR SQLEXCEPTION
  BEGIN
    ROLLBACK;
    RESIGNAL;
  END;
  START TRANSACTION;

  SELECT a.SectionID INTO v_SectionID
  FROM Quiz q JOIN Assessment a ON a.AssessmentID = q.AssessmentID
  WHERE q.AssessmentID = p_QuizID FOR SHARE;
  IF v_SectionID IS NULL THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'E_NOT_FOUND';
  END IF;

  SELECT e.EnrollmentID INTO v_EnrollmentID
  FROM Enrollment e JOIN UserAccount u ON u.UserID = e.StudentID
  WHERE e.StudentID = p_ActorID AND e.SectionID = v_SectionID
    AND e.EnrollmentStatus = 'ACTIVE' AND u.AccountStatus = 'ACTIVE'
  FOR UPDATE OF e FOR SHARE OF u;
  IF v_EnrollmentID IS NULL THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'E_FORBIDDEN';
  END IF;

  SELECT COALESCE(MAX(AttemptNo), 0) + 1 INTO v_AttemptNo FROM QuizAttempt
  WHERE QuizID = p_QuizID AND StudentID = p_ActorID FOR SHARE;
  INSERT INTO QuizAttempt (QuizID, StudentID, AttemptNo, StartedAt)
  VALUES (p_QuizID, p_ActorID, v_AttemptNo, UTC_TIMESTAMP());
  SET v_AttemptID = LAST_INSERT_ID();
  COMMIT;
  SELECT v_AttemptID AS AttemptID, v_AttemptNo AS AttemptNo;
END$$

DROP PROCEDURE IF EXISTS sp_FinishQuizAttempt$$
CREATE PROCEDURE sp_FinishQuizAttempt(IN p_ActorID INT UNSIGNED, IN p_AttemptID INT UNSIGNED)
SQL SECURITY DEFINER
BEGIN
  DECLARE v_StudentID INT UNSIGNED DEFAULT NULL;
  DECLARE v_FinishedAt DATETIME;
  DECLARE EXIT HANDLER FOR SQLEXCEPTION
  BEGIN
    ROLLBACK;
    RESIGNAL;
  END;
  START TRANSACTION;
  SELECT StudentID, FinishedAt INTO v_StudentID, v_FinishedAt
  FROM QuizAttempt WHERE AttemptID = p_AttemptID FOR UPDATE;
  IF v_StudentID IS NULL THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'E_NOT_FOUND';
  END IF;
  IF NOT (p_ActorID <=> v_StudentID) THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'E_FORBIDDEN';
  END IF;
  IF v_FinishedAt IS NOT NULL THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'E_INVALID_TRANSITION';
  END IF;

  SET v_FinishedAt = UTC_TIMESTAMP();
  UPDATE QuizAttempt SET FinishedAt = v_FinishedAt WHERE AttemptID = p_AttemptID;
  COMMIT;
  SELECT p_AttemptID AS AttemptID, v_FinishedAt AS FinishedAt;
END$$

DROP PROCEDURE IF EXISTS sp_CreateFeedback$$
CREATE PROCEDURE sp_CreateFeedback(
  IN p_ActorID INT UNSIGNED, IN p_SubmissionID INT UNSIGNED,
  IN p_ParentID INT UNSIGNED, IN p_Content TEXT)
SQL SECURITY DEFINER
BEGIN
  DECLARE v_FeedbackID INT UNSIGNED;
  DECLARE EXIT HANDLER FOR SQLEXCEPTION
  BEGIN
    ROLLBACK;
    RESIGNAL;
  END;
  START TRANSACTION;
  IF p_Content IS NULL OR TRIM(p_Content) = '' THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'E_INVALID_INPUT';
  END IF;
  INSERT INTO Feedback (SubmissionID, UserID, ParentFeedbackID, Content, CreatedAt)
  VALUES (p_SubmissionID, p_ActorID, p_ParentID, p_Content, UTC_TIMESTAMP());
  SET v_FeedbackID = LAST_INSERT_ID();
  COMMIT;
  SELECT v_FeedbackID AS FeedbackID;
END$$

DROP PROCEDURE IF EXISTS sp_UpdateFeedback$$
CREATE PROCEDURE sp_UpdateFeedback(
  IN p_ActorID INT UNSIGNED, IN p_FeedbackID INT UNSIGNED,
  IN p_ParentID INT UNSIGNED, IN p_Content TEXT)
SQL SECURITY DEFINER
BEGIN
  DECLARE v_UserID INT UNSIGNED DEFAULT NULL;
  DECLARE EXIT HANDLER FOR SQLEXCEPTION
  BEGIN
    ROLLBACK;
    RESIGNAL;
  END;
  START TRANSACTION;
  SELECT UserID INTO v_UserID FROM Feedback WHERE FeedbackID = p_FeedbackID FOR UPDATE;
  IF v_UserID IS NULL THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'E_NOT_FOUND';
  END IF;
  IF NOT (p_ActorID <=> v_UserID) THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'E_FORBIDDEN';
  END IF;
  IF p_Content IS NULL OR TRIM(p_Content) = '' THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'E_INVALID_INPUT';
  END IF;
  UPDATE Feedback SET ParentFeedbackID = p_ParentID, Content = p_Content
  WHERE FeedbackID = p_FeedbackID;
  COMMIT;
  SELECT p_FeedbackID AS FeedbackID;
END$$

-- =====================================================================
-- T04/TV01 · Routine quản trị và phân công (RB02, RB05–08, RB18, D04). Actor luôn từ session phía server.
-- Mỗi routine giữ transaction của nó; ghi cha + subtype trong cùng giao dịch (ISA total, TC05).
-- =====================================================================
DROP PROCEDURE IF EXISTS sp_Internal_RequireAdmin$$
CREATE PROCEDURE sp_Internal_RequireAdmin(IN p_ActorID INT UNSIGNED)
SQL SECURITY DEFINER
BEGIN
  DECLARE v_Ok INT UNSIGNED DEFAULT 0;
  IF p_ActorID IS NOT NULL THEN
    SELECT COUNT(*) INTO v_Ok FROM Admin a JOIN UserAccount u ON u.UserID = a.UserID
     WHERE a.UserID = p_ActorID AND u.AccountStatus = 'ACTIVE' FOR SHARE;
  END IF;
  IF v_Ok = 0 THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'E_FORBIDDEN'; END IF;
END$$

DROP PROCEDURE IF EXISTS sp_Admin_CreateUser$$
CREATE PROCEDURE sp_Admin_CreateUser(IN p_ActorID INT UNSIGNED, IN p_UserType VARCHAR(10), IN p_Email VARCHAR(254),
  IN p_PasswordHash VARCHAR(255), IN p_FullName VARCHAR(120), IN p_AvatarURL VARCHAR(500),
  IN p_FacultyID INT UNSIGNED, IN p_StudentCode VARCHAR(24))
SQL SECURITY DEFINER
BEGIN
  DECLARE v_Cnt INT UNSIGNED DEFAULT 0;
  DECLARE v_UserID INT UNSIGNED DEFAULT NULL;
  DECLARE EXIT HANDLER FOR SQLEXCEPTION
  BEGIN
    ROLLBACK;
    RESIGNAL;
  END;
  START TRANSACTION;
  CALL sp_Internal_RequireAdmin(p_ActorID);
  IF p_UserType IS NULL OR p_UserType NOT IN ('STUDENT','STAFF','ADMIN')
     OR p_Email IS NULL OR TRIM(p_Email) = '' OR p_PasswordHash IS NULL OR p_PasswordHash = ''
     OR p_FullName IS NULL OR TRIM(p_FullName) = ''
     OR (p_UserType = 'STUDENT' AND (p_StudentCode IS NULL OR TRIM(p_StudentCode) = ''))
     OR (p_UserType IN ('STUDENT','STAFF') AND p_FacultyID IS NULL) THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'E_INVALID_INPUT';
  END IF;
  IF p_UserType IN ('STUDENT','STAFF') THEN
    SELECT COUNT(*) INTO v_Cnt FROM Faculty WHERE FacultyID = p_FacultyID FOR SHARE;
    IF v_Cnt = 0 THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'E_NOT_FOUND'; END IF;
  END IF;
  SELECT COUNT(*) INTO v_Cnt FROM UserAccount WHERE Email = p_Email FOR SHARE;
  IF v_Cnt > 0 THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'E_INVALID_INPUT:EMAIL_EXISTS'; END IF;
  IF p_UserType = 'STUDENT' THEN
    SELECT COUNT(*) INTO v_Cnt FROM Student WHERE StudentCode = p_StudentCode FOR SHARE;
    IF v_Cnt > 0 THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'E_INVALID_INPUT:STUDENT_CODE_EXISTS'; END IF;
  END IF;
  INSERT INTO UserAccount (Email, FullName, AvatarURL, PasswordHash, AccountStatus, LastAccessAt)
  VALUES (p_Email, p_FullName, COALESCE(NULLIF(p_AvatarURL, ''), '/avatar.svg'), p_PasswordHash, 'ACTIVE', UTC_TIMESTAMP());
  SET v_UserID = LAST_INSERT_ID();
  IF p_UserType = 'STUDENT' THEN INSERT INTO Student (UserID, FacultyID, StudentCode) VALUES (v_UserID, p_FacultyID, p_StudentCode);
  ELSEIF p_UserType = 'STAFF' THEN INSERT INTO Staff (UserID, FacultyID) VALUES (v_UserID, p_FacultyID);
  ELSE INSERT INTO Admin (UserID) VALUES (v_UserID);
  END IF;
  COMMIT;
  SELECT v_UserID AS UserID, p_UserType AS UserType;
END$$

DROP PROCEDURE IF EXISTS sp_Admin_SetAccountStatus$$
CREATE PROCEDURE sp_Admin_SetAccountStatus(IN p_ActorID INT UNSIGNED, IN p_UserID INT UNSIGNED, IN p_Status VARCHAR(10))
SQL SECURITY DEFINER
BEGIN
  DECLARE v_Id INT UNSIGNED DEFAULT NULL;
  DECLARE EXIT HANDLER FOR SQLEXCEPTION
  BEGIN
    ROLLBACK;
    RESIGNAL;
  END;
  START TRANSACTION;
  CALL sp_Internal_RequireAdmin(p_ActorID);
  IF p_UserID IS NULL OR p_Status IS NULL OR p_Status NOT IN ('ACTIVE','LOCKED','DISABLED') THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'E_INVALID_INPUT'; END IF;
  SELECT UserID INTO v_Id FROM UserAccount WHERE UserID = p_UserID FOR UPDATE;
  IF v_Id IS NULL THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'E_NOT_FOUND'; END IF;
  -- Không cho Admin tự khóa/vô hiệu hóa chính mình (tránh mất toàn bộ quyền quản trị).
  IF p_UserID = p_ActorID AND p_Status <> 'ACTIVE' THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'E_INVALID_TRANSITION'; END IF;
  UPDATE UserAccount SET AccountStatus = p_Status WHERE UserID = p_UserID;
  COMMIT;
  SELECT p_UserID AS UserID, p_Status AS AccountStatus;
END$$

DROP PROCEDURE IF EXISTS sp_Admin_CreateCourse$$
CREATE PROCEDURE sp_Admin_CreateCourse(IN p_ActorID INT UNSIGNED, IN p_CourseCode VARCHAR(20), IN p_CourseName VARCHAR(160),
  IN p_Credits TINYINT UNSIGNED, IN p_FacultyID INT UNSIGNED, IN p_TheoryName VARCHAR(120), IN p_PracticeName VARCHAR(120))
SQL SECURITY DEFINER
BEGIN
  DECLARE v_Cnt INT UNSIGNED DEFAULT 0;
  DECLARE v_CourseID INT UNSIGNED DEFAULT NULL;
  DECLARE v_Theory INT UNSIGNED DEFAULT NULL;
  DECLARE v_Practice INT UNSIGNED DEFAULT NULL;
  DECLARE EXIT HANDLER FOR SQLEXCEPTION
  BEGIN
    ROLLBACK;
    RESIGNAL;
  END;
  START TRANSACTION;
  CALL sp_Internal_RequireAdmin(p_ActorID);
  IF p_CourseCode IS NULL OR TRIM(p_CourseCode) = '' OR p_CourseName IS NULL OR TRIM(p_CourseName) = ''
     OR p_Credits IS NULL OR p_Credits < 1 OR p_FacultyID IS NULL OR p_TheoryName IS NULL OR TRIM(p_TheoryName) = '' THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'E_INVALID_INPUT';
  END IF;
  SELECT COUNT(*) INTO v_Cnt FROM Faculty WHERE FacultyID = p_FacultyID FOR SHARE;
  IF v_Cnt = 0 THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'E_NOT_FOUND'; END IF;
  SELECT COUNT(*) INTO v_Cnt FROM Course WHERE CourseCode = p_CourseCode FOR SHARE;
  IF v_Cnt > 0 THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'E_INVALID_INPUT:COURSE_CODE_EXISTS'; END IF;
  INSERT INTO Course (CourseCode, CourseName, Credits, FacultyID, AdminID) VALUES (p_CourseCode, p_CourseName, p_Credits, p_FacultyID, p_ActorID);
  SET v_CourseID = LAST_INSERT_ID();
  -- RB06: THEORY luôn được tạo cùng môn; PRACTICE tùy chọn và chỉ sau THEORY.
  INSERT INTO CourseComponent (CourseID, ComponentType, ComponentName) VALUES (v_CourseID, 'THEORY', p_TheoryName);
  SET v_Theory = LAST_INSERT_ID();
  IF p_PracticeName IS NOT NULL AND TRIM(p_PracticeName) <> '' THEN
    INSERT INTO CourseComponent (CourseID, ComponentType, ComponentName) VALUES (v_CourseID, 'PRACTICE', p_PracticeName);
    SET v_Practice = LAST_INSERT_ID();
  END IF;
  COMMIT;
  SELECT v_CourseID AS CourseID, v_Theory AS TheoryComponentID, v_Practice AS PracticeComponentID;
END$$

DROP PROCEDURE IF EXISTS sp_Admin_UpdateCourse$$
CREATE PROCEDURE sp_Admin_UpdateCourse(IN p_ActorID INT UNSIGNED, IN p_CourseID INT UNSIGNED, IN p_CourseName VARCHAR(160),
  IN p_Credits TINYINT UNSIGNED, IN p_FacultyID INT UNSIGNED)
SQL SECURITY DEFINER
BEGIN
  DECLARE v_Id INT UNSIGNED DEFAULT NULL;
  DECLARE v_Cnt INT UNSIGNED DEFAULT 0;
  DECLARE EXIT HANDLER FOR SQLEXCEPTION
  BEGIN
    ROLLBACK;
    RESIGNAL;
  END;
  START TRANSACTION;
  CALL sp_Internal_RequireAdmin(p_ActorID);
  IF p_CourseID IS NULL OR p_CourseName IS NULL OR TRIM(p_CourseName) = '' OR p_Credits IS NULL OR p_Credits < 1 OR p_FacultyID IS NULL THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'E_INVALID_INPUT';
  END IF;
  SELECT CourseID INTO v_Id FROM Course WHERE CourseID = p_CourseID FOR UPDATE;
  IF v_Id IS NULL THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'E_NOT_FOUND'; END IF;
  SELECT COUNT(*) INTO v_Cnt FROM Faculty WHERE FacultyID = p_FacultyID FOR SHARE;
  IF v_Cnt = 0 THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'E_NOT_FOUND'; END IF;
  UPDATE Course SET CourseName = p_CourseName, Credits = p_Credits, FacultyID = p_FacultyID, AdminID = p_ActorID WHERE CourseID = p_CourseID;
  COMMIT;
  SELECT p_CourseID AS CourseID;
END$$

DROP PROCEDURE IF EXISTS sp_Admin_AddComponent$$
CREATE PROCEDURE sp_Admin_AddComponent(IN p_ActorID INT UNSIGNED, IN p_CourseID INT UNSIGNED, IN p_Type VARCHAR(10), IN p_Name VARCHAR(120))
SQL SECURITY DEFINER
BEGIN
  DECLARE v_Id INT UNSIGNED DEFAULT NULL;
  DECLARE EXIT HANDLER FOR SQLEXCEPTION
  BEGIN
    ROLLBACK;
    RESIGNAL;
  END;
  START TRANSACTION;
  CALL sp_Internal_RequireAdmin(p_ActorID);
  IF p_CourseID IS NULL OR p_Type IS NULL OR p_Type NOT IN ('THEORY','PRACTICE') OR p_Name IS NULL OR TRIM(p_Name) = '' THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'E_INVALID_INPUT'; END IF;
  SELECT CourseID INTO v_Id FROM Course WHERE CourseID = p_CourseID FOR UPDATE;
  IF v_Id IS NULL THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'E_NOT_FOUND'; END IF;
  INSERT INTO CourseComponent (CourseID, ComponentType, ComponentName) VALUES (p_CourseID, p_Type, p_Name);  -- trigger RB06
  SET v_Id = LAST_INSERT_ID();
  COMMIT;
  SELECT v_Id AS ComponentID;
END$$

DROP PROCEDURE IF EXISTS sp_Admin_DeleteComponent$$
CREATE PROCEDURE sp_Admin_DeleteComponent(IN p_ActorID INT UNSIGNED, IN p_ComponentID INT UNSIGNED)
SQL SECURITY DEFINER
BEGIN
  DECLARE v_Id INT UNSIGNED DEFAULT NULL;
  DECLARE v_Cnt INT UNSIGNED DEFAULT 0;
  DECLARE EXIT HANDLER FOR SQLEXCEPTION
  BEGIN
    ROLLBACK;
    RESIGNAL;
  END;
  START TRANSACTION;
  CALL sp_Internal_RequireAdmin(p_ActorID);
  IF p_ComponentID IS NULL THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'E_INVALID_INPUT'; END IF;
  SELECT ComponentID INTO v_Id FROM CourseComponent WHERE ComponentID = p_ComponentID FOR UPDATE;
  IF v_Id IS NULL THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'E_NOT_FOUND'; END IF;
  SELECT COUNT(*) INTO v_Cnt FROM CourseSection WHERE ComponentID = p_ComponentID FOR SHARE;
  IF v_Cnt > 0 THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'E_DELETE_HAS_HISTORY'; END IF;
  DELETE FROM CourseComponent WHERE ComponentID = p_ComponentID;   -- trigger RB06 chặn THEORY
  COMMIT;
  SELECT p_ComponentID AS ComponentID;
END$$

DROP PROCEDURE IF EXISTS sp_Admin_CreateSection$$
CREATE PROCEDURE sp_Admin_CreateSection(IN p_ActorID INT UNSIGNED, IN p_ComponentID INT UNSIGNED, IN p_SemesterID INT UNSIGNED,
  IN p_SectionCode VARCHAR(32), IN p_Capacity INT UNSIGNED, IN p_DayOfWeek TINYINT UNSIGNED, IN p_StartTime TIME, IN p_EndTime TIME,
  IN p_RoomCode VARCHAR(32), IN p_InstructorID INT UNSIGNED)
SQL SECURITY DEFINER
BEGIN
  DECLARE v_Cnt INT UNSIGNED DEFAULT 0;
  DECLARE v_Id INT UNSIGNED DEFAULT NULL;
  DECLARE EXIT HANDLER FOR SQLEXCEPTION
  BEGIN
    ROLLBACK;
    RESIGNAL;
  END;
  START TRANSACTION;
  CALL sp_Internal_RequireAdmin(p_ActorID);
  IF p_ComponentID IS NULL OR p_SemesterID IS NULL OR p_SectionCode IS NULL OR TRIM(p_SectionCode) = '' OR p_Capacity IS NULL OR p_Capacity < 1
     OR p_DayOfWeek IS NULL OR p_DayOfWeek NOT BETWEEN 1 AND 7 OR p_StartTime IS NULL OR p_EndTime IS NULL OR p_StartTime >= p_EndTime
     OR p_RoomCode IS NULL OR TRIM(p_RoomCode) = '' THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'E_INVALID_INPUT';
  END IF;
  SELECT COUNT(*) INTO v_Cnt FROM CourseComponent WHERE ComponentID = p_ComponentID FOR SHARE;
  IF v_Cnt = 0 THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'E_NOT_FOUND'; END IF;
  SELECT COUNT(*) INTO v_Cnt FROM Semester WHERE SemesterID = p_SemesterID FOR SHARE;
  IF v_Cnt = 0 THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'E_NOT_FOUND'; END IF;
  IF p_InstructorID IS NOT NULL THEN
    SELECT COUNT(*) INTO v_Cnt FROM Staff t JOIN UserAccount u ON u.UserID = t.UserID
     WHERE t.UserID = p_InstructorID AND u.AccountStatus = 'ACTIVE' FOR SHARE;
    IF v_Cnt = 0 THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'E_NOT_FOUND:INSTRUCTOR'; END IF;
  END IF;
  SELECT COUNT(*) INTO v_Cnt FROM CourseSection WHERE ComponentID = p_ComponentID AND SemesterID = p_SemesterID AND SectionCode = p_SectionCode FOR SHARE;
  IF v_Cnt > 0 THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'E_INVALID_INPUT:SECTION_CODE_EXISTS'; END IF;
  INSERT INTO CourseSection (ComponentID, SemesterID, PrimaryInstructorID, SectionCode, Capacity, SectionStatus, DayOfWeek, StartTime, EndTime, RoomCode)
  VALUES (p_ComponentID, p_SemesterID, p_InstructorID, p_SectionCode, p_Capacity, 'OPEN', p_DayOfWeek, p_StartTime, p_EndTime, p_RoomCode);  -- trigger RB05
  SET v_Id = LAST_INSERT_ID();
  COMMIT;
  SELECT v_Id AS SectionID;
END$$

-- RB02: giảng viên tự nhận lớp CHƯA có giảng viên chính. Khóa Semester rồi CourseSection theo thứ tự cố định;
-- hai phiên cùng nhận một lớp thì phiên sau thấy lớp đã có người và nhận E_ALREADY_ASSIGNED.
DROP PROCEDURE IF EXISTS sp_ClaimSection$$
CREATE PROCEDURE sp_ClaimSection(IN p_ActorID INT UNSIGNED, IN p_SectionID INT UNSIGNED)
SQL SECURITY DEFINER
BEGIN
  DECLARE v_Cnt INT UNSIGNED DEFAULT 0;
  DECLARE v_Semester INT UNSIGNED DEFAULT NULL;
  DECLARE v_Section INT UNSIGNED DEFAULT NULL;
  DECLARE v_Current INT UNSIGNED DEFAULT NULL;
  DECLARE EXIT HANDLER FOR SQLEXCEPTION
  BEGIN
    ROLLBACK;
    RESIGNAL;
  END;
  IF p_ActorID IS NULL OR p_SectionID IS NULL THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'E_INVALID_INPUT'; END IF;
  START TRANSACTION;
  SELECT COUNT(*) INTO v_Cnt FROM Staff t JOIN UserAccount u ON u.UserID = t.UserID
   WHERE t.UserID = p_ActorID AND u.AccountStatus = 'ACTIVE' FOR SHARE;
  IF v_Cnt = 0 THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'E_FORBIDDEN'; END IF;
  SELECT SemesterID INTO v_Semester FROM CourseSection WHERE SectionID = p_SectionID;
  IF v_Semester IS NULL THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'E_NOT_FOUND'; END IF;
  SELECT SemesterID INTO v_Semester FROM Semester WHERE SemesterID = v_Semester FOR UPDATE;
  SELECT SectionID, PrimaryInstructorID INTO v_Section, v_Current FROM CourseSection WHERE SectionID = p_SectionID FOR UPDATE;
  IF v_Section IS NULL THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'E_NOT_FOUND'; END IF;
  IF v_Current IS NOT NULL THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'E_ALREADY_ASSIGNED'; END IF;
  UPDATE CourseSection SET PrimaryInstructorID = p_ActorID WHERE SectionID = p_SectionID;   -- trigger RB05 kiểm trùng giờ
  COMMIT;
  SELECT p_SectionID AS SectionID, p_ActorID AS PrimaryInstructorID;
END$$

-- Đường duy nhất để đổi/gỡ giảng viên chính đã có: Admin active, ghi qua biến phiên @lms_reassign_section.
DROP PROCEDURE IF EXISTS sp_Admin_ReassignInstructor$$
CREATE PROCEDURE sp_Admin_ReassignInstructor(IN p_ActorID INT UNSIGNED, IN p_SectionID INT UNSIGNED, IN p_NewInstructorID INT UNSIGNED)
SQL SECURITY DEFINER
BEGIN
  DECLARE v_Cnt INT UNSIGNED DEFAULT 0;
  DECLARE v_Semester INT UNSIGNED DEFAULT NULL;
  DECLARE v_Section INT UNSIGNED DEFAULT NULL;
  DECLARE EXIT HANDLER FOR SQLEXCEPTION
  BEGIN
    SET @lms_reassign_section = NULL;
    ROLLBACK;
    RESIGNAL;
  END;
  START TRANSACTION;
  CALL sp_Internal_RequireAdmin(p_ActorID);
  IF p_SectionID IS NULL THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'E_INVALID_INPUT'; END IF;
  SELECT SemesterID INTO v_Semester FROM CourseSection WHERE SectionID = p_SectionID;
  IF v_Semester IS NULL THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'E_NOT_FOUND'; END IF;
  IF p_NewInstructorID IS NOT NULL THEN
    SELECT COUNT(*) INTO v_Cnt FROM Staff t JOIN UserAccount u ON u.UserID = t.UserID
     WHERE t.UserID = p_NewInstructorID AND u.AccountStatus = 'ACTIVE' FOR SHARE;
    IF v_Cnt = 0 THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'E_NOT_FOUND:INSTRUCTOR'; END IF;
  END IF;
  SELECT SemesterID INTO v_Semester FROM Semester WHERE SemesterID = v_Semester FOR UPDATE;
  SELECT SectionID INTO v_Section FROM CourseSection WHERE SectionID = p_SectionID FOR UPDATE;
  SET @lms_reassign_section = p_SectionID;
  UPDATE CourseSection SET PrimaryInstructorID = p_NewInstructorID WHERE SectionID = p_SectionID;
  SET @lms_reassign_section = NULL;
  COMMIT;
  SELECT p_SectionID AS SectionID, p_NewInstructorID AS PrimaryInstructorID;
END$$

-- RB18: ghi nhận/gỡ trưởng khoa. Kiểm quyền Admin; trigger Faculty/Staff và FK ghép bảo vệ phía dưới.
DROP PROCEDURE IF EXISTS sp_Admin_SetFacultyHead$$
CREATE PROCEDURE sp_Admin_SetFacultyHead(IN p_ActorID INT UNSIGNED, IN p_FacultyID INT UNSIGNED, IN p_HeadID INT UNSIGNED)
SQL SECURITY DEFINER
BEGIN
  DECLARE v_Id INT UNSIGNED DEFAULT NULL;
  DECLARE EXIT HANDLER FOR SQLEXCEPTION
  BEGIN
    ROLLBACK;
    RESIGNAL;
  END;
  START TRANSACTION;
  CALL sp_Internal_RequireAdmin(p_ActorID);
  IF p_FacultyID IS NULL THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'E_INVALID_INPUT'; END IF;
  SELECT FacultyID INTO v_Id FROM Faculty WHERE FacultyID = p_FacultyID FOR UPDATE;
  IF v_Id IS NULL THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'E_NOT_FOUND'; END IF;
  IF p_HeadID IS NOT NULL THEN
    SET v_Id = NULL;
    SELECT UserID INTO v_Id FROM Staff WHERE UserID = p_HeadID FOR UPDATE;
    IF v_Id IS NULL THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'E_NOT_FOUND:STAFF'; END IF;
  END IF;
  UPDATE Faculty SET HeadID = p_HeadID WHERE FacultyID = p_FacultyID;
  COMMIT;
  SELECT p_FacultyID AS FacultyID, p_HeadID AS HeadID;
END$$

-- Tạo hoạt động đánh giá: cha Assessment + subtype trong một giao dịch (ISA total/disjoint, TC05).
DROP PROCEDURE IF EXISTS sp_Internal_RequireInstructor$$
CREATE PROCEDURE sp_Internal_RequireInstructor(IN p_ActorID INT UNSIGNED, IN p_SectionID INT UNSIGNED)
SQL SECURITY DEFINER
BEGIN
  DECLARE v_Cnt INT UNSIGNED DEFAULT 0;
  DECLARE v_Section INT UNSIGNED DEFAULT NULL;
  DECLARE v_Instructor INT UNSIGNED DEFAULT NULL;
  IF p_ActorID IS NOT NULL THEN
    SELECT COUNT(*) INTO v_Cnt FROM Staff t JOIN UserAccount u ON u.UserID = t.UserID
     WHERE t.UserID = p_ActorID AND u.AccountStatus = 'ACTIVE' FOR SHARE;
  END IF;
  IF v_Cnt = 0 THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'E_FORBIDDEN'; END IF;
  SELECT SectionID, PrimaryInstructorID INTO v_Section, v_Instructor FROM CourseSection WHERE SectionID = p_SectionID FOR SHARE;
  IF v_Section IS NULL THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'E_NOT_FOUND'; END IF;
  IF NOT (v_Instructor <=> p_ActorID) THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'E_FORBIDDEN'; END IF;
END$$

DROP PROCEDURE IF EXISTS sp_CreateAssignment$$
CREATE PROCEDURE sp_CreateAssignment(IN p_ActorID INT UNSIGNED, IN p_SectionID INT UNSIGNED, IN p_Title VARCHAR(180), IN p_Description TEXT,
  IN p_MaxScore DECIMAL(8,2), IN p_MaxAttempts INT UNSIGNED, IN p_OpenDate DATETIME, IN p_DueDate DATETIME, IN p_AllowLate BOOLEAN)
SQL SECURITY DEFINER
BEGIN
  DECLARE v_Id INT UNSIGNED DEFAULT NULL;
  DECLARE EXIT HANDLER FOR SQLEXCEPTION
  BEGIN
    ROLLBACK;
    RESIGNAL;
  END;
  IF p_SectionID IS NULL OR p_Title IS NULL OR TRIM(p_Title) = '' OR p_MaxScore IS NULL OR p_MaxScore <= 0
     OR (p_MaxAttempts IS NOT NULL AND p_MaxAttempts < 1) OR p_OpenDate IS NULL OR p_DueDate IS NULL OR p_OpenDate >= p_DueDate THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'E_INVALID_INPUT';
  END IF;
  START TRANSACTION;
  CALL sp_Internal_RequireInstructor(p_ActorID, p_SectionID);
  INSERT INTO Assessment (SectionID, StaffID, Title, Description, CreatedAt, MaxScore, MaxAttempts)
  VALUES (p_SectionID, p_ActorID, p_Title, COALESCE(p_Description, ''), UTC_TIMESTAMP(), p_MaxScore, p_MaxAttempts);
  SET v_Id = LAST_INSERT_ID();
  INSERT INTO Assignment (AssessmentID, OpenDate, DueDate, AllowLateSubmission) VALUES (v_Id, p_OpenDate, p_DueDate, COALESCE(p_AllowLate, FALSE));
  COMMIT;
  SELECT v_Id AS AssessmentID;
END$$

DROP PROCEDURE IF EXISTS sp_CreateQuiz$$
CREATE PROCEDURE sp_CreateQuiz(IN p_ActorID INT UNSIGNED, IN p_SectionID INT UNSIGNED, IN p_Title VARCHAR(180), IN p_Description TEXT,
  IN p_MaxScore DECIMAL(8,2), IN p_MaxAttempts INT UNSIGNED, IN p_OpenTime DATETIME, IN p_CloseTime DATETIME, IN p_DurationMinutes INT UNSIGNED)
SQL SECURITY DEFINER
BEGIN
  DECLARE v_Id INT UNSIGNED DEFAULT NULL;
  DECLARE EXIT HANDLER FOR SQLEXCEPTION
  BEGIN
    ROLLBACK;
    RESIGNAL;
  END;
  IF p_SectionID IS NULL OR p_Title IS NULL OR TRIM(p_Title) = '' OR p_MaxScore IS NULL OR p_MaxScore <= 0
     OR (p_MaxAttempts IS NOT NULL AND p_MaxAttempts < 1) OR p_OpenTime IS NULL OR p_CloseTime IS NULL OR p_OpenTime >= p_CloseTime
     OR p_DurationMinutes IS NULL OR p_DurationMinutes < 1 THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'E_INVALID_INPUT';
  END IF;
  START TRANSACTION;
  CALL sp_Internal_RequireInstructor(p_ActorID, p_SectionID);
  INSERT INTO Assessment (SectionID, StaffID, Title, Description, CreatedAt, MaxScore, MaxAttempts)
  VALUES (p_SectionID, p_ActorID, p_Title, COALESCE(p_Description, ''), UTC_TIMESTAMP(), p_MaxScore, p_MaxAttempts);
  SET v_Id = LAST_INSERT_ID();
  INSERT INTO Quiz (AssessmentID, OpenTime, CloseTime, DurationMinutes) VALUES (v_Id, p_OpenTime, p_CloseTime, p_DurationMinutes);
  COMMIT;
  SELECT v_Id AS AssessmentID;
END$$

DELIMITER ;
