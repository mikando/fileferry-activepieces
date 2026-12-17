import { createAction, createPiece, PieceAuth, Property, PieceCategory } from '@activepieces/pieces-framework';
import { getCredits, shareFile } from './lib/client';

const auth = PieceAuth.SecretText({
  displayName: 'Upload Token',
  description: 'In the FileFerry app, open Settings → Upload token and copy the token. Use the account that should own the files and pay for usage.',
  required: true,
  async validate({ auth }) {
    try {
      await getCredits(auth);
      return { valid: true };
    } catch (error) {
      return { valid: false, error: error instanceof Error ? error.message : 'Could not verify FileFerry access.' };
    }
  },
});

const share = createAction({
  name: 'share_file',
  classification: 'WRITE',
  aiMetadata: { idempotent: false },
  displayName: 'Share File',
  description: 'Upload a file and return a verified, expiring download URL.',
  auth,
  props: {
    file: Property.File({
      displayName: 'File', required: true,
      description: 'Select a file or map a file from an earlier step.',
    }),
    fileName: Property.ShortText({
      displayName: 'File Name', required: false,
      description: 'Override the original name, including the extension, for example report.csv.',
    }),
    keepForDays: Property.Number({
      displayName: 'Keep File for Days', required: true, defaultValue: 1,
      description: 'Choose a whole number from 1 to 365.',
    }),
    directDownload: Property.Checkbox({
      displayName: 'Direct Download', required: true, defaultValue: true,
      description: 'Turn off to show the FileFerry download page. Password protection applies in both modes.',
    }),
    password: Property.ShortText({
      displayName: 'Download Password', required: false,
      description: 'Leave empty for no password. Map a dedicated value. This input can appear in flow history. Never enter your upload token.',
    }),
    logoUrl: Property.ShortText({
      displayName: 'Logo URL', required: false,
      description: 'Public HTTPS image for the download or password page. A direct download may skip the page.',
    }),
  },
  errorHandlingOptions: {
    retryOnFailure: { defaultValue: false }, continueOnFailure: { defaultValue: false },
  },
  outputSchema: { fields: [
    { key: 'downloadUrl', label: 'Download URL', format: 'url' },
    { key: 'fileName', label: 'File Name' },
    { key: 'fileSize', label: 'File Size', format: 'filesize' },
    { key: 'keepForDays', label: 'Keep File for Days', format: 'number' },
  ] },
  async run({ auth, propsValue }) {
    return shareFile(auth.secret_text, propsValue);
  },
});

const credits = createAction({
  name: 'get_credits',
  classification: 'READ',
  aiMetadata: { idempotent: true },
  displayName: 'Get Credits',
  description: 'Check remaining storage and download credits without uploading a file.',
  auth,
  props: {},
  outputSchema: { fields: [
    { key: 'remainingStorageByteDays', label: 'Storage Remaining (byte-days)', format: 'number' },
    { key: 'remainingBandwidthBytes', label: 'Downloads Remaining (bytes)', format: 'number' },
  ] },
  async run({ auth }) {
    return getCredits(auth.secret_text);
  },
});

export const fileFerry = createPiece({
  displayName: 'FileFerry',
  description: 'Share reports and files using temporary download links with optional password protection.',
  logoUrl: 'https://fileferry.tinysmartapps.com/assets/logo.svg',
  authors: ['mikando'],
  categories: [PieceCategory.CONTENT_AND_FILES],
  minimumSupportedRelease: '0.95.0',
  auth, actions: [share, credits], triggers: [],
});
