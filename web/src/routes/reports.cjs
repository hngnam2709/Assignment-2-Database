const { Router } = require('express');
const { allow } = require('./auth.cjs');
const { integer } = require('../input.cjs');
function reportRoutes(db) {
  const router = Router();
  router.get('/reports', allow('ADMIN'), async (req, res) => {
    const mode = req.query.mode;
    const data = {
      title: 'Báo cáo lớp', mode,
      q: {
        semester: req.query.semester ?? '',
        section: req.query.section ?? '',
        minimum: req.query.minimum ?? '0',
        enrollment: req.query.enrollment ?? '',
        student: req.query.student ?? ''
      },
      rows: [], value: null
    };
    if (mode === 'sections') {
      const semester = integer(req.query.semester, 'Học kỳ', { optional: true });
      const section = integer(req.query.section, 'Mã lớp', { optional: true });
      const minimum = integer(req.query.minimum || '0', 'Ngưỡng sĩ số', { min: 0 });
      data.q.semester = semester ?? '';
      data.q.section = section ?? '';
      data.q.minimum = minimum;
      data.rows = await db.sectionProgress(semester, section, minimum);
    }
    if (mode === 'score') {
      const enrollment = integer(req.query.enrollment, 'Mã ghi danh');
      data.q.enrollment = enrollment;
      data.value = await db.avgPublishedScore(enrollment);
    }
    if (mode === 'late') {
      const student = integer(req.query.student, 'Mã sinh viên');
      const section = integer(req.query.section, 'Mã lớp');
      data.q.student = student;
      data.q.section = section;
      data.value = await db.lateSubmissionRate(student, section);
    }
    res.render('reports', data);
  });
  return router;
}
module.exports = { reportRoutes };
