USE lms;

DELIMITER $$

DROP PROCEDURE IF EXISTS sp_StudentCourseGroups$$
CREATE PROCEDURE sp_StudentCourseGroups(IN p_ActorID INT UNSIGNED, IN p_GroupID INT UNSIGNED)
SQL SECURITY DEFINER
READS SQL DATA
BEGIN
  SELECT g.GroupID, g.GroupCode, c.CourseCode, c.CourseName, f.FacultyName,
         t.AcademicYear, t.TermNo,
         GROUP_CONCAT(s.SectionCode ORDER BY s.SectionCode, s.SectionID SEPARATOR ', ') AS SectionCodes,
         CASE WHEN SUM(e.EnrollmentStatus = 'ACTIVE') > 0 THEN 'ACTIVE'
              ELSE 'COMPLETED' END AS CourseAccess
  FROM Enrollment e
  JOIN UserAccount u ON u.UserID = e.StudentID AND u.AccountStatus = 'ACTIVE'
  JOIN SectionGroup g ON g.GroupID = e.GroupID
  JOIN Course c ON c.CourseID = g.CourseID
  JOIN Faculty f ON f.FacultyID = c.FacultyID
  JOIN Semester t ON t.SemesterID = g.SemesterID
  JOIN CourseSection s ON s.SectionID = e.SectionID
  WHERE e.StudentID = p_ActorID AND e.EnrollmentStatus IN ('ACTIVE', 'COMPLETED')
    AND (p_GroupID IS NULL OR e.GroupID = p_GroupID)
  GROUP BY g.GroupID, g.GroupCode, c.CourseCode, c.CourseName, f.FacultyName,
           t.AcademicYear, t.TermNo, t.StartDate, t.EndDate
  ORDER BY (SUM(e.EnrollmentStatus = 'ACTIVE') > 0) DESC,
           (UTC_DATE() BETWEEN t.StartDate AND t.EndDate) DESC, t.StartDate DESC, c.CourseCode, g.GroupCode;
END$$

DROP PROCEDURE IF EXISTS sp_StudentCourseContent$$
CREATE PROCEDURE sp_StudentCourseContent(
  IN p_ActorID INT UNSIGNED, IN p_GroupID INT UNSIGNED, IN p_Tab VARCHAR(16))
SQL SECURITY DEFINER
READS SQL DATA
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM Enrollment e
    JOIN UserAccount u ON u.UserID = e.StudentID AND u.AccountStatus = 'ACTIVE'
    WHERE e.StudentID = p_ActorID AND e.GroupID = p_GroupID
      AND e.EnrollmentStatus IN ('ACTIVE', 'COMPLETED')
  ) THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'E_FORBIDDEN';
  END IF;

  -- Các phần lý thuyết/thực hành vẫn lọc theo từng ghi danh trong nhóm.
  CASE p_Tab
    WHEN 'announcements' THEN
      SELECT a.Title, a.Content, a.PostedAt, s.SectionCode, author.FullName
      FROM Enrollment e
      JOIN CourseSection s ON s.SectionID = e.SectionID
      JOIN Announcement a ON a.SectionID = e.SectionID AND a.PostedAt <= UTC_TIMESTAMP()
      JOIN UserAccount author ON author.UserID = a.StaffID
      WHERE e.StudentID = p_ActorID AND e.GroupID = p_GroupID
        AND e.EnrollmentStatus IN ('ACTIVE', 'COMPLETED')
      ORDER BY a.PostedAt DESC, a.AnnouncementID DESC;
    WHEN 'resources' THEN
      SELECT r.Title, r.Description, r.ResourceType, r.ResourceURL, s.SectionCode
      FROM Enrollment e
      JOIN CourseSection s ON s.SectionID = e.SectionID
      JOIN Section_Resource sr ON sr.SectionID = e.SectionID
        AND sr.StartDate <= UTC_DATE() AND sr.PostedAt <= UTC_TIMESTAMP()
      JOIN LearningResource r ON r.ResourceID = sr.ResourceID
      WHERE e.StudentID = p_ActorID AND e.GroupID = p_GroupID
        AND e.EnrollmentStatus IN ('ACTIVE', 'COMPLETED')
      ORDER BY s.SectionCode, sr.DisplayOrder, r.ResourceID;
    WHEN 'quiz' THEN
      SELECT x.Title, x.MaxAttempts,
             CASE WHEN q.OpenTime <= UTC_TIMESTAMP() THEN x.Description END AS Description,
             q.OpenTime, q.CloseTime, q.DurationMinutes, s.SectionCode,
             (SELECT COUNT(*) FROM QuizAttempt qa
               WHERE qa.QuizID = q.AssessmentID AND qa.StudentID = p_ActorID) AS AttemptCount
      FROM Enrollment e
      JOIN CourseSection s ON s.SectionID = e.SectionID
      JOIN Assessment x ON x.SectionID = e.SectionID
      JOIN Quiz q ON q.AssessmentID = x.AssessmentID
      WHERE e.StudentID = p_ActorID AND e.GroupID = p_GroupID
        AND e.EnrollmentStatus IN ('ACTIVE', 'COMPLETED')
      ORDER BY q.OpenTime, x.AssessmentID;
    WHEN 'assignments' THEN
      SELECT x.AssessmentID, x.Title, s.SectionCode, x.MaxScore, x.MaxAttempts,
             a.OpenDate, a.DueDate, a.AllowLateSubmission,
             CASE WHEN a.OpenDate <= UTC_TIMESTAMP() THEN x.Description END AS Description,
             CASE WHEN a.OpenDate <= UTC_TIMESTAMP() THEN
               (SELECT JSON_ARRAYAGG(t.AttachmentURL) FROM AssignmentAttachment t WHERE t.AssessmentID = x.AssessmentID)
             END AS Attachments,
             (e.EnrollmentStatus = 'ACTIVE' AND a.OpenDate <= UTC_TIMESTAMP()
               AND (a.DueDate >= UTC_TIMESTAMP() OR a.AllowLateSubmission)) AS CanSubmit
      FROM Enrollment e
      JOIN CourseSection s ON s.SectionID = e.SectionID
      JOIN Assessment x ON x.SectionID = e.SectionID
      JOIN Assignment a ON a.AssessmentID = x.AssessmentID
      WHERE e.StudentID = p_ActorID AND e.GroupID = p_GroupID
        AND e.EnrollmentStatus IN ('ACTIVE', 'COMPLETED')
      ORDER BY a.DueDate, x.AssessmentID;
    ELSE
      SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'E_INVALID_INPUT';
  END CASE;
END$$

DELIMITER ;
