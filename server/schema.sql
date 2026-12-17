-- ============================================================================
-- ReadRealm — Relational PostgreSQL Schema (Supabase-Compatible)
-- ============================================================================

CREATE TABLE IF NOT EXISTS users (
  id SERIAL PRIMARY KEY,
  name VARCHAR(120) NOT NULL,
  email VARCHAR(255) UNIQUE NOT NULL,
  password_hash TEXT NOT NULL,
  role VARCHAR(20) NOT NULL DEFAULT 'user',
  subscription_tier VARCHAR(20) NOT NULL DEFAULT 'free',
  credits INTEGER NOT NULL DEFAULT 15,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT users_role_check CHECK (role IN ('user', 'admin')),
  CONSTRAINT users_tier_check CHECK (subscription_tier IN ('free', 'starter', 'pro', 'unlimited')),
  CONSTRAINT users_credits_non_negative CHECK (credits >= 0)
);

CREATE TABLE IF NOT EXISTS categories (
  id SERIAL PRIMARY KEY,
  name VARCHAR(100) UNIQUE NOT NULL,
  slug VARCHAR(100) UNIQUE NOT NULL
);

CREATE TABLE IF NOT EXISTS subcategories (
  id SERIAL PRIMARY KEY,
  category_id INTEGER NOT NULL REFERENCES categories(id) ON DELETE CASCADE,
  name VARCHAR(100) NOT NULL,
  slug VARCHAR(100) NOT NULL,
  CONSTRAINT subcategories_cat_slug_unique UNIQUE (category_id, slug)
);

CREATE TABLE IF NOT EXISTS series (
  id SERIAL PRIMARY KEY,
  title VARCHAR(200) UNIQUE NOT NULL,
  author VARCHAR(160) NOT NULL,
  synopsis TEXT NOT NULL,
  cover_gradient VARCHAR(255) NOT NULL DEFAULT 'linear-gradient(135deg, #0F172A 0%, #312E81 100%)',
  category_id INTEGER NOT NULL REFERENCES categories(id) ON DELETE RESTRICT,
  subcategory_id INTEGER NOT NULL REFERENCES subcategories(id) ON DELETE RESTRICT,
  rank_position INTEGER NOT NULL DEFAULT 0,
  rank_change INTEGER NOT NULL DEFAULT 0,
  is_trending BOOLEAN NOT NULL DEFAULT FALSE,
  is_popular BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS chapters (
  id SERIAL PRIMARY KEY,
  series_id INTEGER NOT NULL REFERENCES series(id) ON DELETE CASCADE,
  chapter_number INTEGER NOT NULL,
  title VARCHAR(220) NOT NULL,
  content TEXT NOT NULL DEFAULT '',
  credit_cost INTEGER NOT NULL DEFAULT 5,
  content_type VARCHAR(20) NOT NULL DEFAULT 'text',
  media_pages JSONB NOT NULL DEFAULT '[]'::jsonb,
  pdf_url TEXT,
  pdf_total_pages INTEGER NOT NULL DEFAULT 0,
  display_settings JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT chapters_series_num_unique UNIQUE (series_id, chapter_number),
  CONSTRAINT chapters_number_positive CHECK (chapter_number >= 0),
  CONSTRAINT chapters_cost_non_negative CHECK (credit_cost >= 0),
  CONSTRAINT chapters_content_type_check CHECK (content_type IN ('text', 'manga_zip', 'full_pdf'))
);

CREATE TABLE IF NOT EXISTS unlocked_chapters (
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  chapter_id INTEGER NOT NULL REFERENCES chapters(id) ON DELETE CASCADE,
  unlocked_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (user_id, chapter_id)
);

CREATE TABLE IF NOT EXISTS bookmarks (
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  series_id INTEGER NOT NULL REFERENCES series(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (user_id, series_id)
);

CREATE TABLE IF NOT EXISTS book_requests (
  id SERIAL PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  title VARCHAR(220) NOT NULL,
  category VARCHAR(100) NOT NULL,
  author_or_notes TEXT DEFAULT '',
  status VARCHAR(20) NOT NULL DEFAULT 'pending',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT book_requests_status_check CHECK (status IN ('pending', 'approved', 'completed', 'rejected'))
);

-- Indexes for fast filtering, sorting, and joins
CREATE INDEX IF NOT EXISTS idx_subcategories_category_id ON subcategories(category_id);
CREATE INDEX IF NOT EXISTS idx_series_category_id ON series(category_id);
CREATE INDEX IF NOT EXISTS idx_series_subcategory_id ON series(subcategory_id);
CREATE INDEX IF NOT EXISTS idx_series_rank_position ON series(rank_position);
CREATE INDEX IF NOT EXISTS idx_chapters_series_id ON chapters(series_id);
CREATE INDEX IF NOT EXISTS idx_unlocked_chapters_user_id ON unlocked_chapters(user_id);
CREATE INDEX IF NOT EXISTS idx_bookmarks_user_id ON bookmarks(user_id);
CREATE INDEX IF NOT EXISTS idx_book_requests_user_id ON book_requests(user_id);
CREATE INDEX IF NOT EXISTS idx_book_requests_status ON book_requests(status);
