const assert = require('node:assert/strict');
const { execFileSync } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { createRequire } = require('node:module');
const { name, version } = require('../package.json');

const npm = (args, cwd) => execFileSync(process.execPath, [process.env.npm_execpath, ...args], {
  cwd, encoding: 'utf8', env: { ...process.env, NODE_PATH: '' },
});
const [archive] = JSON.parse(npm(['pack', '--ignore-scripts', '--json']));
assert.deepEqual(archive.files.map(f => f.path).sort(), [
  'LICENSE', 'README.md', 'dist/THIRD_PARTY_NOTICES.txt', 'dist/src/index.js',
  'examples/share-report.json', 'package.json',
]);
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'fileferry-install-'));
try {
  fs.writeFileSync(path.join(dir, 'package.json'), '{"private":true}');
  npm(['install', '--offline', '--ignore-scripts', '--no-audit', '--no-fund',
    path.resolve(archive.filename)], dir);
  const load = createRequire(path.join(dir, 'package.json'));
  const { fileFerry } = load(name);
  assert.equal(fileFerry.displayName, 'FileFerry');
  const example = load(name + '/examples/share-report.json');
  const actions = [];
  for (let step = example.flows[0].trigger; step; step = step.nextAction) {
    if (step.settings.pieceName !== name) continue;
    const { actionName, pieceVersion } = step.settings;
    assert.equal(pieceVersion, version);
    assert.equal(typeof fileFerry.getAction(actionName).run, 'function');
    assert.equal(step.settings.input.auth, undefined);
    actions.push(actionName);
  }
  assert.deepEqual(actions, ['get_credits', 'share_file']);
  console.log('Clean offline install passed:', archive.filename, archive.integrity);
} finally {
  fs.rmSync(dir, { recursive: true, force: true });
}
