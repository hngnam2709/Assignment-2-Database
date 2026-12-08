USE lms;
DELIMITER $$

DROP PROCEDURE IF EXISTS sp_Internal_RequireClassEditor$$
CREATE PROCEDURE sp_Internal_RequireClassEditor(
  IN p_ActorID INT UNSIGNED, IN p_SectionID INT UNSIGNED, OUT p_InstructorID INT UNSIGNED)
SQL SECURITY DEFINER
BEGIN
  DECLARE v_Id INT UNSIGNED DEFAULT NULL;
  IF EXISTS (SELECT 1 FROM Admin a JOIN UserAccount u ON u.UserID = a.UserID
             WHERE a.UserID = p_ActorID AND u.AccountStatus = 'ACTIVE') THEN
    CALL sp_Internal_RequireAdmin(p_ActorID);
  ELSE
    CALL sp_Internal_RequireInstructor(p_ActorID, p_SectionID);
  END IF;
  SELECT SectionID, PrimaryInstructorID INTO v_Id, p_InstructorID
  FROM CourseSection WHERE SectionID = p_SectionID FOR SHARE;
  IF v_Id IS NULL THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'E_NOT_FOUND'; END IF;
END$$

DROP PROCEDURE IF EXISTS sp_StaffSections$$
CREATE PROCEDURE sp_StaffSections(IN p_ActorID INT UNSIGNED, IN p_SectionID INT UNSIGNED)
SQL SECURITY DEFINER
READS SQL DATA
BEGIN
  SELECT s.SectionID, s.SectionCode, s.SectionStatus, s.RoomCode, cc.ComponentType,
         c.CourseCode, c.CourseName, t.TermNo, t.AcademicYear
  FROM CourseSection s
  JOIN v_Login u ON u.UserID = p_ActorID AND u.AccountStatus = 'ACTIVE'
  JOIN CourseComponent cc ON cc.ComponentID = s.ComponentID
  JOIN Course c ON c.CourseID = cc.CourseID
  JOIN Semester t ON t.SemesterID = s.SemesterID
  WHERE (p_SectionID IS NULL OR s.SectionID = p_SectionID)
    AND ((u.RoleName = 'STAFF' AND s.PrimaryInstructorID = u.UserID)
      OR (u.RoleName = 'ADMIN' AND p_SectionID IS NOT NULL))
  ORDER BY (s.SectionStatus = 'OPEN') DESC, t.StartDate DESC, c.CourseCode, s.SectionCode, s.SectionID;
END$$

