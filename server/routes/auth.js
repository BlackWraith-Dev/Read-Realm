const express = require('express');
const bcrypt = require('bcryptjs');
const { query } = require('../db');
const { requireAuth, signUserToken } = require('../middleware/auth');

const router = express.Router();

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

async function getBookmarkedSeriesIds(userId) {
  const result = await query(
    'SELECT series_id FROM bookmarks WHERE user_id = $1 ORDER BY created_at DESC',
    [userId]
  );
  return result.rows.map((row) => row.series_id);
}

/**
 * POST /api/auth/register
 * Creates a new reader account with 15 starter credits and returns JWT + profile.
 */
router.post('/register', async (req, res, next) => {
  try {
    const name = typeof req.body.name === 'string' ? req.body.name.trim() : '';
    const email = typeof req.body.email === 'string' ? req.body.email.trim().toLowerCase() : '';
    const password = typeof req.body.password === 'string' ? req.body.password : '';

    if (!name || name.length < 2) {
      return res.status(400).json({ error: 'Name must be at least 2 characters long' });
    }
    if (!email || !EMAIL_REGEX.test(email)) {
      return res.status(400).json({ error: 'A valid email address is required' });
    }
    if (!password || password.length < 6) {
      return res.status(400).json({ error: 'Password must be at least 6 characters long' });
    }

    const existing = await query('SELECT id FROM users WHERE email = $1', [email]);
    if (existing.rows.length > 0) {
      return res.status(409).json({ error: 'An account with this email already exists' });
    }

    const passwordHash = await bcrypt.hash(password, 10);
    const insertRes = await query(
      `INSERT INTO users (name, email, password_hash, role, subscription_tier, credits)
       VALUES ($1, $2, $3, 'user', 'free', 15)
       RETURNING id, name, email, role, subscription_tier, credits, created_at`,
      [name, email, passwordHash]
    );

    const user = insertRes.rows[0];
    const token = signUserToken(user);

    return res.status(201).json({
      token,
      user: {
        ...user,
        bookmarked_series_ids: []
      }
    });
  } catch (err) {
    if (err.code === '23505') {
      return res.status(409).json({ error: 'An account with this email already exists' });
    }
    return next(err);
  }
});

/**
 * POST /api/auth/login
 * Validates credentials and returns JWT + user profile.
 */
router.post('/login', async (req, res, next) => {
  try {
    const email = typeof req.body.email === 'string' ? req.body.email.trim().toLowerCase() : '';
    const password = typeof req.body.password === 'string' ? req.body.password : '';

    if (!email || !password) {
      return res.status(400).json({ error: 'Email and password are required' });
    }

    const userRes = await query(
      `SELECT id, name, email, password_hash, role, subscription_tier, credits, created_at
       FROM users
       WHERE email = $1`,
      [email]
    );

    const record = userRes.rows[0];
    if (!record) {
      return res.status(401).json({ error: 'Invalid email or password' });
    }

    const valid = await bcrypt.compare(password, record.password_hash);
    if (!valid) {
      return res.status(401).json({ error: 'Invalid email or password' });
    }

    const bookmarkedSeriesIds = await getBookmarkedSeriesIds(record.id);
    const { password_hash: _ignored, ...safeUser } = record;
    const token = signUserToken(safeUser);

    return res.json({
      token,
      user: {
        ...safeUser,
        bookmarked_series_ids: bookmarkedSeriesIds
      }
    });
  } catch (err) {
    return next(err);
  }
});

/**
 * GET /api/auth/me
 * Returns current authenticated user's profile, credits, tier, role, and bookmarked series IDs.
 */
router.get('/me', requireAuth, async (req, res, next) => {
  try {
    const bookmarkedSeriesIds = await getBookmarkedSeriesIds(req.user.id);
    return res.json({
      user: {
        ...req.user,
        bookmarked_series_ids: bookmarkedSeriesIds
      }
    });
  } catch (err) {
    return next(err);
  }
});

module.exports = router;
