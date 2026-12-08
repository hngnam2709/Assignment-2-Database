class InputError extends Error {
  constructor(message, status = 422) {
    super(message);
    this.status = status;
  }
}
const statuses = ['ACTIVE', 'WITHDRAWN', 'COMPLETED'];

function integer(value, label, { optional = false, min = 1, max = 4294967295 } = {}) {
  if ((value === undefined || value === null || value === '') && optional) return null;
  if (typeof value !== 'string' || !/^\d+$/.test(value)) throw new InputError(label + ' phải là số nguyên.');
  const number = Number(value);
  if (!Number.isSafeInteger(number) || number < min || number > max) throw new InputError(label + ' ngoài phạm vi hợp lệ.');
  return number;
}

function status(value, optional = false) {
  if ((value == null || value === '') && optional) return null;
  if (!statuses.includes(value)) throw new InputError('Trạng thái ghi danh không hợp lệ.');
  return value;
}

function text(value, label, limit = 120) {
  if (value == null || value === '') return null;
  if (typeof value !== 'string' || value.trim().length > limit) throw new InputError(label + ' quá dài hoặc sai định dạng.');
  return value.trim() || null;
}

function score(value) {
  if (typeof value !== 'string' || !/^\d{1,6}(\.\d{1,2})?$/.test(value)) {
    throw new InputError('Điểm phải từ 0 trở lên và có tối đa hai chữ số thập phân.');
  }
  return value; // mysql2 chuyển tiếp dạng thập phân chính xác tới DECIMAL.
}

function requiredText(value, label, limit) {
  const result = text(value, label, limit);
  if (!result) throw new InputError(label + ' là bắt buộc.');
  return result;
}

function sqlDate(value, label) {
  if (typeof value !== 'string' || !/^[1-9]\d{3}-\d{2}-\d{2}$/.test(value)) throw new InputError(label + ' không hợp lệ.');
  const parsed = new Date(value + 'T00:00:00Z');
  if (!Number.isFinite(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== value) {
    throw new InputError(label + ' không hợp lệ.');
  }
  return value;
}

function sqlDateTime(value, label) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}T(?:[01]\d|2[0-3]):[0-5]\d(?::[0-5]\d)?$/.test(value)) {
    throw new InputError(label + ' phải là ngày giờ UTC hợp lệ.');
  }
  return sqlDate(value.slice(0, 10), label) + ' ' + value.slice(11) + (value.length === 16 ? ':00' : '');
}

function publicLink(value) {
  try {
    const url = new URL(value);
    return ['http:', 'https:'].includes(url.protocol) ? url.href : null;
  } catch {
    return null;
  }
}

function fileMetadata(form) {
  const FileName = text(form.fileName, 'Tên file', 200);
  const FileURL = text(form.fileURL, 'URL file', 500);
  if (!FileName || !FileURL) throw new InputError('Điền tên và liên kết tệp.');
  try {
    if (new URL(FileURL).protocol !== 'https:') throw new Error();
  } catch {
    throw new InputError('Liên kết tệp phải là URL HTTPS hợp lệ.');
  }
  const FileSize = integer(form.fileSize, 'Dung lượng (byte)', { min: 0 });
  return [{ FileName, FileURL, FileSize }];
}
module.exports = { InputError, integer, status, text, requiredText, score, sqlDate, sqlDateTime, publicLink, fileMetadata, statuses };
