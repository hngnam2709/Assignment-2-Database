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
  DECLARE EXIT HANDLER FOR SQLEXCEPTION
  BEGIN
    ROLLBACK;
    RESIGNAL;
  END;
  START TRANSACTION;
  -- TODO(T03/TV01) Chỉ Admin active xóa ghi danh nhầm. Kiểm Grade, Submission, QuizAttempt cả nhóm qua student/section. Có lịch sử trả E_DELETE_HAS_HISTORY. Khóa và xóa nguyên tử.
  -- Kết quả theo hợp đồng: Có thể SELECT số hàng đã xóa sau COMMIT.
  SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'TODO:T03:sp_Enrollment_Delete';
  COMMIT;
END$$

DELIMITER ;
