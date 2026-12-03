'use strict';
/* Entry serverless Vercel. Database: Postgres (DATABASE_URL); foto: Vercel Blob (BLOB_READ_WRITE_TOKEN).
   DATA_DIR hanya dipakai untuk berkas sementara (kunci JWT bila JWT_SECRET tidak diatur). */
process.env.DATA_DIR = process.env.DATA_DIR || '/tmp/rangkulan';
module.exports = require('../server/index.js');
