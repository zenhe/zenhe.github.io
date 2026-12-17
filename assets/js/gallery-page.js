import {
  createLightbox,
  createPhotoCard,
  formatCategory,
  getPhotoSlugFromHash,
  initBackToTop,
  initStickyHeader,
  initThemeToggle,
  loadPortfolioData,
  renderPhotoSkeletons,
  shuffle,
} from './shared.js';

const COLS_STORAGE_KEY = 'he-gallery-cols';
const VALID_COLS = new Set(['2', '3', '4']);

let allPhotos = [];
let shuffledPhotos = [];
let visiblePhotos = [];
let orderedCategories = [];

let currentCategory = 'all';
let currentOrientation = 'all';
let currentSort = 'curated';
let hasExifDates = false;

const galleryTitleEl = document.getElementById('galleryTitle');
const galleryCountEl = document.getElementById('galleryCount');
const filtersEl = document.getElementById('filters');
const orientationFilterEl = document.getElementById('orientationFilter');
const sortSelectEl = document.getElementById('sortSelect');
const densityToggleEl = document.getElementById('densityToggle');
const photoGridEl = document.getElementById('photoGrid');
const galleryStatusEl = document.getElementById('galleryStatus');

const lightbox = createLightbox(() => visiblePhotos);

function readStoredColumns() {
  try {
    const saved = window.localStorage.getItem(COLS_STORAGE_KEY);
    if (saved && VALID_COLS.has(saved)) return saved;
  } catch {
    // Ignore storage access errors
  }
  return '3';
}

function writeStoredColumns(cols) {
  try {
    window.localStorage.setItem(COLS_STORAGE_KEY, cols);
  } catch {
    // Ignore storage access errors
  }
}

function applyDensity(cols, persist = true) {
  const normalized = VALID_COLS.has(String(cols)) ? String(cols) : '3';
  if (photoGridEl) {
    photoGridEl.dataset.columns = normalized;
  }
  if (densityToggleEl) {
    densityToggleEl.querySelectorAll('button[data-cols]').forEach((button) => {
      const active = button.dataset.cols === normalized;
      button.classList.toggle('active', active);
      button.setAttribute('aria-pressed', String(active));
    });
  }
  if (persist) {
    writeStoredColumns(normalized);
  }
}

function parseExifTimestamp(exif) {
  const raw = exif && typeof exif.date === 'string' ? exif.date.trim() : '';
  if (!raw) return 0;
  // Convert standard EXIF "YYYY:MM:DD HH:MM:SS" to ISO-compatible string
  const normalized = raw.replace(/^(\d{4}):(\d{2}):(\d{2})/, '$1-$2-$3').replace(' ', 'T');
  const parsed = Date.parse(normalized);
  return Number.isNaN(parsed) ? 0 : parsed;
}

function syncCategoryQueryParam(category) {
  try {
    const url = new URL(window.location.href);
    if (category && category !== 'all') {
      url.searchParams.set('category', category);
    } else {
      url.searchParams.delete('category');
    }
    const nextRelative = `${url.pathname}${url.search}${url.hash}`;
    window.history.replaceState(null, '', nextRelative);
  } catch {
    // Ignore history API errors
  }
}

function resolveCategoryFromQuery() {
  const params = new URLSearchParams(window.location.search);
  const requested = (params.get('category') || '').trim().toLowerCase();
  if (!requested) return 'all';
  const match = orderedCategories.find((item) => item.key.toLowerCase() === requested);
  return match ? match.key : 'all';
}

