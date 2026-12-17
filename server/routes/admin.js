const fs = require('fs');
const path = require('path');
const express = require('express');
const multer = require('multer');
const AdmZip = require('adm-zip');
const { query } = require('../db');
const { requireAuth, requireAdmin } = require('../middleware/auth');

const router = express.Router();

// Protect all admin routes with JWT auth + admin role verification
router.use(requireAuth, requireAdmin);

const VALID_REQUEST_STATUSES = ['pending', 'approved', 'completed', 'rejected'];
const ALLOWED_IMAGE_EXTS = new Set(['.png', '.jpg', '.jpeg', '.webp']);
const MANGA_UPLOADS_DIR = path.join(__dirname, '..', 'uploads', 'manga');
const PDF_UPLOADS_DIR = path.join(__dirname, '..', 'uploads', 'pdfs');

const naturalCollator = new Intl.Collator(undefined, {
  numeric: true,
  sensitivity: 'base'
});

const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: 120 * 1024 * 1024 // 120 MB
  }
});

function parsePositiveInt(value) {
  const num = Number(value);
  return Number.isInteger(num) && num > 0 ? num : null;
}

function parseNonNegativeInt(value, fallback) {
  if (value === undefined || value === null || value === '') return fallback;
  const num = Number(value);
  return Number.isInteger(num) && num >= 0 ? num : null;
}

function parseJsonObject(raw) {
  if (!raw) return {};
  if (typeof raw === 'object' && !Array.isArray(raw)) return raw;
  try {
    const parsed = JSON.parse(String(raw));
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : {};
  } catch (_err) {
    return {};
  }
}

function isHiddenOrMacOsxEntry(entryName) {
  const normalized = String(entryName || '').replace(/\\/g, '/');
  const segments = normalized.split('/').filter(Boolean);
  return segments.some(
    (seg) => seg === '__MACOSX' || seg.startsWith('.') || seg.startsWith('._')
  );
}

/**
 * POST /api/admin/series
 * Add a new series to the ReadRealm catalog.
 */
router.post('/series', async (req, res, next) => {
  try {
    const title = typeof req.body.title === 'string' ? req.body.title.trim() : '';
    const author = typeof req.body.author === 'string' ? req.body.author.trim() : '';
    const synopsis = typeof req.body.synopsis === 'string' ? req.body.synopsis.trim() : '';
    const coverGradient =
      typeof req.body.cover_gradient === 'string' && req.body.cover_gradient.trim()
        ? req.body.cover_gradient.trim()
        : 'linear-gradient(135deg, #0F172A 0%, #312E81 100%)';

    const categoryId = parsePositiveInt(req.body.category_id);
    const subcategoryId = parsePositiveInt(req.body.subcategory_id);
    const rankPosition = Number.isInteger(Number(req.body.rank_position))
      ? Number(req.body.rank_position)
      : 0;
    const rankChange = Number.isInteger(Number(req.body.rank_change))
      ? Number(req.body.rank_change)
      : 0;
    const isTrending = Boolean(req.body.is_trending);
    const isPopular = Boolean(req.body.is_popular);

    if (!title || !author || !synopsis) {
      return res.status(400).json({
        error: 'title, author, and synopsis are required'
      });
    }
    if (!categoryId || !subcategoryId) {
      return res.status(400).json({
        error: 'Valid category_id and subcategory_id are required'
      });
    }

    const subCheck = await query(
      'SELECT id FROM subcategories WHERE id = $1 AND category_id = $2',
      [subcategoryId, categoryId]
    );
    if (subCheck.rows.length === 0) {
      return res.status(400).json({
        error: 'subcategory_id does not exist or does not belong to category_id'
      });
    }

    const insertRes = await query(
      `INSERT INTO series (
         title, author, synopsis, cover_gradient,
         category_id, subcategory_id,
         rank_position, rank_change, is_trending, is_popular
       )
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
       RETURNING *`,
      [
        title,
        author,
        synopsis,
        coverGradient,
        categoryId,
        subcategoryId,
        rankPosition,
        rankChange,
        isTrending,
        isPopular
      ]
    );

    return res.status(201).json({ series: insertRes.rows[0] });
  } catch (err) {
    if (err.code === '23505') {
      return res.status(409).json({ error: 'A series with this title already exists' });
    }
    return next(err);
  }
});

/**
 * POST /api/admin/series/:id/chapters
 * Add a text / rich-text chapter (`content_type = 'text'`) to an existing series.
 */
