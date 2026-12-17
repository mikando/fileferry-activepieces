const { randomBytes } = require('node:crypto');
const fs = require('node:fs');
if (!fs.existsSync('.env')) {
  const key = n => randomBytes(n).toString('hex');
  fs.writeFileSync('.env', 'AP_ENCRYPTION_KEY=' + key(16) + '\nAP_JWT_SECRET=' + key(32) + '\n', { flag: 'wx', mode: 0o600 });
}
