const { randomBytes, scryptSync, scrypt, timingSafeEqual } = require('node:crypto');
const { promisify } = require('node:util');
const derive = promisify(scrypt);

function makeDemoHash(password) {
  const salt = randomBytes(16).toString('hex');
  const key = scryptSync(password, salt, 64).toString('hex');
  return 'scrypt$' + salt + '$' + key;
}

async function verifyPassword(password, stored) {
  if (typeof password !== 'string' || password.length > 256 || !stored) return false;
  const match = /^scrypt\$([0-9a-f]{32})\$([0-9a-f]{128})$/.exec(stored);
  if (!match) return false;
  const actual = await derive(password, match[1], 64);
  return timingSafeEqual(actual, Buffer.from(match[2], 'hex'));
}

module.exports = { makeDemoHash, verifyPassword };
