# FileFerry for Activepieces

Share a generated report, a build artifact, or another file with a temporary HTTPS link. The recipient can download the file without an Activepieces account. The FileFerry account that owns the connection pays for storage and downloads.

## Install the community piece

On an Activepieces instance that supports installing community packages, open **Settings → My Pieces → Install Piece**. Choose npm and enter `@tinysmartapps/piece-fileferry`. Use version `1.0.0` for the included example. The minimum supported Activepieces release is 0.95.0. If installation is restricted, ask your platform administrator or use the local example below.

Follow the [FileFerry guide](https://fileferry.tinysmartapps.com/activepieces/) or skip to step 2 below if you already have Activepieces running.

## Try the example locally

You need Docker with Compose v2 and Node.js 22 or later. Start Docker, then run this command in the repository root.

```sh
npm start
```

1. Open [Activepieces](http://127.0.0.1:8095) and create a local account on first use.
2. In your [FileFerry app](https://fileferry.tinysmartapps.com/), go to **Settings → Upload token**. Copy the token from the account that should own the files.
3. Import [Share a build report](examples/share-report.json) into Activepieces.
4. In **Check FileFerry credits**, create a FileFerry connection with your upload token. Select the same connection in **Share report for one day**. Activepieces checks the connection by reading the credit balance.
5. Select **Test Flow**. Open the final step to see the email preview and download URL. Testing creates a real share, uses credits, and sends no email.

The manual trigger starts a credit check. The CSV step builds a three-row report and passes its file URL to **Share File**. The last step prepares an email subject and body. To send an email, add a mail action, select the recipient, and map the preview's `subject` and `body` fields. The example contains no account identifiers, tokens, or live links.

### Share File

| Input | Behavior |
| --- | --- |
| File | Required. Map an earlier step's file or file URL. Activepieces reads the file into memory. A local path on your computer is not a file input. |
| File Name | Optional name including extension. Leave blank to keep the incoming name. |
| Keep File for Days | A whole number from 1 through 365. Defaults to 1. |
| Direct Download | On by default. Turn off to show the FileFerry download page. |
| Download Password | Leave blank to omit password protection. Use a separate password for the recipient. Both download modes enforce it. |
| Logo URL | Optional public HTTPS image URL. A direct download can skip the page that displays the logo. |

The action returns `downloadUrl`, `fileName`, `fileSize` in bytes, and `keepForDays`. Use the data picker to select **Download URL** from the intended Share File step. For the example flow, the expression is `{{step_3.output.downloadUrl}}`.

FileFerry reserves the file, transfers it in chunks of up to 4 MiB, and compares the SHA-256 digest before publishing the link. The account token goes only to the gateway. Transfers use a separate upload ticket. Check **Shared files** in the FileFerry app before retrying a failed run, since another reservation can consume credits. Activepieces memory, file size, and run time limits still apply.

### Get Credits

The action has no inputs beyond the connection. It returns `remainingStorageByteDays` and `remainingBandwidthBytes`. For example, storing 1,000 bytes for three days uses 3,000 byte-days. Read the balance before a large upload or use a condition to stop a flow with insufficient credits. Use **Usage** and **Shared files** in the FileFerry app with the same account to manage credits and existing shares.

## Secrets and local data

- Put the upload token only in the FileFerry connection. Never paste it into a step, a code block, or a flow export.
- **Download Password** is an ordinary action input. A literal value can appear in the flow definition, exports and execution history. Use a dedicated, short-lived value and restrict access to the flow. Anyone who has an unprotected download URL can use it while it is valid.
- This local development instance binds to loopback, runs trusted flows without sandboxing, and stores its database in a named Docker volume. Keep the generated `.env` file private and back it up with that volume. Replacing the encryption key prevents access to existing connections.
- Stop the instance with `docker compose down`. Run `npm start` again to rebuild and restart it with the same data.

## Build and package

The Docker build uses the framework provided by Activepieces 0.95.0, version 0.45.0. The npm package bundles the SDK and its runtime dependencies. See the included third-party notices for their licenses. Docker installs TypeScript in a separate build stage. Local development uses `AP_DEV_PIECES=fileferry` and does not require publishing to a registry.

| Command | Result |
| --- | --- |
| `npm test` | Compile the piece and run offline tests in Docker. |
| `npm run build` | Export the compiled JavaScript and declarations to `dist/`. |
| `npm pack` | Build a self-contained npm tarball. |
| `npm run check:package` | After building, pack and install offline in a temporary folder, then verify the example actions. |
| `npm start` | Create local keys on first use, build the development image and start the instance. |

The package is scoped as `@tinysmartapps/piece-fileferry`. The source exports `fileFerry` from [src/index.ts](src/index.ts). The example expects this package name and version. Importing the JSON alone does not install the piece on a different server.

## License

[MIT](LICENSE) covers the FileFerry piece. Use of the FileFerry service is subject to its [terms](https://fileferry.tinysmartapps.com/terms.html).
