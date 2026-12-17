const { test } = require('node:test');
const assert = require('node:assert/strict');
const { createHash } = require('node:crypto');
const { fileFerry } = require('..');
const { shareFile } = require('../dist/src/lib/client');

const file = { filename: 'report.csv', data: Buffer.from('name,qty\na,5\n') };
const token = 'test-token';
const base = 'https://demo.ephemeral-files.appcache.net/v1/files/';
const reservation = {
  objectId: 'report-123', satelliteToken: 'upload-key',
  satelliteUriToUploadParts: base + 'part',
  satelliteUriToCalculateHash: base + 'hash',
  satelliteUriToFinishUpload: base + 'finish',
};
const reply = values => Response.json({ success: true, ...values });

test('the piece validates connections and returns only quota counters', async t => {
  const balance = { remainingStorageByteDays: 0, remainingBandwidthBytes: 5000 };
  t.mock.method(global, 'fetch', async (url, options) => {
    assert.equal(url, 'https://gateway.ephemeral-files.appcache.net/v1/files/quota');
    assert.equal(options.method, 'GET');
    assert.equal(options.headers['X-Api-Key'], token);
    return reply({ ...balance, extra: 'ignored' });
  });
  assert.deepEqual(await fileFerry.auth.validate({ auth: token }), { valid: true });
  const result = await fileFerry.getAction('get_credits').run({ auth: { secret_text: token } });
  assert.deepEqual(result, balance);
});

test('rejects invalid settings before a reservation', async t => {
  const fetch = t.mock.method(global, 'fetch', async () => { throw new Error(); });
  for (const options of [
    ...[0, 366, 1.1, '1'].map(keepForDays => ({ keepForDays })),
    { file: { ...file, data: Buffer.alloc(0) } }, { fileName: '../a' },
    { logoUrl: 'http://example.org/logo' }, { logoUrl: 'https://user@example.org' },
    { password: token }, { directDownload: 'false' },
  ]) await assert.rejects(shareFile(token, { file, ...options }));
  assert.equal(fetch.mock.callCount(), 0);
});

test('uses separate keys and verifies all bytes before finishing', async t => {
  const data = Buffer.alloc(4 * 1024 * 1024 + 17, 42);
  const sha = createHash('sha256').update(data).digest('hex');
  const downloadUrl = base + 'download?id=' + reservation.objectId;
  const parts = [];
  const calls = [];
  t.mock.method(global, 'fetch', async (url, opts) => {
    const op = url.split('/').pop();
    calls.push(op);
    const body = JSON.parse(opts.body);
    assert.equal(opts.redirect, 'error');
    assert.equal(opts.headers['X-Api-Key'], op === 'reserve' ? token : reservation.satelliteToken);
    if (op === 'reserve') {
      assert.deepEqual(body, {
        fileName: 'release.bin', length: data.length, daysToExpire: 365, password: 'demo',
        logoUri: 'https://example.org/logo.svg', whiteLabelId: 'FileFerry',
      });
      return reply(reservation);
    }
    assert.equal(body.objectId, reservation.objectId);
    if (op === 'part') parts.push([body.offset, Buffer.from(body.data, 'base64')]);
    return reply({hash: sha.toUpperCase(), downloadUri: downloadUrl});
  });
  const result = await fileFerry.getAction('share_file').run({
    auth: { secret_text: token },
    propsValue: {file: {...file, data}, fileName: 'release.bin', keepForDays: 365, directDownload: false,
      password: 'demo', logoUrl: 'https://example.org/logo.svg'},
  });
  assert.deepEqual(calls, ['reserve', 'part', 'part', 'hash', 'finish']);
  assert.deepEqual(parts.map(([offset]) => offset), [0, 4194304]);
  assert.deepEqual(Buffer.concat(parts.map(([, chunk]) => chunk)), data);
  assert.deepEqual(result, { downloadUrl, fileName: 'release.bin', fileSize: data.length, keepForDays: 365 });
});

test('leaves blank passwords out and stops on hash mismatch', async t => {
  const fetch = t.mock.method(global, 'fetch', async (url, opts) => {
    if (url.endsWith('/reserve')) {
      assert.deepEqual(JSON.parse(opts.body), {fileName: file.filename, length: file.data.length, daysToExpire: 1});
      return reply(reservation);
    }
    return reply({ hash: 'bad' });
  });
  await assert.rejects(shareFile(token, {file, password: '  '}), /SHA-256/);
  assert.equal(fetch.mock.callCount(), 3);
});

test('never sends a part to an unexpected host', async t => {
  const fetch = t.mock.method(global, 'fetch', async () =>
    reply({...reservation, satelliteUriToUploadParts: 'https://example.org/v1/files/part'}));
  await assert.rejects(shareFile(token, {file}), /destination/);
  assert.equal(fetch.mock.callCount(), 1);
});

test('keeps credentials and server diagnostics out of error messages', async t => {
  t.mock.method(global, 'fetch', async () => new Response('rejected ' + token, {status: 401}));
  const result = await fileFerry.auth.validate({auth: token});
  assert.equal(result.valid, false);
  assert.doesNotMatch(result.error, /test-token/);
});
