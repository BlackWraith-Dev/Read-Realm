/**
 * ReadRealm — Live Frontend Application Controller
 * ------------------------------------------------
 * Connects the Webtoon-inspired UI (index.html + styles.css) and all 9
 * micro-interactions to the live Node.js + Express + Supabase PostgreSQL API.
 */

(function () {
  'use strict';

  const API = window.ReadRealmAPI;
  if (!API) {
    console.error('ReadRealmAPI failed to load.');
    return;
  }

  // Configure PDF.js worker for Full Book PDF rendering
  if (window.pdfjsLib && window.pdfjsLib.GlobalWorkerOptions) {
    window.pdfjsLib.GlobalWorkerOptions.workerSrc =
      'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js';
  }

  /* ------------------------------------------------------------------------
     UI View State
     ------------------------------------------------------------------------ */
  const uiState = {
    categories: [], // From GET /api/categories
    rankingsSeries: [], // From GET /api/series?sort=trending|popular
    catalogSeries: [], // From GET /api/series?category=...&subcategory=...
    rankingMode: 'trending', // 'trending' | 'popular'
    rankingsExpanded: false,
    activeCategorySlug: 'all',
    activeSubCategorySlug: 'all',

    activeModal: null, // 'series' | 'reader' | 'subscription' | 'request-book' | 'login' | 'bookmarks'
    activeSeries: null, // Full series payload from GET /api/series/:id
    readerChapter: null, // Current chapter payload from GET /api/chapters/:id/read
    readerLockedInfo: null, // { chapterId, chapterNumber, title, creditCost } if navigated to locked chapter
    activePdfDoc: null, // Loaded PDF.js document for Full Book reader
    pdfRenderSeq: 0,

    authMode: 'login', // 'login' | 'register'
    authPromptMessage: '',
    authErrorMessage: '',
    lastRequestSuccess: null,

    searchTimer: null,
    searchRequestSeq: 0,
    catalogRequestSeq: 0,
    rankingsRequestSeq: 0
  };

  /* ------------------------------------------------------------------------
     DOM References
     ------------------------------------------------------------------------ */
  const els = {
    rankingsGrid: document.getElementById('rankings-grid'),
    rankingsViewAllBtn: document.getElementById('rankings-view-all-btn'),
    categoryTabs: document.getElementById('category-tabs'),
    subcategoryPills: document.getElementById('subcategory-pills'),
    catalogGrid: document.getElementById('catalog-grid'),
    categoryResultCount: document.getElementById('category-result-count'),

    // Header
    creditsBadgeBtn: document.getElementById('credits-badge-btn'),
    creditsBadgeLabel: document.getElementById('credits-badge-label'),
    tierMiniBadge: document.getElementById('tier-mini-badge'),
    bookmarksCountChip: document.getElementById('bookmarks-count-chip'),
    adminNavBtn: document.getElementById('admin-nav-btn'),
    loginBtnLabel: document.getElementById('login-btn-label'),

    // Search
    searchExpand: document.getElementById('search-expand'),
    searchInput: document.getElementById('header-search-input'),
    searchToggleBtn: document.getElementById('search-toggle-btn'),
    searchResults: document.getElementById('search-results'),

    // Recently Viewed Dock
    rvDock: document.getElementById('recently-viewed-dock'),
    rvToggleBtn: document.getElementById('rv-toggle-btn'),
    rvCloseBtn: document.getElementById('rv-close-btn'),
    rvPanel: document.getElementById('rv-panel-content'),
    rvList: document.getElementById('rv-list'),
    rvFooter: document.getElementById('rv-footer'),
    rvClearBtn: document.getElementById('rv-clear-btn'),
    rvCountDot: document.getElementById('rv-count-dot'),

    // Modals & Backdrop
    backdrop: document.getElementById('modal-backdrop'),
    modals: {
      series: document.getElementById('modal-series'),
      reader: document.getElementById('modal-reader'),
      subscription: document.getElementById('modal-subscription'),
      'request-book': document.getElementById('modal-request-book'),
      login: document.getElementById('modal-login'),
      bookmarks: document.getElementById('modal-bookmarks')
    },

    // Modal Content Containers
    seriesModalBody: document.getElementById('series-modal-body'),
    subscriptionTierGrid: document.getElementById('subscription-tier-grid'),
    requestBookBody: document.getElementById('request-book-body'),
    loginModalTitle: document.getElementById('login-modal-title'),
    loginModalBody: document.getElementById('login-modal-body'),
    bookmarksList: document.getElementById('bookmarks-list'),

    // Reader Elements
    readerSeriesName: document.getElementById('reader-series-name'),
    readerChapterTitle: document.getElementById('reader-chapter-title'),
    readerFontDec: document.getElementById('reader-font-dec'),
    readerFontInc: document.getElementById('reader-font-inc'),
    readerFontValue: document.getElementById('reader-font-value'),
    readerDownloadBtn: document.getElementById('reader-download-btn'),
    readerCanvas: document.getElementById('reader-canvas'),
    readerPrevBtn: document.getElementById('reader-prev-btn'),
    readerNextBtn: document.getElementById('reader-next-btn'),
    readerProgressPill: document.getElementById('reader-progress-pill'),

    // Toasts
    toastRegion: document.getElementById('toast-region')
  };

  /* ------------------------------------------------------------------------
     Utility Helpers
     ------------------------------------------------------------------------ */
  function escapeHtml(str) {
    return String(str == null ? '' : str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function triggerPulse(el) {
    if (!el) return;
    el.classList.remove('is-pulsing');
    void el.offsetWidth;
    el.classList.add('is-pulsing');
    window.setTimeout(() => el.classList.remove('is-pulsing'), 500);
  }

  function triggerGridWipe(gridEl) {
    if (!gridEl) return;
    gridEl.classList.remove('grid-wipe-reveal');
    void gridEl.offsetWidth;
    gridEl.classList.add('grid-wipe-reveal');
  }

  function showToast(message, variant) {
    const toast = document.createElement('div');
    toast.className = 'toast' + (variant ? ' toast--' + variant : '');
    toast.textContent = message;
    els.toastRegion.appendChild(toast);

    window.setTimeout(() => {
      toast.classList.add('is-leaving');
      window.setTimeout(() => toast.remove(), 200);
    }, 2800);
  }

  function wrapLines(text, maxChars) {
    const words = String(text || '').split(/\s+/);
    const lines = [];
    let current = '';
    for (const word of words) {
      const candidate = current ? current + ' ' + word : word;
      if (candidate.length > maxChars && current) {
        lines.push(current);
        current = word;
      } else {
        current = candidate;
      }
    }
    if (current) lines.push(current);
    return lines;
  }

  function renderSkeletonCards(count) {
    return Array.from({ length: count })
      .map(
        () => `
        <div class="skeleton-card" aria-hidden="true">
          <div class="skeleton-block skeleton-cover"></div>
          <div class="skeleton-block skeleton-line skeleton-line--short"></div>
          <div class="skeleton-block skeleton-line"></div>
        </div>`
      )
      .join('');
  }

  /* ------------------------------------------------------------------------
     Cover Art Theme Derivation (Maps Live PostgreSQL Series to Editorial SVGs)
     ------------------------------------------------------------------------ */
  function deriveCoverStyle(series) {
    const grad = String(series.cover_gradient || '');
    const hexMatches = grad.match(/#[0-9a-fA-F]{3,8}/g) || [];
    const bgStart = hexMatches[0] || '#0F172A';
    const bgEnd = hexMatches[1] || '#312E81';

    const catSlug = String(series.category_slug || '').toLowerCase();
    const catName = String(series.category_name || '').toLowerCase();
    const subName = String(series.subcategory_name || 'SERIES').toUpperCase();

    let motif = 'editorial';
    let accent = '#F59E0B';
    if (catSlug.includes('books') || catName.includes('study')) {
      motif = 'blueprint';
      accent = '#38BDF8';
    } else if (catSlug.includes('comics') || catName.includes('manga')) {
      motif = 'manga';
      accent = '#FB7185';
    } else if (catSlug.includes('light') || catName.includes('light')) {
      motif = 'celestial';
      accent = '#A5B4FC';
    } else {
      motif = 'editorial';
      accent = '#FDBA74';
    }

    return {
      bgStart,
      bgEnd,
      accent,
      textColor: '#F8FAFC',
      motif,
      badge: subName.slice(0, 16)
    };
  }

  function renderCoverSVG(series, compact) {
    const c = deriveCoverStyle(series);
    const uid = String(series.id || 'x').replace(/[^a-zA-Z0-9_-]/g, '');
    const gradId = 'g_' + uid + (compact ? '_sm' : '_lg');

    let motifMarkup = '';
    if (c.motif === 'blueprint') {
      motifMarkup = `
        <g stroke="${c.accent}" stroke-opacity="0.24" stroke-width="1">
          <path d="M0 55H240M0 110H240M0 165H240M0 220H240M0 275H240"/>
          <path d="M48 0V332M96 0V332M144 0V332M192 0V332"/>
        </g>
        <g fill="none" stroke="${c.accent}" stroke-width="1.6" stroke-opacity="0.72">
          <rect x="132" y="42" width="76" height="76" rx="10"/>
          <circle cx="170" cy="80" r="24"/>
          <path d="M146 80H194M170 56V104"/>
          <circle cx="132" cy="42" r="3.5" fill="${c.accent}"/>
          <circle cx="208" cy="118" r="3.5" fill="${c.accent}"/>
        </g>`;
    } else if (c.motif === 'manga') {
      motifMarkup = `
        <g stroke="${c.accent}" stroke-opacity="0.28" stroke-width="2">
          <path d="M-10 130L250 56"/>
          <path d="M-10 154L250 92"/>
          <path d="M98 -10L166 210"/>
        </g>
        <g fill="${c.accent}" fill-opacity="0.16">
          <polygon points="150,24 226,24 202,132 126,132"/>
        </g>
        <g fill="none" stroke="${c.accent}" stroke-width="1.8" stroke-opacity="0.78">
          <path d="M144 40L210 40L192 122L126 122Z"/>
          <path d="M156 58L196 58M150 74L188 74M144 90L174 90"/>
        </g>`;
    } else if (c.motif === 'celestial') {
      motifMarkup = `
        <g fill="none" stroke="${c.accent}" stroke-opacity="0.34" stroke-width="1.3">
          <circle cx="176" cy="88" r="78"/>
          <circle cx="176" cy="88" r="52" stroke-dasharray="4 4"/>
          <circle cx="176" cy="88" r="24"/>
        </g>
        <path d="M176 42L181 74L212 79L181 84L176 116L171 84L140 79L171 74Z" fill="${c.accent}" fill-opacity="0.82"/>
        <circle cx="62" cy="72" r="2.8" fill="${c.accent}" fill-opacity="0.75"/>
        <circle cx="104" cy="44" r="2" fill="${c.accent}" fill-opacity="0.65"/>`;
    } else {
      motifMarkup = `
        <rect x="18" y="18" width="204" height="296" rx="8" fill="none" stroke="${c.accent}" stroke-opacity="0.35" stroke-width="1.2"/>
        <path d="M18 142H222" stroke="${c.accent}" stroke-opacity="0.28" stroke-width="1"/>
        <circle cx="174" cy="82" r="36" fill="${c.accent}" fill-opacity="0.16" stroke="${c.accent}" stroke-opacity="0.68" stroke-width="1.4"/>
        <path d="M156 82H192M174 64V100" stroke="${c.accent}" stroke-opacity="0.7" stroke-width="1.2"/>`;
    }

    if (compact) {
      const initials = String(series.title || 'RR')
        .split(/\s+/)
        .slice(0, 2)
        .map((w) => w[0] || '')
        .join('')
        .toUpperCase();
      return `
        <svg class="cover-svg" viewBox="0 0 240 332" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="${escapeHtml(series.title)} cover">
          <defs>
            <linearGradient id="${gradId}" x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stop-color="${c.bgStart}"/>
              <stop offset="100%" stop-color="${c.bgEnd}"/>
            </linearGradient>
          </defs>
          <rect width="240" height="332" fill="url(#${gradId})"/>
          ${motifMarkup}
          <text x="24" y="294" fill="${c.textColor}" font-family="Inter, -apple-system, sans-serif" font-size="64" font-weight="800" opacity="0.92">${escapeHtml(initials)}</text>
        </svg>`;
    }

    const titleLines = wrapLines(series.title, 15).slice(0, 3);
    const titleSvg = titleLines
      .map(
        (line, idx) =>
          `<tspan x="22" dy="${idx === 0 ? 0 : 28}">${escapeHtml(line)}</tspan>`
      )
      .join('');
    const titleStartY = 236 - (titleLines.length - 1) * 24;

    return `
      <svg class="cover-svg" viewBox="0 0 240 332" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="${escapeHtml(series.title)} cover">
        <defs>
          <linearGradient id="${gradId}" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stop-color="${c.bgStart}"/>
            <stop offset="100%" stop-color="${c.bgEnd}"/>
          </linearGradient>
          <linearGradient id="${gradId}_fade" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stop-color="#000000" stop-opacity="0"/>
            <stop offset="100%" stop-color="#000000" stop-opacity="0.52"/>
          </linearGradient>
        </defs>
        <rect width="240" height="332" fill="url(#${gradId})"/>
        ${motifMarkup}
        <rect y="148" width="240" height="184" fill="url(#${gradId}_fade)"/>

        <rect x="20" y="22" width="${Math.min(146, c.badge.length * 7.8 + 22)}" height="24" rx="12" fill="${c.accent}" fill-opacity="0.22" stroke="${c.accent}" stroke-opacity="0.55" stroke-width="1"/>
        <text x="31" y="38" fill="${c.textColor}" font-family="Inter, -apple-system, sans-serif" font-size="9.5" font-weight="800" letter-spacing="0.07em">${escapeHtml(c.badge)}</text>

        <text x="22" y="${titleStartY}" fill="${c.textColor}" font-family="Inter, -apple-system, sans-serif" font-size="22" font-weight="800" letter-spacing="-0.02em">${titleSvg}</text>
        <text x="22" y="308" fill="${c.textColor}" fill-opacity="0.76" font-family="Inter, -apple-system, sans-serif" font-size="11.5" font-weight="600">${escapeHtml(series.author)}</text>
      </svg>`;
  }

  /* ------------------------------------------------------------------------
     Card Renderer
     ------------------------------------------------------------------------ */
  function renderSeriesCard(series, rankIndex) {
    const bookmarked = API.isBookmarked(series.id);
    const rankDelta = Number(series.rank_change) || 0;
    const rankOverlay =
      typeof rankIndex === 'number'
        ? `
          <div class="rank-badge-overlay" aria-label="Rank ${rankIndex}, up ${rankDelta}">
            <span class="rank-number">${rankIndex}</span>
            ${rankDelta > 0 ? `<span class="rank-delta">&#9650; ${rankDelta}</span>` : ''}
          </div>`
        : '';

    const bookmarkIndicator = bookmarked
      ? `
        <span class="cover-bookmark-dot" title="Bookmarked" aria-label="Bookmarked">
          <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
            <path d="M6 3.5H18V20.5L12 16.2L6 20.5V3.5Z"/>
          </svg>
        </span>`
      : '';

    const chCount = series.has_full_book
      ? 'Full Book'
      : typeof series.chapter_count === 'number'
        ? `${series.chapter_count} ch`
        : '';

    return `
      <button type="button" class="series-card" data-open-series="${escapeHtml(series.id)}">
        <div class="series-card__cover-wrap">
          ${renderCoverSVG(series, false)}
          ${bookmarkIndicator}
          ${rankOverlay}
        </div>
        <div class="series-card__meta">
          <div class="series-card__genre">
            <span>${escapeHtml(series.subcategory_name || '')}</span>
            <span>${escapeHtml(chCount)}</span>
          </div>
          <h3 class="series-card__title">${escapeHtml(series.title)}</h3>
          <p class="series-card__author">${escapeHtml(series.category_name || '')}</p>
        </div>
      </button>`;
  }

  /* ------------------------------------------------------------------------
     Header & Global Session Sync
     ------------------------------------------------------------------------ */
  function renderHeaderState() {
    const user = API.getCurrentUser();

    if (user) {
      const isUnlimited = user.subscription_tier === 'unlimited';
      els.creditsBadgeBtn.classList.toggle('is-unlimited', isUnlimited);
      els.creditsBadgeLabel.textContent = isUnlimited
        ? '∞ Unlimited'
        : `${user.credits} Credits`;

      if (isUnlimited) {
        els.tierMiniBadge.hidden = true;
      } else if (user.subscription_tier && user.subscription_tier !== 'free') {
        els.tierMiniBadge.textContent = user.subscription_tier;
        els.tierMiniBadge.hidden = false;
      } else {
        els.tierMiniBadge.textContent = 'Free';
        els.tierMiniBadge.hidden = false;
      }

      const bCount = API.getBookmarkCount();
      els.bookmarksCountChip.textContent = String(bCount);
      els.bookmarksCountChip.hidden = bCount === 0;

      // Admin pill visible strictly when user.role === 'admin'
      els.adminNavBtn.hidden = user.role !== 'admin';

      const firstName = String(user.name || 'Account').split(/\s+/)[0];
      els.loginBtnLabel.textContent = firstName;
    } else {
      els.creditsBadgeBtn.classList.remove('is-unlimited');
      els.creditsBadgeLabel.textContent = 'Plans';
      els.tierMiniBadge.hidden = true;
      els.bookmarksCountChip.hidden = true;
      els.adminNavBtn.hidden = true;
      els.loginBtnLabel.textContent = 'Log In';
    }
  }

  /* ------------------------------------------------------------------------
     Section 1: Trending & Popular Series (Live GET /api/series?sort=...)
     ------------------------------------------------------------------------ */
  async function loadRankings(animateWipe) {
    const seq = ++uiState.rankingsRequestSeq;
    if (uiState.rankingsSeries.length === 0) {
      els.rankingsGrid.innerHTML = renderSkeletonCards(5);
    } else {
      els.rankingsGrid.classList.add('is-loading');
    }

    try {
      const list = await API.getSeries({ sort: uiState.rankingMode });
      if (seq !== uiState.rankingsRequestSeq) return;
      uiState.rankingsSeries = list;
      els.rankingsGrid.classList.remove('is-loading');
      renderRankings(animateWipe);
    } catch (err) {
      if (seq !== uiState.rankingsRequestSeq) return;
      els.rankingsGrid.classList.remove('is-loading');
      els.rankingsGrid.innerHTML = `
        <div class="empty-state">
          <h3>Could not load rankings</h3>
          <p>${escapeHtml(err.message)}</p>
        </div>`;
    }
  }

  function renderRankings(animateWipe) {
    const limit = uiState.rankingsExpanded ? uiState.rankingsSeries.length : 5;
    const items = uiState.rankingsSeries.slice(0, limit);

    if (items.length === 0) {
      els.rankingsGrid.innerHTML = `
        <div class="empty-state">
          <h3>No ranked series yet</h3>
          <p>Run the database seed script to populate the ReadRealm catalog.</p>
        </div>`;
    } else {
      els.rankingsGrid.innerHTML = items
        .map((series, idx) => renderSeriesCard(series, idx + 1))
        .join('');
    }

    if (animateWipe) {
      triggerGridWipe(els.rankingsGrid);
    }

    const labelSpan = els.rankingsViewAllBtn.querySelector('span');
    if (labelSpan) {
      labelSpan.textContent = uiState.rankingsExpanded ? 'Show top 5' : 'View all';
    }
    els.rankingsViewAllBtn.setAttribute('aria-expanded', String(uiState.rankingsExpanded));
  }

  /* ------------------------------------------------------------------------
     Section 3: Multi-Tier Categories & Catalog (GET /api/categories & /api/series)
     ------------------------------------------------------------------------ */
  function renderCategoryTabs() {
    const allTab = { name: 'All', slug: 'all' };
    const tabs = [allTab, ...uiState.categories];

    els.categoryTabs.innerHTML = tabs
      .map((cat) => {
        const active = cat.slug === uiState.activeCategorySlug;
        return `
          <button
            type="button"
            class="category-tab ${active ? 'is-active' : ''}"
            role="tab"
            aria-selected="${active}"
            data-category-slug="${escapeHtml(cat.slug)}"
          >
            ${escapeHtml(cat.name)}
          </button>`;
      })
      .join('');
  }

  function renderSubCategoryPills() {
    let subList = [];
    if (uiState.activeCategorySlug === 'all') {
      // Unique subcategories across all categories by slug
      const seen = new Map();
      for (const cat of uiState.categories) {
        for (const sub of cat.subcategories || []) {
          if (!seen.has(sub.slug)) {
            seen.set(sub.slug, sub);
          }
        }
      }
      subList = Array.from(seen.values());
    } else {
      const activeCat = uiState.categories.find(
        (c) => c.slug === uiState.activeCategorySlug
      );
      subList = activeCat ? activeCat.subcategories || [] : [];
    }

    const pills = [{ name: 'All', slug: 'all' }, ...subList];
    els.subcategoryPills.innerHTML = pills
      .map((sub) => {
        const active = sub.slug === uiState.activeSubCategorySlug;
        return `
          <button
            type="button"
            class="subcat-pill ${active ? 'is-active' : ''}"
            aria-pressed="${active}"
            data-subcategory-slug="${escapeHtml(sub.slug)}"
          >
            ${escapeHtml(sub.name)}
          </button>`;
      })
      .join('');
  }

  async function loadCatalog(animateWipe) {
    const seq = ++uiState.catalogRequestSeq;
    if (uiState.catalogSeries.length === 0) {
      els.catalogGrid.innerHTML = renderSkeletonCards(10);
    } else {
      els.catalogGrid.classList.add('is-loading');
    }

    try {
      const items = await API.getSeries({
        category: uiState.activeCategorySlug,
        subcategory: uiState.activeSubCategorySlug
      });
      if (seq !== uiState.catalogRequestSeq) return;
      uiState.catalogSeries = items;
      els.catalogGrid.classList.remove('is-loading');
      renderCatalogGrid(animateWipe);
    } catch (err) {
      if (seq !== uiState.catalogRequestSeq) return;
      els.catalogGrid.classList.remove('is-loading');
      els.catalogGrid.innerHTML = `
        <div class="empty-state">
          <h3>Could not load catalog</h3>
          <p>${escapeHtml(err.message)}</p>
        </div>`;
    }
  }

  function renderCatalogGrid(animateWipe) {
    const items = uiState.catalogSeries;
    els.categoryResultCount.textContent =
      items.length === 1 ? '1 title' : `${items.length} titles`;

    if (items.length === 0) {
      els.catalogGrid.innerHTML = `
        <div class="empty-state">
          <h3>No matching series in this filter</h3>
          <p>Try switching to another sub-category or view all titles.</p>
        </div>`;
    } else {
      els.catalogGrid.innerHTML = items.map((s) => renderSeriesCard(s)).join('');
    }

    if (animateWipe) {
      triggerGridWipe(els.catalogGrid);
    }
  }

  /* ------------------------------------------------------------------------
     Floating Right-Edge "Recently Viewed" Dock (Client-Side localStorage)
     ------------------------------------------------------------------------ */
  function renderRecentlyViewed() {
    const list = API.getRecentlyViewed();

    if (list.length > 0) {
      els.rvCountDot.textContent = String(list.length);
      els.rvCountDot.hidden = false;
      els.rvFooter.hidden = false;
      els.rvList.innerHTML = list
        .map(
          (series) => `
          <button type="button" class="rv-item" data-open-series="${escapeHtml(series.id)}">
            <span class="rv-item__cover">${renderCoverSVG(series, true)}</span>
            <span class="rv-item__meta">
              <span class="rv-item__title">${escapeHtml(series.title)}</span>
              <span class="rv-item__sub">${escapeHtml(series.category_name)} &middot; ${escapeHtml(series.subcategory_name)}</span>
            </span>
          </button>`
        )
        .join('');
    } else {
      els.rvCountDot.hidden = true;
      els.rvFooter.hidden = true;
      els.rvList.innerHTML = `
        <div class="rv-empty">
          Titles you open will appear here automatically for quick access.
        </div>`;
    }
  }

  function setRecentlyViewedExpanded(expanded) {
    els.rvDock.setAttribute('data-expanded', String(expanded));
    els.rvToggleBtn.setAttribute('aria-expanded', String(expanded));
    els.rvPanel.setAttribute('aria-hidden', String(!expanded));
  }

  /* ------------------------------------------------------------------------
     Expand-the-Same-Element Header Search (Live GET /api/series?search=...)
     ------------------------------------------------------------------------ */
  function setSearchExpanded(expanded) {
    els.searchExpand.setAttribute('data-expanded', String(expanded));
    els.searchToggleBtn.setAttribute('aria-expanded', String(expanded));
    const morph = els.searchToggleBtn.querySelector('.icon-morph');
    if (morph) {
      morph.setAttribute('data-state', expanded ? 'b' : 'a');
    }

    if (expanded) {
      window.setTimeout(() => els.searchInput.focus(), 60);
    } else {
      els.searchInput.value = '';
      els.searchResults.hidden = true;
      els.searchResults.innerHTML = '';
    }
  }

  function scheduleLiveSearch(query) {
    window.clearTimeout(uiState.searchTimer);
    const trimmed = query.trim();
    if (!trimmed) {
      els.searchResults.hidden = true;
      els.searchResults.innerHTML = '';
      return;
    }

    els.searchResults.innerHTML = `<div class="search-empty">Searching "${escapeHtml(trimmed)}"...</div>`;
    els.searchResults.hidden = false;

    const seq = ++uiState.searchRequestSeq;
    uiState.searchTimer = window.setTimeout(async () => {
      try {
        const matches = await API.getSeries({ search: trimmed });
        if (seq !== uiState.searchRequestSeq) return;

        if (matches.length === 0) {
          els.searchResults.innerHTML = `<div class="search-empty">No results for "${escapeHtml(trimmed)}"</div>`;
        } else {
          els.searchResults.innerHTML = matches
            .slice(0, 7)
            .map(
              (series) => `
              <button type="button" class="search-result-item" role="option" data-search-open="${escapeHtml(series.id)}">
                <span class="search-result-thumb">${renderCoverSVG(series, true)}</span>
                <span class="search-result-info">
                  <span class="search-result-title">${escapeHtml(series.title)}</span>
                  <span class="search-result-meta">${escapeHtml(series.author)} &middot; ${escapeHtml(series.subcategory_name)}</span>
                </span>
              </button>`
            )
            .join('');
        }
        els.searchResults.hidden = false;
      } catch (err) {
        if (seq !== uiState.searchRequestSeq) return;
        els.searchResults.innerHTML = `<div class="search-empty">${escapeHtml(err.message)}</div>`;
      }
    }, 160);
  }

  /* ------------------------------------------------------------------------
     Modal & Drawer Lifecycle (Backdrop Blur + Clip-Path Reveal)
     ------------------------------------------------------------------------ */
  function openModal(modalKey) {
    const target = els.modals[modalKey];
    if (!target) return;

    Object.entries(els.modals).forEach(([key, node]) => {
      if (key !== modalKey && !node.hidden) {
        node.classList.remove('is-open');
        node.hidden = true;
      }
    });

    uiState.activeModal = modalKey;
    document.body.classList.add('has-modal-open');

    els.backdrop.hidden = false;
    target.hidden = false;

    window.requestAnimationFrame(() => {
      els.backdrop.classList.add('is-open');
      target.classList.add('is-open');
    });
  }

  function closeAllModals() {
    if (!uiState.activeModal) return;
    const closingModal = els.modals[uiState.activeModal];
    uiState.activeModal = null;

    els.backdrop.classList.remove('is-open');
    if (closingModal) {
      closingModal.classList.remove('is-open');
    }
    document.body.classList.remove('has-modal-open');

    window.setTimeout(() => {
      if (!uiState.activeModal) {
        els.backdrop.hidden = true;
      }
      if (closingModal && !closingModal.classList.contains('is-open')) {
        closingModal.hidden = true;
      }
    }, 260);
  }

  function openLoginWithPrompt(message, mode) {
    uiState.authMode = mode || 'login';
    uiState.authPromptMessage = message || '';
    uiState.authErrorMessage = '';
    renderLoginModal();
    openModal('login');
  }

  /* ------------------------------------------------------------------------
     MODAL 1: Series Detail Modal (Live GET /api/series/:id)
     ------------------------------------------------------------------------ */
  async function openSeriesDetail(seriesId) {
    openModal('series');
    els.seriesModalBody.innerHTML = `
      <div class="series-hero">
        <div class="skeleton-block series-hero__cover"></div>
        <div style="display:flex;flex-direction:column;gap:12px;">
          <div class="skeleton-block skeleton-line skeleton-line--short"></div>
          <div class="skeleton-block skeleton-line" style="height:26px;width:75%;"></div>
          <div class="skeleton-block skeleton-line"></div>
          <div class="skeleton-block skeleton-line" style="width:88%;"></div>
        </div>
      </div>
      <div class="chapter-list">
        <div class="skeleton-block skeleton-chapter-row"></div>
        <div class="skeleton-block skeleton-chapter-row"></div>
        <div class="skeleton-block skeleton-chapter-row"></div>
      </div>`;

    try {
      const series = await API.getSeriesById(seriesId);
      uiState.activeSeries = series;
      API.recordRecentlyViewed(series);
      renderRecentlyViewed();
      renderHeaderState();
      renderSeriesDetailContent(series);
    } catch (err) {
      els.seriesModalBody.innerHTML = `
        <div class="empty-state">
          <h3>Could not load series details</h3>
          <p>${escapeHtml(err.message)}</p>
        </div>`;
    }
  }

  /**
   * Sanitizes rich-text HTML authored in the Custom Writer studio while preserving
   * editorial formatting (headings, bold/italic/underline, lists, blockquotes, alignment, hr).
   */
  function sanitizeRichHtml(rawHtml) {
    const parser = new DOMParser();
    const doc = parser.parseFromString(`<div>${rawHtml}</div>`, 'text/html');
    const root = doc.body.firstElementChild;
    if (!root) return '';

    const blockedTags = ['script', 'style', 'iframe', 'object', 'embed', 'form', 'input', 'textarea', 'button', 'link', 'meta'];
    blockedTags.forEach((tag) => {
      root.querySelectorAll(tag).forEach((el) => el.remove());
    });

    root.querySelectorAll('*').forEach((el) => {
      Array.from(el.attributes).forEach((attr) => {
        const name = attr.name.toLowerCase();
        const val = String(attr.value || '').trim().toLowerCase();
        if (name.startsWith('on')) {
          el.removeAttribute(attr.name);
        } else if ((name === 'href' || name === 'src') && val.startsWith('javascript:')) {
          el.removeAttribute(attr.name);
        } else if (name === 'style') {
          // Only keep safe text-align styles from Writer toolbar
          const alignMatch = attr.value.match(/text-align\s*:\s*(left|center|right|justify)/i);
          if (alignMatch) {
            el.setAttribute('style', `text-align: ${alignMatch[1]};`);
          } else {
            el.removeAttribute('style');
          }
        }
      });
    });

    return root.innerHTML;
  }

  function renderSeriesDetailContent(series) {
    const user = API.getCurrentUser();
    const bookmarked = API.isBookmarked(series.id);
    const isUnlimited = Boolean(user && user.subscription_tier === 'unlimited');
    const chapters = Array.isArray(series.chapters) ? series.chapters : [];
    const hasFullBook = Boolean(series.has_full_book && series.full_book);
    const fullBook = series.full_book || null;

    let heroPrimaryCta = '';
    let contentSectionHtml = '';

    if (hasFullBook && fullBook) {
      const totalPages = Math.max(1, Number(fullBook.pdf_total_pages) || 1);
      const freeLimit = fullBook.free_page_limit || Math.max(1, Math.floor(totalPages * 0.3));
      const fbUnlocked = Boolean(fullBook.is_unlocked);

      heroPrimaryCta = `
        <button type="button" class="pill-btn pill-btn--primary" data-read-chapter-id="${fullBook.id}">
          Read Book
        </button>`;

      const fbBadge = fbUnlocked
        ? `<span class="chapter-badge chapter-badge--unlocked">${isUnlimited ? 'Unlimited Access' : 'Full Book Unlocked'}</span>`
        : `<span class="chapter-badge chapter-badge--free">First 30% Free Preview</span>`;

      const fbActions = fbUnlocked
        ? `
          <button type="button" class="pill-btn pill-btn--primary" data-read-chapter-id="${fullBook.id}">
            Read Book
          </button>
          <button type="button" class="pill-btn pill-btn--ghost" data-download-chapter-id="${fullBook.id}" data-chapter-num="0" data-is-fullbook="true">
            Download PDF
          </button>`
        : `
          <button type="button" class="pill-btn pill-btn--primary" data-read-chapter-id="${fullBook.id}">
            Read Book (30% Free)
          </button>
          <button
            type="button"
            class="pill-btn pill-btn--outline"
            data-unlock-chapter-id="${fullBook.id}"
            data-chapter-num="0"
            data-cost="${fullBook.credit_cost}"
            data-is-fullbook="true"
          >
            <span class="icon-morph" data-state="a" aria-hidden="true">
              <svg class="icon-morph__a" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                <rect x="5" y="11" width="14" height="10" rx="2"/>
                <path d="M8 11V7a4 4 0 0 1 8 0v4"/>
              </svg>
              <svg class="icon-morph__b" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                <rect x="5" y="11" width="14" height="10" rx="2"/>
                <path d="M8 11V7a4 4 0 0 1 7.6-1.7"/>
              </svg>
            </span>
            <span>Unlock Full Book (${fullBook.credit_cost} Credits)</span>
          </button>
          <button type="button" class="pill-btn pill-btn--ghost" data-locked-pdf-download="${fullBook.id}" data-cost="${fullBook.credit_cost}">
            Download PDF
          </button>`;

      contentSectionHtml = `
        <div class="chapters-section">
          <div class="chapters-section__header">
            <h3 class="chapters-section__title">Full Book Edition</h3>
            <span class="chapters-section__hint">
              ${fbUnlocked ? 'Full book & PDF download unlocked' : `Pages 1–${freeLimit} of ${totalPages} free · Unlock full book for ${fullBook.credit_cost} Credits`}
            </span>
          </div>
          <div class="full-book-panel">
            <div class="full-book-panel__info">
              <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;margin-bottom:6px;">
                <h3 style="margin:0;">${escapeHtml(fullBook.title)}</h3>
                ${fbBadge}
              </div>
              <div class="full-book-panel__meta">
                <span><strong>${totalPages}</strong> total pages</span>
                <span>&middot;</span>
                <span>First 30% Free Preview (Pages 1&ndash;${freeLimit})</span>
                <span>&middot;</span>
                <span>${fbUnlocked ? 'PDF Download Ready' : `${fullBook.credit_cost} Credits to unlock full book &amp; PDF`}</span>
              </div>
            </div>
            <div class="full-book-panel__actions">
              ${fbActions}
            </div>
          </div>
        </div>`;
    } else {
      const standardChapters = chapters.filter((ch) => ch.content_type !== 'full_pdf');
      const firstChapter = standardChapters[0];
      heroPrimaryCta = firstChapter
        ? `<button type="button" class="pill-btn pill-btn--primary" data-read-chapter-id="${firstChapter.id}">
             Start Reading Ch. ${firstChapter.chapter_number}
           </button>`
        : '';

      const chaptersHtml = standardChapters
        .map((ch) => {
          const isFree = ch.is_free || ch.chapter_number <= 3 || ch.credit_cost === 0;
          const unlocked = Boolean(ch.is_unlocked);
          const isManga = ch.content_type === 'manga_zip';

          let statusBadge = '';
          if (isFree) {
            statusBadge = '<span class="chapter-badge chapter-badge--free">Free</span>';
          } else if (unlocked) {
            statusBadge = `<span class="chapter-badge chapter-badge--unlocked">${isUnlimited ? 'Unlimited' : 'Unlocked'}</span>`;
          } else {
            statusBadge = `<span class="chapter-badge chapter-badge--locked">${ch.credit_cost} Credits</span>`;
          }

          const typePill = isManga
            ? '<span class="chapter-type-pill chapter-type-pill--manga">Manga</span>'
            : '<span class="chapter-type-pill">Text</span>';

          const actionsHtml = unlocked
            ? `
              <button type="button" class="pill-btn pill-btn--primary" data-read-chapter-id="${ch.id}">
                Read
              </button>
              <button type="button" class="pill-btn pill-btn--ghost" data-download-chapter-id="${ch.id}" data-chapter-num="${ch.chapter_number}">
                Download PDF
              </button>`
            : `
              <button
                type="button"
                class="pill-btn pill-btn--outline"
                data-unlock-chapter-id="${ch.id}"
                data-chapter-num="${ch.chapter_number}"
                data-cost="${ch.credit_cost}"
              >
                <span class="icon-morph" data-state="a" aria-hidden="true">
                  <svg class="icon-morph__a" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                    <rect x="5" y="11" width="14" height="10" rx="2"/>
                    <path d="M8 11V7a4 4 0 0 1 8 0v4"/>
                  </svg>
                  <svg class="icon-morph__b" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                    <rect x="5" y="11" width="14" height="10" rx="2"/>
                    <path d="M8 11V7a4 4 0 0 1 7.6-1.7"/>
                  </svg>
                </span>
                <span>Unlock (${ch.credit_cost} Credits)</span>
              </button>`;

          const subMeta = isManga && ch.media_page_count
            ? `Chapter ${ch.chapter_number} · ${ch.media_page_count} manga pages`
            : `Chapter ${ch.chapter_number}${isFree ? ' · Free Preview' : ''}`;

          return `
            <div class="chapter-row" data-chapter-row-id="${ch.id}">
              <div class="chapter-row__info">
                <span class="chapter-num-badge">Ch ${ch.chapter_number}</span>
                <div class="chapter-row__text">
                  <div class="chapter-row__title">
                    <span>${escapeHtml(ch.title)}</span>
                    ${typePill}
                    ${statusBadge}
                  </div>
                  <div class="chapter-row__sub">${escapeHtml(subMeta)}</div>
                </div>
              </div>
              <div class="chapter-row__actions">
                ${actionsHtml}
              </div>
            </div>`;
        })
        .join('');

      const hintText = isUnlimited
        ? 'Unlimited active — all chapters unlocked free'
        : user
          ? `Chapters 1–3 free · Balance: ${user.credits} Credits`
          : 'Chapters 1–3 free · Log in to unlock Chapters 4+';

      contentSectionHtml = `
        <div class="chapters-section">
          <div class="chapters-section__header">
            <h3 class="chapters-section__title">Chapters (${standardChapters.length})</h3>
            <span class="chapters-section__hint">${escapeHtml(hintText)}</span>
          </div>
          <div class="chapter-list">
            ${chaptersHtml || '<div class="empty-state"><p>No chapters published yet.</p></div>'}
          </div>
        </div>`;
    }

    els.seriesModalBody.innerHTML = `
      <div class="series-hero">
        <div class="series-hero__cover">${renderCoverSVG(series, false)}</div>
        <div>
          <div class="series-hero__tags">
            <span class="tag-pill tag-pill--dark">${escapeHtml(series.category_name)}</span>
            <span class="tag-pill">${escapeHtml(series.subcategory_name)}</span>
            ${hasFullBook ? '<span class="tag-pill">Full Book PDF</span>' : ''}
            ${series.is_trending ? '<span class="tag-pill">Trending</span>' : ''}
          </div>
          <h2 class="series-hero__title" id="series-modal-title">${escapeHtml(series.title)}</h2>
          <div class="series-hero__byline">
            <span>By <strong>${escapeHtml(series.author)}</strong></span>
            <span>${hasFullBook ? `${fullBook.pdf_total_pages} pages` : `${chapters.length} chapters`}</span>
          </div>
          <p class="series-hero__synopsis">${escapeHtml(series.synopsis)}</p>
          <div class="series-hero__actions">
            ${heroPrimaryCta}
            <button
              type="button"
              class="pill-btn pill-btn--outline bookmark-btn ${bookmarked ? 'is-bookmarked' : ''}"
              id="series-bookmark-btn"
              data-toggle-bookmark="${escapeHtml(series.id)}"
              aria-pressed="${bookmarked}"
            >
              <span class="icon-morph" data-state="${bookmarked ? 'b' : 'a'}" aria-hidden="true">
                <svg class="icon-morph__a" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                  <path d="M6 4H18V20L12 15.8L6 20V4Z"/>
                </svg>
                <svg class="icon-morph__b" viewBox="0 0 24 24" fill="currentColor">
                  <path d="M6 4H18V20L12 15.8L6 20V4Z"/>
                </svg>
              </span>
              <span class="bookmark-btn__label">${bookmarked ? 'Bookmarked' : 'Bookmark'}</span>
            </button>
          </div>
        </div>
      </div>
      ${contentSectionHtml}`;
  }

  /* ------------------------------------------------------------------------
     MODAL 2: On-Site Chapter Reader (Live GET /api/chapters/:id/read)
     ------------------------------------------------------------------------ */
  async function openChapterReader(chapterId) {
    uiState.readerLockedInfo = null;
    els.readerSeriesName.textContent = uiState.activeSeries ? uiState.activeSeries.title : 'ReadRealm';
    els.readerChapterTitle.textContent = 'Loading chapter...';
    els.readerFontValue.textContent = `${API.getReaderFontSize()}px`;
    els.readerPrevBtn.disabled = true;
    els.readerNextBtn.disabled = true;
    els.readerDownloadBtn.disabled = true;
    els.readerCanvas.innerHTML = `
      <div class="reader-paper">
        <div class="skeleton-block skeleton-line skeleton-line--short" style="margin-bottom:14px;"></div>
        <div class="skeleton-block skeleton-line" style="height:28px;width:65%;margin-bottom:24px;"></div>
        <div class="skeleton-block skeleton-line" style="margin-bottom:12px;"></div>
        <div class="skeleton-block skeleton-line" style="margin-bottom:12px;"></div>
        <div class="skeleton-block skeleton-line" style="width:82%;"></div>
      </div>`;

    openModal('reader');

    try {
      const chapter = await API.readChapter(chapterId);
      uiState.readerChapter = chapter;
      renderReaderUnlocked(chapter);
    } catch (err) {
      if (err.status === 403 && err.data) {
        // Chapter is locked — show clean inline unlock gate
        const metaFromSeries =
          uiState.activeSeries &&
          (uiState.activeSeries.chapters || []).find((c) => Number(c.id) === Number(chapterId));

        uiState.readerLockedInfo = {
          chapterId: Number(chapterId),
          chapterNumber: metaFromSeries ? metaFromSeries.chapter_number : null,
          title: metaFromSeries ? metaFromSeries.title : 'Locked Chapter',
          creditCost: err.data.credit_cost || 5
        };
        renderReaderLocked(uiState.readerLockedInfo);
      } else {
        els.readerCanvas.innerHTML = `
          <div class="reader-paper">
            <div class="reader-locked-gate">
              <h3>Could not load chapter</h3>
              <p>${escapeHtml(err.message)}</p>
            </div>
          </div>`;
      }
    }
  }

  function renderReaderUnlocked(chapter) {
    const fontGroup = els.readerFontDec.closest('.font-control-group');
    const contentType = chapter.content_type || 'text';

    // Mode 1: Full Book PDF (with 30% Free Preview Enforcement)
    if (contentType === 'full_pdf') {
      if (fontGroup) fontGroup.hidden = true;
      els.readerSeriesName.textContent = chapter.series_title || 'ReadRealm Full Book';
      els.readerChapterTitle.textContent = chapter.title || 'Full Book PDF';
      els.readerPrevBtn.hidden = true;
      els.readerNextBtn.hidden = true;
      els.readerDownloadBtn.disabled = !chapter.is_unlocked;
      els.readerDownloadBtn.title = chapter.is_unlocked
        ? 'Download Full Book PDF'
        : 'Unlock the full book to enable PDF download';

      const totalPages = Math.max(1, Number(chapter.pdf_total_pages) || 1);
      const freeLimit = chapter.free_page_limit || Math.max(1, Math.floor(totalPages * 0.3));
      els.readerProgressPill.textContent = chapter.is_unlocked
        ? `Full Book · ${totalPages} pages unlocked`
        : `Free 30% Preview · Pages 1–${freeLimit} of ${totalPages}`;

      renderFullBookPdfInReader(chapter);
      return;
    }

    // Mode 2: Manga / Image ZIP Vertical Strip
    if (contentType === 'manga_zip') {
      if (fontGroup) fontGroup.hidden = true;
      els.readerPrevBtn.hidden = false;
      els.readerNextBtn.hidden = false;

      const pages = Array.isArray(chapter.media_pages) ? chapter.media_pages : [];
      const ds = chapter.display_settings || {};
      const widthPct = Math.min(100, Math.max(50, Number(ds.width) || 85));
      const brightness = Number(ds.brightness) || 100;
      const contrast = Number(ds.contrast) || 100;
      const saturation = ds.saturation !== undefined ? Number(ds.saturation) : 100;
      const preset = ds.preset || 'original';
      const filterCss = `brightness(${brightness}%) contrast(${contrast}%) saturate(${saturation}%)${preset === 'warm-paper' ? ' sepia(16%)' : ''}`;

      const standardChapters =
        uiState.activeSeries && Array.isArray(uiState.activeSeries.chapters)
          ? uiState.activeSeries.chapters.filter((c) => c.content_type !== 'full_pdf')
          : [];

      els.readerSeriesName.textContent = chapter.series_title || 'ReadRealm';
      els.readerChapterTitle.textContent = `Chapter ${chapter.chapter_number}: ${chapter.title}`;
      els.readerProgressPill.textContent = standardChapters.length
        ? `Chapter ${chapter.chapter_number} of ${standardChapters.length} · ${pages.length} pages`
        : `Chapter ${chapter.chapter_number} · ${pages.length} pages`;

      els.readerPrevBtn.disabled = !chapter.prev_chapter_id;
      els.readerPrevBtn.dataset.targetChapterId = chapter.prev_chapter_id || '';
      els.readerNextBtn.disabled = !chapter.next_chapter_id;
      els.readerNextBtn.dataset.targetChapterId = chapter.next_chapter_id || '';
      els.readerDownloadBtn.disabled = false;

      const pagesMarkup = pages
        .map(
          (url, idx) =>
            `<img class="manga-strip__page" src="${escapeHtml(url)}" alt="Page ${idx + 1}" loading="lazy" style="filter:${filterCss};" />`
        )
        .join('');

      els.readerCanvas.innerHTML = `
        <div class="manga-strip ${preset === 'warm-paper' ? 'manga-strip--warm' : ''}" style="width:${widthPct}%;">
          ${pagesMarkup || '<div class="empty-state"><p>No manga pages available.</p></div>'}
        </div>`;
      els.readerCanvas.scrollTop = 0;
      return;
    }

    // Mode 3: Text / Custom Writer Rich-Text Chapter
    if (fontGroup) fontGroup.hidden = false;
    els.readerPrevBtn.hidden = false;
    els.readerNextBtn.hidden = false;

    const fontSize = API.getReaderFontSize();
    const standardChapters =
      uiState.activeSeries && Array.isArray(uiState.activeSeries.chapters)
        ? uiState.activeSeries.chapters.filter((c) => c.content_type !== 'full_pdf')
        : [];

    els.readerSeriesName.textContent = chapter.series_title || 'ReadRealm';
    els.readerChapterTitle.textContent = `Chapter ${chapter.chapter_number}: ${chapter.title}`;
    els.readerFontValue.textContent = `${fontSize}px`;
    els.readerProgressPill.textContent = standardChapters.length
      ? `Chapter ${chapter.chapter_number} of ${standardChapters.length}`
      : `Chapter ${chapter.chapter_number}`;

    els.readerPrevBtn.disabled = !chapter.prev_chapter_id;
    els.readerPrevBtn.dataset.targetChapterId = chapter.prev_chapter_id || '';
    els.readerNextBtn.disabled = !chapter.next_chapter_id;
    els.readerNextBtn.dataset.targetChapterId = chapter.next_chapter_id || '';
    els.readerDownloadBtn.disabled = false;

    const rawContent = String(chapter.content || '');
    const looksLikeHtml = /<\/?(p|h1|h2|h3|div|ul|ol|li|blockquote|strong|b|em|i|u|br|hr)\b/i.test(rawContent);
    const bodyHtml = looksLikeHtml
      ? sanitizeRichHtml(rawContent)
      : rawContent
          .split(/\n\s*\n/)
          .map((p) => p.trim())
          .filter(Boolean)
          .map((p) => `<p>${escapeHtml(p)}</p>`)
          .join('');

    els.readerCanvas.innerHTML = `
      <div class="reader-paper">
        <div class="reader-paper__kicker">${escapeHtml(chapter.category_name || '')} &middot; Chapter ${chapter.chapter_number}</div>
        <h1 class="reader-paper__title">${escapeHtml(chapter.title)}</h1>
        <div class="reader-paper__body" id="reader-body-text" style="font-size: ${fontSize}px;">
          ${bodyHtml}
        </div>
      </div>`;
    els.readerCanvas.scrollTop = 0;
  }

  /**
   * Renders a Full Book PDF via PDF.js.
   * Enforces the 30% free preview cutoff when locked, appending a high-contrast paywall card.
   */
  async function renderFullBookPdfInReader(chapter) {
    const seq = ++uiState.pdfRenderSeq;
    uiState.activePdfDoc = null;

    if (!window.pdfjsLib) {
      els.readerCanvas.innerHTML = `
        <div class="reader-paper">
          <div class="reader-locked-gate">
            <h3>PDF Viewer Unavailable</h3>
            <p>PDF.js failed to load. Please check your connection and try again.</p>
          </div>
        </div>`;
      return;
    }

    els.readerCanvas.innerHTML = `
      <div class="pdf-pages-stack" id="reader-pdf-stack">
        <div class="skeleton-block" style="width:100%;height:420px;"></div>
      </div>`;
    els.readerCanvas.scrollTop = 0;

    try {
      const pdfDoc = await window.pdfjsLib.getDocument(chapter.pdf_url).promise;
      if (seq !== uiState.pdfRenderSeq) return;
      uiState.activePdfDoc = pdfDoc;

      const totalPages = pdfDoc.numPages || chapter.pdf_total_pages || 1;
      const freeLimit = chapter.free_page_limit || Math.max(1, Math.floor(totalPages * 0.3));
      const renderLimit = chapter.is_unlocked ? totalPages : Math.min(freeLimit, totalPages);

      const stack = document.getElementById('reader-pdf-stack');
      if (!stack) return;
      stack.innerHTML = '';

      await appendPdfPagesToStack(pdfDoc, 1, renderLimit, totalPages, stack, seq);
      if (seq !== uiState.pdfRenderSeq) return;

      if (!chapter.is_unlocked && renderLimit < totalPages) {
        const paywall = document.createElement('div');
        paywall.className = 'pdf-paywall-card';
        paywall.id = 'reader-pdf-paywall';
        paywall.innerHTML = `
          <div class="pdf-paywall-card__icon" aria-hidden="true">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
              <rect x="5" y="11" width="14" height="10" rx="2"/>
              <path d="M8 11V7a4 4 0 0 1 8 0v4"/>
            </svg>
          </div>
          <h3>Free Reading Limit Reached</h3>
          <p>
            You've read the free 30% preview (Pages 1&ndash;${freeLimit} of ${totalPages}).
            Use <strong>${chapter.credit_cost} Credits</strong> to unlock the full book and PDF download.
          </p>
          <div class="pdf-paywall-card__actions">
            <button
              type="button"
              class="pill-btn pill-btn--white-lg"
              id="reader-pdf-unlock-btn"
              data-chapter-id="${chapter.id}"
            >
              Unlock Full Book (${chapter.credit_cost} Credits)
            </button>
            <button type="button" class="pill-btn pill-btn--outline" style="background:transparent;color:#FFFFFF;border-color:rgba(255,255,255,0.35);" data-open-modal="subscription">
              View Unlimited Plan
            </button>
          </div>`;
        stack.appendChild(paywall);
      }
    } catch (err) {
      if (seq !== uiState.pdfRenderSeq) return;
      els.readerCanvas.innerHTML = `
        <div class="reader-paper">
          <div class="reader-locked-gate">
            <h3>Could not render PDF</h3>
            <p>${escapeHtml(err.message)}</p>
          </div>
        </div>`;
    }
  }

  async function appendPdfPagesToStack(pdfDoc, startPage, endPage, totalPages, stackEl, seq) {
    for (let pageNum = startPage; pageNum <= endPage; pageNum += 1) {
      if (seq !== uiState.pdfRenderSeq) return;
      const page = await pdfDoc.getPage(pageNum);
      if (seq !== uiState.pdfRenderSeq) return;

      const viewport = page.getViewport({ scale: 1.45 });
      const card = document.createElement('div');
      card.className = 'pdf-page-card';
      card.innerHTML = `
        <div class="pdf-page-card__label">
          <span>Page ${pageNum} of ${totalPages}</span>
          <span>ReadRealm Full Book</span>
        </div>`;

      const canvas = document.createElement('canvas');
      canvas.width = viewport.width;
      canvas.height = viewport.height;
      card.appendChild(canvas);
      stackEl.appendChild(card);

      const ctx = canvas.getContext('2d');
      await page.render({ canvasContext: ctx, viewport }).promise;
    }
  }

  function renderReaderLocked(info) {
    const user = API.getCurrentUser();
    const chapters =
      uiState.activeSeries && Array.isArray(uiState.activeSeries.chapters)
        ? uiState.activeSeries.chapters
        : [];
    const idx = chapters.findIndex((c) => Number(c.id) === Number(info.chapterId));
    const prevCh = idx > 0 ? chapters[idx - 1] : null;
    const nextCh = idx >= 0 && idx < chapters.length - 1 ? chapters[idx + 1] : null;

    els.readerChapterTitle.textContent = info.chapterNumber
      ? `Chapter ${info.chapterNumber}: ${info.title}`
      : info.title;
    els.readerProgressPill.textContent =
      info.chapterNumber && chapters.length
        ? `Chapter ${info.chapterNumber} of ${chapters.length}`
        : 'Locked Chapter';

    els.readerPrevBtn.disabled = !prevCh;
    els.readerPrevBtn.dataset.targetChapterId = prevCh ? prevCh.id : '';
    els.readerNextBtn.disabled = !nextCh;
    els.readerNextBtn.dataset.targetChapterId = nextCh ? nextCh.id : '';
    els.readerDownloadBtn.disabled = true;

    const balanceLine = user
      ? `Unlock this chapter for <strong>${info.creditCost} Credits</strong> (current balance: ${user.credits} Credits), or upgrade to Unlimited for instant access.`
      : `Log in to unlock this chapter for <strong>${info.creditCost} Credits</strong>, or upgrade to Unlimited for instant access.`;

    els.readerCanvas.innerHTML = `
      <div class="reader-paper">
        <div class="reader-locked-gate">
          <span class="eyebrow-tag">${info.chapterNumber ? `CHAPTER ${info.chapterNumber} LOCKED` : 'CHAPTER LOCKED'}</span>
          <h3>${escapeHtml(info.title)}</h3>
          <p>${balanceLine}</p>
          <div style="display:flex;justify-content:center;gap:10px;flex-wrap:wrap;">
            <button type="button" class="pill-btn pill-btn--primary" id="reader-inline-unlock" data-chapter-id="${info.chapterId}">
              ${user ? `Unlock (${info.creditCost} Credits)` : 'Log In to Unlock'}
            </button>
            <button type="button" class="pill-btn pill-btn--ghost" data-open-modal="subscription">
              View Subscription Plans
            </button>
          </div>
        </div>
      </div>`;
    els.readerCanvas.scrollTop = 0;
  }

  /* ------------------------------------------------------------------------
     Real Server-Generated PDF Download (GET /api/chapters/:id/download)
     ------------------------------------------------------------------------ */
  async function triggerRealPdfDownload(chapterId, chapterNum, triggerEl) {
    if (triggerEl) triggerEl.disabled = true;
    try {
      const { blob, filename } = await API.downloadChapterBlob(
        chapterId,
        `readrealm-chapter-${chapterNum || chapterId}.pdf`
      );
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      a.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 1500);

      triggerPulse(triggerEl);
      showToast(`Downloaded ${chapterNum ? `Chapter ${chapterNum}` : 'chapter'} PDF`, 'success');
    } catch (err) {
      if (err.status === 403) {
        showToast('Unlock this chapter first to download its PDF.', 'warn');
      } else {
        showToast(err.message || 'Could not download PDF', 'warn');
      }
    } finally {
      if (triggerEl) triggerEl.disabled = false;
    }
  }

  /* ------------------------------------------------------------------------
     MODAL 3: 3-Tier Subscription Modal (POST /api/subscriptions/upgrade)
     ------------------------------------------------------------------------ */
  function renderSubscriptionModal() {
    const user = API.getCurrentUser();
    const currentTier = user ? user.subscription_tier : 'free';

    els.subscriptionTierGrid.innerHTML = API.SUBSCRIPTION_TIERS.map((tier) => {
      const isActive = Boolean(user && currentTier === tier.id);
      const cardClasses = [
        'tier-card',
        tier.highlight ? 'tier-card--featured' : '',
        tier.unlimited ? 'tier-card--unlimited' : '',
        isActive ? 'tier-card--active' : ''
      ]
        .filter(Boolean)
        .join(' ');

      const featuresHtml = tier.features
        .map(
          (feat) => `
          <li>
            <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
              <path d="M4.5 10.5L8.2 14.2L15.8 6.5"/>
            </svg>
            <span>${escapeHtml(feat)}</span>
          </li>`
        )
        .join('');

      const btnLabel = isActive
        ? tier.unlimited
          ? 'Active Plan'
          : `Add +${tier.creditsGrant} Credits Again`
        : `Subscribe to ${tier.name}`;

      return `
        <div class="${cardClasses}">
          <div class="tier-card__top">
            <span class="tier-badge">${escapeHtml(tier.badge)}</span>
            ${isActive ? '<span class="tier-active-pill">Active</span>' : ''}
          </div>
          <h3 class="tier-card__name">${escapeHtml(tier.name)}</h3>
          <div class="tier-card__price">
            <strong>${escapeHtml(tier.price)}</strong>
            <span>${escapeHtml(tier.period)}</span>
          </div>
          <p class="tier-card__tagline">${escapeHtml(tier.tagline)}</p>
          <ul class="tier-features">${featuresHtml}</ul>
          <button
            type="button"
            class="pill-btn ${tier.unlimited || tier.highlight ? 'pill-btn--primary' : 'pill-btn--outline'}"
            data-subscribe-tier="${escapeHtml(tier.id)}"
            ${isActive && tier.unlimited ? 'disabled' : ''}
          >
            ${escapeHtml(btnLabel)}
          </button>
        </div>`;
    }).join('');
  }

  /* ------------------------------------------------------------------------
     MODAL 4: Request a Book Modal (POST /api/book-requests & GET /api/book-requests/my)
     ------------------------------------------------------------------------ */
  async function renderRequestBookModal() {
    const user = API.getCurrentUser();

    if (!user || user.subscription_tier !== 'unlimited') {
      els.requestBookBody.innerHTML = `
        <div class="upgrade-gate">
          <div class="upgrade-gate__icon" aria-hidden="true">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round">
              <path d="M12 3L14.8 8.7L21 9.6L16.5 14L17.6 20.2L12 17.2L6.4 20.2L7.5 14L3 9.6L9.2 8.7L12 3Z"/>
            </svg>
          </div>
          <h3>Unlock "Request a Book" with Unlimited</h3>
          <p>
            Looking for a specific textbook, study guide, light novel, or manga volume?
            <strong>Unlimited</strong> members can submit custom title requests directly to our curation team—plus enjoy infinite chapter unlocks.
          </p>
          <button type="button" class="pill-btn pill-btn--white" data-open-modal="subscription">
            Upgrade to Unlimited
          </button>
        </div>`;
      return;
    }

    const confirmationHtml = uiState.lastRequestSuccess
      ? `<div class="request-confirmation">Request saved: <strong>${escapeHtml(uiState.lastRequestSuccess)}</strong> has been submitted to our curation queue.</div>`
      : '';

    const categoryOptions =
      uiState.categories.length > 0
        ? uiState.categories
            .map((c) => `<option value="${escapeHtml(c.name)}">${escapeHtml(c.name)}</option>`)
            .join('')
        : `
          <option value="Books & Study Materials">Books &amp; Study Materials</option>
          <option value="Light Novels">Light Novels</option>
          <option value="Novels">Novels</option>
          <option value="Comics & Manga">Comics &amp; Manga</option>`;

    els.requestBookBody.innerHTML = `
      ${confirmationHtml}
      <form class="form-stack" id="request-book-form">
        <div class="form-field">
          <label for="req-title-input">Book or Series Title</label>
          <input
            type="text"
            id="req-title-input"
            name="title"
            class="form-input"
            placeholder="e.g., Designing Data-Intensive Applications or Vagabond Vol. 1"
            required
          />
        </div>
        <div class="form-field">
          <label for="req-category-select">Category</label>
          <select id="req-category-select" name="category" class="form-select">
            ${categoryOptions}
          </select>
        </div>
        <div class="form-field">
          <label for="req-notes-input">Author, Edition, or Notes</label>
          <textarea
            id="req-notes-input"
            name="author_or_notes"
            class="form-textarea"
            placeholder="Share author name, ISBN, edition, or why you'd like this added..."
          ></textarea>
        </div>
        <div class="form-actions">
          <button type="button" class="pill-btn pill-btn--ghost" data-close-modal>Cancel</button>
          <button type="submit" class="pill-btn pill-btn--primary" id="req-submit-btn">Submit Request</button>
        </div>
      </form>
      <div class="requests-history" id="my-requests-container">
        <h3>Your Submitted Requests</h3>
        <div class="skeleton-block skeleton-chapter-row"></div>
      </div>`;

    // Hydrate user's submitted requests from GET /api/book-requests/my
    try {
      const requests = await API.getMyBookRequests();
      const container = document.getElementById('my-requests-container');
      if (!container) return;

      if (requests.length === 0) {
        container.innerHTML = `
          <h3>Your Submitted Requests (0)</h3>
          <p style="font-size:0.84rem;color:var(--text-muted);margin:0;">You haven't requested any titles yet.</p>`;
      } else {
        container.innerHTML = `
          <h3>Your Submitted Requests (${requests.length})</h3>
          ${requests
            .map(
              (req) => `
              <div class="request-item">
                <div>
                  <strong>${escapeHtml(req.title)}</strong>
                  <span>${escapeHtml(req.category)}${req.author_or_notes ? ' &middot; ' + escapeHtml(req.author_or_notes) : ''}</span>
                </div>
                <span class="status-chip status-chip--${escapeHtml(req.status || 'pending')}">${escapeHtml(req.status || 'pending')}</span>
              </div>`
            )
            .join('')}`;
      }
    } catch (err) {
      const container = document.getElementById('my-requests-container');
      if (container) {
        container.innerHTML = `<p style="font-size:0.84rem;color:var(--danger);">${escapeHtml(err.message)}</p>`;
      }
    }
  }

  /* ------------------------------------------------------------------------
     MODAL 5: Real Authentication Modal (Log In / Sign Up / Profile & Log Out)
     ------------------------------------------------------------------------ */
  function renderLoginModal() {
    const user = API.getCurrentUser();

    if (user) {
      els.loginModalTitle.textContent = 'Your ReadRealm Account';
      const initials = String(user.name || 'RR')
        .split(/\s+/)
        .slice(0, 2)
        .map((n) => n[0] || '')
        .join('')
        .toUpperCase();
      const tierDisplay =
        user.subscription_tier.charAt(0).toUpperCase() + user.subscription_tier.slice(1);
      const creditsDisplay =
        user.subscription_tier === 'unlimited' ? '∞' : String(user.credits);

      els.loginModalBody.innerHTML = `
        <div class="account-card">
          <div class="account-card__head">
            <span class="avatar-circle">${escapeHtml(initials || 'RR')}</span>
            <div>
              <strong style="display:block;font-size:1rem;">${escapeHtml(user.name)}</strong>
              <span style="font-size:0.84rem;color:var(--text-muted);">${escapeHtml(user.email)}</span>
            </div>
          </div>
          <div class="account-stats">
            <div class="account-stat">
              <strong>${escapeHtml(tierDisplay)}</strong>
              <span>Plan</span>
            </div>
            <div class="account-stat">
              <strong>${escapeHtml(creditsDisplay)}</strong>
              <span>Credits</span>
            </div>
            <div class="account-stat">
              <strong>${API.getBookmarkCount()}</strong>
              <span>Bookmarks</span>
            </div>
          </div>
        </div>
        <div class="form-actions" style="justify-content:space-between;flex-wrap:wrap;">
          <div style="display:flex;gap:8px;flex-wrap:wrap;">
            <button type="button" class="pill-btn pill-btn--ghost" data-open-modal="subscription">Manage Plan</button>
            ${
              user.role === 'admin'
                ? '<a href="/admin.html" class="pill-btn pill-btn--admin">Admin Panel</a>'
                : ''
            }
          </div>
          <button type="button" class="pill-btn pill-btn--outline" id="auth-logout-btn">Log Out</button>
        </div>`;
      return;
    }

    const isRegister = uiState.authMode === 'register';
    els.loginModalTitle.textContent = isRegister
      ? 'Create your ReadRealm account'
      : 'Sign in to ReadRealm';

    const promptHtml = uiState.authPromptMessage
      ? `<div class="form-banner form-banner--info">${escapeHtml(uiState.authPromptMessage)}</div>`
      : '';
    const errorHtml = uiState.authErrorMessage
      ? `<div class="form-banner form-banner--error">${escapeHtml(uiState.authErrorMessage)}</div>`
      : '';

    els.loginModalBody.innerHTML = `
      <div class="auth-tabs" role="tablist" aria-label="Authentication mode">
        <button type="button" class="auth-tab-btn ${!isRegister ? 'is-active' : ''}" role="tab" aria-selected="${!isRegister}" data-auth-mode="login">
          Log In
        </button>
        <button type="button" class="auth-tab-btn ${isRegister ? 'is-active' : ''}" role="tab" aria-selected="${isRegister}" data-auth-mode="register">
          Sign Up
        </button>
      </div>
      ${promptHtml}
      ${errorHtml}
      <form class="form-stack" id="auth-submit-form" data-mode="${uiState.authMode}">
        ${
          isRegister
            ? `
            <div class="form-field">
              <label for="auth-name-input">Full Name</label>
              <input
                type="text"
                id="auth-name-input"
                name="name"
                class="form-input"
                placeholder="Alex Rivera"
                minlength="2"
                required
              />
            </div>`
            : ''
        }
        <div class="form-field">
          <label for="auth-email-input">Email Address</label>
          <input
            type="email"
            id="auth-email-input"
            name="email"
            class="form-input"
            placeholder="you@example.com"
            required
          />
        </div>
        <div class="form-field">
          <label for="auth-password-input">Password</label>
          <input
            type="password"
            id="auth-password-input"
            name="password"
            class="form-input"
            placeholder="${isRegister ? 'At least 6 characters' : 'Enter your password'}"
            minlength="6"
            required
          />
        </div>
        <button type="submit" class="pill-btn pill-btn--primary" id="auth-submit-btn" style="width:100%;">
          ${isRegister ? 'Create Account (+15 Free Credits)' : 'Log In'}
        </button>
      </form>
      ${
        !isRegister
          ? `
          <div class="demo-hint-box">
            <strong>Seeded Demo Accounts:</strong><br/>
            Reader: <code>reader@readrealm.com</code> / <code>reader123</code><br/>
            Admin: <code>admin@readrealm.com</code> / <code>admin123</code>
          </div>`
          : ''
      }`;
  }

  /* ------------------------------------------------------------------------
     DRAWER 6: Bookmarks Drawer (Live GET /api/bookmarks)
     ------------------------------------------------------------------------ */
  async function renderBookmarksDrawer() {
    if (!API.isLoggedIn()) {
      els.bookmarksList.innerHTML = `
        <div class="empty-state">
          <h3>Sign in to sync your Bookmarks</h3>
          <p style="margin-bottom:16px;">Log in or create a free account to save titles across sessions.</p>
          <button type="button" class="pill-btn pill-btn--primary" id="bookmarks-login-cta">Log In / Sign Up</button>
        </div>`;
      return;
    }

    els.bookmarksList.innerHTML = `
      <div class="skeleton-block skeleton-chapter-row"></div>
      <div class="skeleton-block skeleton-chapter-row"></div>`;

    try {
      const items = await API.getBookmarks();
      renderHeaderState();

      if (items.length === 0) {
        els.bookmarksList.innerHTML = `
          <div class="empty-state">
            <h3>No bookmarks yet</h3>
            <p>Click any title and press Bookmark to save it to your reading shelf.</p>
          </div>`;
        return;
      }

      els.bookmarksList.innerHTML = items
        .map(
          (series) => `
          <div class="bookmark-row">
            <button type="button" class="bookmark-row__open" data-open-series="${escapeHtml(series.id)}">
              <span class="bookmark-row__cover">${renderCoverSVG(series, true)}</span>
              <span class="bookmark-row__meta">
                <span class="bookmark-row__title">${escapeHtml(series.title)}</span>
                <span class="bookmark-row__sub">${escapeHtml(series.category_name)} &middot; ${escapeHtml(series.subcategory_name)}</span>
              </span>
            </button>
            <button
              type="button"
              class="icon-close-btn"
              data-remove-bookmark="${escapeHtml(series.id)}"
              aria-label="Remove ${escapeHtml(series.title)} from bookmarks"
              title="Remove bookmark"
            >
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                <path d="M18 6L6 18M6 6L18 18"/>
              </svg>
            </button>
          </div>`
        )
        .join('');
    } catch (err) {
      els.bookmarksList.innerHTML = `
        <div class="empty-state">
          <h3>Could not load bookmarks</h3>
          <p>${escapeHtml(err.message)}</p>
        </div>`;
    }
  }

  /* ------------------------------------------------------------------------
     Event Delegation & Interactive Handlers
     ------------------------------------------------------------------------ */
  function bindEvents() {
    // Primary Navigation Actions
    document.querySelectorAll('[data-nav-action]').forEach((link) => {
      link.addEventListener('click', (e) => {
        const action = link.getAttribute('data-nav-action');
        if (action === 'originals') {
          uiState.activeCategorySlug = 'all';
          uiState.activeSubCategorySlug = 'all';
          renderCategoryTabs();
          renderSubCategoryPills();
          loadCatalog(true);
        } else if (action === 'categories') {
          uiState.activeCategorySlug = 'all';
          uiState.activeSubCategorySlug = 'all';
          renderCategoryTabs();
          renderSubCategoryPills();
          loadCatalog(true);
        } else if (action === 'rankings') {
          e.preventDefault();
          document.getElementById('section-rankings').scrollIntoView({ behavior: 'smooth' });
        }
      });
    });

    // Ranking Mode Toggle (Trending / Popular)
    document.querySelectorAll('[data-ranking-mode]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const mode = btn.getAttribute('data-ranking-mode');
        if (mode === uiState.rankingMode) return;

        uiState.rankingMode = mode;
        document.querySelectorAll('[data-ranking-mode]').forEach((b) => {
          const active = b.getAttribute('data-ranking-mode') === mode;
          b.classList.toggle('is-active', active);
          b.setAttribute('aria-selected', String(active));
        });
        loadRankings(true);
      });
    });

    // Rankings "View all >" Toggle
    els.rankingsViewAllBtn.addEventListener('click', () => {
      uiState.rankingsExpanded = !uiState.rankingsExpanded;
      renderRankings(true);
    });

    // Category Tabs (Event Delegation)
    els.categoryTabs.addEventListener('click', (e) => {
      const tab = e.target.closest('[data-category-slug]');
      if (!tab) return;
      uiState.activeCategorySlug = tab.getAttribute('data-category-slug');
      uiState.activeSubCategorySlug = 'all';
      renderCategoryTabs();
      renderSubCategoryPills();
      loadCatalog(true);
    });

    // Sub-Category Pill Filters (Event Delegation)
    els.subcategoryPills.addEventListener('click', (e) => {
      const pill = e.target.closest('[data-subcategory-slug]');
      if (!pill) return;
      uiState.activeSubCategorySlug = pill.getAttribute('data-subcategory-slug');
      renderSubCategoryPills();
      loadCatalog(true);
    });

    // Expand-the-Same-Element Header Search
    els.searchToggleBtn.addEventListener('click', () => {
      const isExpanded = els.searchExpand.getAttribute('data-expanded') === 'true';
      setSearchExpanded(!isExpanded);
    });

    els.searchInput.addEventListener('input', (e) => {
      scheduleLiveSearch(e.target.value);
    });

    els.searchResults.addEventListener('click', (e) => {
      const item = e.target.closest('[data-search-open]');
      if (!item) return;
      const seriesId = item.getAttribute('data-search-open');
      setSearchExpanded(false);
      openSeriesDetail(seriesId);
    });

    document.addEventListener('click', (e) => {
      if (
        els.searchExpand.getAttribute('data-expanded') === 'true' &&
        !els.searchExpand.contains(e.target)
      ) {
        setSearchExpanded(false);
      }
    });

    // Floating Right-Edge "Recently Viewed" Dock
    els.rvToggleBtn.addEventListener('click', () => setRecentlyViewedExpanded(true));
    els.rvCloseBtn.addEventListener('click', () => setRecentlyViewedExpanded(false));
    els.rvClearBtn.addEventListener('click', () => {
      API.clearRecentlyViewed();
      renderRecentlyViewed();
      showToast('Recently viewed history cleared');
    });

    // Global Delegation: Open Series, Open Modal/Drawer, Close Modal
    document.addEventListener('click', (e) => {
      const seriesTrigger = e.target.closest('[data-open-series]');
      if (seriesTrigger) {
        const seriesId = seriesTrigger.getAttribute('data-open-series');
        setRecentlyViewedExpanded(false);
        openSeriesDetail(seriesId);
        return;
      }

      const modalTrigger = e.target.closest('[data-open-modal]');
      if (modalTrigger) {
        const key = modalTrigger.getAttribute('data-open-modal');
        if (key === 'subscription') {
          renderSubscriptionModal();
        } else if (key === 'request-book') {
          uiState.lastRequestSuccess = null;
          renderRequestBookModal();
        } else if (key === 'login') {
          uiState.authPromptMessage = '';
          uiState.authErrorMessage = '';
          renderLoginModal();
        } else if (key === 'bookmarks') {
          renderBookmarksDrawer();
        }
        openModal(key);
        return;
      }

      if (e.target.closest('[data-close-modal]')) {
        closeAllModals();
      }
    });

    els.backdrop.addEventListener('click', closeAllModals);

    document.addEventListener('keydown', (e) => {
      if (e.key !== 'Escape') return;
      if (uiState.activeModal) {
        closeAllModals();
      } else if (els.searchExpand.getAttribute('data-expanded') === 'true') {
        setSearchExpanded(false);
      } else if (els.rvDock.getAttribute('data-expanded') === 'true') {
        setRecentlyViewedExpanded(false);
      }
    });

    /* ----------------------------------------------------------------------
       Series Detail Modal Actions (Bookmark, Unlock, Read, Real PDF Download)
       ---------------------------------------------------------------------- */
    els.seriesModalBody.addEventListener('click', async (e) => {
      const series = uiState.activeSeries;
      if (!series) return;

      // Toggle Bookmark (POST /api/bookmarks/:seriesId)
      const bmBtn = e.target.closest('[data-toggle-bookmark]');
      if (bmBtn) {
        if (!API.isLoggedIn()) {
          openLoginWithPrompt('Please log in or create a free account to bookmark series.');
          return;
        }

        bmBtn.disabled = true;
        try {
          const res = await API.toggleBookmark(series.id);
          bmBtn.classList.toggle('is-bookmarked', res.bookmarked);
          bmBtn.setAttribute('aria-pressed', String(res.bookmarked));
          const morph = bmBtn.querySelector('.icon-morph');
          if (morph) morph.setAttribute('data-state', res.bookmarked ? 'b' : 'a');
          const label = bmBtn.querySelector('.bookmark-btn__label');
          if (label) label.textContent = res.bookmarked ? 'Bookmarked' : 'Bookmark';

          triggerPulse(bmBtn);
          renderHeaderState();
          renderRankings(false);
          renderCatalogGrid(false);
          showToast(
            res.bookmarked
              ? `Bookmarked "${series.title}"`
              : `Removed "${series.title}" from Bookmarks`,
            res.bookmarked ? 'success' : ''
          );
        } catch (err) {
          showToast(err.message, 'warn');
        } finally {
          bmBtn.disabled = false;
        }
        return;
      }

      // Unlock Locked Chapter or Full Book (POST /api/chapters/:id/unlock)
      const unlockBtn = e.target.closest('[data-unlock-chapter-id]');
      if (unlockBtn) {
        if (!API.isLoggedIn()) {
          openLoginWithPrompt('Sign in to unlock chapters and full books using your ReadRealm credits.');
          return;
        }

        const chapterId = Number(unlockBtn.getAttribute('data-unlock-chapter-id'));
        const chNum = Number(unlockBtn.getAttribute('data-chapter-num'));
        const isFullBook = unlockBtn.getAttribute('data-is-fullbook') === 'true';
        unlockBtn.disabled = true;

        try {
          const result = await API.unlockChapter(chapterId);
          const morph = unlockBtn.querySelector('.icon-morph');
          if (morph) morph.setAttribute('data-state', 'b');
          triggerPulse(unlockBtn);
          renderHeaderState();

          const subject = isFullBook ? 'Full book' : `Chapter ${chNum}`;
          showToast(
            result.free_via_unlimited
              ? `${subject} unlocked free via Unlimited`
              : `${subject} unlocked (-${result.cost_paid} Credits)`,
            'success'
          );

          // Update cached series chapter/full_book status immediately and re-render
          if (uiState.activeSeries) {
            if (Array.isArray(uiState.activeSeries.chapters)) {
              const targetCh = uiState.activeSeries.chapters.find(
                (c) => Number(c.id) === chapterId
              );
              if (targetCh) targetCh.is_unlocked = true;
            }
            if (uiState.activeSeries.full_book && Number(uiState.activeSeries.full_book.id) === chapterId) {
              uiState.activeSeries.full_book.is_unlocked = true;
            }
          }

          window.setTimeout(() => {
            if (uiState.activeSeries && Number(uiState.activeSeries.id) === Number(series.id)) {
              renderSeriesDetailContent(uiState.activeSeries);
              const readNowBtn = isFullBook
                ? els.seriesModalBody.querySelector('.full-book-panel .pill-btn--primary')
                : els.seriesModalBody.querySelector(
                    `[data-chapter-row-id="${chapterId}"] .pill-btn--primary`
                  );
              triggerPulse(readNowBtn);
            }
          }, 240);
        } catch (err) {
          unlockBtn.disabled = false;
          if (err.status === 401) {
            openLoginWithPrompt('Your session expired. Please log in again.');
          } else if (err.status === 400 && err.data && typeof err.data.required === 'number') {
            showToast(
              `Need ${err.data.required} Credits (you have ${err.data.credits}). Upgrade your plan to add credits!`,
              'warn'
            );
            renderSubscriptionModal();
            openModal('subscription');
          } else {
            showToast(err.message || 'Could not unlock chapter', 'warn');
          }
        }
        return;
      }

      // Locked Full Book PDF Download click -> prompt to unlock with credits first
      const lockedPdfBtn = e.target.closest('[data-locked-pdf-download]');
      if (lockedPdfBtn) {
        const cost = lockedPdfBtn.getAttribute('data-cost') || '5';
        if (!API.isLoggedIn()) {
          openLoginWithPrompt(`Sign in and unlock the full book (${cost} Credits) to download the PDF.`);
        } else {
          showToast(`Unlock the full book (${cost} Credits) first to download the PDF.`, 'warn');
          const unlockFullBtn = els.seriesModalBody.querySelector('[data-is-fullbook="true"][data-unlock-chapter-id]');
          triggerPulse(unlockFullBtn);
        }
        return;
      }

      // Read Chapter (GET /api/chapters/:id/read)
      const readBtn = e.target.closest('[data-read-chapter-id]');
      if (readBtn) {
        const chapterId = Number(readBtn.getAttribute('data-read-chapter-id'));
        openChapterReader(chapterId);
        return;
      }

      // Download Real Chapter PDF (GET /api/chapters/:id/download)
      const dlBtn = e.target.closest('[data-download-chapter-id]');
      if (dlBtn) {
        const chapterId = Number(dlBtn.getAttribute('data-download-chapter-id'));
        const chNum = Number(dlBtn.getAttribute('data-chapter-num'));
        triggerRealPdfDownload(chapterId, chNum, dlBtn);
      }
    });

    /* ----------------------------------------------------------------------
       On-Site Chapter Reader Controls
       ---------------------------------------------------------------------- */
    els.readerFontDec.addEventListener('click', () => {
      const next = API.setReaderFontSize(API.getReaderFontSize() - 2);
      els.readerFontValue.textContent = `${next}px`;
      const bodyEl = document.getElementById('reader-body-text');
      if (bodyEl) bodyEl.style.fontSize = `${next}px`;
    });

    els.readerFontInc.addEventListener('click', () => {
      const next = API.setReaderFontSize(API.getReaderFontSize() + 2);
      els.readerFontValue.textContent = `${next}px`;
      const bodyEl = document.getElementById('reader-body-text');
      if (bodyEl) bodyEl.style.fontSize = `${next}px`;
    });

    els.readerPrevBtn.addEventListener('click', () => {
      const targetId = Number(els.readerPrevBtn.dataset.targetChapterId);
      if (targetId) openChapterReader(targetId);
    });

    els.readerNextBtn.addEventListener('click', () => {
      const targetId = Number(els.readerNextBtn.dataset.targetChapterId);
      if (targetId) openChapterReader(targetId);
    });

    els.readerDownloadBtn.addEventListener('click', () => {
      if (uiState.readerChapter) {
        triggerRealPdfDownload(
          uiState.readerChapter.id,
          uiState.readerChapter.chapter_number,
          els.readerDownloadBtn
        );
      }
    });

    // Inline unlock inside Reader modal (both Standard Locked Chapter & Full Book 30% PDF Paywall)
    els.readerCanvas.addEventListener('click', async (e) => {
      // Full Book PDF 30% Paywall Unlock
      const pdfUnlockBtn = e.target.closest('#reader-pdf-unlock-btn');
      if (pdfUnlockBtn) {
        if (!API.isLoggedIn()) {
          openLoginWithPrompt('Sign in to unlock the full book and PDF download.');
          return;
        }

        const chapterId = Number(pdfUnlockBtn.getAttribute('data-chapter-id'));
        pdfUnlockBtn.disabled = true;
        try {
          const res = await API.unlockChapter(chapterId);
          triggerPulse(pdfUnlockBtn);
          renderHeaderState();

          if (uiState.readerChapter && Number(uiState.readerChapter.id) === chapterId) {
            uiState.readerChapter.is_unlocked = true;
          }
          if (uiState.activeSeries) {
            if (uiState.activeSeries.full_book && Number(uiState.activeSeries.full_book.id) === chapterId) {
              uiState.activeSeries.full_book.is_unlocked = true;
            }
            if (Array.isArray(uiState.activeSeries.chapters)) {
              const ch = uiState.activeSeries.chapters.find((c) => Number(c.id) === chapterId);
              if (ch) ch.is_unlocked = true;
            }
          }

          els.readerDownloadBtn.disabled = false;
          els.readerDownloadBtn.title = 'Download Full Book PDF';
          triggerPulse(els.readerDownloadBtn);

          showToast(
            res.free_via_unlimited
              ? 'Full book unlocked free via Unlimited!'
              : `Full book unlocked (-${res.cost_paid} Credits)!`,
            'success'
          );

          // Remove paywall and seamlessly render remaining 70% of PDF pages right in place
          const paywall = document.getElementById('reader-pdf-paywall');
          if (paywall) paywall.remove();

          if (uiState.activePdfDoc && uiState.readerChapter) {
            const totalPages = uiState.activePdfDoc.numPages || uiState.readerChapter.pdf_total_pages || 1;
            const freeLimit = uiState.readerChapter.free_page_limit || Math.max(1, Math.floor(totalPages * 0.3));
            els.readerProgressPill.textContent = `Full Book · ${totalPages} pages unlocked`;
            const stack = document.getElementById('reader-pdf-stack');
            if (stack && freeLimit < totalPages) {
              await appendPdfPagesToStack(
                uiState.activePdfDoc,
                freeLimit + 1,
                totalPages,
                totalPages,
                stack,
                uiState.pdfRenderSeq
              );
            }
          } else {
            openChapterReader(chapterId);
          }
        } catch (err) {
          pdfUnlockBtn.disabled = false;
          if (err.status === 400 && err.data && typeof err.data.required === 'number') {
            showToast(
              `Need ${err.data.required} Credits (you have ${err.data.credits}). Upgrade your plan to add credits!`,
              'warn'
            );
            renderSubscriptionModal();
            openModal('subscription');
          } else {
            showToast(err.message || 'Could not unlock full book', 'warn');
          }
        }
        return;
      }

      const inlineBtn = e.target.closest('#reader-inline-unlock');
      if (!inlineBtn) return;

      if (!API.isLoggedIn()) {
        openLoginWithPrompt('Sign in to unlock chapters with your credits.');
        return;
      }

      const chapterId = Number(inlineBtn.getAttribute('data-chapter-id'));
      inlineBtn.disabled = true;
      try {
        const res = await API.unlockChapter(chapterId);
        triggerPulse(inlineBtn);
        renderHeaderState();
        if (uiState.activeSeries && Array.isArray(uiState.activeSeries.chapters)) {
          const ch = uiState.activeSeries.chapters.find((c) => Number(c.id) === chapterId);
          if (ch) ch.is_unlocked = true;
        }
        showToast(
          res.free_via_unlimited
            ? 'Chapter unlocked free via Unlimited'
            : `Chapter unlocked (-${res.cost_paid} Credits)`,
          'success'
        );
        window.setTimeout(() => openChapterReader(chapterId), 200);
      } catch (err) {
        inlineBtn.disabled = false;
        if (err.status === 400 && err.data && typeof err.data.required === 'number') {
          showToast(
            `Need ${err.data.required} Credits. Upgrade your plan to add credits!`,
            'warn'
          );
          renderSubscriptionModal();
          openModal('subscription');
        } else {
          showToast(err.message, 'warn');
        }
      }
    });

    /* ----------------------------------------------------------------------
       Subscription Upgrade (POST /api/subscriptions/upgrade)
       ---------------------------------------------------------------------- */
    els.subscriptionTierGrid.addEventListener('click', async (e) => {
      const subBtn = e.target.closest('[data-subscribe-tier]');
      if (!subBtn) return;

      if (!API.isLoggedIn()) {
        openLoginWithPrompt('Sign in or create a free account to activate a subscription plan.');
        return;
      }

      const tierId = subBtn.getAttribute('data-subscribe-tier');
      subBtn.disabled = true;
      try {
        const res = await API.upgradeSubscription(tierId);
        triggerPulse(subBtn);
        renderHeaderState();
        renderSubscriptionModal();

        const msg =
          res.tier === 'unlimited'
            ? 'Unlimited Plan active! Infinite credits + Request a Book unlocked.'
            : `${res.tier.charAt(0).toUpperCase() + res.tier.slice(1)} Plan active! +${res.credits_added} Credits added (Balance: ${res.credits}).`;
        showToast(msg, 'success');
      } catch (err) {
        subBtn.disabled = false;
        showToast(err.message || 'Subscription upgrade failed', 'warn');
      }
    });

    /* ----------------------------------------------------------------------
       Request a Book Submission (POST /api/book-requests)
       ---------------------------------------------------------------------- */
    els.requestBookBody.addEventListener('submit', async (e) => {
      if (e.target.id !== 'request-book-form') return;
      e.preventDefault();

      const submitBtn = document.getElementById('req-submit-btn');
      const formData = new FormData(e.target);
      if (submitBtn) submitBtn.disabled = true;

      try {
        const created = await API.submitBookRequest({
          title: formData.get('title'),
          category: formData.get('category'),
          author_or_notes: formData.get('author_or_notes')
        });
        uiState.lastRequestSuccess = created.title;
        await renderRequestBookModal();
        const refreshedBtn = document.getElementById('req-submit-btn');
        triggerPulse(refreshedBtn);
        showToast(`Book request submitted for "${created.title}"`, 'success');
      } catch (err) {
        if (submitBtn) submitBtn.disabled = false;
        showToast(err.message || 'Could not submit book request', 'warn');
      }
    });

    /* ----------------------------------------------------------------------
       Bookmarks Drawer Actions (Remove / Login CTA)
       ---------------------------------------------------------------------- */
    els.bookmarksList.addEventListener('click', async (e) => {
      if (e.target.closest('#bookmarks-login-cta')) {
        openLoginWithPrompt('Log in or sign up to view your bookmarks.');
        return;
      }

      const removeBtn = e.target.closest('[data-remove-bookmark]');
      if (!removeBtn) return;

      const seriesId = Number(removeBtn.getAttribute('data-remove-bookmark'));
      removeBtn.disabled = true;
      try {
        await API.toggleBookmark(seriesId);
        renderHeaderState();
        renderRankings(false);
        renderCatalogGrid(false);
        await renderBookmarksDrawer();
        showToast('Removed from Bookmarks');
      } catch (err) {
        removeBtn.disabled = false;
        showToast(err.message, 'warn');
      }
    });

    /* ----------------------------------------------------------------------
       Real Auth Modal Actions (Switch Mode, Submit Login/Register, Log Out)
       ---------------------------------------------------------------------- */
    els.loginModalBody.addEventListener('click', (e) => {
      const modeBtn = e.target.closest('[data-auth-mode]');
      if (modeBtn) {
        uiState.authMode = modeBtn.getAttribute('data-auth-mode');
        uiState.authErrorMessage = '';
        renderLoginModal();
        return;
      }

      if (e.target.closest('#auth-logout-btn')) {
        API.logout();
        uiState.activeSeries = null;
        renderHeaderState();
        renderRankings(false);
        renderCatalogGrid(false);
        closeAllModals();
        showToast('Logged out of ReadRealm');
      }
    });

    els.loginModalBody.addEventListener('submit', async (e) => {
      if (e.target.id !== 'auth-submit-form') return;
      e.preventDefault();

      const mode = e.target.getAttribute('data-mode');
      const formData = new FormData(e.target);
      const submitBtn = document.getElementById('auth-submit-btn');
      if (submitBtn) submitBtn.disabled = true;

      uiState.authErrorMessage = '';

      try {
        let user;
        if (mode === 'register') {
          user = await API.register({
            name: formData.get('name'),
            email: formData.get('email'),
            password: formData.get('password')
          });
          showToast(`Welcome to ReadRealm, ${user.name}! (+15 starter credits)`, 'success');
        } else {
          user = await API.login({
            email: formData.get('email'),
            password: formData.get('password')
          });
          showToast(`Welcome back, ${user.name}!`, 'success');
        }

        uiState.authPromptMessage = '';
        renderHeaderState();
        renderRankings(false);
        renderCatalogGrid(false);
        closeAllModals();
      } catch (err) {
        uiState.authErrorMessage = err.message || 'Authentication failed';
        renderLoginModal();
      }
    });
  }

  /* ------------------------------------------------------------------------
     Initialize Application
     ------------------------------------------------------------------------ */
  async function init() {
    renderRecentlyViewed();
    els.rankingsGrid.innerHTML = renderSkeletonCards(5);
    els.catalogGrid.innerHTML = renderSkeletonCards(10);
    bindEvents();

    // Hydrate session, categories, rankings, and catalog in parallel
    const [, categoriesResult] = await Promise.all([
      API.restoreSession(),
      API.getCategories().catch((err) => {
        showToast(err.message || 'Failed to load categories', 'warn');
        return [];
      }),
      loadRankings(false),
      loadCatalog(false)
    ]);

    uiState.categories = categoriesResult || [];
    renderHeaderState();
    renderCategoryTabs();
    renderSubCategoryPills();
    // Refresh cards once session bookmarks are hydrated
    renderRankings(false);
    renderCatalogGrid(false);
  }

  init();
})();
