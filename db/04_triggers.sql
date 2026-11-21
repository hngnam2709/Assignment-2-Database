USE lms;
DELIMITER $$

-- Câu 2.2. Cài sau seed trong Compose để TV03 có thể xây fixture trước TV04.
-- Các stub từ chối giao dịch liên quan cho tới khi tự viết xong. SQLSTATE khác lỗi nghiệp vụ thật.
DROP TRIGGER IF EXISTS tr_Submission_Validate_BI$$
CREATE TRIGGER tr_Submission_Validate_BI BEFORE INSERT ON Submission FOR EACH ROW
BEGIN
  -- TODO(T19/TV04) Kiểm đúng lớp đang học và tài khoản active (RB09), OpenDate/DueDate/AllowLate (RB10), attempt và MaxScore (RB11–12).
  SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'TODO:T19:tr_Submission_Validate_BI';
END$$

DROP TRIGGER IF EXISTS tr_Submission_Validate_BU$$
CREATE TRIGGER tr_Submission_Validate_BU BEFORE UPDATE ON Submission FOR EACH ROW
BEGIN
  -- TODO(T19/TV04) Xét OLD và NEW. Phân biệt sửa điểm của bài đã nộp với đổi người/bài/thời điểm; bảo vệ lịch sử.
  SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'TODO:T19:tr_Submission_Validate_BU';
END$$

DROP TRIGGER IF EXISTS tr_Submission_Count_AI$$
CREATE TRIGGER tr_Submission_Count_AI AFTER INSERT ON Submission FOR EACH ROW
BEGIN
  -- TODO(T20/TV04) Tăng bộ đếm của NEW.AssignmentID kể cả bản nháp theo D01.
  SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'TODO:T20:tr_Submission_Count_AI';
END$$

DROP TRIGGER IF EXISTS tr_Submission_Count_AD$$
CREATE TRIGGER tr_Submission_Count_AD AFTER DELETE ON Submission FOR EACH ROW
BEGIN
  -- TODO(T20/TV04) Giảm bộ đếm của OLD.AssignmentID theo đúng số dòng.
  SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'TODO:T20:tr_Submission_Count_AD';
END$$

DROP TRIGGER IF EXISTS tr_Submission_Count_AU$$
CREATE TRIGGER tr_Submission_Count_AU AFTER UPDATE ON Submission FOR EACH ROW
BEGIN
  -- TODO(T20/TV04) Chỉ chuyển bộ đếm khi AssignmentID đổi, không đổi khi chỉ chấm điểm hoặc đổi trạng thái.
  SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'TODO:T20:tr_Submission_Count_AU';
END$$

-- Khởi tạo đúng counter khi cài trigger sau dữ liệu mẫu. Chạy khi DB thực hành không có người đang ghi.
UPDATE Assignment a SET SubmissionCount = (
  SELECT COUNT(*) FROM Submission s WHERE s.AssignmentID = a.AssessmentID
)$$

-- TODO(T21/TV04) Thêm trigger QuizAttempt/Feedback; kiểm INSERT/UPDATE và thay đổi bảng cha theo ma trận RB.
-- TODO(T16/TV03) RB17: thêm trigger quyền đăng tài liệu vào lớp, kiểm cả chiều cập nhật uploader/giảng viên.
-- TODO(T04/TV01) RB02/05/06/18: kiểm đường ghi phân công, trùng lịch, THEORY và trưởng khoa.
-- TODO(T27/TV05) RB12/13/15: bảo vệ Grade và thay đổi Assessment/Enrollment làm sai dữ liệu đã ghi.

DELIMITER ;
