/**
 * ReadRealm — Live Backend API Client Layer
 * -----------------------------------------
 * Wraps same-origin `/api/*` endpoints with automatic Bearer JWT handling,
 * clean error normalization, and lightweight client-side preferences
 * (Recently Viewed history & reader font size).
 */

(function (global) {
  'use strict';

  const TOKEN_KEY = 'readrealm_token';
  const RECENTLY_VIEWED_KEY = 'readrealm_recently_viewed_v1';
  const FONT_SIZE_KEY = 'readrealm_font_size_v1';

  const SUBSCRIPTION_TIERS = [
    {
      id: 'starter',
      name: 'Starter',
      price: '$4.99',
      period: '/month',
      creditsGrant: 50,
      unlimited: false,
      tagline: 'Steady monthly credits for casual readers and exam prep.',
      badge: 'Starter',
      highlight: false,
      features: [
        '50 Bonus Credits added immediately',
        'Unlock locked chapters across all 4 categories',
        'Real server-generated chapter PDF downloads',
        'Cloud-synced bookmarks & unlocked library'
      ]
    },
    {
      id: 'pro',
      name: 'Pro',
      price: '$11.99',
      period: '/month',
      creditsGrant: 150,
      unlimited: false,
      tagline: 'Built for avid binge-readers, researchers, and engineers.',
      badge: 'Most Popular',
      highlight: true,
      features: [
        '150 Bonus Credits added immediately',
        'Priority chapter PDF exports via ReadRealm API',
        'Ad-free reading badge & distraction-free mode',
        'Early access to weekly ReadRealm Originals'
      ]
    },
    {
      id: 'unlimited',
      name: 'Unlimited',
      price: '$19.99',
      period: '/month',
      creditsGrant: 0,
      unlimited: true,
      tagline: 'Zero credit limits plus direct access to our curation team.',
      badge: 'All-Access',
      highlight: false,
      features: [
        'Unlimited Credits — unlock every chapter free',
        'Exclusive "Request a Book" curation perk',
        'Unlimited PDF downloads & ad-free badge',
        'VIP early access to upcoming volumes & study guides'
      ]
    }
  ];

  // In-memory session cache hydrated from GET /api/auth/me or login/register
  let currentUser = null;
  let bookmarkedIds = new Set();

  function getToken() {
    try {
      return global.localStorage.getItem(TOKEN_KEY) || '';
    } catch (_err) {
      return '';
    }
  }

  function setToken(token) {
    try {
      if (token) {
        global.localStorage.setItem(TOKEN_KEY, token);
      } else {
        global.localStorage.removeItem(TOKEN_KEY);
      }
    } catch (_err) {
      // Ignore storage write errors in restricted privacy contexts
    }
  }

  function clearSession() {
    setToken('');
    currentUser = null;
    bookmarkedIds = new Set();
  }

  function syncUserCache(user) {
    if (!user) {
      currentUser = null;
      bookmarkedIds = new Set();
      return null;
    }
    currentUser = {
      id: user.id,
      name: user.name,
      email: user.email,
      role: user.role || 'user',
      subscription_tier: user.subscription_tier || 'free',
      credits: typeof user.credits === 'number' ? user.credits : 0,
      created_at: user.created_at || null
    };
    if (Array.isArray(user.bookmarked_series_ids)) {
      bookmarkedIds = new Set(user.bookmarked_series_ids.map((id) => Number(id)));
    }
    return { ...currentUser };
  }

  /**
   * Core API fetch helper: attaches Bearer JWT when present, handles JSON parsing,
   * and throws clean Error instances with `.status` and `.data`.
   */
  async function apiFetch(path, options) {
    const opts = options ? { ...options } : {};
    const headers = new Headers(opts.headers || {});
    const token = getToken();

    if (token && !headers.has('Authorization')) {
      headers.set('Authorization', `Bearer ${token}`);
    }

    if (opts.body !== undefined && !(opts.body instanceof FormData)) {
      if (!headers.has('Content-Type')) {
        headers.set('Content-Type', 'application/json');
      }
      if (typeof opts.body !== 'string') {
        opts.body = JSON.stringify(opts.body);
      }
    }

    opts.headers = headers;

    let response;
    try {
      response = await global.fetch(path, opts);
    } catch (_networkErr) {
      const err = new Error('Unable to reach ReadRealm server. Please check your connection.');
      err.status = 0;
      throw err;
    }

    const contentType = response.headers.get('content-type') || '';
    let payload = null;
    if (contentType.includes('application/json')) {
      try {
        payload = await response.json();
      } catch (_parseErr) {
        payload = null;
      }
    } else {
      const text = await response.text().catch(() => '');
      payload = text ? { message: text } : null;
    }

    if (!response.ok) {
      const message =
        (payload && (payload.error || payload.message)) ||
        `Request failed (${response.status})`;
      const err = new Error(message);
      err.status = response.status;
      err.data = payload;
      throw err;
    }

    return payload;
  }

  /* ------------------------------------------------------------------------
     Authentication Endpoints
     ------------------------------------------------------------------------ */
  async function restoreSession() {
    const token = getToken();
    if (!token) {
      clearSession();
      return null;
    }
    try {
      const data = await apiFetch('/api/auth/me');
      return syncUserCache(data.user);
    } catch (err) {
      if (err.status === 401) {
        clearSession();
      }
      return null;
    }
  }

  async function login({ email, password }) {
    const data = await apiFetch('/api/auth/login', {
      method: 'POST',
      body: { email, password }
    });
    setToken(data.token);
    return syncUserCache(data.user);
  }

  async function register({ name, email, password }) {
    const data = await apiFetch('/api/auth/register', {
      method: 'POST',
      body: { name, email, password }
    });
    setToken(data.token);
    return syncUserCache(data.user);
  }

  function logout() {
    clearSession();
  }

  /* ------------------------------------------------------------------------
     Catalog, Series & Chapters Endpoints
     ------------------------------------------------------------------------ */
  async function getCategories() {
    const data = await apiFetch('/api/categories');
    return Array.isArray(data.categories) ? data.categories : [];
  }

  async function getSeries(params) {
    const query = new URLSearchParams();
    if (params) {
      if (params.category && params.category !== 'all') {
        query.set('category', params.category);
      }
      if (params.subcategory && params.subcategory !== 'all') {
        query.set('subcategory', params.subcategory);
      }
      if (params.search && params.search.trim()) {
        query.set('search', params.search.trim());
      }
      if (params.sort) {
        query.set('sort', params.sort);
      }
    }
    const qs = query.toString();
    const data = await apiFetch('/api/series' + (qs ? `?${qs}` : ''));
    return Array.isArray(data.series) ? data.series : [];
  }

  async function getSeriesById(seriesId) {
    const data = await apiFetch(`/api/series/${encodeURIComponent(seriesId)}`);
    const series = data.series;
    if (series && currentUser) {
      if (series.is_bookmarked) {
        bookmarkedIds.add(Number(series.id));
      } else {
        bookmarkedIds.delete(Number(series.id));
      }
    }
    return series;
  }

  async function readChapter(chapterId) {
    const data = await apiFetch(`/api/chapters/${encodeURIComponent(chapterId)}/read`);
    return data.chapter;
  }

  async function unlockChapter(chapterId) {
    const data = await apiFetch(`/api/chapters/${encodeURIComponent(chapterId)}/unlock`, {
      method: 'POST'
    });
    if (currentUser && typeof data.credits === 'number') {
      currentUser.credits = data.credits;
    }
    return data;
  }

  /**
   * Fetches the real PDF binary from GET /api/chapters/:id/download with Authorization header.
   */
  async function downloadChapterBlob(chapterId, fallbackFilename) {
    const headers = new Headers();
    const token = getToken();
    if (token) {
      headers.set('Authorization', `Bearer ${token}`);
    }

    let response;
    try {
      response = await global.fetch(`/api/chapters/${encodeURIComponent(chapterId)}/download`, {
        method: 'GET',
        headers
      });
    } catch (_netErr) {
      const err = new Error('Unable to download PDF. Please check your connection.');
      err.status = 0;
      throw err;
    }

    if (!response.ok) {
      let msg = `Download failed (${response.status})`;
      let data = null;
      try {
        data = await response.json();
        if (data && data.error) msg = data.error;
      } catch (_e) {
        // Non-JSON error body
      }
      const err = new Error(msg);
      err.status = response.status;
      err.data = data;
      throw err;
    }

    const disposition = response.headers.get('content-disposition') || '';
    const match = disposition.match(/filename="?([^"]+)"?/i);
    const filename = (match && match[1]) || fallbackFilename || `readrealm-chapter-${chapterId}.pdf`;
    const blob = await response.blob();
    return { blob, filename };
  }

  /* ------------------------------------------------------------------------
     User Bookmarks, Subscriptions & Book Requests Endpoints
     ------------------------------------------------------------------------ */
  async function getBookmarks() {
    const data = await apiFetch('/api/bookmarks');
    const list = Array.isArray(data.bookmarks) ? data.bookmarks : [];
    bookmarkedIds = new Set(list.map((item) => Number(item.id)));
    return list;
  }

  async function toggleBookmark(seriesId) {
    const data = await apiFetch(`/api/bookmarks/${encodeURIComponent(seriesId)}`, {
      method: 'POST'
    });
    const idNum = Number(seriesId);
    if (data.bookmarked) {
      bookmarkedIds.add(idNum);
    } else {
      bookmarkedIds.delete(idNum);
    }
    return data;
  }

  async function upgradeSubscription(tier) {
    const data = await apiFetch('/api/subscriptions/upgrade', {
      method: 'POST',
      body: { tier }
    });
    if (data.user) {
      syncUserCache(data.user);
    } else if (currentUser) {
      currentUser.subscription_tier = data.tier || tier;
      if (typeof data.credits === 'number') {
        currentUser.credits = data.credits;
      }
    }
    return data;
  }

  async function submitBookRequest({ title, category, author_or_notes }) {
    const data = await apiFetch('/api/book-requests', {
      method: 'POST',
      body: { title, category, author_or_notes }
    });
    return data.request;
  }

  async function getMyBookRequests() {
    const data = await apiFetch('/api/book-requests/my');
    return Array.isArray(data.requests) ? data.requests : [];
  }

  /* ------------------------------------------------------------------------
     Client-Side Preferences (Recently Viewed + Reader Font Size)
     ------------------------------------------------------------------------ */
  function getRecentlyViewed() {
    try {
      const raw = global.localStorage.getItem(RECENTLY_VIEWED_KEY);
      const parsed = raw ? JSON.parse(raw) : [];
      return Array.isArray(parsed) ? parsed : [];
    } catch (_err) {
      return [];
    }
  }

  function recordRecentlyViewed(series) {
    if (!series || !series.id) return getRecentlyViewed();
    const list = getRecentlyViewed().filter((item) => Number(item.id) !== Number(series.id));
    list.unshift({
      id: Number(series.id),
      title: series.title,
      author: series.author || '',
      category_name: series.category_name || '',
      category_slug: series.category_slug || '',
      subcategory_name: series.subcategory_name || '',
      cover_gradient: series.cover_gradient || '',
      viewedAt: new Date().toISOString()
    });
    const trimmed = list.slice(0, 10);
    try {
      global.localStorage.setItem(RECENTLY_VIEWED_KEY, JSON.stringify(trimmed));
    } catch (_err) {
      // Ignore storage error
    }
    return trimmed;
  }

  function clearRecentlyViewed() {
    try {
      global.localStorage.removeItem(RECENTLY_VIEWED_KEY);
    } catch (_err) {
      // Ignore storage error
    }
    return [];
  }

  function getReaderFontSize() {
    try {
      const raw = Number(global.localStorage.getItem(FONT_SIZE_KEY));
      if (Number.isFinite(raw) && raw >= 14 && raw <= 26) {
        return raw;
      }
    } catch (_err) {
      // Ignore storage error
    }
    return 18;
  }

  function setReaderFontSize(px) {
    const clamped = Math.min(26, Math.max(14, Number(px) || 18));
    try {
      global.localStorage.setItem(FONT_SIZE_KEY, String(clamped));
    } catch (_err) {
      // Ignore storage error
    }
    return clamped;
  }

  global.ReadRealmAPI = {
    SUBSCRIPTION_TIERS,
    apiFetch,
    getToken,
    isLoggedIn: () => Boolean(currentUser && getToken()),
    getCurrentUser: () => (currentUser ? { ...currentUser } : null),
    isBookmarked: (seriesId) => bookmarkedIds.has(Number(seriesId)),
    getBookmarkCount: () => bookmarkedIds.size,

    // Auth
    restoreSession,
    login,
    register,
    logout,

    // Catalog & Chapters
    getCategories,
    getSeries,
    getSeriesById,
    readChapter,
    unlockChapter,
    downloadChapterBlob,

    // User
    getBookmarks,
    toggleBookmark,
    upgradeSubscription,
    submitBookRequest,
    getMyBookRequests,

    // Client Preferences
    getRecentlyViewed,
    recordRecentlyViewed,
    clearRecentlyViewed,
    getReaderFontSize,
    setReaderFontSize
  };
})(window);
