import { assert, mysql, queryRows, expectSqlError } from './harness.mjs';
import { withFixture, value, addGrade, addSubmission } from './learning-fixture.mjs';
import { runLearningFlow } from '../api/learning-flow.mjs';

export default {
  // TC20 · Tính trung bình điểm đã công bố
  TC20() {
    withFixture(f => {
      addGrade(f, f.assignment, 5);
      addGrade(f, f.second, 15);
      const average = () => value(`SELECT fn_AvgPublishedScore(${f.enrollment});`);
      assert.equal(average(), '62.50', 'Trung bình (50%+75%)/2, không cộng điểm thô hoặc chia tổng MaxScore');
      addGrade(f, f.hidden, 10, false);
      assert.equal(average(), '62.50', 'Điểm chưa công bố không góp vào tử/mẫu');
      mysql(`UPDATE Grade SET IsPublished=TRUE WHERE EnrollmentID=${f.enrollment} AND AssessmentID=${f.hidden};`);
      assert.equal(average(), '75.00', 'Công bố điểm mới phải đổi kết quả');
      assert.equal(value(`SELECT fn_AvgPublishedScore(${f.otherEnrollment});`), 'NULL', 'Không lấy điểm của ghi danh khác');
    });
  },

  // TC21 · Tính tỷ lệ nộp trễ đúng mẫu số
  TC21() {
    withFixture(f => {
      const rate = () => value(`SELECT fn_LateSubmissionRate(${f.student},${f.section});`);
      addSubmission(f, { attempt: 1, offset: -1 });
      addSubmission(f, { attempt: 2, offset: 0 });
      assert.equal(rate(), '0.00', 'Nộp đúng DueDate không trễ');
      addSubmission(f, { attempt: 3, offset: 1 });
      assert.equal(rate(), '33.33', 'Một lượt trễ trên ba lượt SUBMITTED');
      addSubmission(f, { attempt: 4, offset: 2, status: 'DRAFT' });
      addSubmission(f, { assignment: f.otherAssignment, offset: 1 });
      addSubmission(f, { student: f.peer, offset: 1 });
      assert.equal(rate(), '33.33', 'Loại DRAFT, lớp khác và sinh viên khác');
      addSubmission(f, { assignment: f.second, offset: 1 });
      assert.equal(rate(), '50.00', 'Tính toàn bộ lượt nộp của mọi bài trong cùng lớp');
    });
  },

  // TC22 · Hai hàm xử lý input sai và dữ liệu rỗng
  TC22() {
    withFixture(f => {
      for (const enrollment of ['NULL', '0', '4294967295']) {
        expectSqlError(`SELECT fn_AvgPublishedScore(${enrollment});`, 'E_INVALID_INPUT');
      }
      for (const [student, section] of [
        ['NULL',f.section], [0,f.section], [4294967295,f.section], [f.teacher,f.section],
        [f.student,'NULL'], [f.student,0], [f.student,4294967295]
      ]) expectSqlError(`SELECT fn_LateSubmissionRate(${student},${section});`, 'E_INVALID_INPUT');
      assert.equal(value(`SELECT fn_AvgPublishedScore(${f.enrollment});`), 'NULL');
      assert.equal(value(`SELECT fn_LateSubmissionRate(${f.student},${f.section});`), 'NULL');
      addGrade(f, f.hidden, 10, false);
      assert.equal(value(`SELECT fn_AvgPublishedScore(${f.enrollment});`), 'NULL', 'Chỉ điểm chưa công bố vẫn là tập rỗng');
      addGrade(f, f.assignment, 0);
      assert.equal(value(`SELECT fn_AvgPublishedScore(${f.enrollment});`), '0.00', 'Không nhầm điểm 0 với NULL');
      addSubmission(f, { status: 'DRAFT' });
      assert.equal(value(`SELECT fn_LateSubmissionRate(${f.student},${f.section});`), 'NULL', 'Chỉ DRAFT là tập rỗng');
      addSubmission(f, { attempt: 2, offset: 0 });
      assert.equal(value(`SELECT fn_LateSubmissionRate(${f.student},${f.section});`), '0.00', 'Có lượt nộp nhưng không muộn là 0');
    });
  },

  // TC37 · Chấm đúng quyền và đồng bộ Grade
  TC37() {
    withFixture(f => {
      const first = addSubmission(f, { offset: -604810 });
      const latest = addSubmission(f, { attempt: 2, offset: -604805 });
      const draft = addSubmission(f, { attempt: 3, offset: -604801, status: 'DRAFT' });
      const call = (actor, id = latest, score = 8, publish = 1) =>
        `CALL sp_GradeSubmission(${actor},${id},${score},${publish});`;
      const state = () => queryRows(`
        SELECT SubmissionID,Score,StaffID FROM Submission WHERE AssignmentID=${f.assignment} ORDER BY AttemptNo;
        SELECT GradeID,Score,IsPublished FROM Grade WHERE EnrollmentID=${f.enrollment} ORDER BY GradeID;`);
      const rejects = (sql, code) => {
        const before = state(); expectSqlError(sql, code);
        assert.deepEqual(state(), before, 'Lỗi không được thay điểm hoặc tạo Grade một phần');
      };
      for (const actor of [f.outsider,f.student,f.admin,'NULL',4294967295]) rejects(call(actor), 'E_FORBIDDEN');
      rejects(call(f.teacher,4294967295), 'E_NOT_FOUND');
      for (const score of [-0.01,10.01,'NULL']) rejects(call(f.teacher,latest,score), 'E_SCORE_RANGE');
      rejects(call(f.teacher,latest,8,2), 'E_INVALID_INPUT');
      rejects(call(f.teacher,latest,8,'NULL'), 'E_INVALID_INPUT');
      rejects(call(f.teacher,first), 'E_INVALID_TRANSITION');
      rejects(call(f.teacher,draft), 'E_INVALID_TRANSITION');
      mysql(`UPDATE UserAccount SET AccountStatus='LOCKED' WHERE UserID=${f.teacher};`);
      rejects(call(f.teacher), 'E_FORBIDDEN');
      mysql(`UPDATE UserAccount SET AccountStatus='ACTIVE' WHERE UserID=${f.teacher};
        UPDATE Enrollment SET EnrollmentStatus='WITHDRAWN' WHERE EnrollmentID=${f.enrollment};`);
      rejects(call(f.teacher), 'E_INVALID_TRANSITION');
      mysql(`UPDATE Enrollment SET EnrollmentStatus='ACTIVE' WHERE EnrollmentID=${f.enrollment};
        DELETE FROM Enrollment WHERE EnrollmentID=${f.enrollment};`);
      rejects(call(f.teacher), 'E_INVALID_TRANSITION');
      mysql(`INSERT INTO Enrollment(EnrollmentID,StudentID,SectionID,GroupID)
        VALUES(${f.enrollment},${f.student},${f.section},${f.group});`);
      const [[gradeId, zero, unpublished]] = queryRows(call(f.teacher,latest,0,0));
      assert.equal(zero, '0.00'); assert.equal(unpublished, '0');
      assert.equal(value(`SELECT COUNT(*) FROM Grade WHERE EnrollmentID=${f.enrollment};`), '1');
      assert.deepEqual(queryRows(call(f.teacher,latest,10,0)), [[gradeId,'10.00','0']], 'Điểm bằng MaxScore được nhận, tái chấm giữ GradeID');
      assert.deepEqual(queryRows(call(f.teacher,latest,8,1)), [[gradeId,'8.00','1']]);
      assert.equal(value(`SELECT Score FROM Submission WHERE SubmissionID=${latest};`), '8.00');
      assert.equal(value(`SELECT Score FROM Submission WHERE SubmissionID=${first};`), 'NULL', 'Giữ lịch sử lượt cũ');
      rejects(`UPDATE Grade SET Score=10.01 WHERE GradeID=${gradeId};`, 'E_SCORE_RANGE');
      rejects(`UPDATE Grade SET StaffID=${f.outsider} WHERE GradeID=${gradeId};`, 'E_FORBIDDEN');
      rejects(`UPDATE Grade SET EnrollmentID=${f.otherEnrollment} WHERE GradeID=${gradeId};`, 'E_INVALID_TRANSITION');
      rejects(`UPDATE Assessment SET MaxScore=7.99 WHERE AssessmentID=${f.assignment};`, 'E_SCORE_RANGE');
      assert.equal(value(`SELECT MaxScore FROM Assessment WHERE AssessmentID=${f.assignment};`), '10.00');
      rejects(`UPDATE Assessment SET SectionID=${f.otherSection} WHERE AssessmentID=${f.assignment};`, 'E_INVALID_TRANSITION');
      rejects(`UPDATE Enrollment SET StudentID=${f.teacher} WHERE EnrollmentID=${f.enrollment};`, 'E_INVALID_TRANSITION');
      // Cố ý lỗi ở bước ghi Grade SAU khi Submission đã UPDATE: phải rollback cả hai bảng.
      const trigger = 'tr_Test_Grade_' + f.tag;
      try {
        mysql(`CREATE TRIGGER ${trigger} BEFORE UPDATE ON Grade FOR EACH ROW
          SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='E_INVALID_INPUT';`);
        rejects(call(f.teacher,latest,9,0), 'E_INVALID_INPUT');
      } finally { mysql(`DROP TRIGGER IF EXISTS ${trigger};`); }
      assert.equal(value(`SELECT COUNT(*) FROM Grade WHERE EnrollmentID=${f.enrollment};`), '1');
      const newest = addSubmission(f, { attempt: 4, offset: -604800 });
      assert.equal(value(`SELECT fn_AvgPublishedScore(${f.enrollment});`), 'NULL', 'Lượt mới chưa chấm: không tính Grade cũ như điểm hiện hành');
      assert.deepEqual(queryRows(`CALL sp_MyPublishedGrades(${f.student});`), [], 'Lượt mới chưa chấm: không hiển thị điểm cũ');
      rejects(call(f.teacher,latest,10,1), 'E_INVALID_TRANSITION');
      assert.deepEqual(queryRows(call(f.teacher,newest,6,1)), [[gradeId,'6.00','1']], 'Chấm lượt mới nhất cập nhật Grade hiện có');
      assert.equal(value(`SELECT fn_AvgPublishedScore(${f.enrollment});`), '60.00');
      assert.equal(queryRows(`CALL sp_MyPublishedGrades(${f.student});`)[0][2], '6.00');
      assert.equal(value(`SELECT Score FROM Submission WHERE SubmissionID=${latest};`), '8.00', 'Giữ điểm từng lượt cũ để đối chiếu');
    });
  },

  // TC40 · Luồng E2E từ dữ liệu sạch
  TC40: runLearningFlow
};
