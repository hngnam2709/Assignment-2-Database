USE lms;
DELIMITER $$

-- Câu 2.3. Khi hoàn thiện, thân của mỗi thủ tục chỉ chứa SELECT.
DROP PROCEDURE IF EXISTS sp_SearchEnrollments$$
CREATE PROCEDURE sp_SearchEnrollments(IN p_SectionID INT UNSIGNED, IN p_Keyword VARCHAR(120), IN p_Status VARCHAR(12))
SQL SECURITY DEFINER
BEGIN
  -- TODO(T14/TV03) JOIN Enrollment, Student, UserAccount, CourseSection. WHERE nhận NULL khi bỏ lọc. Tìm theo tên hoặc MSSV, lọc lớp/trạng thái, ORDER BY ổn định.
  -- Sườn truy vấn: SELECT ... FROM Enrollment AS e JOIN ... ON ...
  --                WHERE ... ORDER BY ...
  -- Kết quả theo hợp đồng: EnrollmentID, StudentCode, FullName, SectionCode, EnrollmentStatus.
  SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'TODO:T14:sp_SearchEnrollments';
END$$

DROP PROCEDURE IF EXISTS sp_SectionProgress$$
CREATE PROCEDURE sp_SectionProgress(IN p_SemesterID INT UNSIGNED, IN p_SectionID INT UNSIGNED, IN p_MinStudents INT UNSIGNED)
SQL SECURITY DEFINER
BEGIN
  -- TODO(T15/TV03) WHERE theo học kỳ/lớp. LEFT JOIN để giữ lớp trống. COUNT ghi danh ACTIVE, GROUP BY, HAVING theo ngưỡng, ORDER BY. Đưa điều kiện trạng thái vào đúng vị trí để giữ lớp rỗng.
  -- Sườn truy vấn: SELECT ... FROM CourseSection AS cs LEFT JOIN ... ON ...
  --                WHERE ... GROUP BY ... HAVING ... ORDER BY ...
  -- Kết quả theo hợp đồng: SectionID, SectionCode, ActiveStudents, Capacity.
  SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'TODO:T15:sp_SectionProgress';
END$$

DELIMITER ;
