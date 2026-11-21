USE lms;
DELIMITER $$

-- Câu 2.4. Khung cursor có OPEN/FETCH/LOOP/CLOSE. Hai chỗ SIGNAL báo phần chưa làm.
-- Bổ sung kiểm tham số trước OPEN. Chú ý handler NOT FOUND cũng bắt SELECT ... INTO không tìm thấy.
DROP FUNCTION IF EXISTS fn_AvgPublishedScore$$
CREATE FUNCTION fn_AvgPublishedScore(p_EnrollmentID INT UNSIGNED)
RETURNS DECIMAL(7,2) READS SQL DATA
BEGIN
  DECLARE finished BOOLEAN DEFAULT FALSE;
  DECLARE earned DECIMAL(8,2); DECLARE possible DECIMAL(8,2);
  DECLARE total_percent DECIMAL(18,5) DEFAULT 0;
  DECLARE amount INT UNSIGNED DEFAULT 0;
  DECLARE grades CURSOR FOR
    SELECT g.Score, a.MaxScore FROM Grade g
    JOIN Assessment a ON a.AssessmentID = g.AssessmentID
    WHERE g.EnrollmentID = p_EnrollmentID AND g.IsPublished = TRUE;
  DECLARE CONTINUE HANDLER FOR NOT FOUND SET finished = TRUE;

  -- TODO(T25/TV05) Validate ID và tồn tại. Mỗi điểm là Score/MaxScore * 100, chỉ lấy đã công bố.
  SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'TODO:T25:fn_AvgPublishedScore';
  OPEN grades;
  read_grades: LOOP
    FETCH grades INTO earned, possible;
    IF finished THEN LEAVE read_grades; END IF;
    -- TODO(T25/TV05) Tích lũy tỉ lệ từng hoạt động và số hoạt động.
  END LOOP;
  CLOSE grades;
  -- TODO(T25/TV05) Không có điểm trả NULL; nếu có trả trung bình, làm tròn 2 chữ số.
  RETURN NULL;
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

  -- TODO(T26/TV05) Kiểm StudentID và SectionID. Nếu hợp lệ nhưng chưa có bài, kết quả là NULL.
  SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'TODO:T26:fn_LateSubmissionRate';
  OPEN attempts;
  read_attempts: LOOP
    FETCH attempts INTO submitted_at_utc, due_at_utc;
    IF finished THEN LEAVE read_attempts; END IF;
    -- TODO(T26/TV05) Dùng IF đếm lần nộp sau hạn và tổng lần nộp. Đúng DueDate không trễ.
  END LOOP;
  CLOSE attempts;
  -- TODO(T26/TV05) Trả phần trăm trễ, làm tròn 2 chữ số; tránh chia 0.
  RETURN NULL;
END$$

DELIMITER ;