function renderFilters() {
  if (!filtersEl) return;
  filtersEl.innerHTML = '';

  const createPill = (key, label, count) => {
    const button = document.createElement('button');
    button.type = 'button';
    button.dataset.category = key;
    const isActive = currentCategory === key;
    button.classList.toggle('active', isActive);
    button.setAttribute('aria-pressed', String(isActive));

    const labelSpan = document.createElement('span');
    labelSpan.textContent = label;
    const countSpan = document.createElement('span');
    countSpan.className = 'filter-count';
    countSpan.textContent = `(${count})`;

    button.append(labelSpan, countSpan);
    button.addEventListener('click', () => {
      setCategory(key, true);
    });
    return button;
  };

  filtersEl.appendChild(createPill('all', 'All', allPhotos.length));
  for (const category of orderedCategories) {
    filtersEl.appendChild(createPill(category.key, category.label, category.count));
  }
}

function updateFilterButtons() {
  if (!filtersEl) return;
  filtersEl.querySelectorAll('button').forEach((button) => {
    const active = button.dataset.category === currentCategory;
    button.classList.toggle('active', active);
    button.setAttribute('aria-pressed', String(active));
  });
}

function updateOrientationButtons() {
  if (!orientationFilterEl) return;
  orientationFilterEl.querySelectorAll('button[data-orientation]').forEach((button) => {
    const active = button.dataset.orientation === currentOrientation;
    button.classList.toggle('active', active);
    button.setAttribute('aria-pressed', String(active));
  });
}

function updateSortOptions() {
  if (!sortSelectEl) return;
  const existingNewest = sortSelectEl.querySelector('option[value="newest"]');
  if (hasExifDates && !existingNewest) {
    const option = document.createElement('option');
    option.value = 'newest';
    option.textContent = 'Newest';
    sortSelectEl.appendChild(option);
  } else if (!hasExifDates && existingNewest) {
    existingNewest.remove();
    if (currentSort === 'newest') {
      currentSort = 'curated';
      sortSelectEl.value = 'curated';
    }
  }
}

function getOrderedBasePhotos() {
  if (currentSort === 'shuffle') {
    return shuffledPhotos;
  }

  if (currentSort === 'newest') {
    return [...allPhotos].sort((a, b) => {
      const diff = parseExifTimestamp(b.exif) - parseExifTimestamp(a.exif);
      if (diff !== 0) return diff;
      return (Number(a.id) || 0) - (Number(b.id) || 0);
    });
  }

  // Curated order: preserve featured items first, then deterministic archive order
  return [...allPhotos].sort((a, b) => {
    if (a.featured !== b.featured) return a.featured ? -1 : 1;
    return (Number(a.id) || 0) - (Number(b.id) || 0);
  });
}

function computeVisiblePhotos() {
  const base = getOrderedBasePhotos();
  return base.filter((photo) => {
    if (currentCategory !== 'all' && photo.category !== currentCategory) {
      return false;
    }
    if (currentOrientation !== 'all' && photo.orientation !== currentOrientation) {
      return false;
    }
    return true;
  });
}

function renderEmptyState() {
  if (photoGridEl) {
    photoGridEl.innerHTML = '';
    photoGridEl.hidden = true;
  }
  if (!galleryStatusEl) return;

  galleryStatusEl.hidden = false;
  galleryStatusEl.innerHTML = `
    <div class="empty-state">
      <h3>No matching frames</h3>
      <p>No photographs match the current category and frame orientation filters.</p>
      <button type="button" class="button button-subtle" id="resetFiltersBtn">Reset filters</button>
    </div>
  `;

  const resetBtn = document.getElementById('resetFiltersBtn');
  if (resetBtn) {
    resetBtn.addEventListener('click', () => {
      currentCategory = 'all';
      currentOrientation = 'all';
      syncCategoryQueryParam('all');
      updateFilterButtons();
      updateOrientationButtons();
      renderGallery();
    });
  }
}

