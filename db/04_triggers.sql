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
-- T04/TV01: xem khối ngay bên dưới (ISA, trưởng khoa, THEORY, lịch/phân công).
-- TODO(T27/TV05) RB12/13/15: bảo vệ Grade và thay đổi Assessment/Enrollment làm sai dữ liệu đã ghi.

-- =====================================================================
-- T04/TV01 · Tổ chức, phân quyền và lịch (RB02, RB05, RB06, RB18, D04)
-- Mã lỗi: E_ISA_VIOLATION, E_THEORY_REQUIRED, E_DUPLICATE_COMPONENT, E_SCHEDULE_CONFLICT[:ROOM|:INSTRUCTOR],
--         E_ALREADY_ASSIGNED, E_FACULTY_MISMATCH[:HEAD], E_ALREADY_HEAD  (đã thêm vào web/src/errors.cjs).
-- Biến phiên bảo trì/ngoại lệ (chỉ routine hoặc test đặt, web chỉ có quyền EXECUTE):
--   @lms_maintenance = 1        cho phép xóa subtype/THEORY khi dọn dữ liệu thử.
--   @lms_reassign_section = ID  cho phép đổi/gỡ PrimaryInstructorID của đúng lớp đó (sp_Admin_ReassignInstructor).
-- Mọi kiểm tra tồn tại dùng khóa đọc (FOR SHARE/UPDATE) để thấy dữ liệu mới nhất của giao dịch khác,
-- và khóa hàng cha trước (UserAccount/Assessment/Semester) để hai phiên ghi song song bị xếp hàng.
-- =====================================================================

-- ISA UserAccount: disjoint. Student không được trùng subtype khác của cùng UserID.
DROP TRIGGER IF EXISTS tr_Student_ISA_BI$$
CREATE TRIGGER tr_Student_ISA_BI BEFORE INSERT ON Student FOR EACH ROW
BEGIN
  DECLARE v_Id INT UNSIGNED DEFAULT NULL;
  DECLARE v_Cnt INT UNSIGNED DEFAULT 0;
  SELECT UserID INTO v_Id FROM UserAccount WHERE UserID = NEW.UserID FOR UPDATE;
  SELECT COUNT(*) INTO v_Cnt FROM Staff WHERE UserID = NEW.UserID FOR SHARE;
  IF v_Cnt > 0 THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'E_ISA_VIOLATION:STAFF'; END IF;
  SELECT COUNT(*) INTO v_Cnt FROM Admin WHERE UserID = NEW.UserID FOR SHARE;
  IF v_Cnt > 0 THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'E_ISA_VIOLATION:ADMIN'; END IF;
END$$

DROP TRIGGER IF EXISTS tr_Student_ISA_BU$$
CREATE TRIGGER tr_Student_ISA_BU BEFORE UPDATE ON Student FOR EACH ROW
BEGIN
  -- Đổi khóa chính là chuyển danh tính sang cha khác: làm cha cũ mất subtype (total) và có thể trùng subtype (disjoint).
  IF NOT (NEW.UserID <=> OLD.UserID) THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'E_ISA_VIOLATION:KEY'; END IF;
END$$

DROP TRIGGER IF EXISTS tr_Student_ISA_BD$$
CREATE TRIGGER tr_Student_ISA_BD BEFORE DELETE ON Student FOR EACH ROW
BEGIN
  -- Total: xóa subtype sẽ để lại UserAccount không thuộc loại nào. Tài khoản/hoạt động được khóa hoặc hủy, không xóa.
  IF NOT (@lms_maintenance <=> 1) THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'E_ISA_VIOLATION:DELETE'; END IF;
END$$

-- ISA UserAccount: disjoint. Staff không được trùng subtype khác của cùng UserID.
DROP TRIGGER IF EXISTS tr_Staff_ISA_BI$$
CREATE TRIGGER tr_Staff_ISA_BI BEFORE INSERT ON Staff FOR EACH ROW
BEGIN
  DECLARE v_Id INT UNSIGNED DEFAULT NULL;
  DECLARE v_Cnt INT UNSIGNED DEFAULT 0;
  SELECT UserID INTO v_Id FROM UserAccount WHERE UserID = NEW.UserID FOR UPDATE;
  SELECT COUNT(*) INTO v_Cnt FROM Student WHERE UserID = NEW.UserID FOR SHARE;
  IF v_Cnt > 0 THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'E_ISA_VIOLATION:STUDENT'; END IF;
  SELECT COUNT(*) INTO v_Cnt FROM Admin WHERE UserID = NEW.UserID FOR SHARE;
  IF v_Cnt > 0 THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'E_ISA_VIOLATION:ADMIN'; END IF;
