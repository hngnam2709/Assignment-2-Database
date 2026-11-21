import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
const root = dirname(dirname(fileURLToPath(import.meta.url)));
const who = (process.argv[2] || '').toUpperCase();
if (who && !/^TV0[1-5]$/.test(who)) { console.error('Dùng TV01, TV02, TV03, TV04 hoặc TV05.'); process.exit(2); }
function list(dir) {
  return readdirSync(dir, { withFileTypes: true }).sort((a,b) => a.name.localeCompare(b.name))
    .flatMap(entry => entry.isDirectory() ? list(join(dir, entry.name)) : [join(dir, entry.name)]);
}
let count = 0;
for (const dir of ['db', 'web/src', 'tests', 'docs']) {
  for (const file of list(join(root,dir)).filter(f => /\.(sql|cjs|mjs|ejs|md)$/.test(f))) {
    readFileSync(file,'utf8').split(/\r?\n/).forEach((line, i) => {
      const match = /TODO\((T\d{2})\/(TV0[1-5])\)\s*(.*)/.exec(line);
      if (match && (!who || match[2] === who)) {
        console.log(relative(root,file) + ':' + (i+1) + '  ' + match[2] + ' · ' + match[1] + '  ' + match[3].trim());
        count++;
      }
    });
  }
}
console.log(count + ' vị trí TODO' + (who ? ' cho '+who : '') + '.');
