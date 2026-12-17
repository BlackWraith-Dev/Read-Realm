const fs = require('fs');
const path = require('path');
const express = require('express');
const PDFDocument = require('pdfkit');
const { query, withTransaction } = require('../db');
const { requireAuth, optionalAuth } = require('../middleware/auth');

const router = express.Router();

const UPLOADS_ROOT = path.join(__dirname, '..', 'uploads');
const PDFKIT_IMAGE_EXTS = new Set(['.png', '.jpg', '.jpeg']);

function parsePositiveInt(value) {
  const num = Number(value);
  return Number.isInteger(num) && num > 0 ? num : null;
}

function slugifyFilename(str) {
  return String(str || 'readrealm-chapter')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 72) || 'readrealm-chapter';
}

/**
 * Determines whether a chapter is free by default (Ch 1–3 for standard chapters, or credit_cost === 0).
 * Full Book PDFs (chapter_number = 0, content_type = 'full_pdf') are NOT auto-free unless credit_cost === 0.
 */
function isChapterFree(chapter) {
  if (chapter.credit_cost === 0) return true;
  if (chapter.content_type === 'full_pdf') return false;
  return chapter.chapter_number >= 1 && chapter.chapter_number <= 3;
}

/**
 * Checks whether a user (or guest when user is null) has full unlocked access to a chapter.
 */
async function hasChapterAccess(chapter, user) {
  if (isChapterFree(chapter)) {
    return true;
  }
  if (!user) {
    return false;
  }
  if (user.subscription_tier === 'unlimited') {
    return true;
  }
  const unlockRes = await query(
    'SELECT 1 FROM unlocked_chapters WHERE user_id = $1 AND chapter_id = $2',
    [user.id, chapter.id]
  );
  return unlockRes.rows.length > 0;
}

/**
 * Strips HTML markup cleanly into readable plain-text paragraphs for PDFKit export.
 */
function htmlToPlainParagraphs(rawContent) {
  const str = String(rawContent || '');
  const withBreaks = str
    .replace(/<\s*br\s*\/?>/gi, '\n')
    .replace(/<\/\s*(p|div|h1|h2|h3|h4|li|blockquote|hr)\s*>/gi, '\n\n')
    .replace(/<\s*li[^>]*>/gi, '• ')
    .replace(/<[^>]+>/g, '')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'");

  return withBreaks
    .split(/\n\s*\n/)
    .map((p) => p.replace(/[ \t]+/g, ' ').trim())
    .filter(Boolean);
}

/**
 * Safely resolves an `/uploads/...` URL into an absolute path inside UPLOADS_ROOT.
 */
function resolveUploadDiskPath(uploadUrl) {
  if (!uploadUrl || typeof uploadUrl !== 'string' || !uploadUrl.startsWith('/uploads/')) {
    return null;
  }
  const rel = uploadUrl.slice('/uploads/'.length).replace(/^\/+/, '');
  const abs = path.resolve(UPLOADS_ROOT, rel);
  if (!abs.startsWith(UPLOADS_ROOT)) {
    return null;
  }
  return abs;
}

/**
 * GET /api/categories
 * Returns all top-level categories with nested subcategories arrays.
 */
router.get('/categories', async (_req, res, next) => {
  try {
    const [catRes, subRes] = await Promise.all([
      query('SELECT id, name, slug FROM categories ORDER BY id ASC'),
      query('SELECT id, category_id, name, slug FROM subcategories ORDER BY id ASC')
    ]);

    const subsByCategory = new Map();
    for (const sub of subRes.rows) {
      if (!subsByCategory.has(sub.category_id)) {
        subsByCategory.set(sub.category_id, []);
      }
      subsByCategory.get(sub.category_id).push(sub);
    }

    const categories = catRes.rows.map((cat) => ({
      ...cat,
      subcategories: subsByCategory.get(cat.id) || []
    }));

    return res.json({ categories });
  } catch (err) {
    return next(err);
  }
});

/**
 * GET /api/series
 * Supports query filters: category, subcategory, search, sort ('trending' | 'popular').
 */
