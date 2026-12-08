const { Router } = require('express');
const { randomBytes } = require('node:crypto');
const { InputError, text } = require('../input.cjs');
const { verifyPassword, makeDemoHash } = require('../password.cjs');
// Băm giả để thời gian phản hồi không tiết lộ email có tồn tại hay không (RB01/D03).
const DUMMY_HASH = makeDemoHash(randomBytes(12).toString('hex'));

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
  router.get('/login', (req, res) => req.actor
    ? res.redirect(req.actor.RoleName === 'STUDENT' ? '/courses' : '/')
    : res.render('login', { title: 'Đăng nhập' }));
  router.post('/login', async (req, res) => {
    const email = text(req.body.email, 'Email', 254);
    const row = email ? await db.login(email) : null;
    // Luôn băm một lần dù email không tồn tại; kiểm trạng thái sau khi băm. v_Login chỉ có user thuộc đúng một subtype.
    const passwordOk = await verifyPassword(req.body.password, row?.PasswordHash ?? DUMMY_HASH);
    if (!row || row.AccountStatus !== 'ACTIVE' || !passwordOk) {
      throw new InputError('Thông tin đăng nhập không hợp lệ hoặc tài khoản đang bị khóa.', 401);
    }
    await new Promise((resolve, reject) => req.session.regenerate(err => err ? reject(err) : resolve()));
    await db.touchLogin(row.UserID);
    req.session.userID = row.UserID;
    res.redirect(303, row.RoleName === 'STUDENT' ? '/courses' : '/');
  });
  router.post('/logout', (req, res, next) => req.session.destroy(err => err ? next(err) : res.clearCookie('lms.sid').redirect(303, '/login')));
  // T05/TV01 · RB01: mỗi yêu cầu (sessionState) nạp lại actor từ v_Login và hủy phiên nếu không còn ACTIVE, nên phiên cũ của
  // tài khoản vừa bị khóa bị đẩy về /login trước khi tới bất kỳ route ghi nào. Actor luôn lấy từ req.actor, không từ form.
  // RB07/RB08: quyền Admin được kiểm lại trong DB bởi sp_Admin_* (routes/admin.cjs), nên ẩn nút ở giao diện không phải biện pháp bảo vệ duy nhất.
  return router;
}
module.exports = { authRoutes, sessionState, allow };
