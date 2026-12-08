USE lms;
DELIMITER $$

DROP PROCEDURE IF EXISTS sp_AdminBrowseData$$
CREATE PROCEDURE sp_AdminBrowseData(
  IN p_ActorID INT UNSIGNED, IN p_DataSet VARCHAR(32), IN p_Query VARCHAR(120),
  IN p_Limit INT UNSIGNED, IN p_Offset INT UNSIGNED)
SQL SECURITY DEFINER
READS SQL DATA
BEGIN
  DECLARE v_Table VARCHAR(80);
  DECLARE v_Key VARCHAR(40);
  DECLARE v_Label VARCHAR(200);
  DECLARE v_Projection TEXT DEFAULT '*';
  DECLARE v_Prepared BOOLEAN DEFAULT FALSE;
  DECLARE EXIT HANDLER FOR SQLEXCEPTION
  BEGIN
    IF v_Prepared THEN DEALLOCATE PREPARE lms_admin_read; END IF;
    SET @lms_read_sql = NULL, @lms_read_query = NULL, @lms_read_limit = NULL, @lms_read_offset = NULL;
    ROLLBACK;
    RESIGNAL;
  END;
  START TRANSACTION;
  CALL sp_Internal_RequireAdmin(p_ActorID);
  CASE p_DataSet
    WHEN 'accounts' THEN
      SET v_Table = 'v_Login', v_Key = 'UserID', v_Label = 'CONCAT_WS(CHAR(32), Email, FullName, RoleName, AccountStatus)',
          v_Projection = 'UserID, Email, FullName, RoleName, AccountStatus';
    WHEN 'students' THEN SET v_Table = 'Student', v_Key = 'UserID', v_Label = 'StudentCode';
    WHEN 'staff' THEN SET v_Table = 'Staff', v_Key = 'UserID', v_Label = 'FacultyID';
    WHEN 'admins' THEN SET v_Table = 'Admin', v_Key = 'UserID', v_Label = 'UserID';
    WHEN 'faculties' THEN SET v_Table = 'Faculty', v_Key = 'FacultyID', v_Label = 'FacultyName';
    WHEN 'semesters' THEN SET v_Table = 'Semester', v_Key = 'SemesterID', v_Label = 'AcademicYear';
    WHEN 'courses' THEN SET v_Table = 'Course', v_Key = 'CourseID', v_Label = 'CONCAT_WS(CHAR(32), CourseCode, CourseName)';
    WHEN 'components' THEN SET v_Table = 'CourseComponent', v_Key = 'ComponentID', v_Label = 'ComponentName';
    WHEN 'sections' THEN SET v_Table = 'CourseSection', v_Key = 'SectionID', v_Label = 'CONCAT_WS(CHAR(32), SectionCode, RoomCode)';
    WHEN 'groups' THEN
      SET v_Table = 'SectionGroup sg', v_Key = 'sg.GroupID', v_Label = 'sg.GroupCode',
          v_Projection = 'sg.*, (SELECT m.SectionID FROM SectionGroupMember m JOIN CourseSection s USING (SectionID)
          JOIN CourseComponent cc USING (ComponentID) WHERE m.GroupID = sg.GroupID AND cc.ComponentType = ''THEORY'' LIMIT 1) AS TheoryID,
          (SELECT m.SectionID FROM SectionGroupMember m JOIN CourseSection s USING (SectionID)
          JOIN CourseComponent cc USING (ComponentID) WHERE m.GroupID = sg.GroupID AND cc.ComponentType = ''PRACTICE'' LIMIT 1) AS PracticeID';
    WHEN 'group-members' THEN SET v_Table = 'SectionGroupMember', v_Key = 'GroupID', v_Label = 'SectionID';
    WHEN 'enrollments' THEN SET v_Table = 'Enrollment', v_Key = 'EnrollmentID', v_Label = 'CONCAT_WS(CHAR(32), StudentID, SectionID, EnrollmentStatus)';
    WHEN 'announcements' THEN SET v_Table = 'Announcement', v_Key = 'AnnouncementID', v_Label = 'Title';
    WHEN 'resources' THEN
      SET v_Table = 'LearningResource r', v_Key = 'r.ResourceID', v_Label = 'r.Title',
          v_Projection = 'r.*, (SELECT MIN(sr.SectionID) FROM Section_Resource sr WHERE sr.ResourceID = r.ResourceID) AS SectionID';
    WHEN 'section-resources' THEN SET v_Table = 'Section_Resource', v_Key = 'SectionID', v_Label = 'ResourceID';
    WHEN 'assessments' THEN SET v_Table = 'Assessment', v_Key = 'AssessmentID', v_Label = 'Title';
    WHEN 'assignments' THEN
      SET v_Table = 'Assignment a JOIN Assessment x USING (AssessmentID)', v_Key = 'a.AssessmentID', v_Label = 'x.Title',
          v_Projection = 'a.*, x.SectionID, x.Title';
    WHEN 'attachments' THEN
      SET v_Table = 'AssignmentAttachment t JOIN Assessment x USING (AssessmentID)', v_Key = 't.AssessmentID',
          v_Label = 't.AttachmentURL', v_Projection = 't.*, x.SectionID, x.Title';
    WHEN 'quizzes' THEN
      SET v_Table = 'Quiz q JOIN Assessment x USING (AssessmentID)', v_Key = 'q.AssessmentID', v_Label = 'x.Title',
          v_Projection = 'q.*, x.SectionID, x.Title';
    WHEN 'submissions' THEN SET v_Table = 'Submission', v_Key = 'SubmissionID', v_Label = 'StudentID';
    WHEN 'submission-files' THEN SET v_Table = 'SubmissionFile', v_Key = 'SubmissionID', v_Label = 'FileName';
    WHEN 'quiz-attempts' THEN SET v_Table = 'QuizAttempt', v_Key = 'AttemptID', v_Label = 'StudentID';
    WHEN 'grades' THEN SET v_Table = 'Grade', v_Key = 'GradeID', v_Label = 'EnrollmentID';
    WHEN 'feedback' THEN SET v_Table = 'Feedback', v_Key = 'FeedbackID', v_Label = 'SubmissionID';
    ELSE SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'E_INVALID_INPUT';
  END CASE;

  -- Danh sách bảng, cột và biểu thức chỉ đến từ CASE. Giá trị tìm kiếm đi qua placeholder.
  SET @lms_read_sql = CONCAT('SELECT ', v_Projection, ' FROM ', v_Table,
    ' WHERE LOCATE(?, CONCAT_WS(CHAR(32), ', v_Key, ', ', v_Label, ')) > 0 ORDER BY ', v_Key,
    ' DESC, ', v_Label, ' LIMIT ? OFFSET ?');
  SET @lms_read_query = COALESCE(p_Query, ''), @lms_read_limit = LEAST(COALESCE(p_Limit, 51), 101),
      @lms_read_offset = COALESCE(p_Offset, 0);
  PREPARE lms_admin_read FROM @lms_read_sql;
  SET v_Prepared = TRUE;
  EXECUTE lms_admin_read USING @lms_read_query, @lms_read_limit, @lms_read_offset;
  DEALLOCATE PREPARE lms_admin_read;
  SET v_Prepared = FALSE;
  SET @lms_read_sql = NULL, @lms_read_query = NULL, @lms_read_limit = NULL, @lms_read_offset = NULL;
  COMMIT;
