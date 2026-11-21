const { Router } = require('express');
const { allow } = require('./auth.cjs');
const { integer } = require('../input.cjs');
function reportRoutes(db) {
  const router = Router();
  router.get('/reports', allow('ADMIN'), async (req, res) => {
    const mode = req.query.mode;
    const data = { title: 'Báo cáo lớp', mode, q: req.query, rows: [], value: null };
    if (mode === 'sections') {
      const semester = integer(req.query.semester, 'Học kỳ', { optional: true });
      const section = integer(req.query.section, 'Mã lớp', { optional: true });
      const minimum = integer(req.query.minimum || '0', 'Ngưỡng sĩ số', { min: 0 });
      data.rows = await db.sectionProgress(semester, section, minimum);
    }
    if (mode === 'score') data.value = await db.avgPublishedScore(integer(req.query.enrollment, 'Mã ghi danh'));
    if (mode === 'late') data.value = await db.lateSubmissionRate(integer(req.query.student, 'Mã sinh viên'), integer(req.query.section, 'Mã lớp'));
    res.render('reports', data);
  });
  // TODO(T17/TV03) Kiểm tham số UI vào đúng WHERE/HAVING trong SQL trên fixture lớp trống và lớp đúng ngưỡng.
  return router;
}
module.exports = { reportRoutes };