router.get('/series', async (req, res, next) => {
  try {
    const conditions = [];
    const params = [];

    const categoryParam =
      typeof req.query.category === 'string' ? req.query.category.trim() : '';
    const subcategoryParam =
      typeof req.query.subcategory === 'string' ? req.query.subcategory.trim() : '';
    const searchParam =
      typeof req.query.search === 'string' ? req.query.search.trim() : '';
    const sortParam =
      typeof req.query.sort === 'string' ? req.query.sort.trim().toLowerCase() : '';

    if (categoryParam && categoryParam.toLowerCase() !== 'all') {
      const catId = parsePositiveInt(categoryParam);
      if (catId) {
        params.push(catId);
        conditions.push(`c.id = $${params.length}`);
      } else {
        params.push(categoryParam.toLowerCase());
        conditions.push(
          `(LOWER(c.slug) = $${params.length} OR LOWER(c.name) = $${params.length})`
        );
      }
    }

    if (subcategoryParam && subcategoryParam.toLowerCase() !== 'all') {
      const subId = parsePositiveInt(subcategoryParam);
      if (subId) {
        params.push(subId);
        conditions.push(`sc.id = $${params.length}`);
      } else {
        params.push(subcategoryParam.toLowerCase());
        conditions.push(
          `(LOWER(sc.slug) = $${params.length} OR LOWER(sc.name) = $${params.length})`
        );
      }
    }

    if (searchParam) {
      params.push(`%${searchParam}%`);
      const idx = params.length;
      conditions.push(
        `(s.title ILIKE $${idx} OR s.author ILIKE $${idx} OR s.synopsis ILIKE $${idx} OR c.name ILIKE $${idx} OR sc.name ILIKE $${idx})`
      );
    }

    const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';

    let orderByClause = 'ORDER BY s.rank_position ASC, s.id ASC';
    if (sortParam === 'trending') {
      orderByClause = 'ORDER BY s.is_trending DESC, s.rank_position ASC, s.rank_change DESC, s.id ASC';
    } else if (sortParam === 'popular') {
      orderByClause = 'ORDER BY s.is_popular DESC, s.rank_position ASC, s.id ASC';
    }

    const sql = `
      SELECT
        s.id,
        s.title,
        s.author,
        s.synopsis,
        s.cover_gradient,
        s.category_id,
        c.name AS category_name,
        c.slug AS category_slug,
        s.subcategory_id,
        sc.name AS subcategory_name,
        sc.slug AS subcategory_slug,
        s.rank_position,
        s.rank_change,
        s.is_trending,
        s.is_popular,
        s.created_at,
        COUNT(ch.id)::int AS chapter_count,
        BOOL_OR(ch.content_type = 'full_pdf') AS has_full_book
      FROM series s
      JOIN categories c ON c.id = s.category_id
      JOIN subcategories sc ON sc.id = s.subcategory_id
      LEFT JOIN chapters ch ON ch.series_id = s.id
      ${whereClause}
      GROUP BY s.id, c.id, sc.id
      ${orderByClause}
    `;

    const result = await query(sql, params);
    const series = result.rows.map((row) => ({
      ...row,
      has_full_book: Boolean(row.has_full_book)
    }));
    return res.json({ series });
  } catch (err) {
    return next(err);
  }
});

/**
 * GET /api/series/:id
 * Returns full series details + chapter list with content_type, pdf_total_pages,
 * display_settings, is_unlocked per chapter, and has_full_book flag.
 */
