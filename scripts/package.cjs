const fs = require('node:fs');
const path = require('node:path');
const esbuild = require('esbuild');
const { name, version, type } = require('../package.json');

// The development loader reads this file inside dist/. npm uses the root manifest.
fs.writeFileSync('dist/package.json', JSON.stringify({
  name, version, type, main: 'src/index.js', types: 'src/index.d.ts'
}, null, 2) + '\n');

// Ship the same framework the development worker uses, including its license notices.
const entry = 'dist/src/index.js';
const result = esbuild.buildSync({
  entryPoints: [entry], tsconfig: 'tsconfig.json', platform: 'node', target: 'node22', format: 'cjs',
  bundle: true, write: false, metafile: true, legalComments: 'eof',
});
const root = '/usr/src/app';
const notices = new Map([['Activepieces 0.95.0', fs.readFileSync(root + '/LICENSE', 'utf8')]]);
for (const input of Object.keys(result.metafile.inputs)) {
  const file = path.resolve(input);
  if (file.startsWith(process.cwd() + '/')) continue;
  if (/^\/usr\/src\/app\/packages\/(pieces\/framework|core\/)/.test(file) &&
      !file.includes('/node_modules/')) continue;
  const match = file.match(/^(.+\/node_modules\/(?:@[^/]+\/)?[^/]+)\//);
  if (!match) throw Error('Unexpected bundled source ' + file);
  const dir = match[1];
  const pkg = require(dir + '/package.json');
  const key = pkg.name + '@' + pkg.version;
  if (notices.has(key)) continue;
  const license = fs.readdirSync(dir).find(f => /^licen[sc]e(\.(md|txt))?$/i.test(f));
  if (!license) throw Error('Missing license for ' + key);
  notices.set(key, fs.readFileSync(path.join(dir, license), 'utf8'));
}
console.log('Bundled components', [...notices.keys()]);
fs.writeFileSync('dist/THIRD_PARTY_NOTICES.txt',
  [...notices].map(([key, text]) => key + '\n\n' + text.trim()).join('\n\n') + '\n');
fs.writeFileSync(entry, result.outputFiles[0].contents);