END$$

DROP TRIGGER IF EXISTS tr_Staff_ISA_BU$$
CREATE TRIGGER tr_Staff_ISA_BU BEFORE UPDATE ON Staff FOR EACH ROW
BEGIN
  -- Đổi khóa chính là chuyển danh tính sang cha khác: làm cha cũ mất subtype (total) và có thể trùng subtype (disjoint).
  IF NOT (NEW.UserID <=> OLD.UserID) THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'E_ISA_VIOLATION:KEY'; END IF;
END$$

DROP TRIGGER IF EXISTS tr_Staff_ISA_BD$$
CREATE TRIGGER tr_Staff_ISA_BD BEFORE DELETE ON Staff FOR EACH ROW
BEGIN
  -- Total: xóa subtype sẽ để lại UserAccount không thuộc loại nào. Tài khoản/hoạt động được khóa hoặc hủy, không xóa.
  IF NOT (@lms_maintenance <=> 1) THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'E_ISA_VIOLATION:DELETE'; END IF;
END$$

-- ISA UserAccount: disjoint. Admin không được trùng subtype khác của cùng UserID.
DROP TRIGGER IF EXISTS tr_Admin_ISA_BI$$
CREATE TRIGGER tr_Admin_ISA_BI BEFORE INSERT ON Admin FOR EACH ROW
BEGIN
  DECLARE v_Id INT UNSIGNED DEFAULT NULL;
  DECLARE v_Cnt INT UNSIGNED DEFAULT 0;
  SELECT UserID INTO v_Id FROM UserAccount WHERE UserID = NEW.UserID FOR UPDATE;
  SELECT COUNT(*) INTO v_Cnt FROM Student WHERE UserID = NEW.UserID FOR SHARE;
  IF v_Cnt > 0 THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'E_ISA_VIOLATION:STUDENT'; END IF;
  SELECT COUNT(*) INTO v_Cnt FROM Staff WHERE UserID = NEW.UserID FOR SHARE;
  IF v_Cnt > 0 THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'E_ISA_VIOLATION:STAFF'; END IF;
END$$

DROP TRIGGER IF EXISTS tr_Admin_ISA_BU$$
CREATE TRIGGER tr_Admin_ISA_BU BEFORE UPDATE ON Admin FOR EACH ROW
BEGIN
  -- Đổi khóa chính là chuyển danh tính sang cha khác: làm cha cũ mất subtype (total) và có thể trùng subtype (disjoint).
  IF NOT (NEW.UserID <=> OLD.UserID) THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'E_ISA_VIOLATION:KEY'; END IF;
END$$

DROP TRIGGER IF EXISTS tr_Admin_ISA_BD$$
CREATE TRIGGER tr_Admin_ISA_BD BEFORE DELETE ON Admin FOR EACH ROW
BEGIN
  -- Total: xóa subtype sẽ để lại UserAccount không thuộc loại nào. Tài khoản/hoạt động được khóa hoặc hủy, không xóa.
  IF NOT (@lms_maintenance <=> 1) THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'E_ISA_VIOLATION:DELETE'; END IF;
END$$

-- ISA Assessment: disjoint. Assignment không được trùng subtype khác của cùng AssessmentID.
DROP TRIGGER IF EXISTS tr_Assignment_ISA_BI$$
CREATE TRIGGER tr_Assignment_ISA_BI BEFORE INSERT ON Assignment FOR EACH ROW
BEGIN
  DECLARE v_Id INT UNSIGNED DEFAULT NULL;
  DECLARE v_Cnt INT UNSIGNED DEFAULT 0;
  SELECT AssessmentID INTO v_Id FROM Assessment WHERE AssessmentID = NEW.AssessmentID FOR UPDATE;
  SELECT COUNT(*) INTO v_Cnt FROM Quiz WHERE AssessmentID = NEW.AssessmentID FOR SHARE;
  IF v_Cnt > 0 THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'E_ISA_VIOLATION:QUIZ'; END IF;
END$$

DROP TRIGGER IF EXISTS tr_Assignment_ISA_BU$$
CREATE TRIGGER tr_Assignment_ISA_BU BEFORE UPDATE ON Assignment FOR EACH ROW
BEGIN
  -- Đổi khóa chính là chuyển danh tính sang cha khác: làm cha cũ mất subtype (total) và có thể trùng subtype (disjoint).
  IF NOT (NEW.AssessmentID <=> OLD.AssessmentID) THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'E_ISA_VIOLATION:KEY'; END IF;
