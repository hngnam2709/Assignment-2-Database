USE lms;
DELIMITER $$

-- Câu 2.3. Khi hoàn thiện, thân của mỗi thủ tục chỉ chứa SELECT.
DROP PROCEDURE IF EXISTS sp_SearchEnrollments$$
CREATE PROCEDURE sp_SearchEnrollments(IN p_SectionID INT UNSIGNED, IN p_Keyword VARCHAR(120), IN p_Status VARCHAR(12))
SQL SECURITY DEFINER
BEGIN
  SELECT e.EnrollmentID,
         s.StudentCode,
         u.FullName,
         cs.SectionCode,
         e.EnrollmentStatus
  FROM Enrollment AS e
  JOIN Student AS s ON s.UserID = e.StudentID
  JOIN UserAccount AS u ON u.UserID = s.UserID
  JOIN CourseSection AS cs ON cs.SectionID = e.SectionID
  WHERE (p_SectionID IS NULL OR cs.SectionID = p_SectionID)
    AND (
      NULLIF(TRIM(p_Keyword), '') IS NULL
      OR u.FullName LIKE CONCAT('%', TRIM(p_Keyword), '%')
      OR s.StudentCode LIKE CONCAT('%', TRIM(p_Keyword), '%')
    )
    AND (NULLIF(TRIM(p_Status), '') IS NULL OR e.EnrollmentStatus = TRIM(p_Status))
  ORDER BY e.EnrollmentID ASC;
END$$

DROP PROCEDURE IF EXISTS sp_SectionProgress$$
CREATE PROCEDURE sp_SectionProgress(IN p_SemesterID INT UNSIGNED, IN p_SectionID INT UNSIGNED, IN p_MinStudents INT UNSIGNED)
SQL SECURITY DEFINER
BEGIN
  SELECT cs.SectionID,
         cs.SectionCode,
         COUNT(e.EnrollmentID) AS ActiveStudents,
         cs.Capacity
  FROM CourseSection AS cs
  LEFT JOIN Enrollment AS e
    ON e.SectionID = cs.SectionID
   AND e.EnrollmentStatus = 'ACTIVE'
  WHERE (p_SemesterID IS NULL OR cs.SemesterID = p_SemesterID)
    AND (p_SectionID IS NULL OR cs.SectionID = p_SectionID)
  GROUP BY cs.SectionID, cs.SectionCode, cs.Capacity
  HAVING COUNT(e.EnrollmentID) >= p_MinStudents
  ORDER BY cs.SectionID ASC;
END$$

DELIMITER ;
