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
module.exports = { InputError, integer, status, text, score, fileMetadata, statuses };