END$$

DROP TRIGGER IF EXISTS tr_Assignment_ISA_BD$$
CREATE TRIGGER tr_Assignment_ISA_BD BEFORE DELETE ON Assignment FOR EACH ROW
BEGIN
  -- Total: xóa subtype sẽ để lại Assessment không thuộc loại nào. Tài khoản/hoạt động được khóa hoặc hủy, không xóa.
  IF NOT (@lms_maintenance <=> 1) THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'E_ISA_VIOLATION:DELETE'; END IF;
END$$

-- ISA Assessment: disjoint. Quiz không được trùng subtype khác của cùng AssessmentID.
DROP TRIGGER IF EXISTS tr_Quiz_ISA_BI$$
CREATE TRIGGER tr_Quiz_ISA_BI BEFORE INSERT ON Quiz FOR EACH ROW
BEGIN
  DECLARE v_Id INT UNSIGNED DEFAULT NULL;
  DECLARE v_Cnt INT UNSIGNED DEFAULT 0;
  SELECT AssessmentID INTO v_Id FROM Assessment WHERE AssessmentID = NEW.AssessmentID FOR UPDATE;
  SELECT COUNT(*) INTO v_Cnt FROM Assignment WHERE AssessmentID = NEW.AssessmentID FOR SHARE;
  IF v_Cnt > 0 THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'E_ISA_VIOLATION:ASSIGNMENT'; END IF;
END$$

DROP TRIGGER IF EXISTS tr_Quiz_ISA_BU$$
CREATE TRIGGER tr_Quiz_ISA_BU BEFORE UPDATE ON Quiz FOR EACH ROW
BEGIN
  -- Đổi khóa chính là chuyển danh tính sang cha khác: làm cha cũ mất subtype (total) và có thể trùng subtype (disjoint).
  IF NOT (NEW.AssessmentID <=> OLD.AssessmentID) THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'E_ISA_VIOLATION:KEY'; END IF;
END$$

DROP TRIGGER IF EXISTS tr_Quiz_ISA_BD$$
CREATE TRIGGER tr_Quiz_ISA_BD BEFORE DELETE ON Quiz FOR EACH ROW
BEGIN
  -- Total: xóa subtype sẽ để lại Assessment không thuộc loại nào. Tài khoản/hoạt động được khóa hoặc hủy, không xóa.
  IF NOT (@lms_maintenance <=> 1) THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'E_ISA_VIOLATION:DELETE'; END IF;
END$$

-- RB18: trưởng khoa phải là Staff của chính khoa, một Staff chỉ đứng đầu một khoa.
-- FK ghép Faculty(HeadID, FacultyID) → Staff(UserID, FacultyID) và UNIQUE(HeadID) là lớp bảo vệ cuối; trigger trả mã lỗi rõ.
DROP TRIGGER IF EXISTS tr_Faculty_Head_BI$$
CREATE TRIGGER tr_Faculty_Head_BI BEFORE INSERT ON Faculty FOR EACH ROW
BEGIN
  DECLARE v_Cnt INT UNSIGNED DEFAULT 0;
  IF NEW.HeadID IS NOT NULL THEN
    SELECT COUNT(*) INTO v_Cnt FROM Faculty WHERE HeadID = NEW.HeadID FOR SHARE;
    IF v_Cnt > 0 THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'E_ALREADY_HEAD'; END IF;
    SELECT COUNT(*) INTO v_Cnt FROM Staff WHERE UserID = NEW.HeadID AND FacultyID = NEW.FacultyID FOR SHARE;
    IF v_Cnt = 0 THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'E_FACULTY_MISMATCH'; END IF;
  END IF;
END$$

DROP TRIGGER IF EXISTS tr_Faculty_Head_BU$$
CREATE TRIGGER tr_Faculty_Head_BU BEFORE UPDATE ON Faculty FOR EACH ROW
BEGIN
  DECLARE v_Cnt INT UNSIGNED DEFAULT 0;
  IF NEW.HeadID IS NOT NULL AND NOT (NEW.HeadID <=> OLD.HeadID) THEN
    SELECT COUNT(*) INTO v_Cnt FROM Faculty WHERE HeadID = NEW.HeadID AND FacultyID <> NEW.FacultyID FOR SHARE;
    IF v_Cnt > 0 THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'E_ALREADY_HEAD'; END IF;
    SELECT COUNT(*) INTO v_Cnt FROM Staff WHERE UserID = NEW.HeadID AND FacultyID = NEW.FacultyID FOR SHARE;
    IF v_Cnt = 0 THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'E_FACULTY_MISMATCH'; END IF;
  END IF;
