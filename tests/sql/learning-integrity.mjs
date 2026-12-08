import { assert, mysql, queryRows, expectSqlError } from './harness.mjs';
import { readFileSync } from 'node:fs';
import { parseEnv } from 'node:util';

const assessmentFixture = title => `
  START TRANSACTION;
  INSERT INTO Assessment
    (SectionID, StaffID, Title, Description, CreatedAt, MaxScore, MaxAttempts)
  VALUES (101, 2, '${title}', 'Fixture kiểm thử bài nộp', UTC_TIMESTAMP(), 10, 3);
  SET @aid = LAST_INSERT_ID();
`;
const assignmentFixture = title => assessmentFixture(title) + `
  INSERT INTO Assignment (AssessmentID, OpenDate, DueDate, AllowLateSubmission)
  VALUES (@aid, '2032-02-02 12:00:00', '2032-02-09 12:00:00', FALSE);
`;
const submit = (attempt = 1, score = 'NULL', time = '2032-02-02 12:00:00') => `
  INSERT INTO Submission
    (AssignmentID, StudentID, AttemptNo, SubmittedAt, SubmissionStatus, Score)
  VALUES (@aid, 3, ${attempt}, '${time}', 'SUBMITTED', ${score});
`;

export default {
  // TC23 · Bài nộp phải đúng lớp và đang học
  TC23() {
    const fixture = `
      START TRANSACTION;

      INSERT INTO Assessment
        (SectionID, StaffID, Title, Description, CreatedAt, MaxScore, MaxAttempts)
      VALUES (101, 2, 'TC23', 'Fixture test', UTC_TIMESTAMP(), 10, 3);
      SET @aid = LAST_INSERT_ID();

      INSERT INTO Assignment
        (AssessmentID, OpenDate, DueDate, AllowLateSubmission)
      VALUES (@aid, '2032-02-02 12:00:00', '2032-02-09 12:00:00', FALSE);
    `;

    const insertDraft = studentId => `
      INSERT INTO Submission
        (AssignmentID, StudentID, AttemptNo, SubmittedAt, SubmissionStatus)
      VALUES (@aid, ${studentId}, 1, '2032-02-02 12:00:00', 'DRAFT');
    `;

    const submitDraft = `
      UPDATE Submission
      SET SubmissionStatus = 'SUBMITTED'
      WHERE AssignmentID = @aid AND StudentID = 3 AND AttemptNo = 1;
    `;

    const restrictions = [
      "UPDATE UserAccount SET AccountStatus = 'LOCKED' WHERE UserID = 3;",
      "UPDATE Enrollment SET EnrollmentStatus = 'WITHDRAWN' WHERE StudentID = 3 AND GroupID = 1001;",
    ];

    expectSqlError(fixture + insertDraft(4), 'E_FORBIDDEN');

    for (const restrict of restrictions) {
      expectSqlError(fixture + restrict + insertDraft(3), 'E_FORBIDDEN');
      expectSqlError(fixture + insertDraft(3) + restrict + submitDraft, 'E_FORBIDDEN');
    }

    expectSqlError(
      fixture + insertDraft(3) + `
        UPDATE Submission
        SET StudentID = 4
        WHERE AssignmentID = @aid AND StudentID = 3 AND AttemptNo = 1;
      `,
      'E_FORBIDDEN'
    );

    expectSqlError(
    fixture + insertDraft(3) + `
      SELECT ComponentID, SemesterID
      INTO @component_id, @semester_id
      FROM CourseSection
      WHERE SectionID = 101;

      INSERT INTO CourseSection
        (ComponentID, SemesterID, SectionCode, Capacity, SectionStatus,
         DayOfWeek, StartTime, EndTime, RoomCode)
      VALUES
        (@component_id, @semester_id, 'TC23-OTHER', 10, 'OPEN',
         7, '14:00:00', '15:00:00', 'TC23-ROOM');
      SET @other_section = LAST_INSERT_ID();

      INSERT INTO Assessment
        (SectionID, StaffID, Title, Description, CreatedAt, MaxScore, MaxAttempts)
      VALUES (@other_section, 2, 'TC23 other class', 'Fixture test',
              UTC_TIMESTAMP(), 10, 3);
      SET @other_assignment = LAST_INSERT_ID();

      INSERT INTO Assignment
        (AssessmentID, OpenDate, DueDate, AllowLateSubmission)
      VALUES (@other_assignment, '2032-02-02 12:00:00',
              '2032-02-09 12:00:00', FALSE);

      UPDATE Submission
      SET AssignmentID = @other_assignment
      WHERE AssignmentID = @aid AND StudentID = 3 AND AttemptNo = 1;
    `,
    'E_FORBIDDEN'
    );

    const allowed = queryRows(`
      ${fixture}
      ${insertDraft(3)}
      ${submitDraft}
      SELECT SubmissionStatus
      FROM Submission
      WHERE AssignmentID = @aid AND StudentID = 3;
      ROLLBACK;
    `);

    assert.deepEqual(allowed, [['SUBMITTED']]);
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
    expectSqlError(prefix + insertAt('2032-02-02 11:59:59').replace("'SUBMITTED'", "'DRAFT'"),
      'E_SUBMISSION_NOT_OPEN');
    for (const time of ['2032-02-02 12:00:00','2032-02-02 12:00:01']) {
      const [[count]] = queryRows(prefix + insertAt(time) + 'SELECT COUNT(*) FROM Submission WHERE AssignmentID=@aid; ROLLBACK;');
      assert.equal(count,'1',time);
    }
  },

  // TC25 · Nộp đúng hạn và nộp muộn
  TC25() {
    const fixture = `
      START TRANSACTION;

      INSERT INTO Assessment
        (SectionID, StaffID, Title, Description, CreatedAt, MaxScore, MaxAttempts)
      VALUES (101, 2, 'TC25', 'Fixture test', UTC_TIMESTAMP(), 10, 3);
      SET @aid = LAST_INSERT_ID();

      INSERT INTO Assignment
        (AssessmentID, OpenDate, DueDate, AllowLateSubmission)
      VALUES (@aid, '2032-02-02 12:00:00', '2032-02-09 12:00:00', FALSE);
    `;

    const submitAt = time => `
      INSERT INTO Submission
        (AssignmentID, StudentID, AttemptNo, SubmittedAt, SubmissionStatus)
      VALUES (@aid, 3, 1, '${time}', 'SUBMITTED');
    `;

    const readLate = `
      SELECT s.SubmittedAt > a.DueDate AS IsLate
      FROM Submission AS s
      JOIN Assignment AS a ON a.AssessmentID = s.AssignmentID
      WHERE s.AssignmentID = @aid;
    `;

    const onTime = queryRows(`
      ${fixture}
      ${submitAt('2032-02-09 12:00:00')}
      ${readLate}
      ROLLBACK;
    `);
    assert.deepEqual(onTime, [['0']]);

    expectSqlError(
      fixture + submitAt('2032-02-09 12:00:01'),
      'E_LATE_NOT_ALLOWED'
    );

    const lateAllowed = queryRows(`
      ${fixture}
      UPDATE Assignment
      SET AllowLateSubmission = TRUE
      WHERE AssessmentID = @aid;

      ${submitAt('2032-02-09 12:00:01')}
      ${readLate}
      ROLLBACK;
    `);
    assert.deepEqual(lateAllowed, [['1']]);
  },

  // TC28 · Điểm biên và thay đổi MaxScore
  TC28() {
    const fixture = assignmentFixture('TC28');
    const threeScores = submit(1) + submit(2, 0) + submit(3, 10);
    const rows = queryRows(fixture + threeScores + `
      SELECT Score FROM Submission WHERE AssignmentID = @aid ORDER BY AttemptNo;
      UPDATE Enrollment SET EnrollmentStatus = 'WITHDRAWN' WHERE StudentID = 3 AND GroupID = 1001;
      UPDATE Submission SET Score = 9.5 WHERE AssignmentID = @aid AND AttemptNo = 1;
      SELECT Score, SubmittedAt FROM Submission WHERE AssignmentID = @aid AND AttemptNo = 1;
      SELECT SubmissionCount FROM Assignment WHERE AssessmentID = @aid;
      ROLLBACK;
    `);
    assert.deepEqual(rows, [['NULL'], ['0.00'], ['10.00'], ['9.50', '2032-02-02 12:00:00'], ['3']]);

    for (const invalidScore of [-0.01, 10.01]) {
      expectSqlError(fixture + submit(1, invalidScore), 'E_SCORE_RANGE');
      expectSqlError(fixture + submit() +
        `UPDATE Submission SET Score = ${invalidScore} WHERE AssignmentID = @aid;`, 'E_SCORE_RANGE');
    }
    expectSqlError(fixture + submit(1, 10) +
      'UPDATE Assessment SET MaxScore = 9.99 WHERE AssessmentID = @aid;', 'E_SCORE_RANGE');
  },

  // TC29 · Counter cập nhật sau INSERT
  TC29() {
    const readCounts = `
      SELECT a.SubmissionCount,
             (SELECT COUNT(*)
              FROM Submission AS s
              WHERE s.AssignmentID = a.AssessmentID)
      FROM Assignment AS a
      WHERE a.AssessmentID = @aid;
    `;

    const rows = queryRows(`
      START TRANSACTION;

      INSERT INTO Assessment
        (SectionID, StaffID, Title, Description, CreatedAt, MaxScore, MaxAttempts)
      VALUES (101, 2, 'TC29', 'Fixture test', UTC_TIMESTAMP(), 10, 3);
      SET @aid = LAST_INSERT_ID();

      INSERT INTO Assignment
        (AssessmentID, OpenDate, DueDate, AllowLateSubmission)
      VALUES (@aid, '2032-02-02 12:00:00', '2032-02-09 12:00:00', FALSE);

      ${readCounts}

      INSERT INTO Submission
        (AssignmentID, StudentID, AttemptNo, SubmittedAt, SubmissionStatus)
      VALUES (@aid, 3, 1, '2032-02-02 12:00:00', 'DRAFT');

      ${readCounts}

      INSERT INTO Submission
        (AssignmentID, StudentID, AttemptNo, SubmittedAt, SubmissionStatus)
      VALUES (@aid, 3, 2, '2032-02-02 12:00:01', 'SUBMITTED');

      ${readCounts}

      ROLLBACK;
    `);

    assert.deepEqual(rows, [['0', '0'], ['1', '1'], ['2', '2']]);
  },

  // TC30 · Counter khi đổi AssignmentID và trạng thái
  TC30() {
    const readCounts = `
      SELECT a.SubmissionCount, COUNT(s.SubmissionID)
      FROM Assignment AS a
      LEFT JOIN Submission AS s ON s.AssignmentID = a.AssessmentID
      WHERE a.AssessmentID IN (@from_id, @to_id)
      GROUP BY a.AssessmentID, a.SubmissionCount
      ORDER BY a.AssessmentID;
    `;

    const rows = queryRows(`
      START TRANSACTION;

      INSERT INTO Assessment
        (SectionID, StaffID, Title, Description, CreatedAt, MaxScore, MaxAttempts)
      VALUES (101, 2, 'TC30 A', 'Fixture test', UTC_TIMESTAMP(), 10, 3);
      SET @from_id = LAST_INSERT_ID();

      INSERT INTO Assessment
        (SectionID, StaffID, Title, Description, CreatedAt, MaxScore, MaxAttempts)
      VALUES (101, 2, 'TC30 B', 'Fixture test', UTC_TIMESTAMP(), 10, 3);
      SET @to_id = LAST_INSERT_ID();

      INSERT INTO Assignment
        (AssessmentID, OpenDate, DueDate, AllowLateSubmission)
      VALUES
        (@from_id, '2032-02-02 12:00:00', '2032-02-09 12:00:00', FALSE),
        (@to_id, '2032-02-02 12:00:00', '2032-02-09 12:00:00', FALSE);

      INSERT INTO Submission
        (AssignmentID, StudentID, AttemptNo, SubmittedAt, SubmissionStatus)
      VALUES (@from_id, 3, 1, '2032-02-02 12:00:00', 'DRAFT');
      SET @sid = LAST_INSERT_ID();

      ${readCounts}

      UPDATE Submission
      SET AssignmentID = @to_id
      WHERE SubmissionID = @sid;

      ${readCounts}

      UPDATE Submission
      SET SubmissionStatus = 'SUBMITTED'
      WHERE SubmissionID = @sid;

      ${readCounts}

      SELECT SubmissionStatus FROM Submission WHERE SubmissionID = @sid;
      ROLLBACK;
    `);

    assert.deepEqual(rows, [
      ['1', '1'], ['0', '0'], // Trước khi chuyển: A có 1, B có 0
      ['0', '0'], ['1', '1'], // Sau khi chuyển: A có 0, B có 1
      ['0', '0'], ['1', '1'], // Sau khi gửi bản nháp: số đếm giữ nguyên
      ['SUBMITTED'],         // Xác nhận trạng thái đã đổi thành công
    ]);
  },

  // TC31 · Counter sau DELETE và rollback
  TC31() {
    const readCounts = `
      SELECT a.SubmissionCount,
             (SELECT COUNT(*)
              FROM Submission AS s
              WHERE s.AssignmentID = a.AssessmentID)
      FROM Assignment AS a
      WHERE a.AssessmentID = @aid;
    `;

    const rows = queryRows(`
      START TRANSACTION;

      INSERT INTO Assessment
        (SectionID, StaffID, Title, Description, CreatedAt, MaxScore, MaxAttempts)
      VALUES (101, 2, 'TC31', 'Fixture test', UTC_TIMESTAMP(), 10, 3);
      SET @aid = LAST_INSERT_ID();

      INSERT INTO Assignment
        (AssessmentID, OpenDate, DueDate, AllowLateSubmission)
      VALUES (@aid, '2032-02-02 12:00:00', '2032-02-09 12:00:00', FALSE);

      ${readCounts}

      SAVEPOINT before_insert;
      INSERT INTO Submission
        (AssignmentID, StudentID, AttemptNo, SubmittedAt, SubmissionStatus)
      VALUES (@aid, 3, 1, '2032-02-02 12:00:00', 'SUBMITTED');
      SET @sid = LAST_INSERT_ID();

      ${readCounts}

      SAVEPOINT before_delete;
      DELETE FROM Submission WHERE SubmissionID = @sid;

      ${readCounts}

      ROLLBACK TO SAVEPOINT before_delete;
      ${readCounts}

      ROLLBACK TO SAVEPOINT before_insert;
      ${readCounts}

      ROLLBACK;
    `);

    assert.deepEqual(rows, [
      ['0', '0'], // Trước khi thêm
      ['1', '1'], // Sau khi thêm
      ['0', '0'], // Sau khi xóa
      ['1', '1'], // Hoàn tác xóa
      ['0', '0'], // Hoàn tác thêm
    ]);
  },

  // TC32 · Counter với multi-row DML và seed
  TC32() {
    const readCounts = `
      SELECT a.SubmissionCount, COUNT(s.SubmissionID)
      FROM Assignment AS a
      LEFT JOIN Submission AS s ON s.AssignmentID = a.AssessmentID
      WHERE a.AssessmentID IN (@from_id, @to_id)
      GROUP BY a.AssessmentID, a.SubmissionCount
      ORDER BY a.AssessmentID;
    `;

    const rows = queryRows(`
      SELECT COUNT(*)
      FROM Assignment AS a
      WHERE a.SubmissionCount <> (
        SELECT COUNT(*)
        FROM Submission AS s
        WHERE s.AssignmentID = a.AssessmentID
      );

      START TRANSACTION;

      INSERT INTO Assessment
        (SectionID, StaffID, Title, Description, CreatedAt, MaxScore, MaxAttempts)
      VALUES (101, 2, 'TC32 A', 'Fixture test', UTC_TIMESTAMP(), 10, 3);
      SET @from_id = LAST_INSERT_ID();

      INSERT INTO Assessment
        (SectionID, StaffID, Title, Description, CreatedAt, MaxScore, MaxAttempts)
      VALUES (101, 2, 'TC32 B', 'Fixture test', UTC_TIMESTAMP(), 10, 3);
      SET @to_id = LAST_INSERT_ID();

      INSERT INTO Assignment
        (AssessmentID, OpenDate, DueDate, AllowLateSubmission)
      VALUES
        (@from_id, '2032-02-02 12:00:00', '2032-02-09 12:00:00', FALSE),
        (@to_id, '2032-02-02 12:00:00', '2032-02-09 12:00:00', FALSE);

      INSERT INTO Submission
        (AssignmentID, StudentID, AttemptNo, SubmittedAt, SubmissionStatus)
      VALUES
        (@from_id, 3, 1, '2032-02-02 12:00:00', 'DRAFT'),
        (@from_id, 3, 2, '2032-02-02 12:00:01', 'DRAFT');

      ${readCounts}

      UPDATE Submission
      SET AssignmentID = @to_id
      WHERE AssignmentID = @from_id;

      ${readCounts}

      DELETE FROM Submission WHERE AssignmentID = @to_id;

      ${readCounts}

      ROLLBACK;
    `);

    assert.deepEqual(rows, [
      ['0'],                  // Không có bài nào bị lệch bộ đếm lúc đầu
      ['2', '2'], ['0', '0'], // Sau INSERT: A có 2, B có 0
      ['0', '0'], ['2', '2'], // Sau UPDATE: A có 0, B có 2
      ['0', '0'], ['0', '0'], // Sau DELETE: cả A và B đều có 0
    ]);
  },

  // TC33 · Cập nhật bảng cha không làm sai bài đã nộp
  TC33() {
    const fixture = assignmentFixture('TC33') + submit() + submit(2, 8, '2032-02-05 12:00:00');
    const rows = queryRows(fixture + `
      UPDATE Assignment SET DueDate = '2032-02-04 12:00:00', AllowLateSubmission = FALSE
      WHERE AssessmentID = @aid;
      UPDATE Assessment SET MaxAttempts = 1, MaxScore = 9 WHERE AssessmentID = @aid;
      UPDATE Enrollment SET EnrollmentStatus = 'WITHDRAWN' WHERE GroupID = 1001 AND StudentID = 3;
      UPDATE Submission SET Score = 8.5 WHERE AssignmentID = @aid AND AttemptNo = 2;
      SELECT AttemptNo, Score, SubmittedAt, SubmissionStatus
      FROM Submission WHERE AssignmentID = @aid AND AttemptNo = 2;
      SELECT SubmissionCount FROM Assignment WHERE AssessmentID = @aid;
      ROLLBACK;
    `);
    assert.deepEqual(rows, [['2', '8.50', '2032-02-05 12:00:00', 'SUBMITTED'], ['2']]);

    expectSqlError(fixture +
      'UPDATE Assessment SET MaxAttempts = 2 WHERE AssessmentID = @aid;' + submit(3), 'E_ATTEMPT_LIMIT');
    expectSqlError(fixture +
      "UPDATE Assignment SET DueDate = '2032-02-04 12:00:00' WHERE AssessmentID = @aid;" +
      submit(3, 'NULL', '2032-02-05 12:00:00'), 'E_LATE_NOT_ALLOWED');
    expectSqlError(fixture +
      "UPDATE Enrollment SET EnrollmentStatus = 'WITHDRAWN' WHERE GroupID = 1001 AND StudentID = 3;" +
      submit(3), 'E_FORBIDDEN');
    expectSqlError(fixture +
      "UPDATE Submission SET SubmissionStatus = 'DRAFT' WHERE AssignmentID = @aid AND AttemptNo = 2;",
      'E_INVALID_TRANSITION');
    expectSqlError(fixture +
      'UPDATE Assessment SET SectionID = 102 WHERE AssessmentID = @aid;', 'E_INVALID_TRANSITION');
  },

  // TC34 · Quiz đúng thời gian số lần và lớp
  TC34() {
    const fixture = assessmentFixture('TC34') + `
      UPDATE Assessment SET MaxAttempts = 2 WHERE AssessmentID = @aid;
      INSERT INTO Quiz (AssessmentID, OpenTime, CloseTime, DurationMinutes)
      VALUES (@aid, '2032-02-02 12:00:00', '2032-02-02 13:00:00', 15);
    `;
    const attempt = ({ student = 3, number = 1, start = '2032-02-02 12:00:00', finish = 'NULL', score = 'NULL' } = {}) => `
      INSERT INTO QuizAttempt (QuizID, StudentID, AttemptNo, StartedAt, FinishedAt, Score)
      VALUES (@aid, ${student}, ${number}, '${start}', ${finish}, ${score});
    `;
    expectSqlError(fixture + attempt({ student: 4 }), 'E_FORBIDDEN');
    expectSqlError(fixture + attempt({ number: 2 }), 'E_INVALID_INPUT');
    expectSqlError(fixture + attempt() + attempt({ number: 2 }) + attempt({ number: 3 }), 'E_ATTEMPT_LIMIT');
    expectSqlError(fixture + attempt({ start: '2032-02-02 11:59:59' }), 'E_INVALID_INPUT');
    for (const finish of ["'2032-02-02 11:59:59'", "'2032-02-02 12:15:01'"]) {
      expectSqlError(fixture + attempt({ finish }), 'E_INVALID_INPUT');
    }
    expectSqlError(fixture + attempt({ start: '2032-02-02 12:59:00', finish: "'2032-02-02 13:00:01'" }),
      'E_INVALID_INPUT');
    expectSqlError(fixture + attempt({ score: 10.01 }), 'E_SCORE_RANGE');

    const started = fixture + attempt();
    const finish = "UPDATE QuizAttempt SET FinishedAt = '2032-02-02 12:15:00', Score = 10 WHERE QuizID = @aid;";
    const read = 'SELECT AttemptNo, FinishedAt, Score FROM QuizAttempt WHERE QuizID = @aid;';
    assert.deepEqual(queryRows(started + read + finish + read + 'ROLLBACK;'),
      [['1', 'NULL', 'NULL'], ['1', '2032-02-02 12:15:00', '10.00']]);
    expectSqlError(started + finish + 'UPDATE Quiz SET DurationMinutes = 14 WHERE AssessmentID = @aid;',
      'E_INVALID_INPUT');
    expectSqlError(started + finish + 'UPDATE Assessment SET MaxScore = 9 WHERE AssessmentID = @aid;',
      'E_SCORE_RANGE');
    expectSqlError(started + finish + 'UPDATE QuizAttempt SET FinishedAt = NULL WHERE QuizID = @aid;',
      'E_INVALID_TRANSITION');

    const [[liveQuiz]] = queryRows(assessmentFixture('TC34 workflow') + `
      INSERT INTO Quiz (AssessmentID, OpenTime, CloseTime, DurationMinutes)
      VALUES (@aid, UTC_TIMESTAMP() - INTERVAL 1 HOUR, UTC_TIMESTAMP() + INTERVAL 1 HOUR, 15);
      COMMIT;
      SELECT @aid;
    `);
    try {
      expectSqlError(`CALL sp_StartQuizAttempt(4, ${liveQuiz});`, 'E_FORBIDDEN');
      const [[attemptId, number]] = queryRows(`CALL sp_StartQuizAttempt(3, ${liveQuiz});`);
      assert.equal(number, '1');
      expectSqlError(`CALL sp_FinishQuizAttempt(4, ${attemptId});`, 'E_FORBIDDEN');
      const [[finishedId, finishedAt]] = queryRows(`CALL sp_FinishQuizAttempt(3, ${attemptId});`);
      assert.equal(finishedId, attemptId);
      assert.notEqual(finishedAt, 'NULL');
      expectSqlError(`CALL sp_FinishQuizAttempt(3, ${attemptId});`, 'E_INVALID_TRANSITION');
    } finally {
      mysql(`
        DELETE FROM QuizAttempt WHERE QuizID = ${liveQuiz};
        SET @lms_maintenance = 1;
        DELETE FROM Quiz WHERE AssessmentID = ${liveQuiz};
        DELETE FROM Assessment WHERE AssessmentID = ${liveQuiz};
      `);
    }
  },

  // TC35 · Feedback đúng tác giả cùng bài không chu trình
  TC35() {
    const [[assignment, submission, other]] = queryRows(assignmentFixture('TC35') + submit() + `
      SET @submission = LAST_INSERT_ID();
      ${submit(2)}
      SET @other = LAST_INSERT_ID();
      COMMIT;
      SELECT @aid, @submission, @other;
    `);
    try {
      const [[root]] = queryRows(`CALL sp_CreateFeedback(2, ${submission}, NULL, 'Goc');`);
      const [[reply]] = queryRows(`CALL sp_CreateFeedback(3, ${submission}, ${root}, 'Con');`);
      const [[child]] = queryRows(`CALL sp_CreateFeedback(2, ${submission}, ${reply}, 'Chau');`);
      const addReply = (forSubmission, actor, parent) => `
        INSERT INTO Feedback (SubmissionID, UserID, ParentFeedbackID, Content, CreatedAt)
        VALUES (${forSubmission}, ${actor}, ${parent}, 'Khong hop le', UTC_TIMESTAMP());`;
      expectSqlError(addReply(other, 2, root), 'E_INVALID_INPUT');
      expectSqlError(addReply(submission, 4, root), 'E_FORBIDDEN');
      expectSqlError(`CALL sp_UpdateFeedback(2, ${reply}, NULL, 'Sua sai tac gia');`, 'E_FORBIDDEN');
      expectSqlError(`UPDATE Feedback SET ParentFeedbackID = ${root} WHERE FeedbackID = ${root};`,
        'E_INVALID_TRANSITION');
      expectSqlError(`CALL sp_UpdateFeedback(2, ${root}, ${child}, 'Tao vong');`, 'E_INVALID_TRANSITION');
      assert.deepEqual(queryRows(`
        SELECT FeedbackID, ParentFeedbackID, Content
        FROM Feedback WHERE SubmissionID = ${submission} ORDER BY FeedbackID;
      `), [[root, 'NULL', 'Goc'], [reply, root, 'Con'], [child, reply, 'Chau']]);
    } finally {
      mysql(`
        UPDATE Feedback SET ParentFeedbackID = NULL WHERE SubmissionID IN (${submission}, ${other});
        DELETE FROM Feedback WHERE SubmissionID IN (${submission}, ${other});
        DELETE FROM Submission WHERE AssignmentID = ${assignment};
        SET @lms_maintenance = 1;
        DELETE FROM Assignment WHERE AssessmentID = ${assignment};
        DELETE FROM Assessment WHERE AssessmentID = ${assignment};
      `);
    }
  },

  // TC39 · Phân quyền bài nộp và điểm
  async TC39() {
    const [[assignment, hidden, other, first, second, otherSubmission]] = queryRows(
      assignmentFixture('TC39_DIEM_CONG_BO') + submit() + `
        SET @first = LAST_INSERT_ID();
        ${submit(2, 8.75)}
        SET @second = LAST_INSERT_ID();
        UPDATE Submission SET StaffID = 2 WHERE SubmissionID = @second;
        INSERT INTO UserAccount (Email, FullName, AvatarURL, PasswordHash)
        VALUES (CONCAT('tc39-', UUID(), '@lms.test'), 'Fixture TC39', '/avatar.svg', 'NO_LOGIN');
        SET @other = LAST_INSERT_ID();
        INSERT INTO Student (UserID, FacultyID, StudentCode)
        SELECT @other, FacultyID, CONCAT('TC39-', @other) FROM Student WHERE UserID = 3;
        INSERT INTO Enrollment (StudentID, SectionID, GroupID)
        SELECT @other, SectionID, GroupID FROM SectionGroupMember WHERE GroupID = 1001;

        INSERT INTO Submission (AssignmentID, StudentID, AttemptNo, SubmittedAt, SubmissionStatus, StaffID, Score)
        VALUES (@aid, @other, 1, '2032-02-02 12:00:00', 'SUBMITTED', 2, 2.36);
        SET @other_submission = LAST_INSERT_ID();
        INSERT INTO Assessment (SectionID, StaffID, Title, Description, CreatedAt, MaxScore)
        VALUES (101, 2, 'TC39_DIEM_CHUA_CONG_BO', 'Fixture TC39', UTC_TIMESTAMP(), 10);
        SET @hidden = LAST_INSERT_ID();
        INSERT INTO Assignment (AssessmentID, OpenDate, DueDate, AllowLateSubmission)
        VALUES (@hidden, '2032-02-02 12:00:00', '2032-02-09 12:00:00', FALSE);
        INSERT INTO Grade (EnrollmentID, AssessmentID, StaffID, Score, GradedAt, IsPublished)
        SELECT EnrollmentID, @aid, 2, IF(StudentID = 3, 8.75, 2.36), UTC_TIMESTAMP(), TRUE
        FROM Enrollment WHERE SectionID = 101 AND StudentID IN (3, @other);
        INSERT INTO Grade (EnrollmentID, AssessmentID, StaffID, Score, GradedAt, IsPublished)
        SELECT EnrollmentID, @hidden, 2, 4.37, UTC_TIMESTAMP(), FALSE
        FROM Enrollment WHERE SectionID = 101 AND StudentID = 3;
        COMMIT;
        SELECT @aid, @hidden, @other, @first, @second, @other_submission;
      `);
    try {
      const env = parseEnv(readFileSync(new URL('../../.env', import.meta.url), 'utf8'));
      const base = 'http://127.0.0.1:' + (env.WEB_PORT || '3000');
      const headers = (response) => ({
        Connection: 'close', Cookie: (response.headers.getSetCookie()[0] || '').split(';')[0]
      });
      const csrfFrom = html => html.match(/name="_csrf" value="([a-f0-9]+)"/)?.[1];
      const entry = await fetch(base + '/login', { headers: { Connection: 'close' } });
      const csrf = csrfFrom(await entry.text());
      assert.ok(csrf);
      const login = await fetch(base + '/login', {
        method: 'POST', redirect: 'manual', headers: headers(entry),
        body: new URLSearchParams({ _csrf: csrf, email: 'student@lms.test', password: env.DEMO_PASSWORD })
      });
      assert.equal(login.status, 303);
      const session = headers(login);
      const historyResponse = await fetch(base + '/assignments?ActorID=' + other + '&submission=' + otherSubmission,
        { headers: session, redirect: 'manual' });
      assert.equal(historyResponse.status, 200);
      const markup = await historyResponse.text();
      const history = markup.slice(markup.indexOf('Lịch sử của tôi'));
      assert.match(history, new RegExp(`<td>${first}</td>\\s*<td>${assignment}</td>\\s*<td>1</td>`));
      assert.match(history, new RegExp(`<td>${second}</td>\\s*<td>${assignment}</td>\\s*<td>2</td>`));
      assert.doesNotMatch(history, new RegExp(`<td>${otherSubmission}</td>\\s*<td>${assignment}</td>`));

      const gradesResponse = await fetch(base + '/grades?ActorID=' + other, { headers: session, redirect: 'manual' });
      assert.equal(gradesResponse.status, 200);
      const grades = await gradesResponse.text();
      assert.match(grades, /TC39_DIEM_CONG_BO/);
      assert.match(grades, /<td>8\.75<\/td>/);
      assert.doesNotMatch(grades, /TC39_DIEM_CHUA_CONG_BO|<td>2\.36<\/td>/);

      const pageCsrf = csrfFrom(markup);
      assert.ok(pageCsrf);
      const forbidden = await fetch(base + '/grades', {
        method: 'POST', redirect: 'manual', headers: session,
        body: new URLSearchParams({ _csrf: pageCsrf, ActorID: '2', submission: otherSubmission, score: '9' })
      });
      assert.equal(forbidden.status, 403);
      assert.deepEqual(queryRows(`SELECT Score FROM Submission WHERE SubmissionID = ${otherSubmission};`), [['2.36']]);
    } finally {
      mysql(`
        DELETE FROM Grade WHERE AssessmentID IN (${assignment}, ${hidden});
        DELETE FROM Submission WHERE AssignmentID = ${assignment};
        DELETE FROM Enrollment WHERE StudentID = ${other};
        SET @lms_maintenance = 1;
        DELETE FROM Student WHERE UserID = ${other};
        DELETE FROM UserAccount WHERE UserID = ${other};
        DELETE FROM Assignment WHERE AssessmentID IN (${assignment}, ${hidden});
        DELETE FROM Assessment WHERE AssessmentID IN (${assignment}, ${hidden});
      `);
    }
  }
};
