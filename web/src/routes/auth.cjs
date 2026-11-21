const { Router } = require('express');
const { randomBytes } = require('node:crypto');
const { InputError, text } = require('../input.cjs');
const { verifyPassword } = require('../password.cjs');

function allow(...roles) {
  return (req, res, next) => {
    if (!req.actor) return res.redirect(303, '/login');
    if (!roles.includes(req.actor.RoleName)) return next(new InputError('Vai trò của bạn không có quyền mở trang này.', 403));
    next();
  };
}
function sessionState(db) {
  return async (req, res, next) => {
    if (!req.session.csrf) req.session.csrf = randomBytes(24).toString('hex');
    res.locals.csrf = req.session.csrf;
    if (req.method === 'POST' && req.body?._csrf !== req.session.csrf) throw new InputError('Phiên biểu mẫu đã hết hạn. Mở lại trang và thử lại.', 403);
    req.actor = req.session.userID ? await db.actor(req.session.userID) : null;
    if (req.session.userID && req.actor?.AccountStatus !== 'ACTIVE') {
      await new Promise((resolve, reject) => req.session.destroy(error => error ? reject(error) : resolve()));
      return res.redirect(303, '/login');
    }
    res.locals.actor = req.actor;
    next();
  };
}
function authRoutes(db) {
  const router = Router();
  router.get('/login', (req, res) => req.actor ? res.redirect('/') : res.render('login', { title: 'Đăng nhập' }));
  router.post('/login', async (req, res) => {
    const email = text(req.body.email, 'Email', 254);
    const row = email ? await db.login(email) : null;
    if (row?.AccountStatus !== 'ACTIVE' || !(await verifyPassword(req.body.password, row.PasswordHash))) {
      throw new InputError('Thông tin đăng nhập không hợp lệ hoặc tài khoản đang bị khóa.', 401);
    }
    await new Promise((resolve, reject) => req.session.regenerate(err => err ? reject(err) : resolve()));
    await db.touchLogin(row.UserID);
    req.session.userID = row.UserID;
    res.redirect(303, '/');
  });
  router.post('/logout', (req, res, next) => req.session.destroy(err => err ? next(err) : res.clearCookie('lms.sid').redirect(303, '/login')));
  // TODO(T05/TV01) Kiểm thử RB01 với hai phiên thật và hoàn thiện quyền quản trị tài khoản/môn.
  return router;
}
module.exports = { authRoutes, sessionState, allow };