DROP PROCEDURE IF EXISTS sp_StaffSectionContent$$
CREATE PROCEDURE sp_StaffSectionContent(IN p_ActorID INT UNSIGNED, IN p_SectionID INT UNSIGNED, IN p_Tab VARCHAR(16))
SQL SECURITY DEFINER
READS SQL DATA
BEGIN
  DECLARE v_Instructor INT UNSIGNED;
  DECLARE EXIT HANDLER FOR SQLEXCEPTION BEGIN ROLLBACK; RESIGNAL; END;
  START TRANSACTION;
  CALL sp_Internal_RequireClassEditor(p_ActorID, p_SectionID, v_Instructor);
  CASE p_Tab
    WHEN 'announcements' THEN
      SELECT AnnouncementID, Title, Content, PostedAt
      FROM Announcement WHERE SectionID = p_SectionID ORDER BY PostedAt DESC, AnnouncementID DESC;
    WHEN 'resources' THEN
      SELECT r.ResourceID, r.Title, r.Description, r.ResourceType, r.ResourceURL, sr.StartDate, sr.DisplayOrder
      FROM Section_Resource sr JOIN LearningResource r ON r.ResourceID = sr.ResourceID
      WHERE sr.SectionID = p_SectionID ORDER BY sr.DisplayOrder, r.ResourceID;
    WHEN 'assignments' THEN
      SELECT x.AssessmentID, x.Title, x.Description, x.MaxScore, x.MaxAttempts,
             a.OpenDate, a.DueDate, a.AllowLateSubmission, a.SubmissionCount,
             (SELECT JSON_ARRAYAGG(t.AttachmentURL) FROM AssignmentAttachment t WHERE t.AssessmentID = x.AssessmentID) AS Attachments,
             (a.SubmissionCount > 0 OR EXISTS (SELECT 1 FROM Grade g WHERE g.AssessmentID = x.AssessmentID)) AS HasHistory
      FROM Assessment x JOIN Assignment a ON a.AssessmentID = x.AssessmentID
      WHERE x.SectionID = p_SectionID ORDER BY a.DueDate, x.AssessmentID;
    WHEN 'quiz' THEN
      SELECT x.AssessmentID, x.Title, x.Description, x.MaxScore, x.MaxAttempts, q.OpenTime, q.CloseTime, q.DurationMinutes,
             (EXISTS (SELECT 1 FROM QuizAttempt qa WHERE qa.QuizID = x.AssessmentID)
               OR EXISTS (SELECT 1 FROM Grade g WHERE g.AssessmentID = x.AssessmentID)) AS HasHistory
      FROM Assessment x JOIN Quiz q ON q.AssessmentID = x.AssessmentID
      WHERE x.SectionID = p_SectionID ORDER BY q.OpenTime, x.AssessmentID;
    WHEN 'submissions' THEN
      SELECT s.SubmissionID, a.Title, u.FullName, st.StudentCode, s.AttemptNo,
             s.SubmittedAt, s.Score, a.MaxScore,
             (g.IsPublished AND (s.Score <=> g.Score) AND (s.StaffID <=> g.StaffID)) AS IsPublished,
             (e.EnrollmentStatus IN ('ACTIVE', 'COMPLETED')) AS CanGrade,
             (SELECT JSON_ARRAYAGG(JSON_OBJECT('name', sf.FileName, 'url', sf.FileURL))
              FROM SubmissionFile sf WHERE sf.SubmissionID = s.SubmissionID) AS Files,
             NOT EXISTS (SELECT 1 FROM Submission newer WHERE newer.AssignmentID = s.AssignmentID
                         AND newer.StudentID = s.StudentID AND newer.AttemptNo > s.AttemptNo
                         AND newer.SubmissionStatus = 'SUBMITTED') AS Latest
      FROM Submission s
      JOIN Assessment a ON a.AssessmentID = s.AssignmentID
      JOIN Student st ON st.UserID = s.StudentID
      JOIN UserAccount u ON u.UserID = st.UserID
      LEFT JOIN Enrollment e ON e.SectionID = a.SectionID AND e.StudentID = s.StudentID
      LEFT JOIN Grade g ON g.EnrollmentID = e.EnrollmentID AND g.AssessmentID = a.AssessmentID
      WHERE a.SectionID = p_SectionID AND s.SubmissionStatus = 'SUBMITTED'
      ORDER BY s.SubmittedAt DESC, s.SubmissionID DESC;
    ELSE SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'E_INVALID_INPUT';
  END CASE;
  COMMIT;
END$$

DROP PROCEDURE IF EXISTS sp_StaffSaveAnnouncement$$
CREATE PROCEDURE sp_StaffSaveAnnouncement(
  IN p_ActorID INT UNSIGNED, IN p_SectionID INT UNSIGNED, IN p_AnnouncementID INT UNSIGNED,
  IN p_Title VARCHAR(180), IN p_Content TEXT, IN p_Delete BOOLEAN)
SQL SECURITY DEFINER
BEGIN
  DECLARE v_Id INT UNSIGNED DEFAULT NULL;
  DECLARE v_Instructor INT UNSIGNED;
  DECLARE EXIT HANDLER FOR SQLEXCEPTION BEGIN ROLLBACK; RESIGNAL; END;
  START TRANSACTION;
  CALL sp_Internal_RequireClassEditor(p_ActorID, p_SectionID, v_Instructor);
  IF p_AnnouncementID IS NOT NULL THEN
    SELECT AnnouncementID INTO v_Id FROM Announcement
    WHERE AnnouncementID = p_AnnouncementID AND SectionID = p_SectionID FOR UPDATE;
    IF v_Id IS NULL THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'E_NOT_FOUND'; END IF;
  END IF;
  IF p_Delete THEN
    IF v_Id IS NULL THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'E_INVALID_INPUT'; END IF;
    DELETE FROM Announcement WHERE AnnouncementID = v_Id;
  ELSE
    IF COALESCE(TRIM(p_Title), '') = '' OR COALESCE(TRIM(p_Content), '') = '' THEN
      SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'E_INVALID_INPUT';
    END IF;
    IF v_Id IS NULL THEN
      IF v_Instructor IS NULL THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'E_ASSIGN_INSTRUCTOR'; END IF;
      INSERT INTO Announcement(SectionID, StaffID, Title, Content, PostedAt)
      VALUES (p_SectionID, v_Instructor, p_Title, p_Content, UTC_TIMESTAMP());
    ELSE
      UPDATE Announcement SET Title = p_Title, Content = p_Content WHERE AnnouncementID = v_Id;
    END IF;
  END IF;
  COMMIT;