function renderGallery() {
  visiblePhotos = computeVisiblePhotos();

  if (galleryTitleEl) {
    galleryTitleEl.textContent =
      currentCategory === 'all' ? 'All Photos' : formatCategory(currentCategory);
  }

  if (galleryCountEl) {
    const total = allPhotos.length;
    galleryCountEl.textContent = `Showing ${visiblePhotos.length} of ${total} ${
      total === 1 ? 'Photo' : 'Photos'
    }`;
  }

  if (!visiblePhotos.length) {
    renderEmptyState();
    return;
  }

  if (galleryStatusEl) {
    galleryStatusEl.hidden = true;
    galleryStatusEl.innerHTML = '';
  }
  if (!photoGridEl) return;

  photoGridEl.hidden = false;
  photoGridEl.innerHTML = '';

  const fragment = document.createDocumentFragment();
  visiblePhotos.forEach((photo, index) => {
    const card = createPhotoCard(photo, index, (idx) => lightbox.open(idx, visiblePhotos));
    fragment.appendChild(card);
  });
  photoGridEl.appendChild(fragment);
}

function setCategory(category, updateUrl = true) {
  const valid =
    category === 'all' || orderedCategories.some((item) => item.key === category);
  currentCategory = valid ? category : 'all';
  if (updateUrl) {
    syncCategoryQueryParam(currentCategory);
  }
  updateFilterButtons();
  renderGallery();
}

function renderLoadError(error) {
  console.error('Error loading gallery photos:', error);
  if (photoGridEl) {
    photoGridEl.innerHTML = '';
    photoGridEl.hidden = true;
  }
  if (galleryCountEl) {
    galleryCountEl.textContent = 'Unavailable';
  }
  if (!galleryStatusEl) return;

  galleryStatusEl.hidden = false;
  galleryStatusEl.innerHTML = `
    <div class="load-error" role="alert">
      <p>Unable to load the gallery archive right now. Please try again.</p>
      <button type="button" class="button button-subtle" id="retryGalleryBtn">Retry</button>
    </div>
  `;

  const retryBtn = document.getElementById('retryGalleryBtn');
  if (retryBtn) {
    retryBtn.addEventListener('click', () => initGalleryData());
  }
}

function handleHashDeepLink() {
  const slug = getPhotoSlugFromHash();
  if (!slug || !allPhotos.length) return;
  lightbox.openBySlug(slug, allPhotos);
}

async function initGalleryData() {
  if (galleryStatusEl) {
    galleryStatusEl.hidden = true;
    galleryStatusEl.innerHTML = '';
  }
  if (photoGridEl) {
    photoGridEl.hidden = false;
    renderPhotoSkeletons(photoGridEl, 12);
  }

  try {
    const data = await loadPortfolioData('photos.json');
    allPhotos = data.photos;
    orderedCategories = data.categories;
    shuffledPhotos = shuffle(allPhotos);
    hasExifDates = allPhotos.some((photo) => parseExifTimestamp(photo.exif) > 0);

    currentCategory = resolveCategoryFromQuery();
    updateSortOptions();
    renderFilters();
    updateOrientationButtons();
    renderGallery();
    handleHashDeepLink();
  } catch (error) {
    renderLoadError(error);
  }
}

function bindEvents() {
  if (orientationFilterEl) {
    orientationFilterEl.addEventListener('click', (event) => {
      const button = event.target.closest('button[data-orientation]');
      if (!button) return;
      currentOrientation = button.dataset.orientation || 'all';
      updateOrientationButtons();
      renderGallery();
    });
  }

  if (sortSelectEl) {
    sortSelectEl.addEventListener('change', () => {
      currentSort = sortSelectEl.value || 'curated';
      if (currentSort === 'shuffle') {
        shuffledPhotos = shuffle(allPhotos);
      }
      renderGallery();
    });
  }

  if (densityToggleEl) {
    densityToggleEl.addEventListener('click', (event) => {
      const button = event.target.closest('button[data-cols]');
      if (!button) return;
      applyDensity(button.dataset.cols, true);
    });
  }

  window.addEventListener('hashchange', handleHashDeepLink);
}

function init() {
  initThemeToggle('#themeToggle');
  initStickyHeader('.site-header');
  initBackToTop('#backToTop');
  applyDensity(readStoredColumns(), false);
  bindEvents();
  initGalleryData();
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', init);
} else {
  init();
}
