import { randomBytes } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { parseEnv } from 'node:util';
import { resolve } from 'node:path';
import passwordTools from '../web/src/password.cjs';

const root = fileURLToPath(new URL('../', import.meta.url));
const envFile = resolve(root, '.env');
const generated = !existsSync(envFile);
if (generated) {
  const secret = (bytes) => randomBytes(bytes).toString('hex');
  const lines = [
    'DB_ROOT_PASSWORD=' + secret(24), 'DB_PASSWORD=' + secret(24),
    'SESSION_SECRET=' + secret(32), 'DEMO_PASSWORD=' + secret(10),
    'MYSQL_PORT=3307', 'WEB_PORT=3000'
  ];
  writeFileSync(envFile, lines.join('\n') + '\n', { flag: 'wx', mode: 0o600 });
}
const env = parseEnv(readFileSync(envFile, 'utf8'));
for (const name of ['DB_ROOT_PASSWORD', 'DB_PASSWORD', 'SESSION_SECRET', 'DEMO_PASSWORD']) {
  if (!env[name]) throw new Error('Thiếu ' + name + ' trong .env. Điền giá trị và chạy lại.');
}
const accounts = ['admin', 'staff', 'student'];
const statements = accounts.map((name) =>
  "UPDATE UserAccount SET PasswordHash = '" + passwordTools.makeDemoHash(env.DEMO_PASSWORD) +
  "' WHERE Email = '" + name + "@lms.test';");
mkdirSync(resolve(root, 'local'), { recursive: true, mode: 0o700 });
// Chỉ ghi hash của các tài khoản mẫu. File phải đọc được bởi UID mysql trong container.
writeFileSync(resolve(root, 'local/08_demo_accounts.sql'),
  ['USE lms;', ...statements].join('\n') + '\n', { mode: 0o644 });
console.log(generated ? 'Đã tạo .env và bộ tài khoản demo.' : 'Đã giữ .env hiện có và tạo lại file hash demo.');
console.log('Tài khoản: admin@lms.test / staff@lms.test / student@lms.test. Mật khẩu là DEMO_PASSWORD trong .env.');
console.log('Chạy docker compose up --build -d. Mở http://localhost:' + (env.WEB_PORT || 3000));
