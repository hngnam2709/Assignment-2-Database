const express = require('express');
const session = require('express-session');
const path = require('node:path');
const { authRoutes, sessionState, allow } = require('./routes/auth.cjs');
const { enrollmentRoutes } = require('./routes/enrollments.cjs');
const { learningRoutes } = require('./routes/learning.cjs');
const { courseList, courseRoutes } = require('./routes/courses.cjs');
const { teachingRoutes } = require('./routes/teaching.cjs');
const { loadDashboard } = require('./routes/dashboard.cjs');
const { reportRoutes } = require('./routes/reports.cjs');
const { adminRoutes } = require('./routes/admin.cjs');
const { adminDataRoutes } = require('./routes/admin-data.cjs');
const { publicError } = require('./errors.cjs');

function createApp(db, secret) {
  if (!secret) throw new Error('Thiếu SESSION_SECRET. Chạy node scripts/setup.mjs.');
  const app = express();
  app.disable('x-powered-by');
  app.set('view engine', 'ejs');
  app.set('views', path.join(__dirname, 'views'));
  app.use(express.static(path.join(__dirname, '..', 'public')));
  app.get('/health', async (_req, res) => {
    try { await db.health(); res.json({ database: 'up' }); }
    catch { res.status(503).json({ database: 'down' }); }
  });
  app.use(express.urlencoded({ extended: false, limit: '32kb' }));
  app.use(session({ name: 'lms.sid', secret, resave: false, saveUninitialized: false,
    cookie: { httpOnly: true, sameSite: 'lax', maxAge: 2 * 60 * 60 * 1000 } }));
  app.use(sessionState(db), authRoutes(db));
  const listStudentCourses = courseList(db);
  app.get('/', allow('ADMIN', 'STUDENT', 'STAFF'), async (req, res) => {
    if (req.actor.RoleName === 'STUDENT') return listStudentCourses(req, res);
    const dashboard = await loadDashboard(db, req.actor);
    res.render('home', { title: 'Bảng điều khiển', dashboard });
  });
  app.use(courseRoutes(db, listStudentCourses), teachingRoutes(db), enrollmentRoutes(db), learningRoutes(db),
    reportRoutes(db), adminRoutes(db), adminDataRoutes(db));
  app.use((_req, res) => res.status(404).render('error', { title: 'Không tìm thấy', message: 'Đường dẫn không tồn tại.' }));
  app.use((err, _req, res, next) => {
    if (res.headersSent) return next(err);
    const { status, message } = publicError(err);
    if (status === 500) console.error(err.code || err.name, err.message);
    res.status(status).render('error', { title: status === 501 ? 'Chức năng đang chờ thực hiện' : 'Chưa thực hiện được', message });
  });
  return app;
}
module.exports = { createApp };