END$$

DROP PROCEDURE IF EXISTS sp_StaffSaveResource$$
CREATE PROCEDURE sp_StaffSaveResource(
  IN p_ActorID INT UNSIGNED, IN p_SectionID INT UNSIGNED, IN p_ResourceID INT UNSIGNED,
  IN p_Title VARCHAR(180), IN p_Description TEXT, IN p_Type VARCHAR(12), IN p_URL VARCHAR(500),
  IN p_StartDate DATE, IN p_DisplayOrder INT UNSIGNED, IN p_Delete BOOLEAN)
SQL SECURITY DEFINER
BEGIN
  DECLARE v_Id INT UNSIGNED DEFAULT NULL;
  DECLARE v_Links INT UNSIGNED DEFAULT 0;
  DECLARE v_Instructor INT UNSIGNED;
  DECLARE EXIT HANDLER FOR SQLEXCEPTION BEGIN ROLLBACK; RESIGNAL; END;
  START TRANSACTION;
  CALL sp_Internal_RequireClassEditor(p_ActorID, p_SectionID, v_Instructor);
  IF p_ResourceID IS NOT NULL THEN
    SELECT r.ResourceID INTO v_Id
    FROM LearningResource r JOIN Section_Resource sr ON sr.ResourceID = r.ResourceID
    WHERE r.ResourceID = p_ResourceID AND sr.SectionID = p_SectionID AND r.StaffID = v_Instructor
    FOR UPDATE OF r, sr;
    IF v_Id IS NULL THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'E_NOT_FOUND'; END IF;
    SELECT COUNT(*) INTO v_Links FROM Section_Resource WHERE ResourceID = v_Id FOR SHARE;
  END IF;
  IF p_Delete THEN
    IF v_Id IS NULL THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'E_INVALID_INPUT'; END IF;
    DELETE FROM Section_Resource WHERE SectionID = p_SectionID AND ResourceID = v_Id;
    IF v_Links = 1 THEN DELETE FROM LearningResource WHERE ResourceID = v_Id; END IF;
  ELSE
    IF COALESCE(TRIM(p_Title), '') = '' OR p_Type IS NULL OR p_Type NOT IN ('DOCUMENT','SLIDES','VIDEO','LINK')
       OR p_URL IS NULL OR NOT REGEXP_LIKE(p_URL, '^https?://[^[:space:]]+$', 'i')
       OR p_StartDate IS NULL OR p_DisplayOrder IS NULL THEN
      SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'E_INVALID_INPUT';
    END IF;
    IF v_Id IS NULL OR v_Links > 1 THEN
      IF v_Instructor IS NULL THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'E_ASSIGN_INSTRUCTOR'; END IF;
      INSERT INTO LearningResource(StaffID, Title, Description, ResourceType, ResourceURL, UploadedAt)
      VALUES (v_Instructor, p_Title, COALESCE(p_Description, ''), p_Type, p_URL, UTC_TIMESTAMP());
      SET v_Id = LAST_INSERT_ID();
    ELSE
      UPDATE LearningResource SET Title = p_Title, Description = COALESCE(p_Description, ''),
        ResourceType = p_Type, ResourceURL = p_URL WHERE ResourceID = v_Id;
    END IF;
    IF p_ResourceID IS NULL THEN
      INSERT INTO Section_Resource(SectionID, ResourceID, PostedAt, DisplayOrder, StartDate)
      VALUES (p_SectionID, v_Id, UTC_TIMESTAMP(), p_DisplayOrder, p_StartDate);
    ELSE
      UPDATE Section_Resource SET ResourceID = v_Id, DisplayOrder = p_DisplayOrder, StartDate = p_StartDate
      WHERE SectionID = p_SectionID AND ResourceID = p_ResourceID;
    END IF;
  END IF;
  COMMIT;