router.post('/series/:id/chapters', async (req, res, next) => {
  try {
    const seriesId = parsePositiveInt(req.params.id);
    if (!seriesId) {
      return res.status(400).json({ error: 'Invalid series ID' });
    }

    const seriesCheck = await query('SELECT id FROM series WHERE id = $1', [seriesId]);
    if (seriesCheck.rows.length === 0) {
      return res.status(404).json({ error: 'Series not found' });
    }

    const chapterNumber = parsePositiveInt(req.body.chapter_number);
    const title = typeof req.body.title === 'string' ? req.body.title.trim() : '';
    const content = typeof req.body.content === 'string' ? req.body.content.trim() : '';

    if (!chapterNumber) {
      return res.status(400).json({ error: 'chapter_number must be a positive integer' });
    }
    if (!title || !content) {
      return res.status(400).json({ error: 'title and content are required' });
    }

    const defaultCost = chapterNumber <= 3 ? 0 : 5;
    const creditCost = parseNonNegativeInt(req.body.credit_cost, defaultCost);
    if (creditCost === null) {
      return res.status(400).json({ error: 'credit_cost must be a non-negative integer' });
    }

    const displaySettings = parseJsonObject(req.body.display_settings);

    const insertRes = await query(
      `INSERT INTO chapters (
         series_id, chapter_number, title, content, credit_cost,
         content_type, media_pages, pdf_url, pdf_total_pages, display_settings
       )
       VALUES ($1, $2, $3, $4, $5, 'text', '[]'::jsonb, NULL, 0, $6::jsonb)
       RETURNING *`,
      [seriesId, chapterNumber, title, content, creditCost, JSON.stringify(displaySettings)]
    );

    return res.status(201).json({ chapter: insertRes.rows[0] });
  } catch (err) {
    if (err.code === '23505') {
      return res.status(409).json({
        error: 'A chapter with this chapter_number already exists for this series'
      });
    }
    return next(err);
  }
});

/**
 * POST /api/admin/series/:id/chapters/zip
 * Multipart ZIP upload for Manga/Comics image packs (`content_type = 'manga_zip'`).
 * Extracts .png/.jpg/.jpeg/.webp, ignores __MACOSX & hidden files, natural-sorts by filename.
 */
router.post('/series/:id/chapters/zip', upload.single('file'), async (req, res, next) => {
  let createdFolder = null;
  try {
    const seriesId = parsePositiveInt(req.params.id);
    if (!seriesId) {
      return res.status(400).json({ error: 'Invalid series ID' });
    }

    const seriesCheck = await query('SELECT id FROM series WHERE id = $1', [seriesId]);
    if (seriesCheck.rows.length === 0) {
      return res.status(404).json({ error: 'Series not found' });
    }

    if (!req.file || !req.file.buffer) {
      return res.status(400).json({ error: 'A .zip file upload is required' });
    }
    if (!String(req.file.originalname || '').toLowerCase().endsWith('.zip')) {
      return res.status(400).json({ error: 'Uploaded file must be a .zip archive' });
    }

    const chapterNumber = parsePositiveInt(req.body.chapter_number);
    const title = typeof req.body.title === 'string' ? req.body.title.trim() : '';
    if (!chapterNumber) {
      return res.status(400).json({ error: 'chapter_number must be a positive integer' });
    }
    if (!title) {
      return res.status(400).json({ error: 'Chapter title is required' });
    }

    const defaultCost = chapterNumber <= 3 ? 0 : 5;
    const creditCost = parseNonNegativeInt(req.body.credit_cost, defaultCost);
    if (creditCost === null) {
      return res.status(400).json({ error: 'credit_cost must be a non-negative integer' });
    }

    const displaySettings = parseJsonObject(req.body.display_settings);

    // Check duplicate chapter number before extracting to disk
    const dupCheck = await query(
      'SELECT id FROM chapters WHERE series_id = $1 AND chapter_number = $2',
      [seriesId, chapterNumber]
    );
    if (dupCheck.rows.length > 0) {
      return res.status(409).json({
        error: `Chapter ${chapterNumber} already exists for this series`
      });
    }

    let zip;
    try {
      zip = new AdmZip(req.file.buffer);
    } catch (_zipErr) {
      return res.status(400).json({ error: 'Invalid or corrupted ZIP archive' });
    }

    const imageEntries = zip
      .getEntries()
      .filter((entry) => {
        if (entry.isDirectory) return false;
        if (isHiddenOrMacOsxEntry(entry.entryName)) return false;
        const ext = path.extname(entry.entryName).toLowerCase();
        return ALLOWED_IMAGE_EXTS.has(ext);
      })
      .sort((a, b) => {
        const baseA = path.basename(a.entryName);
        const baseB = path.basename(b.entryName);
        return naturalCollator.compare(baseA, baseB);
      });

    if (imageEntries.length === 0) {
      return res.status(400).json({
        error: 'ZIP archive contains no supported images (.png, .jpg, .jpeg, .webp)'
      });
    }

    const folderName = `series-${seriesId}-ch-${chapterNumber}-${Date.now()}`;
    createdFolder = path.join(MANGA_UPLOADS_DIR, folderName);
    fs.mkdirSync(createdFolder, { recursive: true });

    const mediaPages = [];
    for (let i = 0; i < imageEntries.length; i += 1) {
      const entry = imageEntries[i];
      const ext = path.extname(entry.entryName).toLowerCase();
      const safeFile = `${String(i + 1).padStart(3, '0')}${ext}`;
      const destPath = path.join(createdFolder, safeFile);
      fs.writeFileSync(destPath, entry.getData());
      mediaPages.push(`/uploads/manga/${folderName}/${safeFile}`);
    }

    const insertRes = await query(
      `INSERT INTO chapters (
         series_id, chapter_number, title, content, credit_cost,
         content_type, media_pages, pdf_url, pdf_total_pages, display_settings
       )
       VALUES ($1, $2, $3, '', $4, 'manga_zip', $5::jsonb, NULL, 0, $6::jsonb)
       RETURNING *`,
      [
        seriesId,
        chapterNumber,
        title,
        creditCost,
        JSON.stringify(mediaPages),
        JSON.stringify(displaySettings)
      ]
    );

    return res.status(201).json({
      chapter: insertRes.rows[0],
      extracted_pages: mediaPages.length
    });
  } catch (err) {
    if (createdFolder && fs.existsSync(createdFolder)) {
      fs.rmSync(createdFolder, { recursive: true, force: true });
    }
    if (err.code === '23505') {
      return res.status(409).json({
        error: 'A chapter with this chapter_number already exists for this series'
      });
    }
    return next(err);
  }
});