END$$

DROP TRIGGER IF EXISTS tr_Staff_Faculty_BU$$
CREATE TRIGGER tr_Staff_Faculty_BU BEFORE UPDATE ON Staff FOR EACH ROW
BEGIN
  DECLARE v_Cnt INT UNSIGNED DEFAULT 0;
  IF NOT (NEW.FacultyID <=> OLD.FacultyID) THEN
    SELECT COUNT(*) INTO v_Cnt FROM Faculty WHERE HeadID = OLD.UserID FOR UPDATE;
    IF v_Cnt > 0 THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'E_FACULTY_MISMATCH:HEAD'; END IF;
  END IF;
END$$

-- RB06: mỗi môn đúng một THEORY (tạo kèm môn bằng sp_Admin_CreateCourse) và tối đa một PRACTICE.
DROP TRIGGER IF EXISTS tr_CourseComponent_BI$$
CREATE TRIGGER tr_CourseComponent_BI BEFORE INSERT ON CourseComponent FOR EACH ROW
BEGIN
  DECLARE v_Id INT UNSIGNED DEFAULT NULL;
  DECLARE v_Cnt INT UNSIGNED DEFAULT 0;
  SELECT CourseID INTO v_Id FROM Course WHERE CourseID = NEW.CourseID FOR UPDATE;
  SELECT COUNT(*) INTO v_Cnt FROM CourseComponent WHERE CourseID = NEW.CourseID AND ComponentType = NEW.ComponentType FOR SHARE;
  IF v_Cnt > 0 THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'E_DUPLICATE_COMPONENT'; END IF;
  IF NEW.ComponentType = 'PRACTICE' THEN
    SELECT COUNT(*) INTO v_Cnt FROM CourseComponent WHERE CourseID = NEW.CourseID AND ComponentType = 'THEORY' FOR SHARE;
    IF v_Cnt = 0 THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'E_THEORY_REQUIRED'; END IF;
  END IF;
END$$

DROP TRIGGER IF EXISTS tr_CourseComponent_BU$$
CREATE TRIGGER tr_CourseComponent_BU BEFORE UPDATE ON CourseComponent FOR EACH ROW
BEGIN
  DECLARE v_Cnt INT UNSIGNED DEFAULT 0;
  IF OLD.ComponentType = 'THEORY' AND (NEW.ComponentType <> 'THEORY' OR NEW.CourseID <> OLD.CourseID) THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'E_THEORY_REQUIRED';
  END IF;
  IF OLD.ComponentType = 'PRACTICE' AND NEW.ComponentType = 'THEORY' THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'E_DUPLICATE_COMPONENT';
  END IF;
  IF OLD.ComponentType = 'PRACTICE' AND NEW.CourseID <> OLD.CourseID THEN
    SELECT COUNT(*) INTO v_Cnt FROM CourseComponent WHERE CourseID = NEW.CourseID AND ComponentType = 'PRACTICE' FOR SHARE;
    IF v_Cnt > 0 THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'E_DUPLICATE_COMPONENT'; END IF;
  END IF;
END$$

DROP TRIGGER IF EXISTS tr_CourseComponent_BD$$
CREATE TRIGGER tr_CourseComponent_BD BEFORE DELETE ON CourseComponent FOR EACH ROW
BEGIN
  IF OLD.ComponentType = 'THEORY' AND NOT (@lms_maintenance <=> 1) THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'E_THEORY_REQUIRED';
  END IF;
END$$

