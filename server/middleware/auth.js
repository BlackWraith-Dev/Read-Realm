const jwt = require('jsonwebtoken');
const { query } = require('../db');

function getJwtSecret() {
  const secret = process.env.JWT_SECRET;
  if (!secret) {
    throw new Error('JWT_SECRET environment variable is not configured.');
  }
  return secret;
}

/**
 * Signs a JWT access token containing the user's id and role.
 * @param {{ id: number, role: string }} user
 * @returns {string}
 */
function signUserToken(user) {
  return jwt.sign(
    { sub: user.id, role: user.role },
    getJwtSecret(),
    { expiresIn: '7d' }
  );
}

/**
 * Extracts a JWT from Authorization Bearer header (or optional query token for downloads).
 */
function extractToken(req, allowQueryFallback) {
  const authHeader = req.headers.authorization || '';
  if (authHeader.startsWith('Bearer ')) {
    const token = authHeader.slice(7).trim();
    if (token) return token;
  }
  if (allowQueryFallback && typeof req.query.token === 'string' && req.query.token.trim()) {
    return req.query.token.trim();
  }
  return null;
}

async function fetchUserById(userId) {
  const result = await query(
    `SELECT id, name, email, role, subscription_tier, credits, created_at
     FROM users
     WHERE id = $1`,
    [userId]
  );
  return result.rows[0] || null;
}

/**
 * Strict JWT authentication middleware.
 * Verifies Bearer token and attaches fresh user row to req.user.
 */
async function requireAuth(req, res, next) {
  try {
    const token = extractToken(req, false);
    if (!token) {
      return res.status(401).json({ error: 'Authentication required' });
    }

    let payload;
    try {
      payload = jwt.verify(token, getJwtSecret());
    } catch (_err) {
      return res.status(401).json({ error: 'Invalid or expired token' });
    }

    const user = await fetchUserById(payload.sub);
    if (!user) {
      return res.status(401).json({ error: 'Account no longer exists' });
    }

    req.user = user;
    return next();
  } catch (err) {
    return next(err);
  }
}

/**
 * Optional JWT authentication middleware.
 * Attaches req.user if a valid token is present; otherwise continues as guest (req.user = null).
 */
async function optionalAuth(req, res, next) {
  try {
    const token = extractToken(req, true);
    if (!token) {
      req.user = null;
      return next();
    }

    try {
      const payload = jwt.verify(token, getJwtSecret());
      req.user = await fetchUserById(payload.sub);
    } catch (_err) {
      req.user = null;
    }

    return next();
  } catch (err) {
    return next(err);
  }
}

/**
 * Role-based authorization middleware ensuring req.user is an admin.
 * Must be placed after requireAuth.
 */
function requireAdmin(req, res, next) {
  if (!req.user) {
    return res.status(401).json({ error: 'Authentication required' });
  }
  if (req.user.role !== 'admin') {
    return res.status(403).json({ error: 'Admin privileges required' });
  }
  return next();
}

module.exports = {
  requireAuth,
  optionalAuth,
  requireAdmin,
  signUserToken
};
