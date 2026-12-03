USE lms;
DELIMITER $$

-- Câu 2.1. Giữ nguyên chữ ký để các form gọi đúng procedure.
-- Nếu cần biến cục bộ, thêm DECLARE ngay trước EXIT HANDLER.
-- Khi thay SIGNAL TODO, giữ COMMIT và trả các cột theo docs/contracts.md.
DROP PROCEDURE IF EXISTS sp_Enrollment_Insert$$
CREATE PROCEDURE sp_Enrollment_Insert(IN p_ActorID INT UNSIGNED, IN p_StudentID INT UNSIGNED, IN p_GroupID INT UNSIGNED)
SQL SECURITY DEFINER
BEGIN
  DECLARE EXIT HANDLER FOR SQLEXCEPTION
  BEGIN
    ROLLBACK;
    RESIGNAL;
  END;
  START TRANSACTION;
  -- TODO(T08/TV02) Admin hoặc chính sinh viên active. Kiểm nhóm đúng môn/kỳ, trùng lớp và sĩ số. Khóa các lớp cùng thứ tự. Ghi đủ nhóm hoặc rollback.
  -- Kết quả theo hợp đồng: SELECT EnrollmentID, StudentID, SectionID, GroupID cho các hàng mới.
  SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'TODO:T08:sp_Enrollment_Insert';
  COMMIT;
END$$

DROP PROCEDURE IF EXISTS sp_Enrollment_Update$$
CREATE PROCEDURE sp_Enrollment_Update(IN p_ActorID INT UNSIGNED, IN p_EnrollmentID INT UNSIGNED, IN p_NewStatus VARCHAR(12))
SQL SECURITY DEFINER
BEGIN
  DECLARE EXIT HANDLER FOR SQLEXCEPTION
  BEGIN
    ROLLBACK;
    RESIGNAL;
  END;
  START TRANSACTION;
  -- TODO(T09/TV02) Kiểm actor, trạng thái nguồn/đích và các hàng cùng nhóm. Kích hoạt lại phải kiểm sĩ số. Không rút lẻ một phần.
  -- Kết quả theo hợp đồng: Có thể SELECT số hàng thay đổi sau COMMIT.
  SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'TODO:T09:sp_Enrollment_Update';
  COMMIT;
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