router.get('/series/:id', optionalAuth, async (req, res, next) => {
  try {
    const seriesId = parsePositiveInt(req.params.id);
    if (!seriesId) {
      return res.status(400).json({ error: 'Invalid series ID' });
    }

    const seriesRes = await query(
      `SELECT
         s.id,
         s.title,
         s.author,
         s.synopsis,
         s.cover_gradient,
         s.category_id,
         c.name AS category_name,
         c.slug AS category_slug,
         s.subcategory_id,
         sc.name AS subcategory_name,
         sc.slug AS subcategory_slug,
         s.rank_position,
         s.rank_change,
         s.is_trending,
         s.is_popular,
         s.created_at
       FROM series s
       JOIN categories c ON c.id = s.category_id
       JOIN subcategories sc ON sc.id = s.subcategory_id
       WHERE s.id = $1`,
      [seriesId]
    );

    const series = seriesRes.rows[0];
    if (!series) {
      return res.status(404).json({ error: 'Series not found' });
    }

    const chaptersRes = await query(
      `SELECT
         id,
         series_id,
         chapter_number,
         title,
         credit_cost,
         content_type,
         pdf_total_pages,
         display_settings,
         jsonb_array_length(COALESCE(media_pages, '[]'::jsonb)) AS media_page_count,
         created_at
       FROM chapters
       WHERE series_id = $1
       ORDER BY chapter_number ASC`,
      [seriesId]
    );

    let unlockedSet = new Set();
    let isBookmarked = false;
    const isUnlimited = Boolean(req.user && req.user.subscription_tier === 'unlimited');

    if (req.user) {
      const [unlocksRes, bookmarkRes] = await Promise.all([
        query(
          `SELECT uc.chapter_id
           FROM unlocked_chapters uc
           JOIN chapters ch ON ch.id = uc.chapter_id
           WHERE uc.user_id = $1 AND ch.series_id = $2`,
          [req.user.id, seriesId]
        ),
        query(
          'SELECT 1 FROM bookmarks WHERE user_id = $1 AND series_id = $2',
          [req.user.id, seriesId]
        )
      ]);
      unlockedSet = new Set(unlocksRes.rows.map((r) => r.chapter_id));
      isBookmarked = bookmarkRes.rows.length > 0;
    }

    const chapters = chaptersRes.rows.map((ch) => {
      const free = isChapterFree(ch);
      const unlocked = free || isUnlimited || unlockedSet.has(ch.id);
      const freePageLimit =
        ch.content_type === 'full_pdf'
          ? Math.max(1, Math.floor((Number(ch.pdf_total_pages) || 1) * 0.3))
          : null;

      return {
        ...ch,
        is_free: free,
        is_unlocked: unlocked,
        free_page_limit: freePageLimit
      };
    });

    const fullBookChapter = chapters.find((ch) => ch.content_type === 'full_pdf') || null;
    const hasFullBook = Boolean(fullBookChapter);

    return res.json({
      series: {
        ...series,
        is_bookmarked: isBookmarked,
        has_full_book: hasFullBook,
        full_book: fullBookChapter,
        chapters
      }
    });
  } catch (err) {
    return next(err);
  }
});

/**
 * GET /api/chapters/:id/read
 * - text & manga_zip: returns content / media_pages + display_settings if unlocked, else 403.
 * - full_pdf: ALWAYS allows opening the reader with pdf_url, pdf_total_pages,
 *   is_unlocked, free_page_limit (30%), and credit_cost.
 */
