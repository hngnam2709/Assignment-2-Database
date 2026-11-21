import { assert, queryRows, expectSqlError, pending } from './harness.mjs';

export default {
  // TC23 · Bài nộp phải đúng lớp và đang học
  TC23() {
    // TODO(T19/TV04) Direct INSERT/UPDATE Submission cho user khóa/withdrawn/không đúng lớp; thử đổi StudentID/AssignmentID.
    // Mong đợi: Trigger từ chối từng đường vi phạm; bài hợp lệ được nhận.
    pending('TC23');
  },

  // TC24 · Biên thời điểm mở bài tập
  TC24() {
    // Fixture do test tạo trong một transaction, tách khỏi đồng hồ và trạng thái bài 501.
    const prefix = [
      'START TRANSACTION;',
      "INSERT INTO Assessment(SectionID,StaffID,Title,Description,CreatedAt,MaxScore,MaxAttempts) VALUES (101,2,'TC24','Fixture test',UTC_TIMESTAMP(),10,3);",
      'SET @aid=LAST_INSERT_ID();',
      "INSERT INTO Assignment(AssessmentID,OpenDate,DueDate,AllowLateSubmission) VALUES(@aid,'2032-02-02 12:00:00','2032-02-09 12:00:00',FALSE);"
    ].join('\n');
    const insertAt = time => "INSERT INTO Submission(AssignmentID,StudentID,AttemptNo,SubmittedAt,SubmissionStatus) VALUES (@aid,3,1,'" + time + "','SUBMITTED');";
    // Khi SIGNAL đúng, mysql CLI thoát và InnoDB rollback transaction đang mở.
    expectSqlError(prefix + insertAt('2032-02-02 11:59:59'), 'E_SUBMISSION_NOT_OPEN');
    for (const time of ['2032-02-02 12:00:00','2032-02-02 12:00:01']) {
      const [[count]] = queryRows(prefix + insertAt(time) + 'SELECT COUNT(*) FROM Submission WHERE AssignmentID=@aid; ROLLBACK;');
      assert.equal(count,'1',time);
    }
  },

  // TC25 · Nộp đúng hạn và nộp muộn
  TC25() {
    // TODO(T19/TV04) Nộp bằng DueDate; sau DueDate khi AllowLate=false/true.
    // Mong đợi: Đúng hạn không late; cấm late thì lỗi; cho late thì nhận và IsLate đúng khi đọc.
    pending('TC25');
  },

  // TC28 · Điểm biên và thay đổi MaxScore
  TC28() {
    // TODO(T19/TV04) Score NULL/0/MaxScore/<0/>MaxScore; thử giảm Assessment.MaxScore dưới điểm hiện có.
    // Mong đợi: NULL theo chính sách chưa chấm; điểm biên nhận; ngoài miền và parent update gây sai bị chặn/xử lý rõ.
    pending('TC28');
  },

  // TC29 · Counter cập nhật sau INSERT
  TC29() {
    // TODO(T20/TV04) Đọc counter; INSERT Submission fixture hợp lệ; đối chiếu COUNT(*).
    // Mong đợi: Counter tăng 1 theo số dòng Submission, kể cả draft theo D01; bằng truy vấn đếm.
    pending('TC29');
  },

  // TC30 · Counter khi đổi AssignmentID và trạng thái
  TC30() {
    // TODO(T20/TV04) UPDATE chuyển bài fixture sang assignment hợp lệ khác; đổi draft/submitted trên cùng dòng.
    // Mong đợi: Cha cũ giảm1, cha mới tăng1; đổi trạng thái không đổi số dòng; tổng khớp COUNT.
    pending('TC30');
  },

  // TC31 · Counter sau DELETE và rollback
  TC31() {
    // TODO(T20/TV04) DELETE fixture được phép, đối chiếu; transaction thêm/xóa rồi ROLLBACK.
    // Mong đợi: Counter đúng sau delete; rollback phục hồi cả dữ liệu và counter; không dựa cascade.
    pending('TC31');
  },

  // TC32 · Counter với multi-row DML và seed
  TC32() {
    // TODO(T20/TV04) INSERT/UPDATE/DELETE nhiều hàng hợp lệ; dựng lại DB+seed từ đầu.
    // Mong đợi: Mỗi cha có counter bằng COUNT(*); không âm, không đếm hai lần khi seed.
    pending('TC32');
  },

  // TC33 · Cập nhật bảng cha không làm sai bài đã nộp
  TC33() {
    // TODO(T19/TV04) Sửa DueDate/AllowLate/MaxAttempts/EnrollmentStatus/MaxScore khi đã có bài/điểm.
    // Mong đợi: Từ chối hoặc xử lý đúng chính sách G0; không âm thầm tạo dữ liệu trái RB.
    pending('TC33');
  },

  // TC34 · Quiz đúng thời gian số lần và lớp
  TC34() {
    // TODO(T21/TV04) QuizAttempt sai lớp, vượt limit, Finished<Started, score vượt MaxScore; thử update quiz parent.
    // Mong đợi: CHECK/routine/trigger chặn đúng phần; ca hợp lệ nhận; chưa có Finish/Score được NULL.
    pending('TC34');
  },

  // TC35 · Feedback đúng tác giả cùng bài không chu trình
  TC35() {
    // TODO(T21/TV04) Tạo phản hồi gốc/con hợp lệ; khác Submission, user sai, self-cycle, vòng A→B→C→A bằng UPDATE.
    // Mong đợi: Chặn mọi vi phạm; cây trả lời hợp lệ vẫn ghi được.
    pending('TC35');
  },

  // TC39 · Phân quyền bài nộp và điểm
  TC39() {
    // TODO(T22/TV04) Đổi ID bài nộp ở URL, giả ActorID ở form, sinh viên khác xem điểm; xem chưa công bố.
    // Mong đợi: Backend lấy actor từ session; chặn truy cập ngoài quyền; sinh viên chỉ xem phần mình đã công bố.
    pending('TC39');
  }
};
