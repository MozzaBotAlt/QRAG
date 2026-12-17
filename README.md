# QRAG (QR Art Gallery)

A self-guided student art gallery. Visitors scan the entrance QR code to open `/`, follow the tour stops, or scan an individual artwork label. The plain HTML pages remain at `/index.html`, `/upload.html`, `/artwork.html`, and `/admin.html`. Uploads are compressed in the browser, stored as hosted image URLs, and recorded as metadata in Postgres.

## Run the frontend

```bash
pnpm install
pnpm dev
```

The app uses the production artwork backend by default. To override it locally or in Vercel, set `ART_BACKEND_URL` to either the backend base URL or the full artwork endpoint:

```dotenv
ART_BACKEND_URL=https://gapim.onrender.com
```

The app adds `/api/artworks` when only a backend base URL is provided. In Vercel, add an override under **Project Settings → Environment Variables** only if needed, then redeploy. Keep it server-only: do not rename it to `NEXT_PUBLIC_ART_BACKEND_URL`. Both the Next.js pages and the plain HTML pages call the same-origin `/api/artworks` route; that route proxies reads, QR ID lookups, uploads, and updates to Express. This avoids browser-to-Render CORS configuration and keeps the backend URL out of browser code. Locally, restart `pnpm dev` after changing `.env.local`.

## Admin control room

Open `/admin` (or `/admin.html`) and sign in with the QRAG client access code. This uses GAPIM's InfoSiteMRSM manager access-code service, but accepts only the `qrag` client and its `/clients/qrag/` folder. Provision that client using the InfoSiteMRSM owner console or its `provision-client.mjs qrag /clients/qrag/` script, then securely provide its generated code to the gallery manager. Do not reuse another client's code. This replaces the previous `ADMIN_PASSWORD` login; provision the client before deploying the frontend. The browser receives an HTTP-only, same-site cookie; the server validates the manager session with GAPIM on every protected request. The session expires after eight hours in the browser, and client suspension or code rotation revokes it through the existing token-version check.

By default the access-code service is `https://gapim.onrender.com/infositemrsm/`; optionally set the server-only `SIGNAGE_API_BASE` to another InfoSiteMRSM API base for local testing. The GAPIM service needs its existing `DATABASE_URL` and `JWT_SECRET` configuration. Deploy the updated GAPIM backend first so startup adds `tour_order` to the existing artwork table, without replacing existing artwork data.

Admins can update artwork details and assign positive tour stop numbers. Numbered stops appear first in ascending order; unnumbered artworks follow, newest first. Download the entrance QR from the admin panel on the deployed site so it contains the public site URL. Individual artwork labels continue to work and show the next stop. The API returns at most 200 records in tour order; pagination is not yet available. Deletion is not exposed because the backend API has no delete operation. Dark mode is the default, with a shared light/dark preference across the app and static pages.

The camera scanner uses the browser's native `BarcodeDetector` when available and falls back to ZXing for QR and linear barcodes. Browsers require camera access over HTTPS or `localhost`; scanned image frames are not uploaded.

## Backend and Cloudinary

The Express service at `ART_BACKEND_URL` owns database writes and Cloudinary uploads. Configure `DATABASE_URL` and either `CLOUDINARY_URL` or `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, and `CLOUDINARY_API_SECRET` in the backend host's environment (Render for this deployment). Optionally configure `CLOUDINARY_FOLDER`. Never put these credentials in Vercel variables or frontend code.

A ready-to-copy Express/TypeScript backend starter with the Postgres schema, Cloudinary uploads, admin update authorization, and Render setup steps is in [backend-template/README.md](./backend-template/README.md). Set the same random `ADMIN_API_TOKEN` on the backend and `ART_BACKEND_ADMIN_TOKEN` on the frontend so the admin proxy can authenticate updates.

The backend should accept `GET /api/artworks` for a list, `GET /api/artworks?id=<barcode_id>` (or `?barcode_id=...`) for one record, `POST /api/artworks` as multipart fields `title`, `description`, and `image`, and `PUT /api/artworks?id=<barcode_id>` to update metadata and optionally replace `image`. Return JSON records with `barcode_id` (or legacy `qr_id`), `title`, `description`, and `image_url`. The backend uploads image bytes to Cloudinary and returns its hosted `image_url`; the browser displays that URL, while the database stores metadata and image references. The frontend compresses images before sending them through the Next.js proxy, so Cloudinary secrets never reach the user’s browser.

The QR label points to this site's `/artwork.html?id=<barcode_id>` page, not to the Render API. A label generated locally will use the local site origin; generate production labels from the deployed site so they open for users.

The feed returns up to 200 records in tour order as an array. `GET /api/artworks?id=<barcode_id>` (or `?barcode_id=<barcode_id>`) returns one record; the legacy `qr_id` is also accepted. `POST /api/artworks` accepts multipart fields `title`, `description`, and `image`, then returns the saved row with its generated `barcode_id` and legacy `qr_id`. `PUT /api/artworks?id=<barcode_id>` updates any supplied `title`, `description`, or `tour_order` field using JSON or multipart data, and optionally replaces the image with an `image` file. Use a positive integer for `tour_order`, or an empty string or null to clear it. It returns 404 for an unknown ID and 400 for invalid or empty updates. When replacing an image, the previous Cloudinary file is removed after the database update succeeds.

### Artwork identification code format

Each artwork has a database-generated UUID `barcode_id`. The printed Code 128 barcode contains this text:

```text
ARTWORK:<barcode_id>
```

For example:

```text
ARTWORK:7d3b6b89-9d6d-4c28-9c52-6f74c9151d32
```

The scanner removes the `ARTWORK:` prefix and requests `GET /api/artworks?id=7d3b6b89-9d6d-4c28-9c52-6f74c9151d32`. The QR code on the same label encodes the viewer URL, `https://<your-site>/artwork.html?id=<barcode_id>`, so a phone's built-in QR scanner can open the artwork directly. The browser camera scanner supports Code 128 with its native detector or ZXing fallback.

Image bytes go to Cloudinary; only `image_url`, its Cloudinary public ID, and artwork metadata are stored in Postgres. Never expose database or Cloudinary secrets in frontend code.

The upload page downsizes images to at most 1800 pixels and JPEG quality 0.82 before sending them. QR and Code 128 labels are generated in the browser using qrcodejs and JsBarcode from public CDNs; both can be printed, and each code can be downloaded.