router.get('/chapters/:id/read', optionalAuth, async (req, res, next) => {
  try {
    const chapterId = parsePositiveInt(req.params.id);
    if (!chapterId) {
      return res.status(400).json({ error: 'Invalid chapter ID' });
    }

    const chapterRes = await query(
      `SELECT
         ch.id,
         ch.series_id,
         ch.chapter_number,
         ch.title,
         ch.content,
         ch.credit_cost,
         ch.content_type,
         ch.media_pages,
         ch.pdf_url,
         ch.pdf_total_pages,
         ch.display_settings,
         ch.created_at,
         s.title AS series_title,
         s.author AS series_author,
         c.name AS category_name,
         sc.name AS subcategory_name
       FROM chapters ch
       JOIN series s ON s.id = ch.series_id
       JOIN categories c ON c.id = s.category_id
       JOIN subcategories sc ON sc.id = s.subcategory_id
       WHERE ch.id = $1`,
      [chapterId]
    );

    const chapter = chapterRes.rows[0];
    if (!chapter) {
      return res.status(404).json({ error: 'Chapter not found' });
    }

    const unlocked = await hasChapterAccess(chapter, req.user);

    // Full Book PDF mode always opens in reader with 30% free preview enforcement
    if (chapter.content_type === 'full_pdf') {
      const totalPages = Math.max(1, Number(chapter.pdf_total_pages) || 1);
      const freePageLimit = Math.max(1, Math.floor(totalPages * 0.3));

      return res.json({
        chapter: {
          id: chapter.id,
          series_id: chapter.series_id,
          series_title: chapter.series_title,
          series_author: chapter.series_author,
          category_name: chapter.category_name,
          subcategory_name: chapter.subcategory_name,
          chapter_number: chapter.chapter_number,
          title: chapter.title,
          content_type: 'full_pdf',
          pdf_url: chapter.pdf_url,
          pdf_total_pages: totalPages,
          display_settings: chapter.display_settings || {},
          is_unlocked: unlocked,
          free_page_limit: freePageLimit,
          credit_cost: chapter.credit_cost,
          prev_chapter_id: null,
          next_chapter_id: null
        }
      });
    }

    // Standard text & manga_zip chapters enforce lock before returning body/media
    if (!unlocked) {
      return res.status(403).json({
        error: 'Chapter locked',
        credit_cost: chapter.credit_cost
      });
    }

    const siblingsRes = await query(
      `SELECT id, chapter_number
       FROM chapters
       WHERE series_id = $1
         AND content_type <> 'full_pdf'
         AND chapter_number IN ($2, $3)`,
      [chapter.series_id, chapter.chapter_number - 1, chapter.chapter_number + 1]
    );

    let prevChapterId = null;
    let nextChapterId = null;
    for (const row of siblingsRes.rows) {
      if (row.chapter_number === chapter.chapter_number - 1) prevChapterId = row.id;
      if (row.chapter_number === chapter.chapter_number + 1) nextChapterId = row.id;
    }

    return res.json({
      chapter: {
        ...chapter,
        is_unlocked: true,
        prev_chapter_id: prevChapterId,
        next_chapter_id: nextChapterId
      }
    });
  } catch (err) {
    return next(err);
  }
});

/**
 * GET /api/chapters/:id/download
 * - full_pdf: requires unlocked access, streams the uploaded PDF file directly.
 * - manga_zip: requires unlocked access, generates a PDF via pdfkit embedding each image page.
 * - text: requires unlocked access, strips HTML cleanly and generates a PDF via pdfkit.
 */
