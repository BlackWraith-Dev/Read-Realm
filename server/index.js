const fs = require('fs');
const path = require('path');
const express = require('express');
const cors = require('cors');
const dotenv = require('dotenv');

// Load server/.env before importing routes/db
dotenv.config({ path: path.join(__dirname, '.env') });

const { query } = require('./db');
const authRoutes = require('./routes/auth');
const seriesRoutes = require('./routes/series');
const userRoutes = require('./routes/user');
const adminRoutes = require('./routes/admin');

const app = express();
const PORT = Number(process.env.PORT) || 3000;
const FRONTEND_ROOT = path.join(__dirname, '..');
const UPLOADS_ROOT = path.join(__dirname, 'uploads');
const MANGA_UPLOADS_DIR = path.join(UPLOADS_ROOT, 'manga');
const PDF_UPLOADS_DIR = path.join(UPLOADS_ROOT, 'pdfs');

// Ensure upload directories exist on startup
fs.mkdirSync(MANGA_UPLOADS_DIR, { recursive: true });
fs.mkdirSync(PDF_UPLOADS_DIR, { recursive: true });

// Core Middleware
app.use(cors());
app.use(express.json({ limit: '10mb' }));

// Serve uploaded Manga images & Book PDFs statically at /uploads
app.use(
  '/uploads',
  express.static(UPLOADS_ROOT, {
    dotfiles: 'ignore',
    maxAge: '1h'
  })
);

/**
 * Non-destructive startup migration ensuring new multimedia columns exist
 * on existing Supabase chapters tables while keeping seeded rows intact.
 */
async function runStartupMigrations() {
  try {
    await query(`
      ALTER TABLE chapters ADD COLUMN IF NOT EXISTS content_type VARCHAR(20) NOT NULL DEFAULT 'text';
      ALTER TABLE chapters ADD COLUMN IF NOT EXISTS media_pages JSONB NOT NULL DEFAULT '[]'::jsonb;
      ALTER TABLE chapters ADD COLUMN IF NOT EXISTS pdf_url TEXT;
      ALTER TABLE chapters ADD COLUMN IF NOT EXISTS pdf_total_pages INTEGER NOT NULL DEFAULT 0;
      ALTER TABLE chapters ADD COLUMN IF NOT EXISTS display_settings JSONB NOT NULL DEFAULT '{}'::jsonb;
      ALTER TABLE chapters DROP CONSTRAINT IF EXISTS chapters_number_positive;
      ALTER TABLE chapters ADD CONSTRAINT chapters_number_positive CHECK (chapter_number >= 0);
    `);
    console.log('[ReadRealm DB] Startup schema migration verified.');
  } catch (err) {
    console.error('[ReadRealm DB] Startup migration warning:', err.message);
  }
}

// Health Check Endpoint (tests live PostgreSQL connectivity)
app.get('/api/health', async (_req, res) => {
  try {
    await query('SELECT 1');
    return res.json({ status: 'ok', db: 'connected' });
  } catch (err) {
    console.error('[ReadRealm Health] Database check failed:', err.message);
    return res.status(503).json({
      status: 'error',
      db: 'disconnected',
      message: err.message
    });
  }
});

// Mount API Routes
app.use('/api/auth', authRoutes);
app.use('/api', seriesRoutes);
app.use('/api', userRoutes);
app.use('/api/admin', adminRoutes);

// Return JSON 404 for unknown API paths
app.use('/api', (_req, res) => {
  return res.status(404).json({ error: 'API endpoint not found' });
});

// Security Guard: prevent static middleware from serving backend code, dotfiles, or secret text files
app.use((req, res, next) => {
  const decodedPath = decodeURIComponent(req.path || '');
  const lower = decodedPath.toLowerCase();
  const isBlocked =
    lower === '/server' ||
    lower.startsWith('/server/') ||
    lower.includes('/.') ||
    lower.endsWith('.env') ||
    lower.endsWith('.txt') ||
    lower.endsWith('.sql');

  if (isBlocked) {
    return res.status(404).send('Not found');
  }
  return next();
});

// Serve static ReadRealm frontend files from parent directory on the same origin
app.use(express.static(FRONTEND_ROOT, { dotfiles: 'ignore' }));

// Centralized Error Handler
app.use((err, req, res, _next) => {
  console.error(`[ReadRealm Error] ${req.method} ${req.originalUrl}:`, err);

  if (err.type === 'entity.parse.failed') {
    return res.status(400).json({ error: 'Invalid JSON request payload' });
  }

  return res.status(err.status || 500).json({
    error: err.message || 'Internal server error'
  });
});

if (require.main === module) {
  runStartupMigrations().finally(() => {
    app.listen(PORT, () => {
      console.log(`[ReadRealm] Server running at http://localhost:${PORT}`);
      console.log(`[ReadRealm] Health check: http://localhost:${PORT}/api/health`);
    });
  });
}

module.exports = app;
