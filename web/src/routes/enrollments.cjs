const { Router } = require('express');
const { allow } = require('./auth.cjs');
const { integer, status, text, statuses } = require('../input.cjs');

function enrollmentRoutes(db) {
  const router = Router();
  router.get('/enrollments', allow('ADMIN', 'STUDENT'), async (req, res) => {
    const admin = req.actor.RoleName === 'ADMIN';
    const searched = admin && req.query.search === '1';
    const q = {
      section: integer(req.query.section, 'Mã lớp', { optional: true }),
      keyword: text(req.query.keyword, 'Tên hoặc MSSV'), status: status(req.query.status, true),
      sort: ['az', 'za'].includes(req.query.sort) ? req.query.sort : 'sql'
    };
    const rows = searched ? await db.findEnrollments(q.section, q.keyword, q.status) : [];
    if (q.sort !== 'sql') rows.sort((a, b) =>
      String(a.FullName).localeCompare(String(b.FullName), 'vi') * (q.sort === 'az' ? 1 : -1) || a.EnrollmentID - b.EnrollmentID);
    res.render('enrollments', { title: 'Ghi danh', admin, rows, searched, q, statuses });
  });
  router.post('/enrollments', allow('ADMIN', 'STUDENT'), async (req, res) => {
    const actor = req.actor;
    const student = actor.RoleName === 'STUDENT' ? actor.UserID : integer(req.body.student, 'Mã sinh viên');
    await db.insertEnrollment(actor.UserID, student, integer(req.body.group, 'Mã nhóm'));
    res.redirect(303, actor.RoleName === 'ADMIN' ? '/enrollments?search=1' : '/assignments');
  });
  router.post('/enrollments/:id/update', allow('ADMIN'), async (req, res) => {
    await db.updateEnrollment(req.actor.UserID, integer(req.params.id, 'Mã ghi danh'), status(req.body.status));
    res.redirect(303, '/enrollments?search=1');
  });
  router.post('/enrollments/:id/delete', allow('ADMIN'), async (req, res) => {
    await db.deleteEnrollment(req.actor.UserID, integer(req.params.id, 'Mã ghi danh'));
    res.redirect(303, '/enrollments?search=1');
  });
  // T11/TV02: Các route GET/POST nối trực tiếp tới sp_SearchEnrollments và sp_Enrollment_Insert/Update/Delete; đối chiếu DB ở TC38.
  return router;
}
module.exports = { enrollmentRoutes };
