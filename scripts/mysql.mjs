import { spawn, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
export const root = fileURLToPath(new URL('../', import.meta.url));

// Mặc định dùng Compose. LMS_MYSQL_DEFAULTS cho phép chạy cùng suite trên MySQL cục bộ của nhóm.
export function mysql(sql) {
  const clientOptions = ['--database=lms','--default-character-set=utf8mb4','--batch','--raw','--skip-column-names'];
  const dockerCommand = 'MYSQL_PWD="$MYSQL_ROOT_PASSWORD" exec mysql --protocol=socket --user=root ' + clientOptions.join(' ');
  const native = process.env.LMS_MYSQL_DEFAULTS;
  const binary = native ? (process.env.LMS_MYSQL_BIN || 'mysql') : 'docker';
  const args = native ? ['--defaults-file=' + native, ...clientOptions] : ['compose','exec','-T','db','sh','-c',dockerCommand];
  const p = spawnSync(binary, args, {
    cwd: root, input: sql.endsWith('\n') ? sql : sql + '\n', encoding: 'utf8', maxBuffer: 8 * 1024 * 1024
  });
  if (p.error) throw new Error('Không gọi được ' + binary + ': ' + p.error.message);
  if (p.status !== 0) throw new Error((p.stderr || p.stdout || 'MySQL đã dừng.').trim());
  return p.stdout.replace(/\r?\n$/, '');
}
export function queryRows(sql) {
  const result = mysql(sql);
  return result ? result.split(/\r?\n/).map(line => line.split('\t')) : [];
}

// Bản bất đồng bộ cho ca tranh chấp (hai kết nối chạy song song). Không ném lỗi: trả {status, stdout, stderr}.
export function mysqlAsync(sql) {
  const clientOptions = ['--database=lms','--default-character-set=utf8mb4','--batch','--raw','--skip-column-names'];
  const dockerCommand = 'MYSQL_PWD="$MYSQL_ROOT_PASSWORD" exec mysql --protocol=socket --user=root ' + clientOptions.join(' ');
  const native = process.env.LMS_MYSQL_DEFAULTS;
  const binary = native ? (process.env.LMS_MYSQL_BIN || 'mysql') : 'docker';
  const args = native ? ['--defaults-file=' + native, ...clientOptions] : ['compose','exec','-T','db','sh','-c',dockerCommand];
  return new Promise(resolve => {
    const child = spawn(binary, args, { cwd: root });
    let stdout = '', stderr = '';
    child.stdout.on('data', d => { stdout += d; });
    child.stderr.on('data', d => { stderr += d; });
    child.on('error', error => resolve({ status: -1, stdout, stderr: error.message }));
    child.on('close', status => resolve({ status, stdout: stdout.trim(), stderr: stderr.trim() }));
    child.stdin.end(sql.endsWith('\n') ? sql : sql + '\n');
  });
}
