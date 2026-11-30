# QRAG (QR Art Gallery)

A lightweight student artwork archive. The existing Next.js site remains available at `/`; the plain HTML, CSS, and JavaScript pages are `/index.html`, `/upload.html`, and `/artwork.html`. Uploads are compressed in the browser, stored as hosted image URLs, and recorded as metadata in Postgres.

## Run the frontend

```bash
pnpm install
pnpm dev
```

Set `ART_BACKEND_URL` in `.env.local` to the full Express artwork endpoint, for example `https://your-backend.example.com/api/artworks`. The Next.js `/api/artworks` route proxies gallery reads, QR ID lookups, uploads, and updates, so browser pages use a same-origin API.

The camera scanner uses the browser's native `BarcodeDetector` when available and falls back to ZXing for QR and linear barcodes. Browsers require camera access over HTTPS or `localhost`; scanned image frames are not uploaded.

## Connect an existing Express + Neon backend

1. Apply [`backend/schema.sql`](backend/schema.sql) to the Neon database. It creates a unique `barcode_id` for new rows and backfills existing artwork.
2. Use the existing [`backend/index.js`](backend/index.js) wrapper and mount its router from your Express server. The backend needs `express`, `multer`, `pg`, and `cloudinary` (use existing installed dependencies where available).
3. Configure the Postgres pool and mount the router:

   ```js
   import express from 'express'
   import pg from 'pg'
   import { createQrAGRouter } from './backend/index.js'

   const app = express()
   const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL })
   app.use(express.json({ limit: '1mb' }))
   app.use('/api/artworks', createQrAGRouter({ pool }))
   ```

4. Configure the Express deployment with `DATABASE_URL` and either `CLOUDINARY_URL` or `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, and `CLOUDINARY_API_SECRET`. Optionally set `CLOUDINARY_FOLDER`. Configure the frontend's `ART_BACKEND_URL` to the mounted `/api/artworks` route. --done

The feed returns up to 200 newest records as an array. `GET /api/artworks?id=<barcode_id>` (or `?barcode_id=<barcode_id>`) returns one record; the legacy `qr_id` is also accepted. `POST /api/artworks` accepts multipart fields `title`, `description`, and `image`, then returns the saved row with its generated `barcode_id` and legacy `qr_id`. `PUT /api/artworks?id=<barcode_id>` updates any supplied `title` and/or `description` field using JSON or multipart data, and optionally replaces the image with an `image` file. It returns 404 for an unknown ID and 400 for invalid or empty updates. When replacing an image, the previous Cloudinary file is removed after the database update succeeds.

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