router.get('/chapters/:id/download', optionalAuth, async (req, res, next) => {
  try {
    const chapterId = parsePositiveInt(req.params.id);
    if (!chapterId) {
      return res.status(400).json({ error: 'Invalid chapter ID' });
    }

    const chapterRes = await query(
      `SELECT
         ch.id,
         ch.series_id,
         ch.chapter_number,
         ch.title,
         ch.content,
         ch.credit_cost,
         ch.content_type,
         ch.media_pages,
         ch.pdf_url,
         ch.pdf_total_pages,
         s.title AS series_title,
         s.author AS series_author,
         c.name AS category_name,
         sc.name AS subcategory_name
       FROM chapters ch
       JOIN series s ON s.id = ch.series_id
       JOIN categories c ON c.id = s.category_id
       JOIN subcategories sc ON sc.id = s.subcategory_id
       WHERE ch.id = $1`,
      [chapterId]
    );

    const chapter = chapterRes.rows[0];
    if (!chapter) {
      return res.status(404).json({ error: 'Chapter not found' });
    }

    const allowed = await hasChapterAccess(chapter, req.user);
    if (!allowed) {
      return res.status(403).json({
        error:
          chapter.content_type === 'full_pdf'
            ? 'Unlock the full book to download the PDF'
            : 'Chapter locked',
        credit_cost: chapter.credit_cost
      });
    }

    // Mode A: Full Book PDF — stream the actual uploaded PDF file
    if (chapter.content_type === 'full_pdf') {
      const diskPath = resolveUploadDiskPath(chapter.pdf_url);
      if (!diskPath || !fs.existsSync(diskPath)) {
        return res.status(404).json({ error: 'Uploaded PDF file not found on server' });
      }
      const filename = `${slugifyFilename(chapter.series_title)}-full-book.pdf`;
      res.setHeader('Content-Type', 'application/pdf');
      res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
      const stream = fs.createReadStream(diskPath);
      stream.on('error', (streamErr) => {
        console.error('[ReadRealm PDF] File stream error:', streamErr.message);
        if (!res.headersSent) {
          res.status(500).json({ error: 'Failed to stream PDF file' });
        }
      });
      return stream.pipe(res);
    }

    // Mode B: Manga / Image ZIP — generate PDF embedding extracted pages
    if (chapter.content_type === 'manga_zip') {
      const pages = Array.isArray(chapter.media_pages) ? chapter.media_pages : [];
      const filename = `${slugifyFilename(chapter.series_title)}-chapter-${chapter.chapter_number}.pdf`;
      res.setHeader('Content-Type', 'application/pdf');
      res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);

      const doc = new PDFDocument({
        autoFirstPage: false,
        info: {
          Title: `${chapter.series_title} — Chapter ${chapter.chapter_number}: ${chapter.title}`,
          Author: chapter.series_author,
          Creator: 'ReadRealm Digital Publishing'
        }
      });

      doc.on('error', (pdfErr) => {
        console.error('[ReadRealm Manga PDF] Stream error:', pdfErr.message);
        if (!res.headersSent) {
          res.status(500).json({ error: 'Failed to generate manga chapter PDF' });
        }
      });

      doc.pipe(res);

      let embeddedCount = 0;
      for (const pageUrl of pages) {
        const imgPath = resolveUploadDiskPath(pageUrl);
        if (!imgPath || !fs.existsSync(imgPath)) continue;
        const ext = path.extname(imgPath).toLowerCase();
        if (!PDFKIT_IMAGE_EXTS.has(ext)) continue;

        try {
          doc.addPage({ size: 'LETTER', margin: 24 });
          doc.image(imgPath, 24, 24, {
            fit: [doc.page.width - 48, doc.page.height - 48],
            align: 'center',
            valign: 'center'
          });
          embeddedCount += 1;
        } catch (imgErr) {
          console.warn('[ReadRealm Manga PDF] Skipping image:', pageUrl, imgErr.message);
        }
      }

      if (embeddedCount === 0) {
        doc.addPage({ size: 'LETTER', margin: 64 });
        doc
          .font('Helvetica-Bold')
          .fontSize(16)
          .fillColor('#111827')
          .text(`${chapter.series_title} — Chapter ${chapter.chapter_number}: ${chapter.title}`);
        doc.moveDown(1);
        doc
          .font('Helvetica')
          .fontSize(11)
          .fillColor('#6B7280')
          .text('No embeddable PNG/JPEG pages were found for PDF export. Please read this chapter online.');
      }

      doc.end();
      return;
    }

    // Mode C: Text / Rich-Text — strip HTML cleanly & generate editorial PDF
    const filename = `${slugifyFilename(chapter.series_title)}-chapter-${chapter.chapter_number}.pdf`;
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);

    const doc = new PDFDocument({
      size: 'LETTER',
      margins: { top: 64, bottom: 64, left: 64, right: 64 },
      info: {
        Title: `${chapter.series_title} — Chapter ${chapter.chapter_number}: ${chapter.title}`,
        Author: chapter.series_author,
        Creator: 'ReadRealm Digital Publishing'
      }
    });

    doc.on('error', (pdfErr) => {
      console.error('[ReadRealm PDF] Stream error:', pdfErr.message);
      if (!res.headersSent) {
        res.status(500).json({ error: 'Failed to generate chapter PDF' });
      }
    });

    doc.pipe(res);

    doc
      .font('Helvetica-Bold')
      .fontSize(9)
      .fillColor('#6B7280')
      .text('READREALM DIGITAL EDITION', { characterSpacing: 1.4 });

    doc.moveDown(0.5);

    doc
      .font('Helvetica-Bold')
      .fontSize(20)
      .fillColor('#111827')
      .text(chapter.series_title);

    doc.moveDown(0.25);

    doc
      .font('Helvetica-Bold')
      .fontSize(13)
      .fillColor('#312E81')
      .text(`Chapter ${chapter.chapter_number}: ${chapter.title}`);

    doc.moveDown(0.35);

    doc
      .font('Helvetica')
      .fontSize(10)
      .fillColor('#6B7280')
      .text(
        `By ${chapter.series_author}  •  ${chapter.category_name} (${chapter.subcategory_name})`
      );

    doc.moveDown(0.8);

    const ruleY = doc.y;
    doc
      .moveTo(64, ruleY)
      .lineTo(doc.page.width - 64, ruleY)
      .lineWidth(0.8)
      .strokeColor('#E5E7EB')
      .stroke();

    doc.moveDown(1.2);

    const paragraphs = htmlToPlainParagraphs(chapter.content);
    doc.font('Times-Roman').fontSize(12).fillColor('#1F2937');
    paragraphs.forEach((para, idx) => {
      doc.text(para, {
        align: 'left',
        lineGap: 5
      });
      if (idx < paragraphs.length - 1) {
        doc.moveDown(0.85);
      }
    });

    doc.moveDown(2);
    doc
      .font('Helvetica')
      .fontSize(8.5)
      .fillColor('#9CA3AF')
      .text('Downloaded from ReadRealm — For personal reading and study use only.', {
        align: 'center'
      });

    doc.end();
  } catch (err) {
    return next(err);
  }
});

