const express = require('express');
const { query } = require('../db');
const { requireAuth } = require('../middleware/auth');

const router = express.Router();

// Every route in this router requires an authenticated user
router.use(requireAuth);

const TIER_CREDITS = {
  starter: 50,
  pro: 150,
  unlimited: 0
};

function parsePositiveInt(value) {
  const num = Number(value);
  return Number.isInteger(num) && num > 0 ? num : null;
}

/**
 * GET /api/bookmarks
 * Returns all bookmarked series for the authenticated user.
 */
router.get('/bookmarks', async (req, res, next) => {
  try {
    const result = await query(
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
         b.created_at AS bookmarked_at
       FROM bookmarks b
       JOIN series s ON s.id = b.series_id
       JOIN categories c ON c.id = s.category_id
       JOIN subcategories sc ON sc.id = s.subcategory_id
       WHERE b.user_id = $1
       ORDER BY b.created_at DESC`,
      [req.user.id]
    );

    return res.json({ bookmarks: result.rows });
  } catch (err) {
    return next(err);
  }
});

/**
 * POST /api/bookmarks/:seriesId
 * Toggles a bookmark on/off for the authenticated user.
 */
router.post('/bookmarks/:seriesId', async (req, res, next) => {
  try {
    const seriesId = parsePositiveInt(req.params.seriesId);
    if (!seriesId) {
      return res.status(400).json({ error: 'Invalid series ID' });
    }

    const seriesCheck = await query('SELECT id FROM series WHERE id = $1', [seriesId]);
    if (seriesCheck.rows.length === 0) {
      return res.status(404).json({ error: 'Series not found' });
    }

    const deleted = await query(
      'DELETE FROM bookmarks WHERE user_id = $1 AND series_id = $2 RETURNING series_id',
      [req.user.id, seriesId]
    );

    if (deleted.rows.length > 0) {
      return res.json({ bookmarked: false, series_id: seriesId });
    }

    await query(
      `INSERT INTO bookmarks (user_id, series_id)
       VALUES ($1, $2)
       ON CONFLICT (user_id, series_id) DO NOTHING`,
      [req.user.id, seriesId]
    );

    return res.status(201).json({ bookmarked: true, series_id: seriesId });
  } catch (err) {
    return next(err);
  }
});

/**
 * POST /api/subscriptions/upgrade
 * Accepts { tier: "starter" | "pro" | "unlimited" }, updates subscription_tier,
 * and adds tier credits (starter: +50, pro: +150, unlimited: unlimited access).
 */
router.post('/subscriptions/upgrade', async (req, res, next) => {
  try {
    const tier = typeof req.body.tier === 'string' ? req.body.tier.trim().toLowerCase() : '';
    if (!Object.prototype.hasOwnProperty.call(TIER_CREDITS, tier)) {
      return res.status(400).json({
        error: 'Invalid subscription tier. Choose "starter", "pro", or "unlimited".'
      });
    }

    const creditsAdded = TIER_CREDITS[tier];
    const updateRes = await query(
      `UPDATE users
       SET subscription_tier = $1,
           credits = credits + $2
       WHERE id = $3
       RETURNING id, name, email, role, subscription_tier, credits, created_at`,
      [tier, creditsAdded, req.user.id]
    );

    const updatedUser = updateRes.rows[0];
    return res.json({
      tier: updatedUser.subscription_tier,
      credits_added: creditsAdded,
      unlimited_access: updatedUser.subscription_tier === 'unlimited',
      credits: updatedUser.credits,
      user: updatedUser
    });
  } catch (err) {
    return next(err);
  }
});

/**
 * POST /api/book-requests
 * Strictly gated to Unlimited subscribers (returns 403 otherwise).
 */
router.post('/book-requests', async (req, res, next) => {
  try {
    if (req.user.subscription_tier !== 'unlimited') {
      return res.status(403).json({
        error: 'Unlimited subscription tier is required to submit book requests'
      });
    }

    const title = typeof req.body.title === 'string' ? req.body.title.trim() : '';
    const category = typeof req.body.category === 'string' ? req.body.category.trim() : '';
    const authorOrNotes =
      typeof req.body.author_or_notes === 'string'
        ? req.body.author_or_notes.trim()
        : typeof req.body.authorNotes === 'string'
          ? req.body.authorNotes.trim()
          : '';

    if (!title) {
      return res.status(400).json({ error: 'Book or series title is required' });
    }
    if (!category) {
      return res.status(400).json({ error: 'Category is required' });
    }

    const insertRes = await query(
      `INSERT INTO book_requests (user_id, title, category, author_or_notes, status)
       VALUES ($1, $2, $3, $4, 'pending')
       RETURNING id, user_id, title, category, author_or_notes, status, created_at`,
      [req.user.id, title, category, authorOrNotes]
    );

    return res.status(201).json({ request: insertRes.rows[0] });
  } catch (err) {
    return next(err);
  }
});

/**
 * GET /api/book-requests/my
 * Returns the authenticated user's submitted book requests.
 */
router.get('/book-requests/my', async (req, res, next) => {
  try {
    const result = await query(
      `SELECT id, user_id, title, category, author_or_notes, status, created_at
       FROM book_requests
       WHERE user_id = $1
       ORDER BY created_at DESC`,
      [req.user.id]
    );

    return res.json({ requests: result.rows });
  } catch (err) {
    return next(err);
  }
});

module.exports = router;
