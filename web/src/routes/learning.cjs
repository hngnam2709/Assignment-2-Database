const { Router } = require('express');
const { allow } = require('./auth.cjs');
const { integer, fileMetadata, score } = require('../input.cjs');

function learningRoutes(db) {
  const router = Router();
  router.get('/assignments', allow('STUDENT'), async (req, res) => {
    const id = req.actor.UserID;
    const assignment = integer(req.query.assignment, 'Mã bài tập', { optional: true });
    const [assignments, history] = await Promise.all([db.assignments(id), db.history(id)]);
    res.render('assignments', { title: 'Bài tập và bài nộp', assignments, history, assignment });
  });
  router.post('/submissions', allow('STUDENT'), async (req, res) => {
    // Gửi liên kết HTTPS và metadata qua hợp đồng T10.
    await db.submit(req.actor.UserID, integer(req.body.assignment, 'Mã bài tập'), fileMetadata(req.body));
    res.redirect(303, '/assignments');
  });
  router.get('/grades', allow('STAFF', 'STUDENT'), async (req, res) => {
    const teacher = req.actor.RoleName === 'STAFF';
    const rows = await (teacher ? db.staffInbox(req.actor.UserID) : db.published(req.actor.UserID));
    res.render('grades', { title: teacher ? 'Chấm bài' : 'Điểm đã công bố', teacher, rows });
  });
  router.post('/grades', allow('STAFF'), async (req, res) => {
    await db.grade(req.actor.UserID, integer(req.body.submission, 'Mã bài nộp'), score(req.body.score), req.body.publish === '1');
    res.redirect(303, '/grades');
  });
  // T28: Actor từ session; procedure chỉ cho chấm lượt SUBMITTED mới nhất.
  return router;
}
module.exports = { learningRoutes };