END$$

DROP PROCEDURE IF EXISTS sp_SaveClassAssessment$$
CREATE PROCEDURE sp_SaveClassAssessment(
  IN p_ActorID INT UNSIGNED, IN p_SectionID INT UNSIGNED, IN p_AssessmentID INT UNSIGNED,
  IN p_Kind VARCHAR(12), IN p_Title VARCHAR(180), IN p_Description TEXT,
  IN p_MaxScore DECIMAL(8,2), IN p_MaxAttempts INT UNSIGNED,
  IN p_Open DATETIME, IN p_Close DATETIME, IN p_Duration INT UNSIGNED,
  IN p_AllowLate BOOLEAN, IN p_Delete BOOLEAN)
SQL SECURITY DEFINER
BEGIN
  DECLARE v_Id INT UNSIGNED DEFAULT NULL;
  DECLARE v_Instructor INT UNSIGNED;
  DECLARE v_Mode INT DEFAULT @lms_maintenance;
  DECLARE EXIT HANDLER FOR SQLEXCEPTION
  BEGIN
    SET @lms_maintenance = v_Mode;
    ROLLBACK;
    RESIGNAL;
  END;
  IF p_Kind IS NULL OR p_Kind NOT IN ('assignments','quiz') THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'E_INVALID_INPUT'; END IF;
  START TRANSACTION;
  CALL sp_Internal_RequireClassEditor(p_ActorID, p_SectionID, v_Instructor);
  IF p_AssessmentID IS NOT NULL THEN
    SELECT x.AssessmentID INTO v_Id FROM Assessment x
    WHERE x.AssessmentID = p_AssessmentID AND x.SectionID = p_SectionID
      AND ((p_Kind = 'assignments' AND EXISTS (SELECT 1 FROM Assignment WHERE AssessmentID = x.AssessmentID))
        OR (p_Kind = 'quiz' AND EXISTS (SELECT 1 FROM Quiz WHERE AssessmentID = x.AssessmentID))) FOR UPDATE;
    IF v_Id IS NULL THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'E_NOT_FOUND'; END IF;
  END IF;
  IF p_Delete THEN
    IF v_Id IS NULL THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'E_INVALID_INPUT'; END IF;
    IF EXISTS (SELECT 1 FROM Submission WHERE AssignmentID = v_Id)
        OR EXISTS (SELECT 1 FROM QuizAttempt WHERE QuizID = v_Id)
        OR EXISTS (SELECT 1 FROM Grade WHERE AssessmentID = v_Id) THEN
      SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'E_RECORD_HAS_HISTORY';
    END IF;
    SET @lms_maintenance = 1;
    IF p_Kind = 'assignments' THEN
      DELETE FROM AssignmentAttachment WHERE AssessmentID = v_Id;
      DELETE FROM Assignment WHERE AssessmentID = v_Id;
    ELSE
      DELETE FROM Quiz WHERE AssessmentID = v_Id;
    END IF;
    DELETE FROM Assessment WHERE AssessmentID = v_Id;
  ELSE
    IF COALESCE(TRIM(p_Title), '') = '' OR p_MaxScore IS NULL OR p_MaxScore <= 0
       OR (p_MaxAttempts IS NOT NULL AND p_MaxAttempts < 1) OR p_Open IS NULL OR p_Close IS NULL OR p_Open >= p_Close
       OR (p_Kind = 'quiz' AND COALESCE(p_Duration, 0) = 0) THEN
      SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'E_INVALID_INPUT';
    END IF;
    IF v_Id IS NULL THEN
      IF v_Instructor IS NULL THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'E_ASSIGN_INSTRUCTOR'; END IF;
      INSERT INTO Assessment(SectionID, StaffID, Title, Description, CreatedAt, MaxScore, MaxAttempts)
      VALUES (p_SectionID, v_Instructor, p_Title, COALESCE(p_Description, ''), UTC_TIMESTAMP(), p_MaxScore, p_MaxAttempts);
      SET v_Id = LAST_INSERT_ID();
      IF p_Kind = 'assignments' THEN
        INSERT INTO Assignment(AssessmentID, OpenDate, DueDate, AllowLateSubmission) VALUES (v_Id, p_Open, p_Close, COALESCE(p_AllowLate, 0));
      ELSE
        INSERT INTO Quiz(AssessmentID, OpenTime, CloseTime, DurationMinutes) VALUES (v_Id, p_Open, p_Close, p_Duration);
      END IF;
    ELSE
      IF p_Kind = 'assignments' AND EXISTS (
        SELECT 1 FROM Submission WHERE AssignmentID = v_Id
        AND (SubmittedAt < p_Open OR (p_MaxAttempts IS NOT NULL AND AttemptNo > p_MaxAttempts)
             OR (SubmissionStatus = 'SUBMITTED' AND SubmittedAt > p_Close AND COALESCE(p_AllowLate, 0) = 0))
        FOR SHARE
      ) THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'E_RECORD_HAS_HISTORY'; END IF;
      IF p_Kind = 'quiz' AND EXISTS (
        SELECT 1 FROM QuizAttempt WHERE QuizID = v_Id
        AND (StartedAt < p_Open OR StartedAt > p_Close OR FinishedAt > p_Close
             OR FinishedAt > DATE_ADD(StartedAt, INTERVAL p_Duration MINUTE)
             OR (p_MaxAttempts IS NOT NULL AND AttemptNo > p_MaxAttempts))
        FOR SHARE
      ) THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'E_RECORD_HAS_HISTORY'; END IF;
      UPDATE Assessment SET Title = p_Title, Description = COALESCE(p_Description, ''), MaxScore = p_MaxScore,
        MaxAttempts = p_MaxAttempts WHERE AssessmentID = v_Id;
      IF p_Kind = 'assignments' THEN
        UPDATE Assignment SET OpenDate = p_Open, DueDate = p_Close, AllowLateSubmission = COALESCE(p_AllowLate, 0) WHERE AssessmentID = v_Id;
      ELSE
        UPDATE Quiz SET OpenTime = p_Open, CloseTime = p_Close, DurationMinutes = p_Duration WHERE AssessmentID = v_Id;
      END IF;
    END IF;
  END IF;
  SET @lms_maintenance = v_Mode;
  COMMIT;
