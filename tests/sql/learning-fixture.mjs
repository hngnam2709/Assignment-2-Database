import { randomBytes } from 'node:crypto';
import { createRequire } from 'node:module';
import { mysql, queryRows } from './harness.mjs';
const { makeDemoHash } = createRequire(import.meta.url)('../../web/src/password.cjs');

// Mỗi ca sở hữu toàn bộ cây dữ liệu của nó, không sửa ID mẫu hoặc dữ liệu TV khác.
// Dùng DML để dựng fixture; các thao tác cần nghiệm thu vẫn gọi procedure/HTTP thật.
export function createFixture({ enroll = true } = {}) {
  const tag = 'LMS' + randomBytes(4).toString('hex');
  const password = randomBytes(16).toString('hex');
  const hash = makeDemoHash(password);
  const users = [
    ['admin', 'Admin'], ['teacher', 'Staff'], ['outsider', 'Staff'],
    ['student', 'Student'], ['peer', 'Student']
  ].map(([name, type]) => `
    INSERT INTO UserAccount(Email,FullName,AvatarURL,PasswordHash)
      VALUES('${tag}-${name}@lms.test','${tag} ${name}','/avatar.svg','${hash}');
    SET @${name}=LAST_INSERT_ID();
    INSERT INTO ${type}(UserID${type === 'Admin' ? '' : ',FacultyID'}${type === 'Student' ? ',StudentCode' : ''})
      VALUES(@${name}${type === 'Admin' ? '' : ',@faculty'}${type === 'Student' ? `,'${tag}${name}'` : ''});
  `).join('\n');
  const sql = `
    START TRANSACTION;
    INSERT INTO Faculty(FacultyName) VALUES('${tag}'); SET @faculty=LAST_INSERT_ID();
    ${users}
    INSERT INTO Semester(AcademicYear,TermNo,StartDate,EndDate)
      VALUES('${tag}',1,'2032-01-01','2032-12-31'); SET @semester=LAST_INSERT_ID();
    INSERT INTO Course(FacultyID,AdminID,CourseCode,CourseName,Credits)
      VALUES(@faculty,@admin,'${tag}','${tag}',3); SET @course=LAST_INSERT_ID();
    INSERT INTO CourseComponent(CourseID,ComponentType,ComponentName)
      VALUES(@course,'THEORY','${tag} theory'); SET @theory=LAST_INSERT_ID();
    INSERT INTO CourseComponent(CourseID,ComponentType,ComponentName)
      VALUES(@course,'PRACTICE','${tag} practice'); SET @practice=LAST_INSERT_ID();
    INSERT INTO CourseSection(ComponentID,SemesterID,PrimaryInstructorID,SectionCode,Capacity,SectionStatus,DayOfWeek,StartTime,EndTime,RoomCode)
      VALUES(@theory,@semester,@teacher,'${tag}LT',10,'OPEN',1,'08:00','09:00','${tag}LT'); SET @section=LAST_INSERT_ID();
    INSERT INTO CourseSection(ComponentID,SemesterID,PrimaryInstructorID,SectionCode,Capacity,SectionStatus,DayOfWeek,StartTime,EndTime,RoomCode)
      VALUES(@practice,@semester,@teacher,'${tag}TH',10,'OPEN',2,'08:00','09:00','${tag}TH'); SET @otherSection=LAST_INSERT_ID();
    INSERT INTO SectionGroup(CourseID,SemesterID,GroupCode)
      VALUES(@course,@semester,'${tag}'); SET @groupId=LAST_INSERT_ID();
    INSERT INTO SectionGroupMember VALUES(@groupId,@section),(@groupId,@otherSection);
    ${enroll ? `INSERT INTO Enrollment(StudentID,SectionID,GroupID) VALUES(@student,@section,@groupId);
      SET @enrollment=LAST_INSERT_ID();
      INSERT INTO Enrollment(StudentID,SectionID,GroupID) VALUES(@student,@otherSection,@groupId);
      SET @otherEnrollment=LAST_INSERT_ID();` : 'SET @enrollment=NULL; SET @otherEnrollment=NULL;'}
    INSERT INTO Enrollment(StudentID,SectionID,GroupID) VALUES(@peer,@section,@groupId),(@peer,@otherSection,@groupId);
    ${[['assignment', '@section', 10], ['second', '@section', 20], ['hidden', '@section', 10], ['otherAssignment', '@otherSection', 10]].map(([name, section, max]) => `
      INSERT INTO Assessment(SectionID,StaffID,Title,Description,CreatedAt,MaxScore,MaxAttempts)
        VALUES(${section},@teacher,'${tag}-${name}','Fixture kiểm thử học tập',UTC_TIMESTAMP(),${max},10);
      SET @${name}=LAST_INSERT_ID();
      INSERT INTO Assignment(AssessmentID,OpenDate,DueDate,AllowLateSubmission)
        VALUES(@${name},UTC_TIMESTAMP()-INTERVAL 1 DAY,UTC_TIMESTAMP()+INTERVAL 7 DAY,TRUE);
    `).join('\n')}
    COMMIT;
    SELECT @faculty,@admin,@teacher,@outsider,@student,@peer,@semester,@course,@section,@otherSection,
      @groupId,@enrollment,@otherEnrollment,@assignment,@second,@hidden,@otherAssignment;
  `;
  const keys = ['faculty','admin','teacher','outsider','student','peer','semester','course','section','otherSection',
    'group','enrollment','otherEnrollment','assignment','second','hidden','otherAssignment'];
  const row = queryRows(sql)[0];
  const f = Object.fromEntries(keys.map((key, i) => [key, row[i] === 'NULL' ? null : Number(row[i])]));
  return { ...f, tag, password, email: who => `${tag}-${who}@lms.test`, cleanup() {
    // Maintenance chỉ để dọn subtype do chính ca này tạo; không tắt trigger kiểm nghiệp vụ.
    mysql(`SET @lms_maintenance=1; START TRANSACTION;
      DELETE FROM Grade WHERE AssessmentID IN (${f.assignment},${f.second},${f.hidden},${f.otherAssignment});
      DELETE FROM SubmissionFile WHERE SubmissionID IN (SELECT SubmissionID FROM Submission WHERE AssignmentID IN (${f.assignment},${f.second},${f.hidden},${f.otherAssignment}));
      DELETE FROM Submission WHERE AssignmentID IN (${f.assignment},${f.second},${f.hidden},${f.otherAssignment});
      DELETE FROM Enrollment WHERE GroupID=${f.group};
      DELETE FROM Assignment WHERE AssessmentID IN (${f.assignment},${f.second},${f.hidden},${f.otherAssignment});
      DELETE FROM Assessment WHERE SectionID IN (${f.section},${f.otherSection});
      DELETE FROM SectionGroupMember WHERE GroupID=${f.group};
      DELETE FROM SectionGroup WHERE GroupID=${f.group};
      DELETE FROM CourseSection WHERE SectionID IN (${f.section},${f.otherSection});
      DELETE FROM CourseComponent WHERE CourseID=${f.course};
      DELETE FROM Course WHERE CourseID=${f.course};
      DELETE FROM Semester WHERE SemesterID=${f.semester};
      DELETE FROM Student WHERE UserID IN (${f.student},${f.peer});
      DELETE FROM Staff WHERE UserID IN (${f.teacher},${f.outsider});
      DELETE FROM Admin WHERE UserID=${f.admin};
      DELETE FROM UserAccount WHERE UserID IN (${f.admin},${f.teacher},${f.outsider},${f.student},${f.peer});
      DELETE FROM Faculty WHERE FacultyID=${f.faculty}; COMMIT;`);
  } };
}

