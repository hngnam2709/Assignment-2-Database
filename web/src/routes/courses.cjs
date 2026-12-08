const { Router } = require('express');
const { allow } = require('./auth.cjs');
const { InputError, integer, text, publicLink } = require('../input.cjs');

const tabs = new Map([
  ['announcements', ['Thông báo', 'Chưa có thông báo nào.']],
  ['resources', ['Tài liệu', 'Chưa có tài liệu nào được mở.']],
  ['quiz', ['Quiz', 'Chưa có quiz nào.']],
  ['assignments', ['Bài tập', 'Chưa có bài tập nào.']]
]);
const searchText = value => value.toLowerCase().normalize('NFD').replace(/\p{Diacritic}/gu, '').replaceAll('đ', 'd');
const enrolled = course => ['ACTIVE', 'COMPLETED'].includes(course?.CourseAccess);

function courseList(db) {
  return async (req, res) => {
    const query = text(req.query.q, 'Từ khóa tìm môn') ?? '';
    const keyword = searchText(query);
    const groups = await db.courseGroups(req.actor.UserID);
    const courses = groups.filter(group => enrolled(group) && searchText(
      [group.CourseCode, group.CourseName, group.FacultyName, group.GroupCode, group.SectionCodes].join(' ')
    ).includes(keyword));
    res.render('courses', { title: 'Môn học của tôi', courses, query });
  };
}

function courseRoutes(db, list) {
  const router = Router();
  const student = allow('STUDENT');
  router.get('/courses', student, list);

  router.get('/courses/:group', student, async (req, res) => {
    const group = integer(req.params.group, 'Mã nhóm lớp');
    const tab = tabs.has(req.query.tab) ? req.query.tab : 'announcements';
    const actor = req.actor.UserID;
    const [course] = await db.courseGroups(actor, group);
    if (!enrolled(course)) throw new InputError('Không tìm thấy môn học hoặc nhóm lớp.', 404);

    const rows = await db.courseContent(actor, group, tab);
    if (tab === 'resources') {
      for (const row of rows) row.link = publicLink(row.ResourceURL);
    }
    if (tab === 'assignments') {
      for (const row of rows) {
        const attachments = typeof row.Attachments === 'string' ? JSON.parse(row.Attachments) : row.Attachments;
        row.attachments = (attachments ?? []).map(publicLink).filter(Boolean);
      }
    }
    res.render('course', { title: course.CourseName, course, tab, tabs, rows });
  });

  return router;
}

module.exports = { courseList, courseRoutes };