END$$

DROP PROCEDURE IF EXISTS sp_SaveAssignmentAttachment$$
CREATE PROCEDURE sp_SaveAssignmentAttachment(
  IN p_ActorID INT UNSIGNED, IN p_SectionID INT UNSIGNED, IN p_AssessmentID INT UNSIGNED,
  IN p_OldURL VARCHAR(500), IN p_NewURL VARCHAR(500))
SQL SECURITY DEFINER
BEGIN
  DECLARE v_Id INT UNSIGNED DEFAULT NULL;
  DECLARE v_Instructor INT UNSIGNED;
  DECLARE EXIT HANDLER FOR SQLEXCEPTION BEGIN ROLLBACK; RESIGNAL; END;
  START TRANSACTION;
  CALL sp_Internal_RequireClassEditor(p_ActorID, p_SectionID, v_Instructor);
  SELECT x.AssessmentID INTO v_Id FROM Assessment x JOIN Assignment a USING (AssessmentID)
  WHERE x.SectionID = p_SectionID AND x.AssessmentID = p_AssessmentID FOR UPDATE;
  IF v_Id IS NULL THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'E_NOT_FOUND'; END IF;
  IF (p_OldURL IS NULL AND p_NewURL IS NULL)
     OR (p_NewURL IS NOT NULL AND NOT REGEXP_LIKE(p_NewURL, '^https?://[^[:space:]]+$', 'i')) THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'E_INVALID_INPUT';
  END IF;
  IF p_OldURL IS NOT NULL THEN
    DELETE FROM AssignmentAttachment WHERE AssessmentID = v_Id AND AttachmentURL = p_OldURL;
    IF ROW_COUNT() = 0 THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'E_NOT_FOUND'; END IF;
  END IF;
  IF p_NewURL IS NOT NULL THEN
    INSERT INTO AssignmentAttachment(AssessmentID, AttachmentURL) VALUES (v_Id, p_NewURL);
  END IF;
  COMMIT;
END$$

DELIMITER ;
