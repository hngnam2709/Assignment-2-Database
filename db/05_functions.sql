USE lms;
DELIMITER $$

-- T25/T26 · Hai hàm thống kê dùng cursor; chỉ làm tròn kết quả cuối.
-- Kiểm tồn tại bằng EXISTS để không kích hoạt handler NOT FOUND trước OPEN.
DROP FUNCTION IF EXISTS fn_AvgPublishedScore$$
CREATE FUNCTION fn_AvgPublishedScore(p_EnrollmentID INT UNSIGNED)
RETURNS DECIMAL(7,2) READS SQL DATA
BEGIN
  DECLARE finished BOOLEAN DEFAULT FALSE;
  DECLARE earned DECIMAL(8,2); DECLARE possible DECIMAL(8,2);
  DECLARE total_percent DECIMAL(30,15) DEFAULT 0;
  DECLARE amount INT UNSIGNED DEFAULT 0;
  DECLARE grades CURSOR FOR
    SELECT g.Score, a.MaxScore FROM Grade g
    JOIN Assessment a ON a.AssessmentID = g.AssessmentID
    WHERE g.EnrollmentID = p_EnrollmentID AND g.IsPublished = TRUE
      -- D06: nếu có lượt SUBMITTED mới chưa chấm, Grade cũ không còn là điểm hiện hành.
      -- Grade của quiz/hoạt động chưa có Submission vẫn tính theo hợp đồng Grade.
      AND NOT EXISTS (
        SELECT 1 FROM Enrollment e JOIN Submission s ON s.StudentID=e.StudentID
        WHERE e.EnrollmentID=g.EnrollmentID AND s.AssignmentID=g.AssessmentID
          AND s.SubmissionStatus='SUBMITTED'
          AND NOT EXISTS (SELECT 1 FROM Submission newer
            WHERE newer.AssignmentID=s.AssignmentID AND newer.StudentID=s.StudentID
              AND newer.SubmissionStatus='SUBMITTED' AND newer.AttemptNo>s.AttemptNo)
          AND (s.Score IS NULL OR NOT (s.Score <=> g.Score) OR NOT (s.StaffID <=> g.StaffID))
      );
  DECLARE CONTINUE HANDLER FOR NOT FOUND SET finished = TRUE;

  IF p_EnrollmentID IS NULL OR p_EnrollmentID = 0
     OR NOT EXISTS (SELECT 1 FROM Enrollment WHERE EnrollmentID = p_EnrollmentID) THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'E_INVALID_INPUT';
  END IF;
  OPEN grades;
  read_grades: LOOP
    FETCH grades INTO earned, possible;
    IF finished THEN LEAVE read_grades; END IF;
    SET total_percent = total_percent + CAST(earned AS DECIMAL(30,15)) / possible * 100;
    SET amount = amount + 1;
  END LOOP;
  CLOSE grades;
  IF amount = 0 THEN RETURN NULL; END IF;
  RETURN ROUND(total_percent / amount, 2);
END$$

DROP FUNCTION IF EXISTS fn_LateSubmissionRate$$
CREATE FUNCTION fn_LateSubmissionRate(p_StudentID INT UNSIGNED, p_SectionID INT UNSIGNED)
RETURNS DECIMAL(7,2) READS SQL DATA
BEGIN
  DECLARE finished BOOLEAN DEFAULT FALSE;
  DECLARE submitted_at_utc DATETIME; DECLARE due_at_utc DATETIME;
  DECLARE late_count INT UNSIGNED DEFAULT 0; DECLARE total_count INT UNSIGNED DEFAULT 0;
  DECLARE attempts CURSOR FOR
    SELECT s.SubmittedAt, a.DueDate FROM Submission s
    JOIN Assignment a ON a.AssessmentID = s.AssignmentID
    JOIN Assessment x ON x.AssessmentID = a.AssessmentID
    WHERE s.StudentID = p_StudentID AND x.SectionID = p_SectionID
      AND s.SubmissionStatus = 'SUBMITTED';
  DECLARE CONTINUE HANDLER FOR NOT FOUND SET finished = TRUE;

  IF p_StudentID IS NULL OR p_StudentID = 0 OR p_SectionID IS NULL OR p_SectionID = 0
     OR NOT EXISTS (SELECT 1 FROM Student WHERE UserID = p_StudentID)
     OR NOT EXISTS (SELECT 1 FROM CourseSection WHERE SectionID = p_SectionID) THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'E_INVALID_INPUT';
  END IF;
  OPEN attempts;
  read_attempts: LOOP
    FETCH attempts INTO submitted_at_utc, due_at_utc;
    IF finished THEN LEAVE read_attempts; END IF;
    SET total_count = total_count + 1;
    IF submitted_at_utc > due_at_utc THEN
      SET late_count = late_count + 1;
    END IF;
  END LOOP;
  CLOSE attempts;
  IF total_count = 0 THEN RETURN NULL; END IF;
  RETURN ROUND(100.0 * late_count / total_count, 2);
END$$

DELIMITER ;
