const { Router } = require('express');
const { allow } = require('./auth.cjs');
const { InputError, integer, requiredText, sqlDate, text } = require('../input.cjs');
const { makeDemoHash } = require('../password.cjs');

const field = (name, label, column, type, options = {}) => ({ name, label, column, type, ...options });
const number = (name, label, column, options) => field(name, label, column, 'number', options);
const string = (name, label, column, max) => field(name, label, column, 'text', { max });
const status = (column, choices) => field('status', 'Trạng thái', column, 'select', { choices });
const faculty = number('faculty', 'Mã khoa', 'FacultyID');
const sectionFields = [
  string('code', 'Mã lớp', 'SectionCode', 32), number('capacity', 'Sĩ số tối đa', 'Capacity'),
  status('SectionStatus', ['OPEN', 'CLOSED', 'CANCELLED']), number('day', 'Thứ trong tuần (1–7)', 'DayOfWeek', { max: 7 }),
  field('start', 'Giờ bắt đầu', 'StartTime', 'time'), field('end', 'Giờ kết thúc', 'EndTime', 'time'),
  string('room', 'Phòng', 'RoomCode', 32)
];

const tables = {
  accounts: {
    label: 'Tài khoản', key: 'UserID', createLink: ['/admin#tai-khoan', 'Tạo tài khoản'],
    update: [field('email', 'Email', 'Email', 'email', { max: 254 }), string('name', 'Họ tên', 'FullName', 120),
      status('AccountStatus', ['ACTIVE', 'LOCKED', 'DISABLED']), field('password', 'Mật khẩu mới (tùy chọn)', '', 'password', { optional: true, max: 256 })]
  },
  students: { label: 'Hồ sơ sinh viên', key: 'UserID', update: [faculty, string('code', 'MSSV', 'StudentCode', 24)] },
  staff: { label: 'Hồ sơ giảng viên', key: 'UserID', update: [faculty] },
  admins: { label: 'Hồ sơ quản trị viên', key: 'UserID', createLink: ['/admin/data', 'Quản lý tài khoản'] },
  faculties: {
    label: 'Khoa', key: 'FacultyID', remove: true,
    create: [string('name', 'Tên khoa', 'FacultyName', 160)],
    update: [string('name', 'Tên khoa', 'FacultyName', 160), number('head', 'Mã trưởng khoa', 'HeadID', { optional: true })]
  },
  semesters: {
    label: 'Học kỳ', key: 'SemesterID', remove: true,
    fields: [string('code', 'Năm học', 'AcademicYear', 12), number('term', 'Học kỳ', 'TermNo', { max: 3 }),
      field('start', 'Ngày bắt đầu', 'StartDate', 'date'), field('end', 'Ngày kết thúc', 'EndDate', 'date')]
  },
  courses: {
    label: 'Môn học', key: 'CourseID', remove: true, createLink: ['/admin#mon-hoc', 'Tạo môn học'],
    update: [string('code', 'Mã môn', 'CourseCode', 20), string('name', 'Tên môn', 'CourseName', 160),
      number('credits', 'Tín chỉ', 'Credits', { max: 20 }), faculty]
  },
  components: {
    label: 'Thành phần môn', key: 'ComponentID', remove: true,
    create: [number('course', 'Mã môn nội bộ', 'CourseID'), string('name', 'Tên thành phần thực hành', 'ComponentName', 120)],
    update: [string('name', 'Tên thành phần', 'ComponentName', 120)]
  },
  sections: {
    label: 'Lớp học phần', key: 'SectionID', remove: true,
    create: [number('component', 'Mã thành phần', 'ComponentID'), number('semester', 'Mã học kỳ', 'SemesterID'), ...sectionFields],
    update: sectionFields, classLink: 'SectionID'
  },
  groups: {
    label: 'Nhóm lớp', key: 'GroupID', remove: true,
    fields: [string('code', 'Mã nhóm', 'GroupCode', 32), number('theory', 'Mã lớp lý thuyết', 'TheoryID'),
      number('practice', 'Mã lớp thực hành', 'PracticeID', { optional: true })]
  },
  'group-members': { label: 'Lớp thuộc nhóm', key: 'GroupID', classLink: 'SectionID', createLink: ['/admin/data?table=groups', 'Quản lý nhóm lớp'] },
  enrollments: { label: 'Ghi danh', key: 'EnrollmentID', classLink: 'SectionID', createLink: ['/enrollments?search=1', 'Quản lý ghi danh'] },
  announcements: { label: 'Thông báo', key: 'AnnouncementID', classLink: 'SectionID', tab: 'announcements' },
  resources: { label: 'Tài liệu', key: 'ResourceID', classLink: 'SectionID', tab: 'resources' },
  'section-resources': { label: 'Tài liệu theo lớp', key: 'SectionID', classLink: 'SectionID', tab: 'resources' },
  assessments: { label: 'Hoạt động đánh giá', key: 'AssessmentID', classLink: 'SectionID', tab: 'assignments' },
  assignments: { label: 'Bài tập', key: 'AssessmentID', classLink: 'SectionID', tab: 'assignments' },
  attachments: { label: 'Tệp đính kèm bài tập', key: 'AssessmentID', classLink: 'SectionID', tab: 'assignments' },
  quizzes: { label: 'Quiz', key: 'AssessmentID', classLink: 'SectionID', tab: 'quiz' },
  submissions: { label: 'Lịch sử nộp bài', key: 'SubmissionID' },
  'submission-files': { label: 'Tệp bài nộp', key: 'SubmissionID' },
  'quiz-attempts': { label: 'Lượt làm quiz', key: 'AttemptID' },
  grades: { label: 'Điểm', key: 'GradeID' },
  feedback: { label: 'Phản hồi', key: 'FeedbackID' }
};
const pageSize = 50;

