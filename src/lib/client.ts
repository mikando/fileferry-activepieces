import { createHash } from 'node:crypto';

const gateway = 'https://gateway.ephemeral-files.appcache.net/v1/files/';
const chunkSize = 4 * 1024 * 1024;
type Json = Record<string, unknown>;

function apiKey(value: unknown): string {
  if (typeof value !== 'string' || !/^[A-Za-z0-9_.-]+$/.test(value.trim())) {
    throw new Error('Enter a valid FileFerry upload token.');
  }
  return value.trim();
}

// Never forward request headers, response bodies or low-level network errors to run history.
async function request(url: string, key: string, operation: string, body?: Json): Promise<Json> {
  let response: Response;
  try {
    response = await fetch(url, {
      method: body ? 'POST' : 'GET',
      redirect: 'error',
      headers: { 'X-Api-Key': key, Accept: 'application/json', ...(body && { 'Content-Type': 'application/json' }) },
      body: body ? JSON.stringify(body) : undefined,
      signal: AbortSignal.timeout(120_000),
    });
  } catch {
    throw new Error(operation + ' failed. Check network access to FileFerry.');
  }
  if (!response.ok) {
    await response.body?.cancel().catch(() => undefined);
    switch (response.status) {
      case 401:
      case 403: throw new Error(operation + ' denied. Check your FileFerry token and permissions.');
      case 402: throw new Error('Insufficient FileFerry credits. Check the Usage screen in FileFerry.');
      case 413: throw new Error('The file exceeds the upload limit.');
      case 429: throw new Error('FileFerry rate limit reached. Try again later.');
      default: throw new Error(operation + ' failed (HTTP ' + response.status + ').');
    }
  }
  const result = await response.json().catch(() => null) as Json | null;
  if (result?.success !== true) throw new Error('FileFerry did not confirm ' + operation + '.');
  return result;
}

export async function getCredits(token: string) {
  const { remainingStorageByteDays, remainingBandwidthBytes } =
    await request(gateway + 'quota', apiKey(token), 'Credit check');
  for (const value of [remainingStorageByteDays, remainingBandwidthBytes]) {
    if (typeof value !== 'number' || !Number.isSafeInteger(value) || value < 0) {
      throw new Error('FileFerry returned an invalid credit balance.');
    }
  }
  return { remainingStorageByteDays, remainingBandwidthBytes };
}

function ticket(result: Json) {
  const { objectId, satelliteToken, satelliteUriToUploadParts: part } = result;
  const allowed = /^https:\/\/[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.ephemeral-files\.appcache\.net\/v1\/files\/part$/;
  if (typeof part !== 'string' || !allowed.test(part) ||
      typeof objectId !== 'string' || !/^[A-Za-z0-9_.-]+$/.test(objectId)) {
    throw new Error('Invalid FileFerry upload destination.');
  }
  const base = part.slice(0, -4);
  if (result.satelliteUriToCalculateHash !== base + 'hash' ||
      result.satelliteUriToFinishUpload !== base + 'finish') {
    throw new Error('Mismatched FileFerry upload endpoints.');
  }
  return { base, objectId, key: apiKey(satelliteToken) };
}

type ShareOptions = {
  file: { filename: string; data: Buffer };
  fileName?: string;
  keepForDays?: number;
  directDownload?: boolean;
  password?: string;
  logoUrl?: string;
};

export async function shareFile(token: string, options: ShareOptions) {
  const { file, keepForDays = 1, directDownload = true } = options;
  const key = apiKey(token);
  if (!Buffer.isBuffer(file?.data) || !file.data.length) throw new Error('Select a non-empty file.');
  const fileName = options.fileName?.trim() || file.filename?.trim();
  if (!fileName || /[\x00-\x1f<>:"/\\|?*]/.test(fileName) || /^\.{1,2}$/.test(fileName)) {
    throw new Error('Provide a file name without a directory or reserved characters.');
  }
  if (!Number.isInteger(keepForDays) || keepForDays < 1 || keepForDays > 365) {
    throw new Error('Keep File for Days must be a whole number from 1 to 365.');
  }
  if (typeof directDownload !== 'boolean') throw new Error('Choose whether to download directly.');
  const password = options.password?.trim() ? options.password : undefined;
  if (password?.trim() === key) throw new Error('Choose a download password different from your upload token.');
  const logoUri = options.logoUrl?.trim() || undefined;
  if (logoUri) {
    const url = URL.canParse(logoUri) ? new URL(logoUri) : null;
    if (!url || url.protocol !== 'https:' || url.username || url.password || /[\s\\]/.test(logoUri)) {
      throw new Error('Enter an absolute HTTPS logo URL without credentials.');
    }
  }
  const length = file.data.length;
  const upload = ticket(await request(gateway + 'reserve', key, 'File reservation', {
    fileName, length, daysToExpire: keepForDays, password, logoUri,
    whiteLabelId: directDownload ? undefined : 'FileFerry',
  }));
  // Only the short-lived upload key can leave the gateway.
  const { base, objectId } = upload;
  const digest = createHash('sha256');
  for (let offset = 0; offset < length; offset += chunkSize) {
    const chunk = file.data.subarray(offset, offset + chunkSize);
    digest.update(chunk);
    await request(base + 'part', upload.key, 'Part upload', {
      objectId, offset, data: chunk.toString('base64'),
    });
  }
  const { hash } = await request(base + 'hash', upload.key, 'Hash verification', { objectId });
  if (typeof hash !== 'string' || hash.toLowerCase() !== digest.digest('hex')) {
    throw new Error('SHA-256 verification failed. The file was not published.');
  }
  const { downloadUri } = await request(base + 'finish', upload.key, 'File publication', { objectId });
  if (downloadUri !== base + 'download?id=' + objectId) {
    throw new Error('FileFerry returned an unexpected download URL.');
  }
  return { downloadUrl: downloadUri, fileName, fileSize: length, keepForDays };
}
