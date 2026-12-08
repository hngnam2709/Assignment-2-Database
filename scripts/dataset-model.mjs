export const firstDatasetId = 1_000_001;
export const datasetDomain = 'dataset.lms.test';
export const roleCounts = { student: 900, staff: 80, admin: 20 };

const subjects = [
  {
    faculty: 'Khoa Máy tính QA',
    reference: 'https://www.open.edu/openlearn/digital-computing/introducing-computing-and-it',
    courses: ['Hệ cơ sở dữ liệu', 'Nhập môn lập trình', 'Cấu trúc dữ liệu', 'Mạng máy tính', 'Kỹ nghệ phần mềm', 'Phát triển web']
  },
  {
    faculty: 'Khoa Khoa học dữ liệu QA',
    reference: 'https://www.open.edu/openlearn/digital-computing/an-introduction-data-and-information/content-section-0',
    courses: ['Phân tích dữ liệu', 'Cơ sở thống kê', 'Trực quan hóa dữ liệu', 'Toán rời rạc', 'Kho dữ liệu', 'Phương pháp nghiên cứu']
  },
  {
    faculty: 'Khoa Quản lý QA',
    reference: 'https://www.open.edu/openlearn/mod/oucontent/view.php?id=2796&intro=1&section=0',
    courses: ['Quản lý dự án', 'Quản lý chất lượng', 'Phân tích nghiệp vụ', 'Quản lý rủi ro', 'Quản trị vận hành', 'Giao tiếp trong dự án']
  },
  {
    faculty: 'Khoa Giáo dục QA',
    reference: 'https://www.open.edu/openlearn/education-development/learning/teaching-and-learning-tricky-topics/content-section-0',
    courses: ['Thiết kế bài giảng', 'Đánh giá học tập', 'Học trực tuyến', 'Phản hồi trong giáo dục', 'Công nghệ dạy học', 'Kỹ năng tự học']
  }
];

export const datasetColumns = {
  Faculty: 'FacultyID FacultyName',
  UserAccount: 'UserID Email FullName AvatarURL AccountStatus LastAccessAt PasswordHash',
  Student: 'UserID FacultyID StudentCode',
  Staff: 'UserID FacultyID',
  Admin: 'UserID',
  Semester: 'SemesterID AcademicYear TermNo StartDate EndDate',
  Course: 'CourseID FacultyID AdminID CourseCode CourseName Credits',
  CourseComponent: 'ComponentID CourseID ComponentType ComponentName',
  SectionGroup: 'GroupID CourseID SemesterID GroupCode',
  CourseSection: 'SectionID ComponentID SemesterID PrimaryInstructorID SectionCode Capacity SectionStatus DayOfWeek StartTime EndTime RoomCode',
  SectionGroupMember: 'GroupID SectionID',
  Enrollment: 'EnrollmentID StudentID SectionID GroupID EnrollmentDate EnrollmentStatus',
  Announcement: 'AnnouncementID SectionID StaffID Title Content PostedAt',
  LearningResource: 'ResourceID StaffID Title Description ResourceType ResourceURL UploadedAt',
  Section_Resource: 'SectionID ResourceID PostedAt DisplayOrder StartDate',
  Assessment: 'AssessmentID SectionID StaffID Title Description CreatedAt MaxScore MaxAttempts',
  Assignment: 'AssessmentID OpenDate DueDate AllowLateSubmission',
  AssignmentAttachment: 'AssessmentID AttachmentURL',
  Quiz: 'AssessmentID OpenTime CloseTime DurationMinutes',
  Submission: 'SubmissionID AssignmentID StudentID StaffID AttemptNo SubmittedAt SubmissionStatus Score',
  SubmissionFile: 'SubmissionID FileNo FileName FileURL FileSize UploadedAt',
  QuizAttempt: 'AttemptID QuizID StudentID AttemptNo StartedAt FinishedAt Score',
  Grade: 'GradeID EnrollmentID AssessmentID StaffID Score GradedAt IsPublished',
  Feedback: 'FeedbackID SubmissionID UserID ParentFeedbackID Content CreatedAt'
};