export function withFixture(work, options) {
  const fixture = createFixture(options);
  let failure;
  try { return work(fixture); }
  catch (error) { failure = error; throw error; }
  finally { cleanupFixture(fixture, failure); }
}

export function cleanupFixture(fixture, failure) {
  try { fixture.cleanup(); }
  catch (cleanupError) {
    if (!failure) throw cleanupError;
    throw new AggregateError([failure, cleanupError], failure.message + '\nDọn fixture thất bại: ' + cleanupError.message);
  }
}

export const value = sql => queryRows(sql)[0][0];
export function addGrade(f, assignment, score, published = true) {
  mysql(`INSERT INTO Grade(EnrollmentID,AssessmentID,StaffID,Score,GradedAt,IsPublished)
    VALUES(${f.enrollment},${assignment},${f.teacher},${score},UTC_TIMESTAMP(),${published});`);
}
export function addSubmission(f, { assignment = f.assignment, student = f.student, attempt = 1, offset = -1, status = 'SUBMITTED' } = {}) {
  const [[id]] = queryRows(`SELECT TIMESTAMPADD(SECOND,${offset},DueDate) INTO @submittedAt
    FROM Assignment WHERE AssessmentID=${assignment};
    INSERT INTO Submission(AssignmentID,StudentID,AttemptNo,SubmittedAt,SubmissionStatus)
    VALUES(${assignment},${student},${attempt},@submittedAt,'${status}'); SELECT LAST_INSERT_ID();`);
  return Number(id);
}