-- RB02 + RB05: lớp có tối đa một giảng viên chính (không ghi đè ngoài quy trình); cùng học kỳ không trùng giờ
-- giảng viên hoặc phòng. Giáp ranh (End = Start) hợp lệ. Lớp CANCELLED không tính. Ngoại lệ "học chung" (D05)
-- chưa được mô hình hóa nên chưa có ngoại lệ. Khóa hàng Semester để xếp hàng các ghi lịch cùng học kỳ.
DROP TRIGGER IF EXISTS tr_CourseSection_Schedule_BI$$
CREATE TRIGGER tr_CourseSection_Schedule_BI BEFORE INSERT ON CourseSection FOR EACH ROW
BEGIN
  DECLARE v_Id INT UNSIGNED DEFAULT NULL;
  DECLARE v_Cnt INT UNSIGNED DEFAULT 0;
  IF NEW.SectionStatus <> 'CANCELLED' THEN
    SELECT SemesterID INTO v_Id FROM Semester WHERE SemesterID = NEW.SemesterID FOR UPDATE;
    SELECT COUNT(*) INTO v_Cnt FROM CourseSection s
     WHERE s.SemesterID = NEW.SemesterID AND s.DayOfWeek = NEW.DayOfWeek AND s.SectionStatus <> 'CANCELLED'
       AND s.RoomCode = NEW.RoomCode AND s.StartTime < NEW.EndTime AND NEW.StartTime < s.EndTime FOR SHARE;
    IF v_Cnt > 0 THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'E_SCHEDULE_CONFLICT:ROOM'; END IF;
    IF NEW.PrimaryInstructorID IS NOT NULL THEN
      SELECT COUNT(*) INTO v_Cnt FROM CourseSection s
       WHERE s.SemesterID = NEW.SemesterID AND s.DayOfWeek = NEW.DayOfWeek AND s.SectionStatus <> 'CANCELLED'
         AND s.PrimaryInstructorID = NEW.PrimaryInstructorID AND s.StartTime < NEW.EndTime AND NEW.StartTime < s.EndTime FOR SHARE;
      IF v_Cnt > 0 THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'E_SCHEDULE_CONFLICT:INSTRUCTOR'; END IF;
    END IF;
  END IF;
END$$

DROP TRIGGER IF EXISTS tr_CourseSection_Schedule_BU$$
CREATE TRIGGER tr_CourseSection_Schedule_BU BEFORE UPDATE ON CourseSection FOR EACH ROW
BEGIN
  DECLARE v_Id INT UNSIGNED DEFAULT NULL;
  DECLARE v_Cnt INT UNSIGNED DEFAULT 0;
  -- RB02: không ghi đè hoặc gỡ giảng viên chính đã có, trừ khi đi qua sp_Admin_ReassignInstructor.
  IF OLD.PrimaryInstructorID IS NOT NULL AND NOT (NEW.PrimaryInstructorID <=> OLD.PrimaryInstructorID)
     AND NOT (@lms_reassign_section <=> NEW.SectionID) THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'E_ALREADY_ASSIGNED';
  END IF;
  IF NEW.SectionStatus <> 'CANCELLED' AND NOT (
       NEW.SemesterID <=> OLD.SemesterID AND NEW.DayOfWeek <=> OLD.DayOfWeek AND NEW.StartTime <=> OLD.StartTime
       AND NEW.EndTime <=> OLD.EndTime AND NEW.RoomCode <=> OLD.RoomCode
       AND NEW.PrimaryInstructorID <=> OLD.PrimaryInstructorID AND NEW.SectionStatus <=> OLD.SectionStatus) THEN
    SELECT SemesterID INTO v_Id FROM Semester WHERE SemesterID = NEW.SemesterID FOR UPDATE;
    SELECT COUNT(*) INTO v_Cnt FROM CourseSection s
     WHERE s.SectionID <> NEW.SectionID AND s.SemesterID = NEW.SemesterID AND s.DayOfWeek = NEW.DayOfWeek
       AND s.SectionStatus <> 'CANCELLED' AND s.RoomCode = NEW.RoomCode
       AND s.StartTime < NEW.EndTime AND NEW.StartTime < s.EndTime FOR SHARE;
    IF v_Cnt > 0 THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'E_SCHEDULE_CONFLICT:ROOM'; END IF;
    IF NEW.PrimaryInstructorID IS NOT NULL THEN
      SELECT COUNT(*) INTO v_Cnt FROM CourseSection s
       WHERE s.SectionID <> NEW.SectionID AND s.SemesterID = NEW.SemesterID AND s.DayOfWeek = NEW.DayOfWeek
         AND s.SectionStatus <> 'CANCELLED' AND s.PrimaryInstructorID = NEW.PrimaryInstructorID
         AND s.StartTime < NEW.EndTime AND NEW.StartTime < s.EndTime FOR SHARE;
      IF v_Cnt > 0 THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'E_SCHEDULE_CONFLICT:INSTRUCTOR'; END IF;
    END IF;
  END IF;
END$$

DELIMITER ;
