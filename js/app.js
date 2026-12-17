/**
 * ReadRealm — Interactive Frontend Application Controller
 * -------------------------------------------------------
 * Connects the UI shell (index.html + styles.css) to the backend-ready
 * ReadRealmAPI data layer (js/data.js).
 */

(function () {
  'use strict';

  const API = window.ReadRealmAPI;
  if (!API) {
    console.error('ReadRealmAPI failed to load.');
    return;
  }

  /* ------------------------------------------------------------------------
     UI View State
     ------------------------------------------------------------------------ */
  const uiState = {
    rankingMode: 'trending', // 'trending' | 'popular'
    rankingsExpanded: false,
    activeCategory: 'All',
    activeSubCategory: 'All',
    originalsOnly: false,
    activeModal: null, // 'series' | 'reader' | 'subscription' | 'request-book' | 'login' | 'bookmarks'
    activeSeriesId: null,
    readerSeriesId: null,
    readerChapterNum: 1,
    lastRequestSuccess: null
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
    bookmarksCountChip: document.getElementById('bookmarks-count-chip'),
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
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function triggerPulse(el) {
    if (!el) return;
    el.classList.remove('is-pulsing');
    void el.offsetWidth; // Force reflow for instant re-trigger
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
    }, 2700);
  }

  function wrapLines(text, maxChars) {
    const words = text.split(/\s+/);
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

  /* ------------------------------------------------------------------------
     Bespoke Offline-Safe SVG Cover Generator
     ------------------------------------------------------------------------ */
  function renderCoverSVG(series, compact) {
    const c = series.cover;
    const gradId = 'g_' + series.id + (compact ? '_sm' : '_lg');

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
      // editorial
      motifMarkup = `
        <rect x="18" y="18" width="204" height="296" rx="8" fill="none" stroke="${c.accent}" stroke-opacity="0.35" stroke-width="1.2"/>
        <path d="M18 142H222" stroke="${c.accent}" stroke-opacity="0.28" stroke-width="1"/>
        <circle cx="174" cy="82" r="36" fill="${c.accent}" fill-opacity="0.16" stroke="${c.accent}" stroke-opacity="0.68" stroke-width="1.4"/>
        <path d="M156 82H192M174 64V100" stroke="${c.accent}" stroke-opacity="0.7" stroke-width="1.2"/>`;
    }

    if (compact) {
      const initials = series.title
        .split(/\s+/)
        .slice(0, 2)
        .map((w) => w[0])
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

        <rect x="20" y="22" width="${Math.min(130, c.badge.length * 8.2 + 22)}" height="24" rx="12" fill="${c.accent}" fill-opacity="0.22" stroke="${c.accent}" stroke-opacity="0.55" stroke-width="1"/>
        <text x="31" y="38" fill="${c.textColor}" font-family="Inter, -apple-system, sans-serif" font-size="10" font-weight="800" letter-spacing="0.08em">${escapeHtml(c.badge)}</text>

        <text x="22" y="${titleStartY}" fill="${c.textColor}" font-family="Inter, -apple-system, sans-serif" font-size="22" font-weight="800" letter-spacing="-0.02em">${titleSvg}</text>
        <text x="22" y="308" fill="${c.textColor}" fill-opacity="0.76" font-family="Inter, -apple-system, sans-serif" font-size="11.5" font-weight="600">${escapeHtml(series.author)}</text>
      </svg>`;
  }

  /* ------------------------------------------------------------------------
     Card Renderer
     ------------------------------------------------------------------------ */
  function renderSeriesCard(series, rankIndex) {
    const bookmarked = API.isBookmarked(series.id);
    const rankOverlay =
      typeof rankIndex === 'number'
        ? `
          <div class="rank-badge-overlay" aria-label="Rank ${rankIndex}, up ${series.rankDelta}">
            <span class="rank-number">${rankIndex}</span>
            <span class="rank-delta">&#9650; ${series.rankDelta}</span>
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

    return `
      <button type="button" class="series-card" data-open-series="${escapeHtml(series.id)}">
        <div class="series-card__cover-wrap">
          ${renderCoverSVG(series, false)}
          ${bookmarkIndicator}
          ${rankOverlay}
        </div>
        <div class="series-card__meta">
          <div class="series-card__genre">
            <span>${escapeHtml(series.subCategory)}</span>
            <span>&#9733; ${escapeHtml(series.rating)}</span>
          </div>
          <h3 class="series-card__title">${escapeHtml(series.title)}</h3>
          <p class="series-card__author">${escapeHtml(series.category)}</p>
        </div>
      </button>`;
  }

  /* ------------------------------------------------------------------------
     Header & Global Sync
     ------------------------------------------------------------------------ */
  function renderHeaderState() {
    const st = API.getState();

    // Credits Badge
    if (st.user.tier === 'unlimited') {
      els.creditsBadgeLabel.textContent = '∞ Unlimited';
      els.creditsBadgeBtn.classList.add('is-unlimited');
    } else {
      els.creditsBadgeLabel.textContent = `${st.credits} Credits`;
      els.creditsBadgeBtn.classList.remove('is-unlimited');
    }

    // Bookmarks Count Chip
    const bCount = st.bookmarks.length;
    els.bookmarksCountChip.textContent = String(bCount);
    els.bookmarksCountChip.hidden = bCount === 0;

    // Login / User Account Pill
    if (st.user.loggedIn) {
      const firstName = st.user.name.split(' ')[0];
      els.loginBtnLabel.textContent = firstName;
    } else {
      els.loginBtnLabel.textContent = 'Log In';
    }
  }

  /* ------------------------------------------------------------------------
     Section 1: Trending & Popular Series
     ------------------------------------------------------------------------ */
  function renderRankings(animateWipe) {
    const limit = uiState.rankingsExpanded ? 16 : 5;
    const ranked = API.getRankedSeries(uiState.rankingMode, limit);

    els.rankingsGrid.innerHTML = ranked
      .map((series, idx) => renderSeriesCard(series, idx + 1))
      .join('');

    if (animateWipe) {
      triggerGridWipe(els.rankingsGrid);
    }

    // Update View all button label
    const labelSpan = els.rankingsViewAllBtn.querySelector('span');
    if (labelSpan) {
      labelSpan.textContent = uiState.rankingsExpanded ? 'Show top 5' : 'View all';
    }
    els.rankingsViewAllBtn.setAttribute('aria-expanded', String(uiState.rankingsExpanded));
  }

  /* ------------------------------------------------------------------------
     Section 3: Popular Series by Category (Multi-Tier)
     ------------------------------------------------------------------------ */
  function renderCategoryTabs() {
    els.categoryTabs.innerHTML = API.CATEGORIES.map((cat) => {
      const active = cat === uiState.activeCategory && !uiState.originalsOnly;
      return `
        <button
          type="button"
          class="category-tab ${active ? 'is-active' : ''}"
          role="tab"
          aria-selected="${active}"
          data-category="${escapeHtml(cat)}"
        >
          ${escapeHtml(cat)}
        </button>`;
    }).join('');
  }

  function renderSubCategoryPills() {
    const subCats = API.getSubCategories(uiState.activeCategory);
    const originalsPill = uiState.originalsOnly
      ? `<button type="button" class="subcat-pill is-active" data-clear-originals="true">ReadRealm Originals &times;</button>`
      : '';

    els.subcategoryPills.innerHTML =
      originalsPill +
      subCats
        .map((sub) => {
          const active = sub === uiState.activeSubCategory;
          return `
            <button
              type="button"
              class="subcat-pill ${active ? 'is-active' : ''}"
              aria-pressed="${active}"
              data-subcategory="${escapeHtml(sub)}"
            >
              ${escapeHtml(sub)}
            </button>`;
        })
        .join('');
  }

  function renderCatalogGrid(animateWipe) {
    let items = API.filterSeries(uiState.activeCategory, uiState.activeSubCategory);
    if (uiState.originalsOnly) {
      items = items.filter((item) => item.isOriginal);
    }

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
     Floating Right-Edge "Recently Viewed" Dock
     ------------------------------------------------------------------------ */
  function renderRecentlyViewed() {
    const st = API.getState();
    const list = st.recentlyViewed
      .map((entry) => API.getSeriesById(entry.seriesId))
      .filter(Boolean);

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
              <span class="rv-item__sub">${escapeHtml(series.category)} &middot; ${escapeHtml(series.subCategory)}</span>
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
     Expand-the-Same-Element Header Search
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

  function renderSearchResults(query) {
    const trimmed = query.trim();
    if (!trimmed) {
      els.searchResults.hidden = true;
      els.searchResults.innerHTML = '';
      return;
    }

    const matches = API.searchSeries(trimmed);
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
              <span class="search-result-meta">${escapeHtml(series.author)} &middot; ${escapeHtml(series.subCategory)}</span>
            </span>
          </button>`
        )
        .join('');
    }
    els.searchResults.hidden = false;
  }

  /* ------------------------------------------------------------------------
     Modal & Drawer Lifecycle (Backdrop Blur + Clip-Path Reveal)
     ------------------------------------------------------------------------ */
  function openModal(modalKey) {
    const target = els.modals[modalKey];
    if (!target) return;

    // Close any currently open modal immediately before switching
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

    // Trigger transitions on next frame for smooth clip-path + backdrop-filter reveal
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

  /* ------------------------------------------------------------------------
     MODAL 1: Series Detail Modal
     ------------------------------------------------------------------------ */
  function openSeriesDetail(seriesId) {
    const series = API.getSeriesById(seriesId);
    if (!series) return;

    uiState.activeSeriesId = seriesId;
    API.recordRecentlyViewed(seriesId);
    renderRecentlyViewed();
    renderSeriesDetailContent(series);
    openModal('series');
  }

  function renderSeriesDetailContent(series) {
    const st = API.getState();
    const bookmarked = API.isBookmarked(series.id);
    const isUnlimited = st.user.tier === 'unlimited';

    const chaptersHtml = series.chapters
      .map((ch) => {
        const unlocked = API.isChapterUnlocked(series.id, ch.number);

        let statusBadge = '';
        if (ch.free) {
          statusBadge = '<span class="chapter-badge chapter-badge--free">Free</span>';
        } else if (unlocked) {
          statusBadge = `<span class="chapter-badge chapter-badge--unlocked">${isUnlimited ? 'Unlimited' : 'Unlocked'}</span>`;
        } else {
          statusBadge = `<span class="chapter-badge chapter-badge--locked">${ch.cost} Credits</span>`;
        }

        const actionsHtml = unlocked
          ? `
            <button type="button" class="pill-btn pill-btn--primary" data-read-chapter="${ch.number}">
              Read
            </button>
            <button type="button" class="pill-btn pill-btn--ghost" data-download-chapter="${ch.number}">
              Download PDF
            </button>`
          : `
            <button
              type="button"
              class="pill-btn pill-btn--outline"
              data-unlock-chapter="${ch.number}"
              data-cost="${ch.cost}"
            >
              <span class="icon-morph" data-state="a" aria-hidden="true">
                <!-- State A: Locked -->
                <svg class="icon-morph__a" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                  <rect x="5" y="11" width="14" height="10" rx="2"/>
                  <path d="M8 11V7a4 4 0 0 1 8 0v4"/>
                </svg>
                <!-- State B: Unlocked -->
                <svg class="icon-morph__b" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                  <rect x="5" y="11" width="14" height="10" rx="2"/>
                  <path d="M8 11V7a4 4 0 0 1 7.6-1.7"/>
                </svg>
              </span>
              <span>Unlock (${ch.cost} Credits)</span>
            </button>`;

        return `
          <div class="chapter-row" data-chapter-row="${ch.number}">
            <div class="chapter-row__info">
              <span class="chapter-num-badge">Ch ${ch.number}</span>
              <div class="chapter-row__text">
                <div class="chapter-row__title">
                  <span>${escapeHtml(ch.title)}</span>
                  ${statusBadge}
                </div>
                <div class="chapter-row__sub">${escapeHtml(ch.publishedAt)} &middot; ${escapeHtml(ch.readTime)} read</div>
              </div>
            </div>
            <div class="chapter-row__actions">
              ${actionsHtml}
            </div>
          </div>`;
      })
      .join('');

    els.seriesModalBody.innerHTML = `
      <div class="series-hero">
        <div class="series-hero__cover">${renderCoverSVG(series, false)}</div>
        <div>
          <div class="series-hero__tags">
            <span class="tag-pill tag-pill--dark">${escapeHtml(series.category)}</span>
            <span class="tag-pill">${escapeHtml(series.subCategory)}</span>
            <span class="tag-pill">${escapeHtml(series.status)}</span>
          </div>
          <h2 class="series-hero__title" id="series-modal-title">${escapeHtml(series.title)}</h2>
          <div class="series-hero__byline">
            <span>By <strong>${escapeHtml(series.author)}</strong></span>
            <span>&#9733; ${escapeHtml(series.rating)}</span>
            <span>${escapeHtml(series.views)} reads</span>
          </div>
          <p class="series-hero__synopsis">${escapeHtml(series.synopsis)}</p>
          <div class="series-hero__actions">
            <button type="button" class="pill-btn pill-btn--primary" data-read-chapter="1">
              Start Reading Ch. 1
            </button>
            <button
              type="button"
              class="pill-btn pill-btn--outline bookmark-btn ${bookmarked ? 'is-bookmarked' : ''}"
              id="series-bookmark-btn"
              data-toggle-bookmark="${escapeHtml(series.id)}"
              aria-pressed="${bookmarked}"
            >
              <span class="icon-morph" data-state="${bookmarked ? 'b' : 'a'}" aria-hidden="true">
                <!-- State A: Bookmark Outline -->
                <svg class="icon-morph__a" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                  <path d="M6 4H18V20L12 15.8L6 20V4Z"/>
                </svg>
                <!-- State B: Bookmark Filled -->
                <svg class="icon-morph__b" viewBox="0 0 24 24" fill="currentColor">
                  <path d="M6 4H18V20L12 15.8L6 20V4Z"/>
                </svg>
              </span>
              <span class="bookmark-btn__label">${bookmarked ? 'Bookmarked' : 'Bookmark'}</span>
            </button>
          </div>
        </div>
      </div>

      <div class="chapters-section">
        <div class="chapters-section__header">
          <h3 class="chapters-section__title">Chapters (${series.chapters.length})</h3>
          <span class="chapters-section__hint">
            ${isUnlimited ? 'Unlimited active — all chapters unlocked free' : 'Chapters 1–3 free · Balance: ' + st.credits + ' Credits'}
          </span>
        </div>
        <div class="chapter-list">
          ${chaptersHtml}
        </div>
      </div>`;
  }

  /* ------------------------------------------------------------------------
     MODAL 2: On-Site Chapter Reader Modal
     ------------------------------------------------------------------------ */
  function openChapterReader(seriesId, chapterNumber) {
    const series = API.getSeriesById(seriesId);
    if (!series) return;

    uiState.readerSeriesId = seriesId;
    uiState.readerChapterNum = chapterNumber;
    renderReaderContent();
    openModal('reader');
  }

  function renderReaderContent() {
    const series = API.getSeriesById(uiState.readerSeriesId);
    if (!series) return;

    const chapter =
      series.chapters.find((c) => c.number === uiState.readerChapterNum) ||
      series.chapters[0];
    const st = API.getState();
    const unlocked = API.isChapterUnlocked(series.id, chapter.number);

    els.readerSeriesName.textContent = series.title;
    els.readerChapterTitle.textContent = `Chapter ${chapter.number}: ${chapter.title}`;
    els.readerFontValue.textContent = `${st.readerFontSize}px`;
    els.readerProgressPill.textContent = `Chapter ${chapter.number} of ${series.chapters.length}`;

    els.readerPrevBtn.disabled = chapter.number <= 1;
    els.readerNextBtn.disabled = chapter.number >= series.chapters.length;
    els.readerDownloadBtn.disabled = !unlocked;

    if (unlocked) {
      const paragraphsHtml = chapter.content
        .map((p) => `<p>${escapeHtml(p)}</p>`)
        .join('');

      els.readerCanvas.innerHTML = `
        <div class="reader-paper">
          <div class="reader-paper__kicker">${escapeHtml(series.category)} &middot; Chapter ${chapter.number}</div>
          <h1 class="reader-paper__title">${escapeHtml(chapter.title)}</h1>
          <div class="reader-paper__body" id="reader-body-text" style="font-size: ${st.readerFontSize}px;">
            ${paragraphsHtml}
          </div>
        </div>`;
    } else {
      els.readerCanvas.innerHTML = `
        <div class="reader-paper">
          <div class="reader-locked-gate">
            <span class="eyebrow-tag">CHAPTER ${chapter.number} LOCKED</span>
            <h3>${escapeHtml(chapter.title)}</h3>
            <p>Unlock this chapter for <strong>${chapter.cost} Credits</strong> (current balance: ${st.credits} Credits), or upgrade to Unlimited for instant access to every chapter.</p>
            <div style="display:flex;justify-content:center;gap:10px;flex-wrap:wrap;">
              <button type="button" class="pill-btn pill-btn--primary" id="reader-inline-unlock" data-cost="${chapter.cost}">
                Unlock (${chapter.cost} Credits)
              </button>
              <button type="button" class="pill-btn pill-btn--ghost" data-open-modal="subscription">
                View Subscription Plans
              </button>
            </div>
          </div>
        </div>`;
    }

    els.readerCanvas.scrollTop = 0;
  }

  /* ------------------------------------------------------------------------
     Pure-JS Valid PDF 1.4 Chapter Exporter (Zero External Dependencies)
     ------------------------------------------------------------------------ */
  function sanitizePdfAscii(text) {
    return String(text)
      .replace(/[\u2018\u2019]/g, "'")
      .replace(/[\u201C\u201D]/g, '"')
      .replace(/[\u2013\u2014]/g, '-')
      .replace(/\u2026/g, '...')
      .replace(/[^\x20-\x7E]/g, ' ')
      .replace(/\\/g, '\\\\')
      .replace(/\(/g, '\\(')
      .replace(/\)/g, '\\)');
  }

  function generateChapterPdfBlob(series, chapter) {
    const lines = [];
    lines.push({ text: 'READREALM DIGITAL EDITION', font: 'F2', size: 10, gap: 18 });
    lines.push({ text: series.title, font: 'F2', size: 18, gap: 24 });
    lines.push({
      text: `Chapter ${chapter.number}: ${chapter.title}`,
      font: 'F2',
      size: 14,
      gap: 20
    });
    lines.push({
      text: `Author: ${series.author}  |  Category: ${series.category} (${series.subCategory})`,
      font: 'F1',
      size: 10,
      gap: 26
    });

    chapter.content.forEach((para) => {
      const wrapped = wrapLines(para, 82);
      wrapped.forEach((ln) => {
        lines.push({ text: ln, font: 'F1', size: 11, gap: 16 });
      });
      lines.push({ text: '', font: 'F1', size: 11, gap: 10 });
    });

    // Build single-page or multi-page streams (Letter 612 x 792)
    const pages = [];
    let currentOps = [];
    let y = 740;

    lines.forEach((line) => {
      if (y < 68) {
        pages.push(currentOps.join('\n'));
        currentOps = [];
        y = 740;
      }
      if (line.text) {
        currentOps.push(
          `BT /${line.font} ${line.size} Tf 54 ${y} Td (${sanitizePdfAscii(line.text)}) Tj ET`
        );
      }
      y -= line.gap;
    });
    if (currentOps.length > 0) {
      pages.push(currentOps.join('\n'));
    }

    const objects = [];
    objects.push('1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n');

    const pageObjStart = 5;
    const pageRefs = pages.map((_, idx) => `${pageObjStart + idx * 2} 0 R`).join(' ');
    objects.push(`2 0 obj\n<< /Type /Pages /Kids [${pageRefs}] /Count ${pages.length} >>\nendobj\n`);
    objects.push('3 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>\nendobj\n');
    objects.push('4 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold >>\nendobj\n');

    pages.forEach((streamContent, idx) => {
      const pageNum = pageObjStart + idx * 2;
      const streamNum = pageNum + 1;
      objects.push(
        `${pageNum} 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> /Contents ${streamNum} 0 R >>\nendobj\n`
      );
      objects.push(
        `${streamNum} 0 obj\n<< /Length ${streamContent.length} >>\nstream\n${streamContent}\nendstream\nendobj\n`
      );
    });

    let pdf = '%PDF-1.4\n';
    const offsets = [0];
    objects.forEach((obj) => {
      offsets.push(pdf.length);
      pdf += obj;
    });

    const xrefStart = pdf.length;
    pdf += `xref\n0 ${objects.length + 1}\n`;
    pdf += '0000000000 65535 f \n';
    for (let i = 1; i < offsets.length; i++) {
      pdf += String(offsets[i]).padStart(10, '0') + ' 00000 n \n';
    }
    pdf += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefStart}\n%%EOF`;

    return new Blob([pdf], { type: 'application/pdf' });
  }

  function downloadChapterPDF(seriesId, chapterNumber, triggerEl) {
    const series = API.getSeriesById(seriesId);
    if (!series) return;
    const chapter = series.chapters.find((c) => c.number === chapterNumber);
    if (!chapter) return;

    if (!API.isChapterUnlocked(series.id, chapter.number)) {
      showToast('Unlock this chapter first to download PDF.', 'warn');
      return;
    }

    const blob = generateChapterPdfBlob(series, chapter);
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${series.slug}-chapter-${chapter.number}.pdf`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1500);

    triggerPulse(triggerEl);
    showToast(`Downloaded Chapter ${chapter.number} PDF`, 'success');
  }

  /* ------------------------------------------------------------------------
     MODAL 3: 3-Tier Subscription Modal
     ------------------------------------------------------------------------ */
  function renderSubscriptionModal() {
    const st = API.getState();
    const currentTier = st.user.tier;

    els.subscriptionTierGrid.innerHTML = API.SUBSCRIPTION_TIERS.map((tier) => {
      const isActive = currentTier === tier.id;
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
     MODAL 4: Request a Book Modal
     ------------------------------------------------------------------------ */
  function renderRequestBookModal() {
    const st = API.getState();

    if (st.user.tier !== 'unlimited') {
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
      ? `<div class="request-confirmation">Request saved: <strong>${escapeHtml(uiState.lastRequestSuccess)}</strong> has been queued for our curation team.</div>`
      : '';

    const historyHtml =
      st.bookRequests.length > 0
        ? `
          <div class="requests-history">
            <h3>Your Submitted Requests (${st.bookRequests.length})</h3>
            ${st.bookRequests
              .map(
                (req) => `
                <div class="request-item">
                  <div>
                    <strong>${escapeHtml(req.title)}</strong>
                    <span>${escapeHtml(req.category)}${req.authorNotes ? ' &middot; ' + escapeHtml(req.authorNotes) : ''}</span>
                  </div>
                  <span class="status-chip">${escapeHtml(req.status)}</span>
                </div>`
              )
              .join('')}
          </div>`
        : '';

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
            <option value="Books & Study Materials">Books &amp; Study Materials</option>
            <option value="Light Novels">Light Novels</option>
            <option value="Novels">Novels</option>
            <option value="Comics & Manga">Comics &amp; Manga</option>
          </select>
        </div>
        <div class="form-field">
          <label for="req-notes-input">Author, Edition, or Notes</label>
          <textarea
            id="req-notes-input"
            name="authorNotes"
            class="form-textarea"
            placeholder="Share author name, ISBN, edition, or why you'd like this added..."
          ></textarea>
        </div>
        <div class="form-actions">
          <button type="button" class="pill-btn pill-btn--ghost" data-close-modal>Cancel</button>
          <button type="submit" class="pill-btn pill-btn--primary" id="req-submit-btn">Submit Request</button>
        </div>
      </form>
      ${historyHtml}`;
  }

  /* ------------------------------------------------------------------------
     MODAL 5: Mock Login / Account Modal
     ------------------------------------------------------------------------ */
  function renderLoginModal() {
    const st = API.getState();

    if (st.user.loggedIn) {
      const initials = st.user.name
        .split(/\s+/)
        .slice(0, 2)
        .map((n) => n[0])
        .join('')
        .toUpperCase();
      const tierDisplay = st.user.tier.charAt(0).toUpperCase() + st.user.tier.slice(1);
      const creditsDisplay = st.user.tier === 'unlimited' ? '∞' : String(st.credits);

      els.loginModalBody.innerHTML = `
        <div class="account-card">
          <div class="account-card__head">
            <span class="avatar-circle">${escapeHtml(initials || 'RR')}</span>
            <div>
              <strong style="display:block;font-size:1rem;">${escapeHtml(st.user.name)}</strong>
              <span style="font-size:0.84rem;color:var(--text-muted);">${escapeHtml(st.user.email)}</span>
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
              <strong>${st.bookmarks.length}</strong>
              <span>Bookmarks</span>
            </div>
          </div>
        </div>
        <div class="form-actions" style="justify-content:space-between;">
          <button type="button" class="pill-btn pill-btn--ghost" data-open-modal="subscription">Manage Plan</button>
          <button type="button" class="pill-btn pill-btn--outline" id="demo-logout-btn">Sign Out</button>
        </div>`;
      return;
    }

    els.loginModalBody.innerHTML = `
      <form class="form-stack" id="demo-login-form">
        <div class="form-field">
          <label for="login-name-input">Display Name</label>
          <input
            type="text"
            id="login-name-input"
            name="name"
            class="form-input"
            value="Alex Rivera"
            placeholder="Your display name"
            required
          />
        </div>
        <div class="form-field">
          <label for="login-email-input">Email Address</label>
          <input
            type="email"
            id="login-email-input"
            name="email"
            class="form-input"
            value="alex.rivera@readrealm.demo"
            placeholder="you@example.com"
            required
          />
        </div>
        <button type="submit" class="pill-btn pill-btn--primary" style="width:100%;">
          Sign In to Demo Account
        </button>
      </form>
      <div class="demo-divider">or</div>
      <button type="button" class="pill-btn pill-btn--ghost" id="quick-demo-login-btn" style="width:100%;">
        One-Click Demo Reader Sign In
      </button>`;
  }

  /* ------------------------------------------------------------------------
     DRAWER 6: Bookmarks Drawer
     ------------------------------------------------------------------------ */
  function renderBookmarksDrawer() {
    const st = API.getState();
    const items = st.bookmarks.map((id) => API.getSeriesById(id)).filter(Boolean);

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
              <span class="bookmark-row__sub">${escapeHtml(series.category)} &middot; ${escapeHtml(series.subCategory)}</span>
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
  }

  /* ------------------------------------------------------------------------
     Event Delegation & Interactive Handlers
     ------------------------------------------------------------------------ */
  function bindEvents() {
    // Primary Navigation actions
    document.querySelectorAll('[data-nav-action]').forEach((link) => {
      link.addEventListener('click', (e) => {
        const action = link.getAttribute('data-nav-action');
        if (action === 'originals') {
          uiState.originalsOnly = true;
          uiState.activeCategory = 'All';
          uiState.activeSubCategory = 'All';
          renderCategoryTabs();
          renderSubCategoryPills();
          renderCatalogGrid(true);
          showToast('Filtered to ReadRealm Originals');
        } else if (action === 'categories') {
          uiState.originalsOnly = false;
          renderCategoryTabs();
          renderSubCategoryPills();
          renderCatalogGrid(true);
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
        renderRankings(true);
      });
    });

    // Rankings "View all >" Toggle
    els.rankingsViewAllBtn.addEventListener('click', () => {
      uiState.rankingsExpanded = !uiState.rankingsExpanded;
      renderRankings(true);
    });

    // Category Tabs (Event Delegation)
    els.categoryTabs.addEventListener('click', (e) => {
      const tab = e.target.closest('[data-category]');
      if (!tab) return;
      uiState.activeCategory = tab.getAttribute('data-category');
      uiState.activeSubCategory = 'All';
      uiState.originalsOnly = false;
      renderCategoryTabs();
      renderSubCategoryPills();
      renderCatalogGrid(true);
    });

    // Sub-Category Pill Filters (Event Delegation)
    els.subcategoryPills.addEventListener('click', (e) => {
      const clearOrig = e.target.closest('[data-clear-originals]');
      if (clearOrig) {
        uiState.originalsOnly = false;
        renderCategoryTabs();
        renderSubCategoryPills();
        renderCatalogGrid(true);
        return;
      }

      const pill = e.target.closest('[data-subcategory]');
      if (!pill) return;
      uiState.activeSubCategory = pill.getAttribute('data-subcategory');
      renderSubCategoryPills();
      renderCatalogGrid(true);
    });

    // Expand-the-Same-Element Header Search
    els.searchToggleBtn.addEventListener('click', () => {
      const isExpanded = els.searchExpand.getAttribute('data-expanded') === 'true';
      setSearchExpanded(!isExpanded);
    });

    els.searchInput.addEventListener('input', (e) => {
      renderSearchResults(e.target.value);
    });

    els.searchResults.addEventListener('click', (e) => {
      const item = e.target.closest('[data-search-open]');
      if (!item) return;
      const seriesId = item.getAttribute('data-search-open');
      setSearchExpanded(false);
      openSeriesDetail(seriesId);
    });

    // Collapse search on outside click
    document.addEventListener('click', (e) => {
      if (
        els.searchExpand.getAttribute('data-expanded') === 'true' &&
        !els.searchExpand.contains(e.target)
      ) {
        setSearchExpanded(false);
      }
    });

    // Floating Right-Edge "Recently Viewed" Dock
    els.rvToggleBtn.addEventListener('click', () => {
      setRecentlyViewedExpanded(true);
    });

    els.rvCloseBtn.addEventListener('click', () => {
      setRecentlyViewedExpanded(false);
    });

    els.rvClearBtn.addEventListener('click', () => {
      API.clearRecentlyViewed();
      renderRecentlyViewed();
      showToast('Recently viewed history cleared');
    });

    // Global click delegation for opening series, modals, closing modals, etc.
    document.addEventListener('click', (e) => {
      // Open Series Detail Modal
      const seriesTrigger = e.target.closest('[data-open-series]');
      if (seriesTrigger) {
        const seriesId = seriesTrigger.getAttribute('data-open-series');
        setRecentlyViewedExpanded(false);
        openSeriesDetail(seriesId);
        return;
      }

      // Open named modal/drawer
      const modalTrigger = e.target.closest('[data-open-modal]');
      if (modalTrigger) {
        const key = modalTrigger.getAttribute('data-open-modal');
        if (key === 'subscription') {
          renderSubscriptionModal();
        } else if (key === 'request-book') {
          uiState.lastRequestSuccess = null;
          renderRequestBookModal();
        } else if (key === 'login') {
          renderLoginModal();
        } else if (key === 'bookmarks') {
          renderBookmarksDrawer();
        }
        openModal(key);
        return;
      }

      // Close modal button
      if (e.target.closest('[data-close-modal]')) {
        closeAllModals();
        return;
      }
    });

    // Backdrop click closes modal
    els.backdrop.addEventListener('click', closeAllModals);

    // Escape key closes modal, search, or Recently Viewed dock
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
       Series Detail Modal Actions (Bookmark, Unlock, Read, Download PDF)
       ---------------------------------------------------------------------- */
    els.seriesModalBody.addEventListener('click', (e) => {
      const series = API.getSeriesById(uiState.activeSeriesId);
      if (!series) return;

      // Toggle Bookmark with Blur Cross-Fade Icon Morph + Pulse-to-Confirm
      const bmBtn = e.target.closest('[data-toggle-bookmark]');
      if (bmBtn) {
        const res = API.toggleBookmark(series.id);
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
          res.bookmarked ? `Bookmarked "${series.title}"` : `Removed "${series.title}" from Bookmarks`,
          res.bookmarked ? 'success' : ''
        );
        return;
      }

      // Unlock Locked Chapter (Ch. 4+)
      const unlockBtn = e.target.closest('[data-unlock-chapter]');
      if (unlockBtn) {
        const chNum = Number(unlockBtn.getAttribute('data-unlock-chapter'));
        const result = API.unlockChapter(series.id, chNum);

        if (!result.ok && result.reason === 'INSUFFICIENT_CREDITS') {
          showToast(
            `Need ${result.required} Credits (you have ${result.credits}). View plans to top up!`,
            'warn'
          );
          renderSubscriptionModal();
          openModal('subscription');
          return;
        }

        if (result.ok) {
          // Morph Lock -> Unlock icon + Pulse-to-Confirm right before updating row
          const morph = unlockBtn.querySelector('.icon-morph');
          if (morph) morph.setAttribute('data-state', 'b');
          triggerPulse(unlockBtn);
          renderHeaderState();

          showToast(
            result.freeViaTier
              ? `Chapter ${chNum} unlocked free via Unlimited`
              : `Chapter ${chNum} unlocked (-${result.costPaid} Credits)`,
            'success'
          );

          window.setTimeout(() => {
            if (uiState.activeSeriesId === series.id) {
              renderSeriesDetailContent(series);
              const updatedRow = els.seriesModalBody.querySelector(
                `[data-chapter-row="${chNum}"] .pill-btn--primary`
              );
              triggerPulse(updatedRow);
            }
          }, 260);
        }
        return;
      }

      // Open Chapter Reader
      const readBtn = e.target.closest('[data-read-chapter]');
      if (readBtn) {
        const chNum = Number(readBtn.getAttribute('data-read-chapter'));
        openChapterReader(series.id, chNum);
        return;
      }

      // Download Chapter PDF
      const dlBtn = e.target.closest('[data-download-chapter]');
      if (dlBtn) {
        const chNum = Number(dlBtn.getAttribute('data-download-chapter'));
        downloadChapterPDF(series.id, chNum, dlBtn);
      }
    });

    /* ----------------------------------------------------------------------
       On-Site Chapter Reader Controls
       ---------------------------------------------------------------------- */
    els.readerFontDec.addEventListener('click', () => {
      const current = API.getState().readerFontSize;
      const next = API.setReaderFontSize(current - 2);
      els.readerFontValue.textContent = `${next}px`;
      const bodyEl = document.getElementById('reader-body-text');
      if (bodyEl) bodyEl.style.fontSize = `${next}px`;
    });

    els.readerFontInc.addEventListener('click', () => {
      const current = API.getState().readerFontSize;
      const next = API.setReaderFontSize(current + 2);
      els.readerFontValue.textContent = `${next}px`;
      const bodyEl = document.getElementById('reader-body-text');
      if (bodyEl) bodyEl.style.fontSize = `${next}px`;
    });

    els.readerPrevBtn.addEventListener('click', () => {
      if (uiState.readerChapterNum > 1) {
        uiState.readerChapterNum -= 1;
        renderReaderContent();
      }
    });

    els.readerNextBtn.addEventListener('click', () => {
      const series = API.getSeriesById(uiState.readerSeriesId);
      if (series && uiState.readerChapterNum < series.chapters.length) {
        uiState.readerChapterNum += 1;
        renderReaderContent();
      }
    });

    els.readerDownloadBtn.addEventListener('click', () => {
      downloadChapterPDF(
        uiState.readerSeriesId,
        uiState.readerChapterNum,
        els.readerDownloadBtn
      );
    });

    // Inline unlock inside Reader if user navigates onto a locked chapter
    els.readerCanvas.addEventListener('click', (e) => {
      const inlineUnlock = e.target.closest('#reader-inline-unlock');
      if (!inlineUnlock) return;
      const res = API.unlockChapter(uiState.readerSeriesId, uiState.readerChapterNum);
      if (!res.ok && res.reason === 'INSUFFICIENT_CREDITS') {
        showToast(`Need ${res.required} Credits. View plans to upgrade!`, 'warn');
        renderSubscriptionModal();
        openModal('subscription');
        return;
      }
      if (res.ok) {
        triggerPulse(inlineUnlock);
        renderHeaderState();
        showToast(
          res.freeViaTier
            ? `Chapter ${uiState.readerChapterNum} unlocked via Unlimited`
            : `Chapter ${uiState.readerChapterNum} unlocked (-${res.costPaid} Credits)`,
          'success'
        );
        window.setTimeout(() => renderReaderContent(), 220);
      }
    });

    /* ----------------------------------------------------------------------
       Subscription Modal Actions
       ---------------------------------------------------------------------- */
    els.subscriptionTierGrid.addEventListener('click', (e) => {
      const subBtn = e.target.closest('[data-subscribe-tier]');
      if (!subBtn) return;

      const tierId = subBtn.getAttribute('data-subscribe-tier');
      const res = API.subscribeTier(tierId);
      if (!res.ok) return;

      triggerPulse(subBtn);
      renderHeaderState();
      renderSubscriptionModal();

      const msg = res.tier.unlimited
        ? 'Unlimited Plan active! Infinite credits + Request a Book unlocked.'
        : `${res.tier.name} Plan active! +${res.grantedCredits} Credits added (Balance: ${res.credits}).`;
      showToast(msg, 'success');
    });

    /* ----------------------------------------------------------------------
       Request a Book Form Submission (Unlimited Tier)
       ---------------------------------------------------------------------- */
    els.requestBookBody.addEventListener('submit', (e) => {
      if (e.target.id !== 'request-book-form') return;
      e.preventDefault();

      const formData = new FormData(e.target);
      const res = API.submitBookRequest({
        title: formData.get('title'),
        category: formData.get('category'),
        authorNotes: formData.get('authorNotes')
      });

      if (res.ok) {
        uiState.lastRequestSuccess = res.request.title;
        renderRequestBookModal();
        const submitBtn = document.getElementById('req-submit-btn');
        triggerPulse(submitBtn);
        showToast(`Book request submitted for "${res.request.title}"`, 'success');
      }
    });

    /* ----------------------------------------------------------------------
       Bookmarks Drawer Actions
       ---------------------------------------------------------------------- */
    els.bookmarksList.addEventListener('click', (e) => {
      const removeBtn = e.target.closest('[data-remove-bookmark]');
      if (!removeBtn) return;

      const seriesId = removeBtn.getAttribute('data-remove-bookmark');
      const series = API.getSeriesById(seriesId);
      API.toggleBookmark(seriesId);
      renderHeaderState();
      renderBookmarksDrawer();
      renderRankings(false);
      renderCatalogGrid(false);
      if (series) {
        showToast(`Removed "${series.title}" from Bookmarks`);
      }
    });

    /* ----------------------------------------------------------------------
       Mock Login / Logout Actions
       ---------------------------------------------------------------------- */
    els.loginModalBody.addEventListener('submit', (e) => {
      if (e.target.id !== 'demo-login-form') return;
      e.preventDefault();
      const formData = new FormData(e.target);
      const user = API.loginDemo(formData.get('name'), formData.get('email'));
      renderHeaderState();
      renderLoginModal();
      showToast(`Signed in as ${user.name}`, 'success');
    });

    els.loginModalBody.addEventListener('click', (e) => {
      if (e.target.closest('#quick-demo-login-btn')) {
        const user = API.loginDemo('Alex Rivera', 'alex.rivera@readrealm.demo');
        renderHeaderState();
        renderLoginModal();
        showToast(`Signed in as ${user.name}`, 'success');
        return;
      }

      if (e.target.closest('#demo-logout-btn')) {
        API.logout();
        renderHeaderState();
        renderLoginModal();
        showToast('Signed out of ReadRealm');
      }
    });
  }

  /* ------------------------------------------------------------------------
     Initialize Application
     ------------------------------------------------------------------------ */
  function init() {
    renderHeaderState();
    renderRankings(false);
    renderCategoryTabs();
    renderSubCategoryPills();
    renderCatalogGrid(false);
    renderRecentlyViewed();
    bindEvents();
  }

  init();
})();