function selectTable(key) {
  if (typeof key !== 'string' || !Object.hasOwn(tables, key)) throw new InputError('Không tìm thấy danh mục.', 404);
  return tables[key];
}

function parseField(field, value) {
  const { type, label, max, optional, choices } = field;
  if (type === 'number') return integer(value, label, { max, optional });
  if (type === 'date') return sqlDate(value, label);
  if (type === 'select' && choices.includes(value)) return value;
  if (type === 'select') throw new InputError(label + ' không hợp lệ.');
  if (type === 'password') {
    if (value == null || value === '') return null;
    if (typeof value !== 'string' || value.length < 8 || value.length > 256) throw new InputError('Mật khẩu phải từ 8 đến 256 ký tự.');
    return makeDemoHash(value);
  }
  const result = requiredText(value, label, max ?? 10);
  if (type === 'email' && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(result)) throw new InputError('Email không hợp lệ.');
  if (type === 'time' && !/^(?:[01]\d|2[0-3]):[0-5]\d(?::[0-5]\d)?$/.test(result)) throw new InputError(label + ' không hợp lệ.');
  return result;
}

function adminDataRoutes(db) {
  const router = Router();
  const admin = allow('ADMIN');
  router.get('/admin/data', admin, async (req, res) => {
    const key = req.query.table ?? 'accounts';
    const table = selectTable(key);
    const query = text(req.query.q, 'Từ khóa') ?? '';
    const index = integer(req.query.p, 'Trang', { optional: true, max: 200000 }) ?? 1;
    const edit = integer(req.query.edit, 'Mã bản ghi', { optional: true });
    const data = await db.browseData(req.actor.UserID, key, query, pageSize + 1, (index - 1) * pageSize);
    const rows = data.slice(0, pageSize);
    const record = rows.find(row => Number(row[table.key]) === edit);
    const link = (page, editId) => {
      const qs = new URLSearchParams({ table: key, q: query, p: page });
      if (editId != null) qs.set('edit', editId);
      return '/admin/data?' + qs;
    };
    const notice = req.session.dataNotice;
    delete req.session.dataNotice;
    res.render('admin-data', { title: table.label, tables, table, key, query, index, rows, record, notice, link, next: data.length > pageSize });
  });

  router.post('/admin/data/:table', admin, async (req, res) => {
    const key = req.params.table;
    const table = selectTable(key);
    const action = req.body.intent;
    const fields = action === 'create' ? (table.create ?? table.fields) : action === 'update' ? (table.update ?? table.fields) : null;
    if (!fields && !(action === 'delete' && table.remove)) throw new InputError('Danh mục không hỗ trợ thao tác đã chọn.');
    const id = action === 'create' ? null : integer(req.body.id, 'Mã bản ghi');
    const values = Object.fromEntries((fields ?? []).map(field => [
      field.type === 'password' ? 'hash' : field.name, parseField(field, req.body[field.name])
    ]));
    await db.changeData(req.actor.UserID, key, action, id, values);
    req.session.dataNotice = 'Đã lưu thay đổi.';
    res.redirect(303, '/admin/data?table=' + key);
  });

  router.post('/admin/data/sections/instructor', admin, async (req, res) => {
    await db.reassignInstructor(req.actor.UserID, integer(req.body.id, 'Mã lớp'),
      integer(req.body.instructor, 'Mã giảng viên', { optional: true }));
    req.session.dataNotice = 'Đã lưu phân công giảng viên.';
    res.redirect(303, '/admin/data?table=sections');
  });
  return router;
}

module.exports = { adminDataRoutes };
