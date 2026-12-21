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

> To deploy your app, you may need to install an [adapter](https://svelte.dev/docs/kit/adapters) for your target environment.

## Media uploads (max 300 MB)

Cloudflare caps request bodies at 100 MB, so the browser splits a file into 10 MiB chunks and sends them through the Worker, which writes them to R2 with the `GH_MEDIA` binding (multipart upload). People and recipes use the same flow (`src/lib/server/multipart.ts`); every call re-checks the session and the manage permission of the person or recipe in the route. No R2 API keys, secrets or bucket CORS rules are needed.

1. `POST /api/{person|recipe}/{id}/media/upload` validates type and size (400 for an empty file, 413 when too large) and starts the upload.
2. `PUT /api/{person|recipe}/{id}/media/upload/part` stores one chunk (`Content-Length` required, length enforced with a `FixedLengthStream`; the local dev server buffers the 10 MiB chunk instead).
3. `POST /api/{person|recipe}/{id}/media/upload/complete` assembles the object and verifies it; anything off is deleted.
4. `DELETE /api/{person|recipe}/{id}/media/upload` aborts the upload (the client calls it on any failure).

Uploads abandoned without an abort (closed tab) are left to the bucket's default lifecycle rule, which discards incomplete multipart uploads after 7 days. Run `wrangler r2 bucket lifecycle list <bucket>` to confirm the rule exists on each bucket.

Limits: 300 MiB per file, 25 MiB for profile pictures and for recipe photos (recipes accept images only; shown to users as 300 MB and 25 MB). Only the content types listed in `src/lib/media/mediaTypes.ts` are accepted, and the stored file extension comes from the content type, not the file name.