/**
 * POST /api/chapters/:id/unlock
 * Transactional chapter/full-book unlock using FOR UPDATE lock on users.
 */
router.post('/chapters/:id/unlock', requireAuth, async (req, res, next) => {
  try {
    const chapterId = parsePositiveInt(req.params.id);
    if (!chapterId) {
      return res.status(400).json({ error: 'Invalid chapter ID' });
    }

    const txResult = await withTransaction(async (client) => {
      const chRes = await client.query(
        'SELECT id, series_id, chapter_number, title, credit_cost, content_type FROM chapters WHERE id = $1',
        [chapterId]
      );
      const chapter = chRes.rows[0];
      if (!chapter) {
        return { status: 404, body: { error: 'Chapter not found' } };
      }

      const userRes = await client.query(
        'SELECT id, subscription_tier, credits FROM users WHERE id = $1 FOR UPDATE',
        [req.user.id]
      );
      const user = userRes.rows[0];

      // Already free chapter (respects full_pdf requiring credits!)
      if (isChapterFree(chapter)) {
        return {
          status: 200,
          body: {
            unlocked: true,
            already_unlocked: true,
            cost_paid: 0,
            credits: user.credits
          }
        };
      }

      // Already unlocked by this user
      const existingUnlock = await client.query(
        'SELECT 1 FROM unlocked_chapters WHERE user_id = $1 AND chapter_id = $2',
        [user.id, chapter.id]
      );
      if (existingUnlock.rows.length > 0) {
        return {
          status: 200,
          body: {
            unlocked: true,
            already_unlocked: true,
            cost_paid: 0,
            credits: user.credits
          }
        };
      }

      // Unlimited subscribers unlock at 0 credit cost
      if (user.subscription_tier === 'unlimited') {
        await client.query(
          `INSERT INTO unlocked_chapters (user_id, chapter_id)
           VALUES ($1, $2)
           ON CONFLICT (user_id, chapter_id) DO NOTHING`,
          [user.id, chapter.id]
        );
        return {
          status: 200,
          body: {
            unlocked: true,
            cost_paid: 0,
            free_via_unlimited: true,
            credits: user.credits
          }
        };
      }

      // Verify sufficient credits
      if (user.credits < chapter.credit_cost) {
        return {
          status: 400,
          body: {
            error: 'Insufficient credits',
            required: chapter.credit_cost,
            credits: user.credits
          }
        };
      }

      const updatedUserRes = await client.query(
        'UPDATE users SET credits = credits - $1 WHERE id = $2 RETURNING credits',
        [chapter.credit_cost, user.id]
      );

      await client.query(
        `INSERT INTO unlocked_chapters (user_id, chapter_id)
         VALUES ($1, $2)
         ON CONFLICT (user_id, chapter_id) DO NOTHING`,
        [user.id, chapter.id]
      );

      return {
        status: 200,
        body: {
          unlocked: true,
          cost_paid: chapter.credit_cost,
          credits: updatedUserRes.rows[0].credits
        }
      };
    });

    return res.status(txResult.status).json(txResult.body);
  } catch (err) {
    return next(err);
  }
});

module.exports = router;