/**
 * POST /api/admin/series/:id/chapters/pdf
 * Multipart Full Book PDF upload (`content_type = 'full_pdf'`, `chapter_number = 0`).
 * Replaces any previous Full Book PDF for the same series cleanly.
 */
router.post('/series/:id/chapters/pdf', upload.single('file'), async (req, res, next) => {
  let writtenPdfPath = null;
  try {
    const seriesId = parsePositiveInt(req.params.id);
    if (!seriesId) {
      return res.status(400).json({ error: 'Invalid series ID' });
    }

    const seriesCheck = await query('SELECT id, title FROM series WHERE id = $1', [seriesId]);
    if (seriesCheck.rows.length === 0) {
      return res.status(404).json({ error: 'Series not found' });
    }

    if (!req.file || !req.file.buffer) {
      return res.status(400).json({ error: 'A .pdf file upload is required' });
    }

    const origName = String(req.file.originalname || '');
    const hasPdfHeader = req.file.buffer.subarray(0, 5).toString('ascii') === '%PDF-';
    if (!origName.toLowerCase().endsWith('.pdf') || !hasPdfHeader) {
      return res.status(400).json({ error: 'Uploaded file must be a valid PDF document' });
    }

    const title =
      typeof req.body.title === 'string' && req.body.title.trim()
        ? req.body.title.trim()
        : seriesCheck.rows[0].title;

    const creditCost = parseNonNegativeInt(req.body.credit_cost, 10);
    if (creditCost === null) {
      return res.status(400).json({ error: 'credit_cost must be a non-negative integer' });
    }

    const pdfTotalPages = parsePositiveInt(req.body.pdf_total_pages) || 1;
    const displaySettings = parseJsonObject(req.body.display_settings);

    // Check if an existing Full Book PDF exists so we can clean up the old file after upsert
    const prevRes = await query(
      "SELECT pdf_url FROM chapters WHERE series_id = $1 AND chapter_number = 0 AND content_type = 'full_pdf'",
      [seriesId]
    );
    const oldPdfUrl = prevRes.rows[0] ? prevRes.rows[0].pdf_url : null;

    fs.mkdirSync(PDF_UPLOADS_DIR, { recursive: true });
    const fileName = `series-${seriesId}-book-${Date.now()}.pdf`;
    writtenPdfPath = path.join(PDF_UPLOADS_DIR, fileName);
    fs.writeFileSync(writtenPdfPath, req.file.buffer);
    const pdfUrl = `/uploads/pdfs/${fileName}`;

    const upsertRes = await query(
      `INSERT INTO chapters (
         series_id, chapter_number, title, content, credit_cost,
         content_type, media_pages, pdf_url, pdf_total_pages, display_settings
       )
       VALUES ($1, 0, $2, '', $3, 'full_pdf', '[]'::jsonb, $4, $5, $6::jsonb)
       ON CONFLICT (series_id, chapter_number)
       DO UPDATE SET
         title = EXCLUDED.title,
         credit_cost = EXCLUDED.credit_cost,
         content_type = 'full_pdf',
         pdf_url = EXCLUDED.pdf_url,
         pdf_total_pages = EXCLUDED.pdf_total_pages,
         display_settings = EXCLUDED.display_settings
       RETURNING *`,
      [seriesId, title, creditCost, pdfUrl, pdfTotalPages, JSON.stringify(displaySettings)]
    );

    // Clean up replaced PDF file on disk if applicable
    if (oldPdfUrl && oldPdfUrl.startsWith('/uploads/pdfs/')) {
      const oldDiskPath = path.join(PDF_UPLOADS_DIR, path.basename(oldPdfUrl));
      if (oldDiskPath !== writtenPdfPath && fs.existsSync(oldDiskPath)) {
        fs.unlink(oldDiskPath, () => {});
      }
    }

    return res.status(201).json({ chapter: upsertRes.rows[0] });
  } catch (err) {
    if (writtenPdfPath && fs.existsSync(writtenPdfPath)) {
      fs.unlinkSync(writtenPdfPath);
    }
    return next(err);
  }
});

