const { Router } = require('express');
const { allow } = require('./auth.cjs');
const { InputError, integer, text, requiredText, score, sqlDate, sqlDateTime, publicLink } = require('../input.cjs');

const tabs = new Map([
  ['announcements', 'Thông báo'],
  ['resources', 'Tài liệu'],
  ['quiz', 'Quiz'],
  ['assignments', 'Bài tập'],
  ['submissions', 'Bài nộp']
]);
const types = { DOCUMENT: 'Tài liệu', SLIDES: 'Slide', VIDEO: 'Video', LINK: 'Liên kết' };
const formSection = req => integer(req.params.section, 'Mã lớp');
const redirect = (res, section, tab) => res.redirect(303, '/teaching/' + section + '?tab=' + tab);

function action(form) {
  const id = integer(form.item, 'Mã bản ghi', { optional: true });
  if (form.intent === 'delete' && id != null) return { id, remove: 1 };
  if (form.intent !== 'save') throw new InputError('Thao tác không hợp lệ.');
  return { id, remove: 0 };
}

function teachingRoutes(db) {
  const router = Router();
  const staff = allow('STAFF');
  const editor = allow('STAFF', 'ADMIN');

  router.get('/teaching', staff, async (req, res) => {
    const sections = await db.teachingSections(req.actor.UserID);
    res.render('teaching', { title: 'Lớp tôi giảng dạy', sections });
  });

  router.get('/teaching/:section', editor, async (req, res) => {
    const sectionId = formSection(req);
    const actor = req.actor.UserID;
    const [section] = await db.teachingSections(actor, sectionId);
    if (!section) throw new InputError('Không tìm thấy lớp trong phạm vi phụ trách.', 404);
    const tab = tabs.has(req.query.tab) ? req.query.tab : 'announcements';
    const rows = await db.teachingContent(actor, sectionId, tab);
    if (tab === 'resources') for (const row of rows) row.link = publicLink(row.ResourceURL);
    if (tab === 'assignments') {
      for (const row of rows) {
        const attachments = typeof row.Attachments === 'string' ? JSON.parse(row.Attachments) : row.Attachments;
        row.attachments = (attachments ?? []).map(stored => ({ stored, url: publicLink(stored) }));
      }
    }
    if (tab === 'submissions') {
      for (const row of rows) {
        const files = typeof row.Files === 'string' ? JSON.parse(row.Files) : row.Files;
        row.links = (files ?? []).map(file => ({ name: file.name, url: publicLink(file.url) })).filter(file => file.url);
      }
    }
    res.render('teaching-section', { title: section.CourseName, section, tab, tabs, rows, types });
  });

  router.post('/teaching/:section/announcements', editor, async (req, res) => {
    const section = formSection(req);
    const { id, remove } = action(req.body);
    const title = remove ? null : requiredText(req.body.title, 'Tiêu đề', 180);
    const content = remove ? null : requiredText(req.body.content, 'Nội dung', 5000);
    await db.saveAnnouncement(req.actor.UserID, section, id, title, content, remove);
    redirect(res, section, 'announcements');
  });

  router.post('/teaching/:section/resources', editor, async (req, res) => {
    const section = formSection(req);
    const { id, remove } = action(req.body);
    let title, description, type, url, start, order;
    if (!remove) {
      title = requiredText(req.body.title, 'Tiêu đề', 180);
      description = text(req.body.content, 'Mô tả', 5000);
      type = req.body.type;
      url = publicLink(requiredText(req.body.url, 'Liên kết', 500));
      if (!Object.hasOwn(types, type) || !url || url.length > 500) throw new InputError('Chọn loại tài liệu và nhập URL HTTP hoặc HTTPS hợp lệ.');
      start = sqlDate(req.body.start, 'Ngày mở');
      order = integer(req.body.order, 'Thứ tự', { min: 0 });
    }
    await db.saveResource(req.actor.UserID, section, id, title ?? null, description ?? null, type ?? null,
      url ?? null, start ?? null, order ?? null, remove);
    redirect(res, section, 'resources');
  });

  for (const tab of ['assignments', 'quiz']) {
    router.post('/teaching/:section/' + tab, editor, async (req, res) => {
      const section = formSection(req);
      const { id, remove } = action(req.body);
      const form = req.body;
      const values = remove ? [null, null, null, null, null, null, null, 0] : [
        requiredText(form.title, 'Tiêu đề', 180), text(form.content, 'Mô tả', 5000), score(form.maxScore),
        integer(form.attempts, 'Số lượt', { optional: true }), sqlDateTime(form.open, 'Giờ mở'), sqlDateTime(form.close, 'Giờ đóng'),
        tab === 'quiz' ? integer(form.duration, 'Thời lượng') : null, Number(form.late === '1')
      ];
      await db.saveAssessment(req.actor.UserID, section, id, tab, ...values, remove);
      redirect(res, section, tab);
    });
  }

  router.post('/teaching/:section/attachments', editor, async (req, res) => {
    const section = formSection(req);
    const assignment = integer(req.body.assignment, 'Mã bài tập');
    const oldUrl = text(req.body.oldUrl, 'Liên kết hiện tại', 500);
    const remove = req.body.intent === 'delete';
    if (!remove && req.body.intent !== 'save') throw new InputError('Thao tác không hợp lệ.');
    const url = remove ? null : publicLink(requiredText(req.body.url, 'Liên kết mới', 500));
    if (remove ? !oldUrl : (!url || url.length > 500)) throw new InputError('Nhập URL HTTP hoặc HTTPS hợp lệ.');
    await db.saveAttachment(req.actor.UserID, section, assignment, oldUrl, url);
    redirect(res, section, 'assignments');
  });

  router.post('/teaching/:section/grades', staff, async (req, res) => {
    const section = formSection(req);
    const actor = req.actor.UserID;
    const submission = integer(req.body.submission, 'Mã bài nộp');
    const rows = await db.teachingContent(actor, section, 'submissions');
    if (!rows.some(row => Number(row.SubmissionID) === submission)) throw new InputError('Không tìm thấy bài nộp trong lớp.', 404);
    await db.grade(actor, submission, score(req.body.score), req.body.publish === '1');
    redirect(res, section, 'submissions');
  });

  return router;
}

module.exports = { teachingRoutes };