const surnames = ['Nguyễn', 'Trần', 'Lê', 'Phạm', 'Võ', 'Huỳnh', 'Hoàng', 'Đặng', 'Đỗ', 'Bùi'];
const givenNames = ['Minh An', 'Thảo Vy', 'Gia Huy', 'Thanh Hà', 'Hoàng Long', 'Khánh Linh', 'Đức Nam', 'Ngọc Mai', 'Quốc Bảo'];
const pad = number => String(number).padStart(3, '0');
const asset = path => 'https://example.org/lms-dataset/' + path;
const literal = value => value == null ? 'NULL' : typeof value === 'number' ? String(value) : "'" + value.replaceAll("'", "''") + "'";

export function buildDataset(utcAnchor, passwordHash) {
  const anchor = Date.parse(utcAnchor.replace(' ', 'T') + 'Z');
  if (!Number.isFinite(anchor)) throw new Error('Không đọc được giờ UTC từ MySQL.');
  const at = (days, minutes = 0) => new Date(anchor + (days * 1440 + minutes) * 60_000)
    .toISOString().slice(0, 19).replace('T', ' ');
  const rows = Object.fromEntries(Object.keys(datasetColumns).map(table => [table, []]));
  const completed = [];
  const next = table => firstDatasetId + rows[table].length;
  const accountIds = {};
  const academicYear = 'QA-' + utcAnchor.slice(0, 4);
  const priorSemester = firstDatasetId;
  const currentSemester = firstDatasetId + 1;
  rows.Semester.push(
    [priorSemester, academicYear, 1, at(-155).slice(0, 10), at(-46).slice(0, 10)],
    [currentSemester, academicYear, 2, at(-45).slice(0, 10), at(80).slice(0, 10)]
  );
  for (const [index, subject] of subjects.entries()) rows.Faculty.push([firstDatasetId + index, subject.faculty]);

  for (const [role, count] of Object.entries(roleCounts)) {
    accountIds[role] = [];
    for (let index = 0; index < count; index++) {
      const id = next('UserAccount');
      const serial = pad(index + 1);
      const faculty = firstDatasetId + (role === 'staff' ? Math.floor(index / 20) : index % subjects.length);
      const status = index === count - 6 ? 'LOCKED' : index === count - 5 ? 'DISABLED' : 'ACTIVE';
      const name = surnames[index % surnames.length] + ' ' + givenNames[Math.floor(index / surnames.length) % givenNames.length];
      rows.UserAccount.push([id, role + serial + '@' + datasetDomain, name + ' · ' + role.toUpperCase() + serial,
        asset('avatar/' + serial + '.png'), status, at(-index % 35), passwordHash]);
      accountIds[role].push(id);
      if (role === 'student') rows.Student.push([id, faculty, 'QA-SV' + serial]);
      else if (role === 'staff') rows.Staff.push([id, faculty]);
      else rows.Admin.push([id]);
    }
  }

  const groupsByCourse = [];
  const courses = [];
  for (const [faculty, subject] of subjects.entries()) {
    for (const [index, name] of subject.courses.entries()) {
      const id = next('Course');
      const theory = next('CourseComponent');
      rows.Course.push([id, firstDatasetId + faculty, accountIds.admin[faculty], 'QA' + pad(courses.length + 1), name, 3 + index % 2]);
      rows.CourseComponent.push([theory, id, 'THEORY', 'Lý thuyết'], [theory + 1, id, 'PRACTICE', 'Thực hành']);
      courses.push({ id, faculty, index, name, theory, reference: subject.reference });
      groupsByCourse.push([]);
    }
  }

  const groups = [];
  const staffSlots = new Map();
  function addGroup(course, ordinal) {
    const past = ordinal === 2;
    const id = next('SectionGroup');
    const semester = past ? priorSemester : currentSemester;
    const group = { id, past, members: [], sections: [] };
    rows.SectionGroup.push([id, course.id, semester, 'QA-' + pad(id - firstDatasetId + 1)]);
    for (let part = 0; part < 2; part++) {
      const sectionId = firstDatasetId + groups.length * 2 + part;
      // Dùng 12 giảng viên đầu mỗi khoa. Số còn lại tạo ca giảng viên chưa phụ trách lớp.
      const staffId = accountIds.staff[course.faculty * 20 + (course.index * 4 + ordinal * 2 + part) % 12];
      const slotKey = semester + '/' + staffId + '/' + part;
      const slot = staffSlots.get(slotKey) ?? 0;
      staffSlots.set(slotKey, slot + 1);
      const day = (part ? 4 : 1) + Math.floor(slot / 4);
      const hour = [8, 10, 13, 15][slot % 4];
      const code = (part ? 'P' : 'L') + pad(sectionId - firstDatasetId + 1);
      group.sections.push({ id: sectionId, staffId, code, component: course.theory + part, semester, day, hour, course });
      rows.SectionGroupMember.push([id, sectionId]);
    }
    groups.push(group);
    return group;
  }
  for (const [i, course] of courses.entries()) {
    for (const ordinal of [0, 1, 2]) groupsByCourse[i].push(addGroup(course, ordinal));
  }
  const emptyGroup = addGroup(courses[0], 3);
  const fullGroup = groupsByCourse[0][0];

  for (let index = 0; index < 880; index++) {
    const courseIndex = index % courses.length;
    const variant = Math.floor(index / courses.length) % 2;
    const student = { id: accountIds.student[index], index };
    groupsByCourse[courseIndex][variant].members.push({ student, status: 'ACTIVE' });
    if (index % 5 !== 4) {
      groupsByCourse[(courseIndex + 7) % courses.length][1 - variant].members.push({ student, status: 'ACTIVE' });
    }
    if (index % 4 !== 3) {
      groupsByCourse[(courseIndex + 13) % courses.length][2].members.push({
        student, status: index % 7 === 6 ? 'WITHDRAWN' : 'COMPLETED'
      });
    }
  }

  function addAssignment(section, label, open, due, late) {
    const id = next('Assessment');
    rows.Assessment.push([id, section.id, section.staffId, label + ' · ' + section.course.name,
      'Hoàn thành phần thực hành và nộp tệp ghi lại cách làm.', at(open - 2), 10, 3]);
    rows.Assignment.push([id, at(open), at(due), Number(late)]);
    return id;
  }

  function addSubmission(section, student, assignment, attempt, day, score, draft) {
    const id = next('Submission');
    const time = at(day, attempt * 30);
    rows.Submission.push([id, assignment, student.id, score == null ? null : section.staffId,
      attempt, time, draft ? 'DRAFT' : 'SUBMITTED', score]);
    rows.SubmissionFile.push([id, 1, 'bai-lam.pdf', asset('submission/' + id + '/bai-lam.pdf'), 1024 + student.index * 32, time]);
    if (attempt === 2) rows.SubmissionFile.push([id, 2, 'ghi-chu.txt', asset('submission/' + id + '/ghi-chu.txt'), 0, time]);
    return id;
  }

  for (const group of groups) {
    const activeCount = group.members.filter(member => member.status !== 'WITHDRAWN').length;
    const capacity = group === fullGroup ? activeCount : Math.max(24, activeCount + 8);
    for (const section of group.sections) {
      const serial = section.id - firstDatasetId;
      rows.CourseSection.push([section.id, section.component, section.semester, section.staffId, section.code, capacity,
        group.past ? 'CLOSED' : 'OPEN', section.day, pad(section.hour).slice(1) + ':00:00',
        pad(section.hour + 1).slice(1) + ':50:00', 'QA-R' + pad(serial + 1)]);

      const posted = group.past ? -120 : -16;
      rows.Announcement.push(
        [next('Announcement'), section.id, section.staffId, 'Bắt đầu học phần', 'Xem tài liệu hướng dẫn trước buổi học đầu tiên.', at(posted)],
        [next('Announcement') + 1, section.id, section.staffId, 'Mốc nộp bài', 'Đối chiếu thời hạn và loại tệp trong tab Bài tập.', at(posted + 5)]
      );
      const resource = next('LearningResource');
      rows.LearningResource.push(
        [resource, section.staffId, 'Tham khảo OpenLearn', 'Tài liệu đọc công khai của The Open University.', 'LINK', section.course.reference, at(posted)],
        [resource + 1, section.staffId, 'Phiếu thực hành QA', 'Liên kết mẫu để thử hiển thị tài liệu.', 'DOCUMENT', asset('material/' + section.id + '.pdf'), at(posted)]
      );
      rows.Section_Resource.push(
        [section.id, resource, at(posted), 1, at(posted).slice(0, 10)],
        [section.id, resource + 1, at(posted), 2, at(!group.past && serial % 4 === 0 ? 5 : posted).slice(0, 10)]
      );

      const assignment = addAssignment(section, 'Bài tập thực hành', group.past ? -115 : -20, group.past ? -75 : 7, false);
      const lateAllowed = !group.past && serial % 2 === 0;
      const review = addAssignment(section, 'Bài ôn tập', group.past ? -110 : -22, group.past ? -69 : -3, lateAllowed);
      rows.AssignmentAttachment.push([assignment, asset('assignment/' + assignment + '/de-bai.pdf')]);
      if (!group.past && serial % 3 === 0) addAssignment(section, 'Bài tập sắp mở', 2, 10, false);
      const quiz = next('Assessment');
      const quizOpens = group.past ? -100 : -12;
      rows.Assessment.push([quiz, section.id, section.staffId, 'Quiz củng cố · ' + section.course.name,
        'Ôn lại khái niệm và thuật ngữ của lớp.', at(quizOpens - 2), 20, 2]);
      rows.Quiz.push([quiz, at(quizOpens), at(group.past ? -80 : 14), 25]);

      for (const { student, status } of group.members) {
        const enrollment = next('Enrollment');
        rows.Enrollment.push([enrollment, student.id, section.id, group.id, at(group.past ? -140 : -32),
          status === 'COMPLETED' ? 'ACTIVE' : status]);
        if (status === 'COMPLETED') completed.push(enrollment);
        if (status === 'WITHDRAWN') continue;
        const variant = student.index + serial;
        if (student.index > 0 && variant % 5 === 4) continue;

        const day = group.past ? -88 : -6;
        const attempts = variant % 7 === 0 ? 2 : 1;
        const draft = !group.past && variant % 13 === 12;
        const score = !draft && variant % 6 !== 5 ? (variant * 13 % 101) / 10 : null;
        if (attempts === 2) addSubmission(section, student, assignment, 1, day - 1, null, false);
        const submission = addSubmission(section, student, assignment, attempts, day, score, draft);
        if (score != null) {
          rows.Grade.push([next('Grade'), enrollment, assignment, section.staffId, score, at(day + 1), Number(variant % 4 !== 3)]);
          if (variant % 9 === 0) {
            const feedback = next('Feedback');
            rows.Feedback.push(
              [feedback, submission, section.staffId, null, 'Giải thích rõ kết quả và bổ sung ví dụ.', at(day + 1, 10)],
              [feedback + 1, submission, student.id, feedback, 'Em đã ghi nhận nhận xét.', at(day + 1, 90)]
            );
          }
        }
        if (!group.past && variant % 4 === 0) {
          addSubmission(section, student, review, 1, lateAllowed ? -2 : -5, null, false);
        }
        if (variant % 3 !== 2) {
          const running = !group.past && variant % 17 === 16;
          const quizDay = group.past ? -93 : running ? 0 : -4;
          const quizMinute = running ? -4 : 60;
          const quizScore = running ? null : variant % 21;
          rows.QuizAttempt.push([next('QuizAttempt'), quiz, student.id, 1,
            at(quizDay, quizMinute), running ? null : at(quizDay, 75), quizScore]);
          if (!running && variant % 5 === 0) {
            rows.Grade.push([next('Grade'), enrollment, quiz, section.staffId, quizScore, at(quizDay, 90), 1]);
          }
        }
      }
    }
  }

  const statements = [
    '-- LMS QA-1000. Mốc UTC tạo dữ liệu ' + utcAnchor,
    'USE lms;',
    'START TRANSACTION;'
  ];
  for (const [table, fields] of Object.entries(datasetColumns)) {
    const records = rows[table];
    for (let offset = 0; offset < records.length; offset += 250) {
      const values = records.slice(offset, offset + 250).map(record => '(' + record.map(literal).join(', ') + ')');
      statements.push('INSERT INTO ' + table + ' (' + fields.split(' ').join(', ') + ') VALUES\n' + values.join(',\n') + ';');
    }
  }
  statements.push("UPDATE Enrollment SET EnrollmentStatus = 'COMPLETED' WHERE EnrollmentID IN (" + completed.join(', ') + ');');
  statements.push('COMMIT;', '');
  return {
    sql: statements.join('\n'),
    counts: Object.fromEntries(Object.entries(rows).map(([table, records]) => [table, records.length])),
    fullGroup: fullGroup.id,
    emptyGroup: emptyGroup.id
  };
}
