# sv

Everything you need to build a Svelte project, powered by [`sv`](https://github.com/sveltejs/cli).

## Creating a project

If you're seeing this, you've probably already done this step. Congrats!

```bash
# create a new project in the current directory
npx sv create

# create a new project in my-app
npx sv create my-app
```

## Developing

Once you've created a project and installed dependencies with `npm install` (or `pnpm install` or `yarn`), start a development server:

```bash
npm run dev

# or start the server and open the app in a new browser tab
npm run dev -- --open
```

## Building

To create a production version of your app:

```bash
npm run build
```

You can preview the production build with `npm run preview`.

## Deploying

Merging to `main` builds the app and deploys it to the Cloudflare Pages project `generations-heritage`
(`.github/workflows/cloudflare_cd.yml`). It can also be started by hand from the Actions tab.

The Google and Cloudflare Access values are built into the server code, so changing a secret needs a new deploy.
The workflow reads them from the repository secrets `PROD_GOOGLE_CLIENT_ID`, `PROD_GOOGLE_CLIENT_SECRET`,
`PROD_CF_ACCESS_CLIENT_ID` and `PROD_CF_ACCESS_CLIENT_SECRET`.

## Media uploads (max 300 MB)

Cloudflare caps request bodies at 100 MB, so the browser splits a file into 10 MiB chunks and sends them through the Worker, which writes them to R2 with the `GH_MEDIA` binding (multipart upload). People and recipes use the same flow (`src/lib/server/multipart.ts`); every call re-checks the session and the manage permission of the person or recipe in the route. No R2 API keys, secrets or bucket CORS rules are needed.

1. `POST /api/{person|recipe}/{id}/media/upload` validates type and size (400 for an empty file, 413 when too large) and starts the upload.
2. `PUT /api/{person|recipe}/{id}/media/upload/part` stores one chunk (`Content-Length` required, length enforced with a `FixedLengthStream`; the local dev server buffers the 10 MiB chunk instead).
3. `POST /api/{person|recipe}/{id}/media/upload/complete` assembles the object and verifies it; anything off is deleted.
4. `DELETE /api/{person|recipe}/{id}/media/upload` aborts the upload (the client calls it on any failure).

Uploads abandoned without an abort (closed tab) are left to the bucket's lifecycle rule (the default discards incomplete multipart uploads after 7 days; add the 1 day rule below). Run `wrangler r2 bucket lifecycle list <bucket>` to confirm the rule exists on each bucket.

Deleting: a soft delete keeps the media on purpose. A hard delete (`DELETE /api/recipe/{id}/hard-delete`, `DELETE /api/person/{id}/hard-delete`) removes the `recipes/{id}/` or `people/{id}/` objects from R2 after the db-adapter reports success. Cleanup is best-effort (run with `waitUntil` when available, errors are only logged), so a failed cleanup never fails the delete.

Recommended: abort incomplete multipart uploads after 1 day on both buckets from `wrangler.jsonc` (the rule name is the positional argument after the bucket; run once per bucket, `-y` skips the confirmation):

```sh
npx wrangler r2 bucket lifecycle add ghstaging abort-incomplete-multipart --abort-multipart-days 1 -y
npx wrangler r2 bucket lifecycle add generations-heritage abort-incomplete-multipart --abort-multipart-days 1 -y
```

Limits: 300 MiB per file, 25 MiB for profile pictures and for recipe photos (recipes accept images only; shown to users as 300 MB and 25 MB). Only the content types listed in `src/lib/media/mediaTypes.ts` are accepted, and the stored file extension comes from the content type, not the file name.
