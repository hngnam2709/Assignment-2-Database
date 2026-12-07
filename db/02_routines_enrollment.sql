USE lms;
DELIMITER $$

DROP PROCEDURE IF EXISTS sp_Enrollment_Insert$$
CREATE PROCEDURE sp_Enrollment_Insert(
  IN p_ActorID INT UNSIGNED,
  IN p_StudentID INT UNSIGNED,
  IN p_GroupID INT UNSIGNED
)
SQL SECURITY DEFINER
BEGIN
  DECLARE v_IsAdmin INT UNSIGNED DEFAULT 0;
  DECLARE v_IsSelf INT UNSIGNED DEFAULT 0;
  DECLARE v_StuStatus VARCHAR(12) DEFAULT NULL;
  DECLARE v_CourseID INT UNSIGNED DEFAULT NULL;
  DECLARE v_SemesterID INT UNSIGNED DEFAULT NULL;

  DECLARE v_TotalMembers INT UNSIGNED DEFAULT 0;
  DECLARE v_ValidMembers INT UNSIGNED DEFAULT 0;
  DECLARE v_TheoryCnt INT UNSIGNED DEFAULT 0;
  DECLARE v_PracticeCnt INT UNSIGNED DEFAULT 0;

  DECLARE v_SectionID INT UNSIGNED DEFAULT NULL;
  DECLARE v_Capacity INT UNSIGNED DEFAULT 0;
  DECLARE v_SectionStatus VARCHAR(20) DEFAULT NULL;
  DECLARE v_SecSemesterID INT UNSIGNED DEFAULT NULL;
  DECLARE v_ComponentID INT UNSIGNED DEFAULT NULL;
  DECLARE v_SecCourseID INT UNSIGNED DEFAULT NULL;
  DECLARE v_CompType VARCHAR(12) DEFAULT NULL;
  DECLARE v_Cnt INT UNSIGNED DEFAULT 0;
  DECLARE v_Done TINYINT DEFAULT 0;

  -- Khóa trực tiếp CourseSection bằng FOR UPDATE theo SectionID ASC (không dùng FOR SHARE trước để tránh deadlock S->X)
  DECLARE cur_sections CURSOR FOR
    SELECT cs.SectionID, cs.Capacity, cs.SectionStatus, cs.SemesterID, cs.ComponentID
    FROM SectionGroupMember sgm
    JOIN CourseSection cs ON cs.SectionID = sgm.SectionID
    WHERE sgm.GroupID = p_GroupID
    ORDER BY cs.SectionID ASC
    FOR UPDATE;

  DECLARE CONTINUE HANDLER FOR NOT FOUND SET v_Done = 1;
  DECLARE EXIT HANDLER FOR SQLEXCEPTION
  BEGIN
    ROLLBACK;
    RESIGNAL;
  END;

  IF p_ActorID IS NULL OR p_StudentID IS NULL OR p_GroupID IS NULL THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'E_INVALID_INPUT';
  END IF;

  START TRANSACTION;

  -- (1) Quyền: Admin ACTIVE hoặc chính Student ACTIVE
  SELECT COUNT(*) INTO v_IsAdmin
  FROM Admin a
  JOIN UserAccount u ON u.UserID = a.UserID
  WHERE a.UserID = p_ActorID AND u.AccountStatus = 'ACTIVE'
  FOR SHARE;

  IF v_IsAdmin = 0 THEN
    IF p_ActorID <> p_StudentID THEN
      SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'E_FORBIDDEN';
    END IF;
    SELECT COUNT(*) INTO v_IsSelf
    FROM Student s
    JOIN UserAccount u ON u.UserID = s.UserID
    WHERE s.UserID = p_ActorID AND u.AccountStatus = 'ACTIVE'
    FOR SHARE;
    IF v_IsSelf = 0 THEN
      SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'E_FORBIDDEN';
    END IF;
  END IF;

  -- (2) Kiểm tra sinh viên đích và nhóm tồn tại
  SELECT u.AccountStatus INTO v_StuStatus
  FROM Student s
  JOIN UserAccount u ON u.UserID = s.UserID
  WHERE s.UserID = p_StudentID
  FOR SHARE;

  IF v_StuStatus IS NULL THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'E_NOT_FOUND:STUDENT';
  END IF;
  IF v_StuStatus <> 'ACTIVE' THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'E_FORBIDDEN:STUDENT_INACTIVE';
  END IF;

  SELECT CourseID, SemesterID INTO v_CourseID, v_SemesterID
  FROM SectionGroup
  WHERE GroupID = p_GroupID
  FOR SHARE;

  IF v_CourseID IS NULL THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'E_NOT_FOUND:GROUP';
  END IF;

  -- (3) Lượt 1: Khóa toàn bộ CourseSection của nhóm theo SectionID ASC và kiểm cấu trúc nhóm (1 THEORY + <=1 PRACTICE, đúng môn/kỳ)
  OPEN cur_sections;
  validate_loop: LOOP
    FETCH cur_sections INTO v_SectionID, v_Capacity, v_SectionStatus, v_SecSemesterID, v_ComponentID;
    IF v_Done = 1 THEN
      LEAVE validate_loop;
    END IF;

    SET v_TotalMembers = v_TotalMembers + 1;
    SELECT cc.CourseID, cc.ComponentType INTO v_SecCourseID, v_CompType
    FROM CourseComponent cc
    WHERE cc.ComponentID = v_ComponentID;

    IF v_SecSemesterID = v_SemesterID AND v_SecCourseID = v_CourseID THEN
      SET v_ValidMembers = v_ValidMembers + 1;
    END IF;
    IF v_CompType = 'THEORY' THEN
      SET v_TheoryCnt = v_TheoryCnt + 1;
    ELSEIF v_CompType = 'PRACTICE' THEN
      SET v_PracticeCnt = v_PracticeCnt + 1;
    END IF;
  END LOOP;
  CLOSE cur_sections;

  IF v_TotalMembers = 0 OR v_ValidMembers <> v_TotalMembers OR v_TheoryCnt <> 1 OR v_PracticeCnt > 1 THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'E_INVALID_INPUT:INVALID_GROUP';
  END IF;

  -- (4) Lượt 2 (các CourseSection đã được khóa X-lock): kiểm OPEN, trùng lớp và sĩ số ACTIVE
  SET v_Done = 0;
  OPEN cur_sections;
  section_loop: LOOP
    FETCH cur_sections INTO v_SectionID, v_Capacity, v_SectionStatus, v_SecSemesterID, v_ComponentID;
    IF v_Done = 1 THEN
      LEAVE section_loop;
    END IF;

    IF v_SectionStatus <> 'OPEN' THEN
      CLOSE cur_sections;
      SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'E_INVALID_TRANSITION:SECTION_NOT_OPEN';
    END IF;

    SELECT COUNT(*) INTO v_Cnt
    FROM Enrollment
    WHERE StudentID = p_StudentID AND SectionID = v_SectionID
    FOR UPDATE;
    IF v_Cnt > 0 THEN
      CLOSE cur_sections;
      SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'E_DUPLICATE_ENROLLMENT';
    END IF;

    SELECT COUNT(*) INTO v_Cnt
    FROM Enrollment
    WHERE SectionID = v_SectionID AND EnrollmentStatus = 'ACTIVE'
    FOR SHARE;
    IF v_Cnt >= v_Capacity THEN
      CLOSE cur_sections;
      SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'E_CAPACITY_FULL';
    END IF;
  END LOOP;
  CLOSE cur_sections;

  -- (5) Ghi đủ các lớp trong nhóm
  INSERT INTO Enrollment (StudentID, SectionID, GroupID, EnrollmentStatus)
  SELECT p_StudentID, sgm.SectionID, p_GroupID, 'ACTIVE'
  FROM SectionGroupMember sgm
  WHERE sgm.GroupID = p_GroupID
  ORDER BY sgm.SectionID ASC;

  COMMIT;

  SELECT EnrollmentID, StudentID, SectionID, GroupID
  FROM Enrollment
  WHERE StudentID = p_StudentID AND GroupID = p_GroupID
  ORDER BY SectionID ASC;
