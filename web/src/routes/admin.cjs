const { Router } = require('express');
const { allow } = require('./auth.cjs');
const { InputError, integer, text } = require('../input.cjs');
const { makeDemoHash } = require('../password.cjs');

const accountStatuses = ['ACTIVE', 'LOCKED', 'DISABLED'];
const userTypes = ['STUDENT', 'STAFF', 'ADMIN'];
const pick = (value, allowed, label) => {
  if (!allowed.includes(value)) throw new InputError(label + ' không hợp lệ.');
  return value;
};

// T05/TV01 · RB07/RB08. Route chỉ chuyển actor từ session; quyền Admin active được kiểm lại trong sp_Admin_*.
function adminRoutes(db) {
  const router = Router();
  const done = (req, res, message) => { req.session.flash = message; res.redirect(303, '/admin'); };
  router.get('/admin', allow('ADMIN'), (req, res) => {
    const message = req.session.flash || null;
    delete req.session.flash;
    res.render('admin', { title: 'Quản trị tài khoản và môn học', message, accountStatuses, userTypes });
  });
  router.post('/admin/accounts/status', allow('ADMIN'), async (req, res) => {
    const user = integer(req.body.user, 'Mã tài khoản');
    const status = pick(req.body.status, accountStatuses, 'Trạng thái tài khoản');
    await db.setAccountStatus(req.actor.UserID, user, status);
    done(req, res, 'Đã đặt tài khoản #' + user + ' sang trạng thái ' + status + '.');
  });
  router.post('/admin/accounts', allow('ADMIN'), async (req, res) => {
    const type = pick(req.body.type, userTypes, 'Loại tài khoản');
    const email = text(req.body.email, 'Email', 254);
    const name = text(req.body.fullName, 'Họ tên', 120);
    const password = typeof req.body.password === 'string' ? req.body.password : '';
    if (!email || !/^[^@\s]+@[^@\s]+$/.test(email) || !name) throw new InputError('Điền email hợp lệ và họ tên.');
    if (password.length < 8 || password.length > 256) throw new InputError('Mật khẩu phải từ 8 đến 256 ký tự.');
    const faculty = type === 'ADMIN' ? null : integer(req.body.faculty, 'Mã khoa');
    const code = type === 'STUDENT' ? text(req.body.studentCode, 'MSSV', 24) : null;
    const [created] = await db.createUser(req.actor.UserID, type, email, makeDemoHash(password), name, null, faculty, code);
    done(req, res, 'Đã tạo tài khoản ' + type + ' #' + created.UserID + '.');
  });
  router.post('/admin/courses', allow('ADMIN'), async (req, res) => {
    const code = text(req.body.code, 'Mã môn', 20);
    const name = text(req.body.name, 'Tên môn', 160);
    const theory = text(req.body.theory, 'Tên thành phần lý thuyết', 120);
    if (!code || !name || !theory) throw new InputError('Điền mã môn, tên môn và tên thành phần lý thuyết.');
    const credits = integer(req.body.credits, 'Số tín chỉ', { max: 20 });
    const faculty = integer(req.body.faculty, 'Mã khoa');
    const practice = text(req.body.practice, 'Tên thành phần thực hành', 120);
    const [created] = await db.createCourse(req.actor.UserID, code, name, credits, faculty, theory, practice);
    done(req, res, 'Đã tạo môn #' + created.CourseID + ' với thành phần lý thuyết ' + created.TheoryComponentID
      + (created.PracticeComponentID ? ' và thực hành ' + created.PracticeComponentID : '') + '.');
  });
  return router;
}
module.exports = { adminRoutes };