END$$

DROP PROCEDURE IF EXISTS sp_AdminChangeData$$
CREATE PROCEDURE sp_AdminChangeData(
  IN p_ActorID INT UNSIGNED, IN p_DataSet VARCHAR(32), IN p_Action VARCHAR(8),
  IN p_RecordID INT UNSIGNED, IN p_Fields JSON)
SQL SECURITY DEFINER
BEGIN
  DECLARE v_Head INT UNSIGNED;
  DECLARE v_Theory INT UNSIGNED;
  DECLARE v_Practice INT UNSIGNED;
  DECLARE v_Course INT UNSIGNED;
  DECLARE v_Semester INT UNSIGNED;
  DECLARE v_GroupCourse INT UNSIGNED;
  DECLARE v_GroupSemester INT UNSIGNED;
  DECLARE v_Id INT UNSIGNED DEFAULT NULL;
  DECLARE v_Count INT UNSIGNED;
  DECLARE v_Capacity INT UNSIGNED;
  DECLARE v_OldMode INT DEFAULT @lms_maintenance;
  DECLARE v_Name VARCHAR(160);
  DECLARE v_Code VARCHAR(32);
  DECLARE v_Status VARCHAR(20);
  DECLARE EXIT HANDLER FOR SQLEXCEPTION
  BEGIN
    SET @lms_maintenance = v_OldMode;
    ROLLBACK;
    RESIGNAL;
  END;

  START TRANSACTION;
  CALL sp_Internal_RequireAdmin(p_ActorID);
  IF p_Action IS NULL OR p_Action NOT IN ('create','update','delete')
     OR (p_Action <> 'create' AND p_RecordID IS NULL) THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'E_INVALID_INPUT';
  END IF;
  SET v_Name = JSON_VALUE(p_Fields,'$.name'), v_Code = JSON_VALUE(p_Fields,'$.code');
  CASE p_DataSet
    WHEN 'accounts' THEN
      IF p_Action <> 'update' OR COALESCE(TRIM(v_Name), '') = ''
         OR COALESCE(JSON_VALUE(p_Fields,'$.email'), '') NOT LIKE '%_@_%' THEN
        SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'E_INVALID_INPUT';
      END IF;
      SELECT UserID INTO v_Id FROM UserAccount WHERE UserID = p_RecordID FOR UPDATE;
      IF v_Id IS NULL THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'E_NOT_FOUND'; END IF;
      SET v_Status = JSON_VALUE(p_Fields,'$.status');
      IF v_Status IS NULL OR v_Status NOT IN ('ACTIVE','LOCKED','DISABLED') THEN
        SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'E_INVALID_INPUT';
      END IF;
      IF v_Id = p_ActorID AND v_Status <> 'ACTIVE' THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'E_INVALID_TRANSITION'; END IF;
      UPDATE UserAccount SET FullName = v_Name, Email = JSON_VALUE(p_Fields,'$.email'),
        AccountStatus = v_Status, PasswordHash = COALESCE(JSON_VALUE(p_Fields,'$.hash'), PasswordHash) WHERE UserID = v_Id;
    WHEN 'students' THEN
      IF p_Action <> 'update' THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'E_INVALID_INPUT'; END IF;
      SELECT UserID INTO v_Id FROM Student WHERE UserID = p_RecordID FOR UPDATE;
      IF v_Id IS NULL THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'E_NOT_FOUND'; END IF;
      UPDATE Student SET FacultyID = JSON_VALUE(p_Fields,'$.faculty' RETURNING UNSIGNED),
                         StudentCode = v_Code WHERE UserID = v_Id;
    WHEN 'staff' THEN
      IF p_Action <> 'update' THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'E_INVALID_INPUT'; END IF;
      SELECT UserID INTO v_Id FROM Staff WHERE UserID = p_RecordID FOR UPDATE;
      IF v_Id IS NULL THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'E_NOT_FOUND'; END IF;
      UPDATE Staff SET FacultyID = JSON_VALUE(p_Fields,'$.faculty' RETURNING UNSIGNED) WHERE UserID = v_Id;
    WHEN 'faculties' THEN
      IF p_Action = 'create' THEN
        INSERT INTO Faculty(FacultyName) VALUES (v_Name);
      ELSE
        SELECT FacultyID INTO v_Id FROM Faculty WHERE FacultyID = p_RecordID FOR UPDATE;
        IF v_Id IS NULL THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'E_NOT_FOUND'; END IF;
        IF p_Action = 'delete' THEN
          DELETE FROM Faculty WHERE FacultyID = v_Id;
        ELSE
          SET v_Head = JSON_VALUE(p_Fields,'$.head' RETURNING UNSIGNED);
          UPDATE Faculty SET FacultyName = v_Name, HeadID = v_Head WHERE FacultyID = v_Id;
        END IF;
      END IF;
    WHEN 'semesters' THEN
      IF p_Action = 'create' THEN
        INSERT INTO Semester(AcademicYear, TermNo, StartDate, EndDate)
        VALUES (v_Code, JSON_VALUE(p_Fields,'$.term' RETURNING UNSIGNED), JSON_VALUE(p_Fields,'$.start' RETURNING DATE), JSON_VALUE(p_Fields,'$.end' RETURNING DATE));
      ELSE
        SELECT SemesterID INTO v_Id FROM Semester WHERE SemesterID = p_RecordID FOR UPDATE;
        IF v_Id IS NULL THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'E_NOT_FOUND'; END IF;
        IF p_Action = 'delete' THEN
          DELETE FROM Semester WHERE SemesterID = v_Id;
        ELSE
          UPDATE Semester SET AcademicYear = v_Code, TermNo = JSON_VALUE(p_Fields,'$.term' RETURNING UNSIGNED),
            StartDate = JSON_VALUE(p_Fields,'$.start' RETURNING DATE), EndDate = JSON_VALUE(p_Fields,'$.end' RETURNING DATE)
          WHERE SemesterID = v_Id;
        END IF;
      END IF;
    WHEN 'courses' THEN
      IF p_Action = 'create' THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'E_INVALID_INPUT'; END IF;
      SELECT CourseID INTO v_Id FROM Course WHERE CourseID = p_RecordID FOR UPDATE;
      IF v_Id IS NULL THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'E_NOT_FOUND'; END IF;
      IF p_Action = 'delete' THEN
        -- Gỡ cha và các thành phần trong cùng transaction. FK chặn môn còn lớp hoặc nhóm.
        SET @lms_maintenance = 1;
        DELETE FROM CourseComponent WHERE CourseID = v_Id;
        DELETE FROM Course WHERE CourseID = v_Id;
      ELSE
        UPDATE Course SET CourseCode = v_Code, CourseName = v_Name,
          Credits = JSON_VALUE(p_Fields,'$.credits' RETURNING UNSIGNED),
          FacultyID = JSON_VALUE(p_Fields,'$.faculty' RETURNING UNSIGNED)
        WHERE CourseID = v_Id;
      END IF;
    WHEN 'components' THEN
      IF p_Action = 'create' THEN
        INSERT INTO CourseComponent(CourseID, ComponentType, ComponentName)
        VALUES (JSON_VALUE(p_Fields,'$.course' RETURNING UNSIGNED), 'PRACTICE', v_Name);
      ELSE
        SELECT ComponentID INTO v_Id FROM CourseComponent WHERE ComponentID = p_RecordID FOR UPDATE;
        IF v_Id IS NULL THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'E_NOT_FOUND'; END IF;
        IF p_Action = 'delete' THEN DELETE FROM CourseComponent WHERE ComponentID = v_Id;
        ELSE UPDATE CourseComponent SET ComponentName = v_Name WHERE ComponentID = v_Id;
        END IF;
      END IF;
    WHEN 'sections' THEN
      SET v_Capacity = JSON_VALUE(p_Fields,'$.capacity' RETURNING UNSIGNED);
      SET v_Status = JSON_VALUE(p_Fields,'$.status');
      IF p_Action <> 'delete' AND (v_Status IS NULL OR v_Status NOT IN ('OPEN','CLOSED','CANCELLED')) THEN
        SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'E_INVALID_INPUT';
      END IF;
      IF p_Action = 'create' THEN
        INSERT INTO CourseSection(ComponentID, SemesterID, SectionCode, Capacity, SectionStatus, DayOfWeek, StartTime, EndTime, RoomCode)
        VALUES (JSON_VALUE(p_Fields,'$.component' RETURNING UNSIGNED), JSON_VALUE(p_Fields,'$.semester' RETURNING UNSIGNED),
         v_Code, v_Capacity, v_Status, JSON_VALUE(p_Fields,'$.day' RETURNING UNSIGNED),
         JSON_VALUE(p_Fields,'$.start'), JSON_VALUE(p_Fields,'$.end'), JSON_VALUE(p_Fields,'$.room'));
      ELSE
        SELECT SectionID INTO v_Id FROM CourseSection WHERE SectionID = p_RecordID FOR UPDATE;
        IF v_Id IS NULL THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'E_NOT_FOUND'; END IF;
        IF p_Action = 'delete' THEN
          DELETE FROM CourseSection WHERE SectionID = v_Id;
        ELSE
          SELECT COUNT(*) INTO v_Count FROM Enrollment WHERE SectionID = v_Id AND EnrollmentStatus = 'ACTIVE' FOR SHARE;
          IF v_Capacity < v_Count THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'E_CAPACITY_FULL'; END IF;
          UPDATE CourseSection SET SectionCode = v_Code, Capacity = v_Capacity,
            SectionStatus = v_Status, DayOfWeek = JSON_VALUE(p_Fields,'$.day' RETURNING UNSIGNED),
            StartTime = JSON_VALUE(p_Fields,'$.start'), EndTime = JSON_VALUE(p_Fields,'$.end'),
            RoomCode = JSON_VALUE(p_Fields,'$.room') WHERE SectionID = v_Id;
        END IF;
      END IF;
    WHEN 'groups' THEN
      IF p_Action <> 'create' THEN
        SELECT GroupID, CourseID, SemesterID INTO v_Id, v_GroupCourse, v_GroupSemester
        FROM SectionGroup WHERE GroupID = p_RecordID FOR UPDATE;
        IF v_Id IS NULL THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'E_NOT_FOUND'; END IF;
      END IF;
      IF p_Action = 'delete' THEN
        IF EXISTS (SELECT 1 FROM Enrollment WHERE GroupID = v_Id FOR SHARE) THEN
          SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'E_RECORD_HAS_HISTORY';
        END IF;
        DELETE FROM SectionGroupMember WHERE GroupID = v_Id;
        DELETE FROM SectionGroup WHERE GroupID = v_Id;
      ELSE
        SET v_Theory = JSON_VALUE(p_Fields,'$.theory' RETURNING UNSIGNED), v_Practice = JSON_VALUE(p_Fields,'$.practice' RETURNING UNSIGNED);
        SELECT c.CourseID, s.SemesterID INTO v_Course, v_Semester FROM CourseSection s JOIN CourseComponent c USING (ComponentID)
        WHERE s.SectionID = v_Theory AND c.ComponentType = 'THEORY' FOR SHARE;
        IF v_Course IS NULL OR (v_Practice IS NOT NULL AND NOT EXISTS (
          SELECT 1 FROM CourseSection s JOIN CourseComponent c USING (ComponentID)
          WHERE s.SectionID = v_Practice AND c.ComponentType = 'PRACTICE' AND c.CourseID = v_Course AND s.SemesterID = v_Semester FOR SHARE
        )) THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'E_INVALID_INPUT'; END IF;

        IF p_Action = 'create' THEN
          INSERT INTO SectionGroup(CourseID, SemesterID, GroupCode) VALUES (v_Course, v_Semester, v_Code);
          SET v_Id = LAST_INSERT_ID();
        ELSE
          IF v_Course <> v_GroupCourse OR v_Semester <> v_GroupSemester THEN
            SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'E_INVALID_INPUT';
          END IF;
          UPDATE SectionGroup SET GroupCode = v_Code WHERE GroupID = v_Id;
        END IF;

        SELECT COUNT(*) INTO v_Count FROM SectionGroupMember WHERE GroupID = v_Id FOR SHARE;
        IF v_Count <> IF(v_Practice IS NULL, 1, 2)
           OR NOT EXISTS (SELECT 1 FROM SectionGroupMember WHERE GroupID = v_Id AND SectionID = v_Theory FOR SHARE)
           OR (v_Practice IS NOT NULL AND NOT EXISTS (
                SELECT 1 FROM SectionGroupMember WHERE GroupID = v_Id AND SectionID = v_Practice FOR SHARE)) THEN
          IF EXISTS (SELECT 1 FROM Enrollment WHERE GroupID = v_Id FOR SHARE) THEN
            SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'E_RECORD_HAS_HISTORY';
          END IF;
          DELETE FROM SectionGroupMember WHERE GroupID = v_Id;
          INSERT INTO SectionGroupMember(GroupID, SectionID) VALUES (v_Id, v_Theory);
          IF v_Practice IS NOT NULL THEN INSERT INTO SectionGroupMember(GroupID, SectionID) VALUES (v_Id, v_Practice); END IF;
        END IF;
      END IF;
    ELSE SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'E_INVALID_INPUT';
  END CASE;
  SET @lms_maintenance = v_OldMode;
  COMMIT;
END$$

DELIMITER ;