END$$


DROP PROCEDURE IF EXISTS sp_Enrollment_Update$$
CREATE PROCEDURE sp_Enrollment_Update(
  IN p_ActorID INT UNSIGNED,
  IN p_EnrollmentID INT UNSIGNED,
  IN p_NewStatus VARCHAR(12)
)
SQL SECURITY DEFINER
BEGIN
  DECLARE v_IsAdmin INT UNSIGNED DEFAULT 0;
  DECLARE v_StudentID INT UNSIGNED DEFAULT NULL;
  DECLARE v_GroupID INT UNSIGNED DEFAULT NULL;
  DECLARE v_StuStatus VARCHAR(12) DEFAULT NULL;
  DECLARE v_RowCount INT UNSIGNED DEFAULT 0;
  DECLARE v_DistinctStatus INT UNSIGNED DEFAULT 0;
  DECLARE v_CurrentStatus VARCHAR(12) DEFAULT NULL;

  DECLARE v_SectionID INT UNSIGNED DEFAULT NULL;
  DECLARE v_Capacity INT UNSIGNED DEFAULT 0;
  DECLARE v_SectionStatus VARCHAR(20) DEFAULT NULL;
  DECLARE v_ActiveCnt INT UNSIGNED DEFAULT 0;
  DECLARE v_Done TINYINT DEFAULT 0;

  DECLARE cur_sections CURSOR FOR
    SELECT cs.SectionID, cs.Capacity, cs.SectionStatus
    FROM SectionGroupMember sgm
    JOIN CourseSection cs ON cs.SectionID = sgm.SectionID
    WHERE sgm.GroupID = v_GroupID
    ORDER BY cs.SectionID ASC
    FOR UPDATE;

  DECLARE CONTINUE HANDLER FOR NOT FOUND SET v_Done = 1;
  DECLARE EXIT HANDLER FOR SQLEXCEPTION
  BEGIN
    ROLLBACK;
    RESIGNAL;
  END;

  IF p_ActorID IS NULL OR p_EnrollmentID IS NULL
     OR p_NewStatus IS NULL OR p_NewStatus NOT IN ('ACTIVE', 'WITHDRAWN', 'COMPLETED') THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'E_INVALID_INPUT';
  END IF;

  START TRANSACTION;

  -- (1) Chỉ Admin ACTIVE
  SELECT COUNT(*) INTO v_IsAdmin
  FROM Admin a
  JOIN UserAccount u ON u.UserID = a.UserID
  WHERE a.UserID = p_ActorID AND u.AccountStatus = 'ACTIVE'
  FOR SHARE;

  IF v_IsAdmin = 0 THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'E_FORBIDDEN';
  END IF;

  -- (2) Đọc nhanh StudentID và GroupID (KHÔNG dùng FOR SHARE để tránh nâng cấp khóa S->X ở bước 4)
  SELECT StudentID, GroupID INTO v_StudentID, v_GroupID
  FROM Enrollment
  WHERE EnrollmentID = p_EnrollmentID;

  IF v_StudentID IS NULL THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'E_NOT_FOUND';
  END IF;

  -- (3) Nếu chuyển sang ACTIVE, khóa CourseSection theo SectionID ASC trước khi khóa Enrollment
  IF p_NewStatus = 'ACTIVE' THEN
    OPEN cur_sections;
    lock_loop: LOOP
      FETCH cur_sections INTO v_SectionID, v_Capacity, v_SectionStatus;
      IF v_Done = 1 THEN
        LEAVE lock_loop;
      END IF;
    END LOOP;
    CLOSE cur_sections;
  END IF;

  -- (4) Khóa toàn bộ các dòng Enrollment cùng nhóm
  SELECT COUNT(*), COUNT(DISTINCT EnrollmentStatus), MIN(EnrollmentStatus)
  INTO v_RowCount, v_DistinctStatus, v_CurrentStatus
  FROM Enrollment
  WHERE StudentID = v_StudentID AND GroupID = v_GroupID
  ORDER BY SectionID ASC
  FOR UPDATE;

  IF v_RowCount = 0 THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'E_NOT_FOUND';
  END IF;

  -- (5) Kiểm tra đường chuyển trạng thái
  IF v_DistinctStatus <> 1
     OR v_CurrentStatus = p_NewStatus
     OR v_CurrentStatus = 'COMPLETED'
     OR (v_CurrentStatus = 'WITHDRAWN' AND p_NewStatus = 'COMPLETED') THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'E_INVALID_TRANSITION';
  END IF;

  -- (6) Nếu WITHDRAWN -> ACTIVE: kiểm tra tài khoản SV và sĩ số từng lớp trong nhóm
  IF v_CurrentStatus = 'WITHDRAWN' AND p_NewStatus = 'ACTIVE' THEN
    SELECT u.AccountStatus INTO v_StuStatus
    FROM UserAccount u
    WHERE u.UserID = v_StudentID
    FOR SHARE;
    IF v_StuStatus <> 'ACTIVE' THEN
      SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'E_FORBIDDEN:STUDENT_INACTIVE';
    END IF;

    SET v_Done = 0;
    OPEN cur_sections;
    cap_loop: LOOP
      FETCH cur_sections INTO v_SectionID, v_Capacity, v_SectionStatus;
      IF v_Done = 1 THEN
        LEAVE cap_loop;
      END IF;

      IF v_SectionStatus <> 'OPEN' THEN
        CLOSE cur_sections;
        SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'E_INVALID_TRANSITION:SECTION_NOT_OPEN';
      END IF;

      SELECT COUNT(*) INTO v_ActiveCnt
      FROM Enrollment
      WHERE SectionID = v_SectionID AND EnrollmentStatus = 'ACTIVE'
      FOR SHARE;
      IF v_ActiveCnt >= v_Capacity THEN
        CLOSE cur_sections;
        SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'E_CAPACITY_FULL';
      END IF;
    END LOOP;
    CLOSE cur_sections;
  END IF;

  -- (7) Cập nhật đồng bộ cả nhóm
  UPDATE Enrollment
  SET EnrollmentStatus = p_NewStatus
  WHERE StudentID = v_StudentID AND GroupID = v_GroupID;

  COMMIT;

  SELECT v_StudentID AS StudentID, v_GroupID AS GroupID, p_NewStatus AS EnrollmentStatus, v_RowCount AS UpdatedCount;