/**
 * GET /api/admin/book-requests
 * Lists all user book requests with requester name and email.
 */
router.get('/book-requests', async (req, res, next) => {
  try {
    const statusFilter =
      typeof req.query.status === 'string' ? req.query.status.trim().toLowerCase() : '';

    const params = [];
    let whereClause = '';
    if (statusFilter) {
      if (!VALID_REQUEST_STATUSES.includes(statusFilter)) {
        return res.status(400).json({
          error: `Invalid status filter. Must be one of: ${VALID_REQUEST_STATUSES.join(', ')}`
        });
      }
      params.push(statusFilter);
      whereClause = 'WHERE br.status = $1';
    }

    const result = await query(
      `SELECT
         br.id,
         br.user_id,
         u.name AS requester_name,
         u.email AS requester_email,
         u.subscription_tier AS requester_tier,
         br.title,
         br.category,
         br.author_or_notes,
         br.status,
         br.created_at
       FROM book_requests br
       JOIN users u ON u.id = br.user_id
       ${whereClause}
       ORDER BY br.created_at DESC`,
      params
    );

    return res.json({ requests: result.rows });
  } catch (err) {
    return next(err);
  }
});

/**
 * PATCH /api/admin/book-requests/:id
 * Updates request status (pending, approved, completed, rejected).
 */
router.patch('/book-requests/:id', async (req, res, next) => {
  try {
    const requestId = parsePositiveInt(req.params.id);
    if (!requestId) {
      return res.status(400).json({ error: 'Invalid book request ID' });
    }

    const status = typeof req.body.status === 'string' ? req.body.status.trim().toLowerCase() : '';
    if (!VALID_REQUEST_STATUSES.includes(status)) {
      return res.status(400).json({
        error: `Invalid status. Allowed values: ${VALID_REQUEST_STATUSES.join(', ')}`
      });
    }

    const updateRes = await query(
      `UPDATE book_requests
       SET status = $1
       WHERE id = $2
       RETURNING id, user_id, title, category, author_or_notes, status, created_at`,
      [status, requestId]
    );

    if (updateRes.rows.length === 0) {
      return res.status(404).json({ error: 'Book request not found' });
    }

    return res.json({ request: updateRes.rows[0] });
  } catch (err) {
    return next(err);
  }
});

// Handle Multer upload errors gracefully
router.use((err, _req, res, next) => {
  if (err && err.name === 'MulterError') {
    if (err.code === 'LIMIT_FILE_SIZE') {
      return res.status(413).json({ error: 'Uploaded file exceeds the 120 MB limit' });
    }
    return res.status(400).json({ error: err.message });
  }
  return next(err);
});

module.exports = router;
