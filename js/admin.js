/**
 * ReadRealm — Protected Admin Dashboard Controller
 * ------------------------------------------------
 * Verifies admin role via GET /api/auth/me before revealing controls,
 * then powers Add New Series, 3-Mode Chapter Publishing Studios
 * (Manga ZIP, Full Book PDF, Custom Writer), and Book Request Moderation.
 */

(function () {
  'use strict';

  const API = window.ReadRealmAPI;
  if (!API) {
    console.error('ReadRealmAPI failed to load.');
    return;
  }

  // Configure PDF.js worker if loaded
  if (window.pdfjsLib && window.pdfjsLib.GlobalWorkerOptions) {
    window.pdfjsLib.GlobalWorkerOptions.workerSrc =
      'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js';
  }

  const COVER_GRADIENT_PRESETS = [
    { name: 'Midnight Ink', value: 'linear-gradient(135deg, #0F172A 0%, #1E3A5F 100%)', accent: '#38BDF8' },
    { name: 'Astral Indigo', value: 'linear-gradient(135deg, #1E1B4B 0%, #4338CA 100%)', accent: '#A5B4FC' },
    { name: 'Crimson Panel', value: 'linear-gradient(135deg, #18181B 0%, #3F1D38 100%)', accent: '#FB7185' },
    { name: 'Warm Obsidian', value: 'linear-gradient(135deg, #1C1917 0%, #44403C 100%)', accent: '#F59E0B' },
    { name: 'Cyber Teal', value: 'linear-gradient(135deg, #042F2E 0%, #0F766E 100%)', accent: '#2DD4BF' },
    { name: 'Deep Burgundy', value: 'linear-gradient(135deg, #4C1D24 0%, #881337 100%)', accent: '#FDA4AF' },
    { name: 'Forest Study', value: 'linear-gradient(135deg, #14211D 0%, #1E3A2F 100%)', accent: '#6EE7B7' },
    { name: 'Royal Violet', value: 'linear-gradient(135deg, #31102F 0%, #581C87 100%)', accent: '#F472B6' }
  ];

  const ZIP_COLOR_PRESETS = {
    original: { brightness: 100, contrast: 100, saturation: 100, preset: 'original' },
    'bw-manga': { brightness: 104, contrast: 128, saturation: 0, preset: 'bw-manga' },
    'warm-paper': { brightness: 100, contrast: 104, saturation: 88, preset: 'warm-paper' },
    vivid: { brightness: 103, contrast: 112, saturation: 138, preset: 'vivid' }
  };

  const ALLOWED_IMAGE_EXTS = ['.png', '.jpg', '.jpeg', '.webp'];
  const naturalCollator = new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' });

  const state = {
    categories: [],
    seriesList: [],
    bookRequests: [],
    activeTab: 'add-series',
    activeStudio: null, // 'zip' | 'pdf' | 'writer'
    selectedGradient: COVER_GRADIENT_PRESETS[0].value,
    requestStatusFilter: 'all',
    costManuallyEdited: false,

    // ZIP Studio state
    zipFile: null,
    zipObjectUrls: [],
    zipSettings: { width: 85, brightness: 100, contrast: 100, saturation: 100, preset: 'original' },

    // PDF Studio state
    pdfFile: null,
    pdfTotalPages: 0,

    // Writer Studio state
    writerPreviewMode: false
  };

  const els = {
    loading: document.getElementById('admin-loading'),
    accessGate: document.getElementById('admin-access-gate'),
    accessGateMessage: document.getElementById('access-gate-message'),
    workspace: document.getElementById('admin-workspace'),
    headerUser: document.getElementById('admin-header-user'),
    userName: document.getElementById('admin-user-name'),
    logoutBtn: document.getElementById('admin-logout-btn'),

    statSeriesCount: document.getElementById('stat-series-count'),
    statPendingCount: document.getElementById('stat-pending-count'),
    tabPendingChip: document.getElementById('tab-pending-chip'),
    tabButtons: document.querySelectorAll('[data-admin-tab]'),
    panels: {
      'add-series': document.getElementById('panel-add-series'),
      'add-chapter': document.getElementById('panel-add-chapter'),
      'book-requests': document.getElementById('panel-book-requests')
    },

    // Tab 1: Add New Series
    addSeriesForm: document.getElementById('add-series-form'),
    seriesTitleInput: document.getElementById('series-title-input'),
    seriesAuthorInput: document.getElementById('series-author-input'),
    seriesCategorySelect: document.getElementById('series-category-select'),
    seriesSubcategorySelect: document.getElementById('series-subcategory-select'),
    gradientPicker: document.getElementById('gradient-picker'),
    seriesSynopsisInput: document.getElementById('series-synopsis-input'),
    seriesTrendingCheck: document.getElementById('series-trending-check'),
    seriesPopularCheck: document.getElementById('series-popular-check'),
    seriesSubmitBtn: document.getElementById('series-submit-btn'),
    seriesCoverPreview: document.getElementById('series-cover-preview'),
    seriesPreviewCaption: document.getElementById('series-preview-caption'),

    // Tab 2: Chapter Metadata + 3 Studio Triggers
    chapterSeriesSelect: document.getElementById('chapter-series-select'),
    chapterNumberInput: document.getElementById('chapter-number-input'),
    chapterCostInput: document.getElementById('chapter-cost-input'),
    chapterTitleInput: document.getElementById('chapter-title-input'),
    existingChaptersHeading: document.getElementById('existing-chapters-heading'),
    existingChaptersSub: document.getElementById('existing-chapters-sub'),
    existingChaptersList: document.getElementById('existing-chapters-list'),
    openZipStudioBtn: document.getElementById('open-zip-studio-btn'),
    openPdfStudioBtn: document.getElementById('open-pdf-studio-btn'),
    openWriterStudioBtn: document.getElementById('open-writer-studio-btn'),

    // Studio Modals & Backdrop
    backdrop: document.getElementById('admin-modal-backdrop'),
    studios: {
      zip: document.getElementById('modal-zip-studio'),
      pdf: document.getElementById('modal-pdf-studio'),
      writer: document.getElementById('modal-writer-studio')
    },

    // ZIP Studio Elements
    zipStudioMeta: document.getElementById('zip-studio-meta'),
    zipDropzone: document.getElementById('zip-dropzone'),
    zipFileInput: document.getElementById('zip-file-input'),
    zipFileLabel: document.getElementById('zip-file-label'),
    zipTitleInput: document.getElementById('zip-title-input'),
    zipWidthSlider: document.getElementById('zip-width-slider'),
    zipWidthVal: document.getElementById('zip-width-val'),
    zipBrightnessSlider: document.getElementById('zip-brightness-slider'),
    zipBrightnessVal: document.getElementById('zip-brightness-val'),
    zipContrastSlider: document.getElementById('zip-contrast-slider'),
    zipContrastVal: document.getElementById('zip-contrast-val'),
    zipSaturationSlider: document.getElementById('zip-saturation-slider'),
    zipSaturationVal: document.getElementById('zip-saturation-val'),
    zipPresetPills: document.getElementById('zip-preset-pills'),
    zipPreviewEmpty: document.getElementById('zip-preview-empty'),
    zipMangaStrip: document.getElementById('zip-manga-strip'),
    zipPageCount: document.getElementById('zip-page-count'),
    zipUploadSubmitBtn: document.getElementById('zip-upload-submit-btn'),

    // PDF Studio Elements
    pdfStudioMeta: document.getElementById('pdf-studio-meta'),
    pdfDropzone: document.getElementById('pdf-dropzone'),
    pdfFileInput: document.getElementById('pdf-file-input'),
    pdfFileLabel: document.getElementById('pdf-file-label'),
    pdfTitleInput: document.getElementById('pdf-title-input'),
    pdfCostInput: document.getElementById('pdf-cost-input'),
    pdfCutoffSummary: document.getElementById('pdf-cutoff-summary'),
    pdfPreviewEmpty: document.getElementById('pdf-preview-empty'),
    pdfPreviewStack: document.getElementById('pdf-preview-stack'),
    pdfPagesReadout: document.getElementById('pdf-pages-readout'),
    pdfPublishSubmitBtn: document.getElementById('pdf-publish-submit-btn'),

    // Writer Studio Elements
    writerStudioMeta: document.getElementById('writer-studio-meta'),
    writerTitleInput: document.getElementById('writer-title-input'),
    writerToolbar: document.getElementById('writer-toolbar'),
    writerPreviewToggle: document.getElementById('writer-preview-toggle'),
    writerEditorSurface: document.getElementById('writer-editor-surface'),
    writerPreviewSurface: document.getElementById('writer-preview-surface'),
    writerWordCount: document.getElementById('writer-word-count'),
    writerCharCount: document.getElementById('writer-char-count'),
    writerReadTime: document.getElementById('writer-read-time'),
    writerPublishSubmitBtn: document.getElementById('writer-publish-submit-btn'),

    // Tab 3: Book Requests
    refreshRequestsBtn: document.getElementById('refresh-requests-btn'),
    requestsFilterBar: document.getElementById('requests-filter-bar'),
    adminRequestsList: document.getElementById('admin-requests-list'),

    toastRegion: document.getElementById('toast-region')
  };

  /* ------------------------------------------------------------------------
     Helpers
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

  function formatDate(iso) {
    if (!iso) return '';
    try {
      return new Intl.DateTimeFormat('en-US', {
        month: 'short',
        day: 'numeric',
        year: 'numeric'
      }).format(new Date(iso));
    } catch (_err) {
      return String(iso).slice(0, 10);
    }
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

  function getSelectedSeriesObj() {
    const id = Number(els.chapterSeriesSelect.value);
    return state.seriesList.find((s) => Number(s.id) === id) || null;
  }

  /* ------------------------------------------------------------------------
     Studio Modal Open / Close Lifecycle
     ------------------------------------------------------------------------ */
  function openStudio(key) {
    const series = getSelectedSeriesObj();
    if (!series) {
      showToast('Please select or create a series first.', 'warn');
      return;
    }

    const target = els.studios[key];
    if (!target) return;

    Object.entries(els.studios).forEach(([k, node]) => {
      if (k !== key && !node.hidden) {
        node.classList.remove('is-open');
        node.hidden = true;
      }
    });

    const chNum = Number(els.chapterNumberInput.value) || 1;
    const chCost = Number(els.chapterCostInput.value) || 0;
    const chTitle = els.chapterTitleInput.value.trim();

    if (key === 'zip') {
      els.zipStudioMeta.textContent = `${series.title} · Chapter ${chNum} (${chCost === 0 ? 'Free' : chCost + ' Credits'})`;
      els.zipTitleInput.value = chTitle || `Chapter ${chNum}`;
    } else if (key === 'pdf') {
      els.pdfStudioMeta.textContent = `${series.title} · Full Book PDF Mode (30% free preview)`;
      els.pdfTitleInput.value = chTitle || `${series.title} (Full Edition)`;
      els.pdfCostInput.value = String(chCost > 0 ? chCost : 10);
    } else if (key === 'writer') {
      els.writerStudioMeta.textContent = `${series.title} · Chapter ${chNum} (${chCost === 0 ? 'Free' : chCost + ' Credits'})`;
      els.writerTitleInput.value = chTitle || `Chapter ${chNum}`;
      setWriterPreviewMode(false);
      updateWriterStats();
    }

    state.activeStudio = key;
    document.body.classList.add('has-modal-open');
    els.backdrop.hidden = false;
    target.hidden = false;

    window.requestAnimationFrame(() => {
      els.backdrop.classList.add('is-open');
      target.classList.add('is-open');
    });
  }

  function closeStudio() {
    if (!state.activeStudio) return;
    const closing = els.studios[state.activeStudio];
    state.activeStudio = null;

    els.backdrop.classList.remove('is-open');
    if (closing) closing.classList.remove('is-open');
    document.body.classList.remove('has-modal-open');

    window.setTimeout(() => {
      if (!state.activeStudio) els.backdrop.hidden = true;
      if (closing && !closing.classList.contains('is-open')) closing.hidden = true;
    }, 250);
  }

  /* ------------------------------------------------------------------------
     Tab 1: Live Cover Preview & Series Creation
     ------------------------------------------------------------------------ */
  function renderCoverPreview() {
    const title = els.seriesTitleInput.value.trim() || 'Untitled Series';
    const author = els.seriesAuthorInput.value.trim() || 'Author Name';

    const catObj = state.categories.find(
      (c) => String(c.id) === String(els.seriesCategorySelect.value)
    );
    const subObj =
      catObj &&
      (catObj.subcategories || []).find(
        (s) => String(s.id) === String(els.seriesSubcategorySelect.value)
      );

    const preset =
      COVER_GRADIENT_PRESETS.find((p) => p.value === state.selectedGradient) ||
      COVER_GRADIENT_PRESETS[0];
    const hexMatches = preset.value.match(/#[0-9a-fA-F]{3,8}/g) || ['#0F172A', '#1E3A5F'];
    const bgStart = hexMatches[0];
    const bgEnd = hexMatches[1] || bgStart;
    const accent = preset.accent;

    const catSlug = catObj ? String(catObj.slug || '').toLowerCase() : '';
    const badge = (subObj ? subObj.name : 'NEW SERIES').toUpperCase().slice(0, 16);

    let motifMarkup = `
      <rect x="18" y="18" width="204" height="296" rx="8" fill="none" stroke="${accent}" stroke-opacity="0.35" stroke-width="1.2"/>
      <circle cx="174" cy="82" r="36" fill="${accent}" fill-opacity="0.16" stroke="${accent}" stroke-opacity="0.68" stroke-width="1.4"/>`;
    if (catSlug.includes('books')) {
      motifMarkup = `
        <g stroke="${accent}" stroke-opacity="0.24" stroke-width="1">
          <path d="M0 55H240M0 110H240M0 165H240M0 220H240M0 275H240"/>
          <path d="M48 0V332M96 0V332M144 0V332M192 0V332"/>
        </g>
        <g fill="none" stroke="${accent}" stroke-width="1.6" stroke-opacity="0.72">
          <rect x="132" y="42" width="76" height="76" rx="10"/>
          <circle cx="170" cy="80" r="24"/>
        </g>`;
    } else if (catSlug.includes('comics')) {
      motifMarkup = `
        <g stroke="${accent}" stroke-opacity="0.28" stroke-width="2">
          <path d="M-10 130L250 56"/><path d="M-10 154L250 92"/>
        </g>
        <polygon points="150,24 226,24 202,132 126,132" fill="${accent}" fill-opacity="0.18"/>`;
    } else if (catSlug.includes('light')) {
      motifMarkup = `
        <g fill="none" stroke="${accent}" stroke-opacity="0.34" stroke-width="1.3">
          <circle cx="176" cy="88" r="78"/><circle cx="176" cy="88" r="52" stroke-dasharray="4 4"/>
        </g>
        <path d="M176 42L181 74L212 79L181 84L176 116L171 84L140 79L171 74Z" fill="${accent}" fill-opacity="0.82"/>`;
    }

    const titleLines = wrapLines(title, 15).slice(0, 3);
    const titleSvg = titleLines
      .map((line, idx) => `<tspan x="22" dy="${idx === 0 ? 0 : 28}">${escapeHtml(line)}</tspan>`)
      .join('');
    const titleStartY = 236 - (titleLines.length - 1) * 24;

    els.seriesCoverPreview.innerHTML = `
      <svg class="cover-svg" viewBox="0 0 240 332" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="Live cover preview">
        <defs>
          <linearGradient id="admin_preview_grad" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stop-color="${bgStart}"/>
            <stop offset="100%" stop-color="${bgEnd}"/>
          </linearGradient>
          <linearGradient id="admin_preview_fade" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stop-color="#000000" stop-opacity="0"/>
            <stop offset="100%" stop-color="#000000" stop-opacity="0.52"/>
          </linearGradient>
        </defs>
        <rect width="240" height="332" fill="url(#admin_preview_grad)"/>
        ${motifMarkup}
        <rect y="148" width="240" height="184" fill="url(#admin_preview_fade)"/>
        <rect x="20" y="22" width="${Math.min(146, badge.length * 7.8 + 22)}" height="24" rx="12" fill="${accent}" fill-opacity="0.22" stroke="${accent}" stroke-opacity="0.55" stroke-width="1"/>
        <text x="31" y="38" fill="#F8FAFC" font-family="Inter, -apple-system, sans-serif" font-size="9.5" font-weight="800" letter-spacing="0.07em">${escapeHtml(badge)}</text>
        <text x="22" y="${titleStartY}" fill="#F8FAFC" font-family="Inter, -apple-system, sans-serif" font-size="22" font-weight="800" letter-spacing="-0.02em">${titleSvg}</text>
        <text x="22" y="308" fill="#F8FAFC" fill-opacity="0.76" font-family="Inter, -apple-system, sans-serif" font-size="11.5" font-weight="600">${escapeHtml(author)}</text>
      </svg>`;

    els.seriesPreviewCaption.textContent = `${catObj ? catObj.name : 'Category'} · ${subObj ? subObj.name : 'Subcategory'} · ${preset.name}`;
  }

  function renderCategoryDropdowns() {
    els.seriesCategorySelect.innerHTML = state.categories
      .map((cat) => `<option value="${cat.id}">${escapeHtml(cat.name)}</option>`)
      .join('');
    updateSubcategoryDropdown();
  }

  function updateSubcategoryDropdown() {
    const selectedCat = state.categories.find(
      (c) => String(c.id) === String(els.seriesCategorySelect.value)
    );
    const subs = selectedCat ? selectedCat.subcategories || [] : [];
    els.seriesSubcategorySelect.innerHTML = subs
      .map((sub) => `<option value="${sub.id}">${escapeHtml(sub.name)}</option>`)
      .join('');
    renderCoverPreview();
  }

  function renderGradientPicker() {
    els.gradientPicker.innerHTML = COVER_GRADIENT_PRESETS.map((preset) => {
      const selected = preset.value === state.selectedGradient;
      return `
        <button
          type="button"
          class="gradient-swatch ${selected ? 'is-selected' : ''}"
          style="background: ${preset.value};"
          role="radio"
          aria-checked="${selected}"
          data-gradient="${escapeHtml(preset.value)}"
        >
          <span class="gradient-swatch__check" aria-hidden="true">
            <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round">
              <path d="M4.5 10.5L8.2 14.2L15.8 6.5"/>
            </svg>
          </span>
          <span>${escapeHtml(preset.name)}</span>
        </button>`;
    }).join('');
  }

  /* ------------------------------------------------------------------------
     Tab 2: Series Dropdown & Existing Chapters Sidebar
     ------------------------------------------------------------------------ */
  function renderSeriesDropdown(preserveSelectionId) {
    const prev = preserveSelectionId || els.chapterSeriesSelect.value;
    els.statSeriesCount.textContent = String(state.seriesList.length);

    if (state.seriesList.length === 0) {
      els.chapterSeriesSelect.innerHTML = '<option value="">No series available yet</option>';
      els.existingChaptersList.innerHTML =
        '<div class="rv-empty">Create a series first in the Add New Series tab.</div>';
      return;
    }

    els.chapterSeriesSelect.innerHTML = state.seriesList
      .map((s) => {
        const suffix = s.has_full_book ? 'Full Book PDF' : `${s.chapter_count || 0} ch`;
        return `<option value="${s.id}">${escapeHtml(s.title)} (${suffix})</option>`;
      })
      .join('');

    if (prev && state.seriesList.some((s) => String(s.id) === String(prev))) {
      els.chapterSeriesSelect.value = String(prev);
    }

    loadSelectedSeriesChapters();
  }

  async function loadSelectedSeriesChapters() {
    const seriesId = els.chapterSeriesSelect.value;
    if (!seriesId) return;

    els.existingChaptersList.innerHTML =
      '<div class="skeleton-block skeleton-chapter-row"></div>';

    try {
      const series = await API.getSeriesById(seriesId);
      const chapters = Array.isArray(series.chapters) ? series.chapters : [];

      els.existingChaptersHeading.textContent = series.title;
      els.existingChaptersSub.textContent = series.has_full_book
        ? 'Full Book PDF mode enabled'
        : `${chapters.length} published chapter${chapters.length === 1 ? '' : 's'}`;

      const regularChapters = chapters.filter((ch) => ch.content_type !== 'full_pdf');
      const maxNum = regularChapters.reduce(
        (max, ch) => Math.max(max, Number(ch.chapter_number) || 0),
        0
      );
      const nextNum = maxNum + 1;
      els.chapterNumberInput.value = String(nextNum);
      state.costManuallyEdited = false;
      els.chapterCostInput.value = String(nextNum <= 3 ? 0 : 5);

      if (chapters.length === 0) {
        els.existingChaptersList.innerHTML =
          '<div class="rv-empty">No content published yet. Choose a publishing studio on the left.</div>';
      } else {
        els.existingChaptersList.innerHTML = chapters
          .map((ch) => {
            if (ch.content_type === 'full_pdf') {
              return `
                <div class="mini-chapter-item">
                  <div>
                    <strong>Full Book PDF: ${escapeHtml(ch.title)}</strong>
                    <span>${ch.pdf_total_pages} pages · 30% free preview · ${ch.credit_cost} Credits</span>
                  </div>
                  <span class="chapter-badge chapter-badge--unlocked">PDF</span>
                </div>`;
            }
            const typeLabel = ch.content_type === 'manga_zip' ? 'Manga' : 'Text';
            return `
              <div class="mini-chapter-item">
                <div>
                  <strong>Ch ${ch.chapter_number}: ${escapeHtml(ch.title)}</strong>
                  <span>${typeLabel} · ${ch.credit_cost === 0 ? 'Free' : `${ch.credit_cost} Credits`}</span>
                </div>
                <span class="chapter-badge ${ch.credit_cost === 0 ? 'chapter-badge--free' : 'chapter-badge--locked'}">
                  ${ch.credit_cost === 0 ? 'Free' : `${ch.credit_cost} cr`}
                </span>
              </div>`;
          })
          .join('');
      }
    } catch (err) {
      els.existingChaptersList.innerHTML = `<div class="rv-empty">${escapeHtml(err.message)}</div>`;
    }
  }

  /* ------------------------------------------------------------------------
     STUDIO 1: Manga / Image ZIP Upload Editor (JSZip Client Preview + Upload)
     ------------------------------------------------------------------------ */
  function revokeZipUrls() {
    state.zipObjectUrls.forEach((u) => URL.revokeObjectURL(u));
    state.zipObjectUrls = [];
  }

  function applyZipDisplaySettings() {
    const s = state.zipSettings;
    els.zipWidthSlider.value = String(s.width);
    els.zipWidthVal.textContent = `${s.width}%`;
    els.zipBrightnessSlider.value = String(s.brightness);
    els.zipBrightnessVal.textContent = `${s.brightness}%`;
    els.zipContrastSlider.value = String(s.contrast);
    els.zipContrastVal.textContent = `${s.contrast}%`;
    els.zipSaturationSlider.value = String(s.saturation);
    els.zipSaturationVal.textContent = `${s.saturation}%`;

    els.zipMangaStrip.style.width = `${s.width}%`;
    els.zipMangaStrip.classList.toggle('manga-strip--warm', s.preset === 'warm-paper');
    const filterCss = `brightness(${s.brightness}%) contrast(${s.contrast}%) saturate(${s.saturation}%)${s.preset === 'warm-paper' ? ' sepia(16%)' : ''}`;
    els.zipMangaStrip.querySelectorAll('.manga-strip__page').forEach((img) => {
      img.style.filter = filterCss;
    });

    els.zipPresetPills.querySelectorAll('[data-zip-preset]').forEach((btn) => {
      btn.classList.toggle('is-active', btn.getAttribute('data-zip-preset') === s.preset);
    });
  }

  async function handleZipFileSelected(file) {
    if (!file) return;
    if (!file.name.toLowerCase().endsWith('.zip')) {
      showToast('Please select a valid .zip archive.', 'warn');
      return;
    }
    if (!window.JSZip) {
      showToast('JSZip failed to load. Check internet connection for CDN.', 'warn');
      return;
    }

    revokeZipUrls();
    state.zipFile = file;
    els.zipFileLabel.textContent = `Extracting ${file.name}...`;
    els.zipUploadSubmitBtn.disabled = true;

    try {
      const zip = await window.JSZip.loadAsync(file);
      const imageEntries = [];

      zip.forEach((relPath, entry) => {
        if (entry.dir) return;
        const segments = relPath.replace(/\\/g, '/').split('/').filter(Boolean);
        if (segments.some((seg) => seg === '__MACOSX' || seg.startsWith('.') || seg.startsWith('._'))) {
          return;
        }
        const lower = relPath.toLowerCase();
        if (ALLOWED_IMAGE_EXTS.some((ext) => lower.endsWith(ext))) {
          imageEntries.push({
            basename: segments[segments.length - 1],
            entry
          });
        }
      });

      imageEntries.sort((a, b) => naturalCollator.compare(a.basename, b.basename));

      if (imageEntries.length === 0) {
        els.zipFileLabel.textContent = 'No supported images found in ZIP';
        els.zipPreviewEmpty.hidden = false;
        els.zipMangaStrip.hidden = true;
        els.zipPageCount.textContent = '0 pages extracted';
        showToast('ZIP contains no .png, .jpg, .jpeg, or .webp images.', 'warn');
        return;
      }

      els.zipMangaStrip.innerHTML = '';
      for (let i = 0; i < imageEntries.length; i += 1) {
        const blob = await imageEntries[i].entry.async('blob');
        const url = URL.createObjectURL(blob);
        state.zipObjectUrls.push(url);
        const img = document.createElement('img');
        img.src = url;
        img.alt = `Page ${i + 1}: ${imageEntries[i].basename}`;
        img.className = 'manga-strip__page';
        img.loading = 'lazy';
        els.zipMangaStrip.appendChild(img);
      }

      els.zipFileLabel.textContent = `${file.name} (${imageEntries.length} pages ready)`;
      els.zipPageCount.textContent = `${imageEntries.length} page${imageEntries.length === 1 ? '' : 's'} extracted (natural-sorted)`;
      els.zipPreviewEmpty.hidden = true;
      els.zipMangaStrip.hidden = false;
      els.zipUploadSubmitBtn.disabled = false;
      applyZipDisplaySettings();
    } catch (err) {
      els.zipFileLabel.textContent = 'Failed to parse ZIP file';
      showToast(err.message || 'Invalid ZIP archive', 'warn');
    }
  }

  async function submitZipUpload() {
    const series = getSelectedSeriesObj();
    if (!series || !state.zipFile) return;

    const title = els.zipTitleInput.value.trim();
    if (!title) {
      showToast('Please enter a chapter title.', 'warn');
      els.zipTitleInput.focus();
      return;
    }

    const formData = new FormData();
    formData.append('file', state.zipFile);
    formData.append('chapter_number', String(Number(els.chapterNumberInput.value) || 1));
    formData.append('title', title);
    formData.append('credit_cost', String(Number(els.chapterCostInput.value) || 0));
    formData.append('display_settings', JSON.stringify(state.zipSettings));

    els.zipUploadSubmitBtn.disabled = true;
    els.zipUploadSubmitBtn.textContent = 'Uploading ZIP...';

    try {
      const data = await API.apiFetch(`/api/admin/series/${series.id}/chapters/zip`, {
        method: 'POST',
        body: formData
      });
      triggerPulse(els.zipUploadSubmitBtn);
      showToast(
        `Manga Chapter ${data.chapter.chapter_number} uploaded (${data.extracted_pages} pages)!`,
        'success'
      );

      // Reset ZIP studio state
      revokeZipUrls();
      state.zipFile = null;
      els.zipFileInput.value = '';
      els.zipFileLabel.textContent = 'or click to browse (.png, .jpg, .jpeg, .webp)';
      els.zipMangaStrip.innerHTML = '';
      els.zipMangaStrip.hidden = true;
      els.zipPreviewEmpty.hidden = false;
      els.zipPageCount.textContent = '0 pages extracted';
      els.chapterTitleInput.value = '';

      closeStudio();
      state.seriesList = await API.getSeries({});
      renderSeriesDropdown(series.id);
    } catch (err) {
      showToast(err.message || 'ZIP upload failed', 'warn');
    } finally {
      els.zipUploadSubmitBtn.textContent = 'Save & Upload Chapter';
      els.zipUploadSubmitBtn.disabled = !state.zipFile;
    }
  }

  /* ------------------------------------------------------------------------
     STUDIO 2: Full Book PDF Editor (PDF.js v3.11.174 Preview + 30% Cutoff)
     ------------------------------------------------------------------------ */
  async function handlePdfFileSelected(file) {
    if (!file) return;
    if (!file.name.toLowerCase().endsWith('.pdf')) {
      showToast('Please select a valid .pdf file.', 'warn');
      return;
    }
    if (!window.pdfjsLib) {
      showToast('PDF.js failed to load. Check internet connection for CDN.', 'warn');
      return;
    }

    state.pdfFile = file;
    state.pdfTotalPages = 0;
    els.pdfFileLabel.textContent = `Inspecting ${file.name}...`;
    els.pdfPublishSubmitBtn.disabled = true;
    els.pdfPreviewStack.innerHTML = '';
    els.pdfPreviewEmpty.hidden = true;
    els.pdfPreviewStack.hidden = false;

    try {
      const arrayBuffer = await file.arrayBuffer();
      const pdfDoc = await window.pdfjsLib.getDocument({ data: arrayBuffer }).promise;
      const totalPages = pdfDoc.numPages;
      const freeLimit = Math.max(1, Math.floor(totalPages * 0.3));

      state.pdfTotalPages = totalPages;
      els.pdfFileLabel.textContent = `${file.name} (${totalPages} pages)`;
      els.pdfPagesReadout.textContent = `${totalPages} page${totalPages === 1 ? '' : 's'} detected`;
      els.pdfCutoffSummary.innerHTML = `<strong>30% Free Preview:</strong> Pages 1&ndash;${freeLimit} of ${totalPages}. Pages ${Math.min(freeLimit + 1, totalPages)}&ndash;${totalPages} and PDF download require unlock.`;

      // Render scrollable preview (up to first 12 pages so huge textbooks stay snappy)
      const previewCount = Math.min(totalPages, Math.max(freeLimit + 2, 10), 15);
      for (let pageNum = 1; pageNum <= previewCount; pageNum += 1) {
        const page = await pdfDoc.getPage(pageNum);
        const viewport = page.getViewport({ scale: 1.25 });

        const card = document.createElement('div');
        card.className = 'pdf-page-card';
        const isFree = pageNum <= freeLimit;
        card.innerHTML = `
          <div class="pdf-page-card__label">
            <span>Page ${pageNum} of ${totalPages}</span>
            <span>${isFree ? 'Free 30% Preview' : 'Locked Behind Paywall'}</span>
          </div>`;
        const canvas = document.createElement('canvas');
        canvas.width = viewport.width;
        canvas.height = viewport.height;
        card.appendChild(canvas);
        els.pdfPreviewStack.appendChild(card);

        const ctx = canvas.getContext('2d');
        await page.render({ canvasContext: ctx, viewport }).promise;

        if (pageNum === freeLimit && freeLimit < totalPages) {
          const divider = document.createElement('div');
          divider.className = 'pdf-cutoff-divider';
          divider.textContent = `30% Free Preview Ends Here (Page ${freeLimit} of ${totalPages})`;
          els.pdfPreviewStack.appendChild(divider);
        }
      }

      if (totalPages > previewCount) {
        const note = document.createElement('div');
        note.className = 'rv-empty';
        note.textContent = `Showing preview of first ${previewCount} pages out of ${totalPages} total pages.`;
        els.pdfPreviewStack.appendChild(note);
      }

      els.pdfPublishSubmitBtn.disabled = false;
    } catch (err) {
      els.pdfFileLabel.textContent = 'Could not read PDF file';
      els.pdfPreviewEmpty.hidden = false;
      els.pdfPreviewStack.hidden = true;
      showToast(err.message || 'Invalid PDF document', 'warn');
    }
  }

  async function submitFullPdfUpload() {
    const series = getSelectedSeriesObj();
    if (!series || !state.pdfFile || state.pdfTotalPages < 1) return;

    const title = els.pdfTitleInput.value.trim() || `${series.title} (Full Edition)`;
    const creditCost = Number(els.pdfCostInput.value);
    if (!Number.isInteger(creditCost) || creditCost < 0) {
      showToast('Enter a valid non-negative credit cost.', 'warn');
      return;
    }

    const formData = new FormData();
    formData.append('file', state.pdfFile);
    formData.append('title', title);
    formData.append('credit_cost', String(creditCost));
    formData.append('pdf_total_pages', String(state.pdfTotalPages));
    formData.append('display_settings', JSON.stringify({ free_preview_percent: 30 }));

    els.pdfPublishSubmitBtn.disabled = true;
    els.pdfPublishSubmitBtn.textContent = 'Publishing Full Book...';

    try {
      const data = await API.apiFetch(`/api/admin/series/${series.id}/chapters/pdf`, {
        method: 'POST',
        body: formData
      });
      triggerPulse(els.pdfPublishSubmitBtn);
      showToast(
        `Full Book PDF published (${data.chapter.pdf_total_pages} pages, 30% free preview)!`,
        'success'
      );

      state.pdfFile = null;
      state.pdfTotalPages = 0;
      els.pdfFileInput.value = '';
      els.pdfFileLabel.textContent = 'or click to browse (e.g., database-top-down-approach-7th-ed.pdf)';
      els.pdfPreviewStack.innerHTML = '';
      els.pdfPreviewStack.hidden = true;
      els.pdfPreviewEmpty.hidden = false;
      els.pdfPagesReadout.textContent = '0 pages detected';
      els.chapterTitleInput.value = '';

      closeStudio();
      state.seriesList = await API.getSeries({});
      renderSeriesDropdown(series.id);
    } catch (err) {
      showToast(err.message || 'Full Book PDF upload failed', 'warn');
    } finally {
      els.pdfPublishSubmitBtn.textContent = 'Publish Full Book';
      els.pdfPublishSubmitBtn.disabled = !state.pdfFile;
    }
  }

  /* ------------------------------------------------------------------------
     STUDIO 3: Custom Writer Studio (Rich-Text Toolbar + Preview + Publish)
     ------------------------------------------------------------------------ */
  function updateWriterStats() {
    const text = (els.writerEditorSurface.innerText || '').trim();
    const words = text ? text.split(/\s+/).filter(Boolean).length : 0;
    const chars = text.length;
    const mins = Math.max(1, Math.ceil(words / 220));

    els.writerWordCount.textContent = `${words} word${words === 1 ? '' : 's'}`;
    els.writerCharCount.textContent = `${chars} character${chars === 1 ? '' : 's'}`;
    els.writerReadTime.textContent = `${mins} min read`;
  }

  function setWriterPreviewMode(isPreview) {
    state.writerPreviewMode = isPreview;
    els.writerPreviewToggle.setAttribute('aria-pressed', String(isPreview));
    els.writerPreviewToggle.classList.toggle('pill-btn--primary', isPreview);
    els.writerPreviewToggle.classList.toggle('pill-btn--ghost', !isPreview);
    els.writerPreviewToggle.textContent = isPreview ? 'Back to Editor' : 'Preview Mode';

    els.writerToolbar.hidden = isPreview;
    els.writerEditorSurface.hidden = isPreview;
    els.writerPreviewSurface.hidden = !isPreview;

    if (isPreview) {
      const series = getSelectedSeriesObj();
      const chNum = Number(els.chapterNumberInput.value) || 1;
      const chTitle = els.writerTitleInput.value.trim() || `Chapter ${chNum}`;
      const bodyHtml = els.writerEditorSurface.innerHTML.trim() || '<p><em>No content written yet.</em></p>';
      els.writerPreviewSurface.innerHTML = `
        <div class="reader-paper__kicker">${escapeHtml(series ? series.title : 'ReadRealm')} &middot; Chapter ${chNum}</div>
        <h1 class="reader-paper__title">${escapeHtml(chTitle)}</h1>
        <div class="reader-paper__body">${bodyHtml}</div>`;
    }
  }

  async function submitWriterChapter() {
    const series = getSelectedSeriesObj();
    if (!series) return;

    const title = els.writerTitleInput.value.trim();
    const htmlContent = els.writerEditorSurface.innerHTML.trim();
    const plainText = (els.writerEditorSurface.innerText || '').trim();

    if (!title) {
      showToast('Please enter a chapter title.', 'warn');
      els.writerTitleInput.focus();
      return;
    }
    if (!plainText) {
      showToast('Please write chapter content before publishing.', 'warn');
      els.writerEditorSurface.focus();
      return;
    }

    els.writerPublishSubmitBtn.disabled = true;
    els.writerPublishSubmitBtn.textContent = 'Publishing...';

    try {
      const data = await API.apiFetch(`/api/admin/series/${series.id}/chapters`, {
        method: 'POST',
        body: {
          chapter_number: Number(els.chapterNumberInput.value) || 1,
          title,
          content: htmlContent,
          credit_cost: Number(els.chapterCostInput.value) || 0
        }
      });

      triggerPulse(els.writerPublishSubmitBtn);
      showToast(
        `Chapter ${data.chapter.chapter_number}: "${data.chapter.title}" published!`,
        'success'
      );

      els.writerEditorSurface.innerHTML = '';
      els.chapterTitleInput.value = '';
      updateWriterStats();
      closeStudio();

      state.seriesList = await API.getSeries({});
      renderSeriesDropdown(series.id);
    } catch (err) {
      showToast(err.message || 'Could not publish chapter', 'warn');
    } finally {
      els.writerPublishSubmitBtn.disabled = false;
      els.writerPublishSubmitBtn.textContent = 'Save & Publish Chapter';
    }
  }

  /* ------------------------------------------------------------------------
     Tab 3: Book Requests Moderation
     ------------------------------------------------------------------------ */
  function updatePendingBadges() {
    const pendingCount = state.bookRequests.filter((r) => r.status === 'pending').length;
    els.statPendingCount.textContent = String(pendingCount);
    els.tabPendingChip.textContent = String(pendingCount);
    els.tabPendingChip.hidden = pendingCount === 0;
  }

  async function loadBookRequests() {
    els.adminRequestsList.innerHTML = `
      <div class="skeleton-block skeleton-chapter-row"></div>
      <div class="skeleton-block skeleton-chapter-row"></div>`;

    try {
      const data = await API.apiFetch('/api/admin/book-requests');
      state.bookRequests = Array.isArray(data.requests) ? data.requests : [];
      updatePendingBadges();
      renderBookRequests();
    } catch (err) {
      els.adminRequestsList.innerHTML = `
        <div class="empty-state">
          <h3>Could not load book requests</h3>
          <p>${escapeHtml(err.message)}</p>
        </div>`;
    }
  }

  function renderBookRequests() {
    const filtered =
      state.requestStatusFilter === 'all'
        ? state.bookRequests
        : state.bookRequests.filter((r) => r.status === state.requestStatusFilter);

    if (filtered.length === 0) {
      els.adminRequestsList.innerHTML = `
        <div class="empty-state">
          <h3>No ${state.requestStatusFilter === 'all' ? '' : escapeHtml(state.requestStatusFilter) + ' '}book requests</h3>
          <p>Requests submitted by Unlimited readers will appear here for review.</p>
        </div>`;
      return;
    }

    els.adminRequestsList.innerHTML = filtered
      .map((req) => {
        const st = req.status || 'pending';
        return `
          <article class="admin-request-card" data-request-id="${req.id}">
            <div class="admin-request-card__info">
              <div class="admin-request-card__top">
                <h3 class="admin-request-card__title">${escapeHtml(req.title)}</h3>
                <span class="tag-pill">${escapeHtml(req.category)}</span>
                <span class="status-chip status-chip--${escapeHtml(st)}">${escapeHtml(st)}</span>
              </div>
              ${req.author_or_notes ? `<p class="admin-request-card__notes">${escapeHtml(req.author_or_notes)}</p>` : ''}
              <div class="admin-request-card__meta">
                <span>Requested by <strong>${escapeHtml(req.requester_name)}</strong> (${escapeHtml(req.requester_email)})</span>
                <span>${escapeHtml(formatDate(req.created_at))}</span>
              </div>
            </div>

            <div class="admin-request-card__actions">
              <button type="button" class="action-btn action-btn--approve" data-set-status="approved" data-req-id="${req.id}" ${st === 'approved' ? 'disabled' : ''}>
                Approve
              </button>
              <button type="button" class="action-btn action-btn--complete" data-set-status="completed" data-req-id="${req.id}" ${st === 'completed' ? 'disabled' : ''}>
                Complete
              </button>
              <button type="button" class="action-btn action-btn--reject" data-set-status="rejected" data-req-id="${req.id}" ${st === 'rejected' ? 'disabled' : ''}>
                Reject
              </button>
            </div>
          </article>`;
      })
      .join('');
  }

  /* ------------------------------------------------------------------------
     Event Wiring
     ------------------------------------------------------------------------ */
  function switchAdminTab(tabKey) {
    state.activeTab = tabKey;
    els.tabButtons.forEach((btn) => {
      const active = btn.getAttribute('data-admin-tab') === tabKey;
      btn.classList.toggle('is-active', active);
      btn.setAttribute('aria-selected', String(active));
    });
    Object.entries(els.panels).forEach(([key, panel]) => {
      panel.hidden = key !== tabKey;
    });
  }

  function wireDropzone(zoneEl, onFile) {
    ['dragenter', 'dragover'].forEach((evt) => {
      zoneEl.addEventListener(evt, (e) => {
        e.preventDefault();
        zoneEl.classList.add('is-dragover');
      });
    });
    ['dragleave', 'drop'].forEach((evt) => {
      zoneEl.addEventListener(evt, (e) => {
        e.preventDefault();
        zoneEl.classList.remove('is-dragover');
      });
    });
    zoneEl.addEventListener('drop', (e) => {
      const file = e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0];
      if (file) onFile(file);
    });
  }

  function bindDashboardEvents() {
    els.logoutBtn.addEventListener('click', () => {
      API.logout();
      els.workspace.hidden = true;
      els.headerUser.hidden = true;
      els.accessGateMessage.textContent =
        'You have been logged out. Sign in with an administrator account on the main site to return.';
      els.accessGate.hidden = false;
      showToast('Logged out of ReadRealm Admin');
    });

    els.tabButtons.forEach((btn) => {
      btn.addEventListener('click', () => switchAdminTab(btn.getAttribute('data-admin-tab')));
    });

    // Tab 1 events
    els.seriesCategorySelect.addEventListener('change', updateSubcategoryDropdown);
    els.seriesSubcategorySelect.addEventListener('change', renderCoverPreview);
    els.seriesTitleInput.addEventListener('input', renderCoverPreview);
    els.seriesAuthorInput.addEventListener('input', renderCoverPreview);

    els.gradientPicker.addEventListener('click', (e) => {
      const swatch = e.target.closest('[data-gradient]');
      if (!swatch) return;
      state.selectedGradient = swatch.getAttribute('data-gradient');
      renderGradientPicker();
      renderCoverPreview();
    });

    els.addSeriesForm.addEventListener('reset', () => {
      window.setTimeout(() => {
        state.selectedGradient = COVER_GRADIENT_PRESETS[0].value;
        renderGradientPicker();
        updateSubcategoryDropdown();
      }, 0);
    });

    els.addSeriesForm.addEventListener('submit', async (e) => {
      e.preventDefault();
      els.seriesSubmitBtn.disabled = true;
      try {
        const data = await API.apiFetch('/api/admin/series', {
          method: 'POST',
          body: {
            title: els.seriesTitleInput.value.trim(),
            author: els.seriesAuthorInput.value.trim(),
            category_id: Number(els.seriesCategorySelect.value),
            subcategory_id: Number(els.seriesSubcategorySelect.value),
            cover_gradient: state.selectedGradient,
            synopsis: els.seriesSynopsisInput.value.trim(),
            is_trending: els.seriesTrendingCheck.checked,
            is_popular: els.seriesPopularCheck.checked
          }
        });
        triggerPulse(els.seriesSubmitBtn);
        showToast(`Series "${data.series.title}" published!`, 'success');
        els.addSeriesForm.reset();
        state.selectedGradient = COVER_GRADIENT_PRESETS[0].value;
        renderGradientPicker();
        updateSubcategoryDropdown();
        state.seriesList = await API.getSeries({});
        renderSeriesDropdown(data.series.id);
      } catch (err) {
        showToast(err.message || 'Could not publish series', 'warn');
      } finally {
        els.seriesSubmitBtn.disabled = false;
      }
    });

    // Tab 2 metadata & studio launchers
    els.chapterSeriesSelect.addEventListener('change', loadSelectedSeriesChapters);
    els.chapterNumberInput.addEventListener('input', () => {
      if (state.costManuallyEdited) return;
      const num = Number(els.chapterNumberInput.value);
      if (Number.isInteger(num) && num >= 1) {
        els.chapterCostInput.value = String(num <= 3 ? 0 : 5);
      }
    });
    els.chapterCostInput.addEventListener('input', () => {
      state.costManuallyEdited = true;
    });

    els.openZipStudioBtn.addEventListener('click', () => openStudio('zip'));
    els.openPdfStudioBtn.addEventListener('click', () => openStudio('pdf'));
    els.openWriterStudioBtn.addEventListener('click', () => openStudio('writer'));

    document.addEventListener('click', (e) => {
      if (e.target.closest('[data-close-studio]')) closeStudio();
    });
    els.backdrop.addEventListener('click', closeStudio);
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && state.activeStudio) closeStudio();
    });

    // ZIP Studio events
    wireDropzone(els.zipDropzone, handleZipFileSelected);
    els.zipFileInput.addEventListener('change', (e) => {
      if (e.target.files && e.target.files[0]) handleZipFileSelected(e.target.files[0]);
    });

    els.zipWidthSlider.addEventListener('input', (e) => {
      state.zipSettings.width = Number(e.target.value);
      applyZipDisplaySettings();
    });
    els.zipBrightnessSlider.addEventListener('input', (e) => {
      state.zipSettings.brightness = Number(e.target.value);
      state.zipSettings.preset = 'custom';
      applyZipDisplaySettings();
    });
    els.zipContrastSlider.addEventListener('input', (e) => {
      state.zipSettings.contrast = Number(e.target.value);
      state.zipSettings.preset = 'custom';
      applyZipDisplaySettings();
    });
    els.zipSaturationSlider.addEventListener('input', (e) => {
      state.zipSettings.saturation = Number(e.target.value);
      state.zipSettings.preset = 'custom';
      applyZipDisplaySettings();
    });
    els.zipPresetPills.addEventListener('click', (e) => {
      const btn = e.target.closest('[data-zip-preset]');
      if (!btn) return;
      const preset = ZIP_COLOR_PRESETS[btn.getAttribute('data-zip-preset')];
      if (preset) {
        state.zipSettings = { ...state.zipSettings, ...preset };
        applyZipDisplaySettings();
      }
    });
    els.zipUploadSubmitBtn.addEventListener('click', submitZipUpload);

    // PDF Studio events
    wireDropzone(els.pdfDropzone, handlePdfFileSelected);
    els.pdfFileInput.addEventListener('change', (e) => {
      if (e.target.files && e.target.files[0]) handlePdfFileSelected(e.target.files[0]);
    });
    els.pdfPublishSubmitBtn.addEventListener('click', submitFullPdfUpload);

    // Writer Studio events
    els.writerToolbar.addEventListener('mousedown', (e) => {
      const btn = e.target.closest('[data-cmd]');
      if (!btn) return;
      e.preventDefault(); // Keep selection inside editor
      const cmd = btn.getAttribute('data-cmd');
      const val = btn.getAttribute('data-val') || null;
      els.writerEditorSurface.focus();
      document.execCommand(cmd, false, val);
      updateWriterStats();
    });
    els.writerEditorSurface.addEventListener('input', updateWriterStats);
    els.writerPreviewToggle.addEventListener('click', () => {
      setWriterPreviewMode(!state.writerPreviewMode);
    });
    els.writerPublishSubmitBtn.addEventListener('click', submitWriterChapter);

    // Tab 3 events
    els.refreshRequestsBtn.addEventListener('click', () => {
      triggerPulse(els.refreshRequestsBtn);
      loadBookRequests();
    });
    els.requestsFilterBar.addEventListener('click', (e) => {
      const pill = e.target.closest('[data-req-filter]');
      if (!pill) return;
      state.requestStatusFilter = pill.getAttribute('data-req-filter');
      els.requestsFilterBar.querySelectorAll('[data-req-filter]').forEach((b) => {
        b.classList.toggle('is-active', b.getAttribute('data-req-filter') === state.requestStatusFilter);
      });
      renderBookRequests();
    });
    els.adminRequestsList.addEventListener('click', async (e) => {
      const actionBtn = e.target.closest('[data-set-status]');
      if (!actionBtn) return;
      const reqId = Number(actionBtn.getAttribute('data-req-id'));
      const newStatus = actionBtn.getAttribute('data-set-status');
      actionBtn.disabled = true;
      try {
        const data = await API.apiFetch(`/api/admin/book-requests/${reqId}`, {
          method: 'PATCH',
          body: { status: newStatus }
        });
        const target = state.bookRequests.find((r) => Number(r.id) === reqId);
        if (target) target.status = data.request.status;
        updatePendingBadges();
        renderBookRequests();
        showToast(`Request marked as ${data.request.status}`, 'success');
      } catch (err) {
        actionBtn.disabled = false;
        showToast(err.message || 'Could not update request status', 'warn');
      }
    });
  }

  /* ------------------------------------------------------------------------
     Bootstrap & Strict Access Control
     ------------------------------------------------------------------------ */
  async function init() {
    const user = await API.restoreSession();
    els.loading.hidden = true;

    if (!user || user.role !== 'admin') {
      if (user) {
        els.accessGateMessage.textContent = `Signed in as ${user.email} (${user.role}). Administrator privileges are required to access this dashboard.`;
      }
      els.accessGate.hidden = false;
      els.workspace.hidden = true;
      els.headerUser.hidden = true;
      return;
    }

    els.userName.textContent = user.name;
    els.headerUser.hidden = false;
    els.accessGate.hidden = true;
    els.workspace.hidden = false;

    renderGradientPicker();
    bindDashboardEvents();

    const [categories, seriesList] = await Promise.all([
      API.getCategories().catch((err) => {
        showToast(err.message || 'Failed to load categories', 'warn');
        return [];
      }),
      API.getSeries({}).catch((err) => {
        showToast(err.message || 'Failed to load series catalog', 'warn');
        return [];
      }),
      loadBookRequests()
    ]);

    state.categories = categories;
    state.seriesList = seriesList;
    renderCategoryDropdowns();
    renderSeriesDropdown();
  }

  init();
})();
