const mysql = require('mysql2/promise');

function createDatabase(env) {
  const pool = mysql.createPool({
    host: env.DB_HOST || '127.0.0.1', port: Number(env.DB_PORT || 3307),
    user: env.DB_USER || 'lms_app', password: env.DB_PASSWORD, database: env.DB_NAME || 'lms',
    timezone: 'Z', dateStrings: true, charset: 'utf8mb4',
    connectionLimit: 6, waitForConnections: true, connectTimeout: 4000,
    multipleStatements: false
  });
  // Tất cả câu lệnh ở các adapter là literal. Chỉ dữ liệu đi qua placeholder.
  const rows = async (sql, params = []) => (await pool.execute(sql, params))[0];
  async function call(sql, params) {
    const result = await rows(sql, params);
    return Array.isArray(result) && Array.isArray(result[0]) ? result[0] : [];
  }
  return {
    close: () => pool.end(),
    health: () => rows('SELECT 1 AS ok'),
    login: async email => (await rows('SELECT UserID, PasswordHash, AccountStatus, RoleName FROM v_Login WHERE Email = ?', [email]))[0],
    actor: async id => (await rows('SELECT UserID, FullName, RoleName, AccountStatus FROM v_Login WHERE UserID = ?', [id]))[0],
    touchLogin: id => call('CALL sp_TouchLogin(?)', [id]),
    insertEnrollment: (actor, student, group) => call('CALL sp_Enrollment_Insert(?, ?, ?)', [actor, student, group]),
    updateEnrollment: (actor, id, status) => call('CALL sp_Enrollment_Update(?, ?, ?)', [actor, id, status]),
    deleteEnrollment: (actor, id) => call('CALL sp_Enrollment_Delete(?, ?)', [actor, id]),
    findEnrollments: (section, keyword, status) => call('CALL sp_SearchEnrollments(?, ?, ?)', [section, keyword, status]),
    sectionProgress: (semester, section, minimum) => call('CALL sp_SectionProgress(?, ?, ?)', [semester, section, minimum]),
    avgPublishedScore: async id => (await rows('SELECT fn_AvgPublishedScore(?) AS value', [id]))[0].value,
    lateSubmissionRate: async (student, section) => (await rows('SELECT fn_LateSubmissionRate(?, ?) AS value', [student, section]))[0].value,
    assignments: actor => call('CALL sp_MyAssignments(?)', [actor]),
    history: actor => call('CALL sp_MySubmissions(?)', [actor]),
    courseGroups: (actor, group = null) => call('CALL sp_StudentCourseGroups(?, ?)', [actor, group]),
    courseContent: (actor, group, tab) => call('CALL sp_StudentCourseContent(?, ?, ?)', [actor, group, tab]),
    teachingSections: (actor, section = null) => call('CALL sp_StaffSections(?, ?)', [actor, section]),
    teachingContent: (actor, section, tab) => call('CALL sp_StaffSectionContent(?, ?, ?)', [actor, section, tab]),
    saveAnnouncement: (actor, section, id, title, content, remove) =>
      call('CALL sp_StaffSaveAnnouncement(?, ?, ?, ?, ?, ?)', [actor, section, id, title, content, remove]),
    saveResource: (actor, section, id, title, description, type, url, start, order, remove) =>
      call('CALL sp_StaffSaveResource(?, ?, ?, ?, ?, ?, ?, ?, ?, ?)', [actor, section, id, title, description, type, url, start, order, remove]),
    saveAssessment: (actor, section, id, kind, title, description, maxScore, attempts, open, close, duration, late, remove) =>
      call('CALL sp_SaveClassAssessment(?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
        [actor, section, id, kind, title, description, maxScore, attempts, open, close, duration, late, remove]),
    saveAttachment: (actor, section, id, oldUrl, url) =>
      call('CALL sp_SaveAssignmentAttachment(?, ?, ?, ?, ?)', [actor, section, id, oldUrl, url]),
    staffInbox: actor => call('CALL sp_StaffInbox(?)', [actor]),
    published: actor => call('CALL sp_MyPublishedGrades(?)', [actor]),
    submit: (actor, assignment, files) => call('CALL sp_SubmitAssignment(?, ?, ?)', [actor, assignment, JSON.stringify(files)]),
    grade: (actor, submission, score, publish) => call('CALL sp_GradeSubmission(?, ?, ?, ?)', [actor, submission, score, publish]),
    createUser: (actor, type, email, hash, name, avatar, faculty, code) => call('CALL sp_Admin_CreateUser(?, ?, ?, ?, ?, ?, ?, ?)', [actor, type, email, hash, name, avatar, faculty, code]),
    setAccountStatus: (actor, user, status) => call('CALL sp_Admin_SetAccountStatus(?, ?, ?)', [actor, user, status]),
    browseData: (actor, table, query, limit, offset) =>
      call('CALL sp_AdminBrowseData(?, ?, ?, ?, ?)', [actor, table, query, limit, offset]),
    changeData: (actor, table, action, id, fields) =>
      call('CALL sp_AdminChangeData(?, ?, ?, ?, ?)', [actor, table, action, id, JSON.stringify(fields)]),
    reassignInstructor: (actor, section, instructor) =>
      call('CALL sp_Admin_ReassignInstructor(?, ?, ?)', [actor, section, instructor]),
    createCourse: (actor, code, name, credits, faculty, theory, practice) => call('CALL sp_Admin_CreateCourse(?, ?, ?, ?, ?, ?, ?)', [actor, code, name, credits, faculty, theory, practice])
  };
}
module.exports = { createDatabase };