END$$

DROP PROCEDURE IF EXISTS sp_Enrollment_Delete$$
CREATE PROCEDURE sp_Enrollment_Delete(IN p_ActorID INT UNSIGNED, IN p_EnrollmentID INT UNSIGNED)
SQL SECURITY DEFINER
BEGIN
  DECLARE v_StudentID INT UNSIGNED DEFAULT NULL;
  DECLARE v_GroupID INT UNSIGNED DEFAULT NULL;
  DECLARE v_Rows INT UNSIGNED DEFAULT 0;
  DECLARE v_History INT UNSIGNED DEFAULT 0;
  DECLARE v_Admin INT UNSIGNED DEFAULT 0;
  DECLARE EXIT HANDLER FOR SQLEXCEPTION
  BEGIN
    ROLLBACK;
    RESIGNAL;
  END;
  IF p_ActorID IS NULL OR p_EnrollmentID IS NULL THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'E_INVALID_INPUT';
  END IF;
  START TRANSACTION;
  -- T03/TV01. (1) Quyền trước: chỉ Admin ACTIVE; kiểm trước khi lộ việc ghi danh có tồn tại hay không.
  SELECT COUNT(*) INTO v_Admin FROM Admin a JOIN UserAccount u ON u.UserID = a.UserID
   WHERE a.UserID = p_ActorID AND u.AccountStatus = 'ACTIVE' FOR SHARE;
  IF v_Admin = 0 THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'E_FORBIDDEN';
  END IF;
  -- (2) Từ EnrollmentID xác định sinh viên và nhóm, khóa hàng đó.
  SELECT StudentID, GroupID INTO v_StudentID, v_GroupID FROM Enrollment WHERE EnrollmentID = p_EnrollmentID FOR UPDATE;
  IF v_StudentID IS NULL THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'E_NOT_FOUND';
  END IF;
  -- (3) Khóa mọi ghi danh của sinh viên trong nhóm (một lần quét theo ix (StudentID, SectionID)) và đếm số hàng sẽ xóa.
  --     Cùng thứ tự khóa này cần dùng ở T08/T09 (TV02) để hai giao dịch không khóa chéo nhau.
  SELECT COUNT(*) INTO v_Rows FROM Enrollment WHERE StudentID = v_StudentID AND GroupID = v_GroupID FOR UPDATE;
  -- (4) Lịch sử ở BẤT KỲ thành phần nào của nhóm thì giữ cả nhóm. Khóa chia sẻ để lượt nộp/làm quiz/chấm đồng thời
  --     phải chờ giao dịch này, và sau khi xóa xong sẽ thấy ghi danh đã mất (T10/T19 cần đọc Enrollment bằng FOR SHARE/UPDATE).
  SELECT COUNT(*) INTO v_History
    FROM Grade g JOIN Enrollment e ON e.EnrollmentID = g.EnrollmentID
   WHERE e.StudentID = v_StudentID AND e.GroupID = v_GroupID FOR SHARE;
  IF v_History = 0 THEN
    SELECT COUNT(*) INTO v_History
      FROM Submission s JOIN Assessment a ON a.AssessmentID = s.AssignmentID
      JOIN Enrollment e ON e.SectionID = a.SectionID AND e.StudentID = s.StudentID
     WHERE e.StudentID = v_StudentID AND e.GroupID = v_GroupID FOR SHARE;
  END IF;
  IF v_History = 0 THEN
    SELECT COUNT(*) INTO v_History
      FROM QuizAttempt q JOIN Assessment a ON a.AssessmentID = q.QuizID
      JOIN Enrollment e ON e.SectionID = a.SectionID AND e.StudentID = q.StudentID
     WHERE e.StudentID = v_StudentID AND e.GroupID = v_GroupID FOR SHARE;
  END IF;
  IF v_History > 0 THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'E_DELETE_HAS_HISTORY';
  END IF;
  -- (5) Cả nhóm sạch: xóa các hàng của sinh viên này trong nhóm này; nhóm khác và sinh viên khác không bị chạm.
  DELETE FROM Enrollment WHERE StudentID = v_StudentID AND GroupID = v_GroupID;
  COMMIT;
  SELECT v_StudentID AS StudentID, v_GroupID AS GroupID, v_Rows AS DeletedCount;
END$$

DELIMITER ;
