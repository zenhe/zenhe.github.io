import {
  CATEGORY_DESCRIPTIONS,
  createLightbox,
  formatCategory,
  getPhotoSlugFromHash,
  getSeriesFromSearch,
  initBackToTop,
  initStickyHeader,
  initThemeToggle,
  loadPortfolioData,
  renderJustifiedGrid,
  renderPhotoSkeletons,
  syncSeriesQueryParam,
} from './shared.js?v=3.2';

const DEFAULT_GALLERY_TITLE = 'Gallery | He. Photography Portfolio';

let allPhotos = [];
let visiblePhotos = [];
let orderedCategories = [];
let currentCategory = 'all';

const galleryTitleEl = document.getElementById('galleryTitle');
const gallerySeriesIntroEl = document.getElementById('gallerySeriesIntro');
const galleryCountEl = document.getElementById('galleryCount');
const filtersEl = document.getElementById('filters');
const photoGridEl = document.getElementById('photoGrid');
const galleryStatusEl = document.getElementById('galleryStatus');
const galleryArchiveFooterEl = document.getElementById('galleryArchiveFooter');
const galleryArchiveNoteEl = document.getElementById('galleryArchiveNote');
const galleryShowAllBtnEl = document.getElementById('galleryShowAllBtn');
const galleryBackHomeLinkEl = document.getElementById('galleryBackHomeLink');

const lightbox = createLightbox(() => visiblePhotos);

function resolveCategoryFromQuery() {
  const { value, source } = getSeriesFromSearch(window.location.search);
  if (!value) {
    return { key: 'all', needsNormalize: false };
  }
  const match = orderedCategories.find((item) => item.key.toLowerCase() === value);
  if (match) {
    return { key: match.key, needsNormalize: source === 'category' };
  }
  return { key: 'all', needsNormalize: true };
}

function renderFilters() {
  if (!filtersEl) return;
  filtersEl.innerHTML = '';

  const createTab = (key, label, count) => {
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
    countSpan.textContent = String(count);

    button.append(labelSpan, countSpan);
    button.addEventListener('click', () => {
      setCategory(key, { historyMode: 'push' });
    });
    return button;
  };

  filtersEl.appendChild(createTab('all', 'All', allPhotos.length));
  for (const category of orderedCategories) {
    filtersEl.appendChild(createTab(category.key, category.label, category.count));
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

function computeVisiblePhotos() {
  const curated = [...allPhotos].sort((a, b) => {
    if (a.featured !== b.featured) return a.featured ? -1 : 1;
    return (Number(a.id) || 0) - (Number(a.id) || 0);
  });

  if (currentCategory === 'all') {
    return curated;
  }

  return curated.filter((photo) => photo.category === currentCategory);
}

function renderEmptyState() {
  if (photoGridEl) {
    photoGridEl.innerHTML = '';
    photoGridEl.hidden = true;
  }
  if (galleryArchiveFooterEl) {
    galleryArchiveFooterEl.hidden = true;
  }
  if (!galleryStatusEl) return;

  galleryStatusEl.hidden = false;
  galleryStatusEl.innerHTML = `
    <div class="empty-state">
      <h3>No frames yet</h3>
      <p>There are no photographs in this collection yet.</p>
      <button type="button" class="button button-subtle" id="resetFiltersBtn">View all photos</button>
    </div>
  `;

  const resetBtn = document.getElementById('resetFiltersBtn');
  if (resetBtn) {
    resetBtn.addEventListener('click', () => setCategory('all', { historyMode: 'push' }));
  }
}

function updateArchiveFooter() {
  if (!galleryArchiveFooterEl || !galleryArchiveNoteEl) return;
  const count = visiblePhotos.length;
  const isAll = currentCategory === 'all';
  galleryArchiveFooterEl.hidden = false;

  if (isAll) {
    galleryArchiveNoteEl.textContent = `Showing all ${count} ${
      count === 1 ? 'photograph' : 'photographs'
    } in the archive.`;
    if (galleryShowAllBtnEl) galleryShowAllBtnEl.hidden = true;
    if (galleryBackHomeLinkEl) galleryBackHomeLinkEl.hidden = false;
  } else {
    const label = formatCategory(currentCategory);
    galleryArchiveNoteEl.textContent = `Showing all ${count} ${label} ${
      count === 1 ? 'photograph' : 'photographs'
    }.`;
    if (galleryShowAllBtnEl) {
      galleryShowAllBtnEl.textContent = `View All ${allPhotos.length} Photos →`;
      galleryShowAllBtnEl.hidden = false;
    }
    if (galleryBackHomeLinkEl) galleryBackHomeLinkEl.hidden = true;
  }
}

function renderGallery() {
  visiblePhotos = computeVisiblePhotos();
  const isAll = currentCategory === 'all';
  const seriesLabel = isAll ? 'All Photos' : formatCategory(currentCategory);

  if (galleryTitleEl) {
    galleryTitleEl.textContent = seriesLabel;
  }

  if (gallerySeriesIntroEl) {
    const intro = !isAll ? CATEGORY_DESCRIPTIONS[currentCategory] || '' : '';
    gallerySeriesIntroEl.textContent = intro;
    gallerySeriesIntroEl.hidden = !intro;
  }

  document.title = isAll
    ? DEFAULT_GALLERY_TITLE
    : `${seriesLabel} — ${DEFAULT_GALLERY_TITLE}`;

  if (galleryCountEl) {
    const count = visiblePhotos.length;
    galleryCountEl.textContent =
      currentCategory === 'all'
        ? `${count} ${count === 1 ? 'Photo' : 'Photos'}`
        : `${count} of ${allPhotos.length} ${allPhotos.length === 1 ? 'Photo' : 'Photos'}`;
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
  renderJustifiedGrid(photoGridEl, visiblePhotos, (idx) => lightbox.open(idx, visiblePhotos));
  updateArchiveFooter();
}

function setCategory(category, { historyMode = 'push' } = {}) {
  const valid =
    category === 'all' || orderedCategories.some((item) => item.key === category);
  currentCategory = valid ? category : 'all';
  if (historyMode === 'push' || historyMode === 'replace') {
    syncSeriesQueryParam(currentCategory, { historyMode });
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
  if (galleryArchiveFooterEl) {
    galleryArchiveFooterEl.hidden = true;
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

function handlePopState() {
  if (!allPhotos.length) return;
  const { key, needsNormalize } = resolveCategoryFromQuery();
  if (key !== currentCategory) {
    setCategory(key, { historyMode: needsNormalize ? 'replace' : 'none' });
  }
  const slug = getPhotoSlugFromHash();
  if (slug) {
    lightbox.openBySlug(slug, allPhotos);
  } else {
    lightbox.close();
  }
}

async function initGalleryData() {
  if (galleryStatusEl) {
    galleryStatusEl.hidden = true;
    galleryStatusEl.innerHTML = '';
  }
  if (galleryArchiveFooterEl) {
    galleryArchiveFooterEl.hidden = true;
  }
  if (photoGridEl) {
    photoGridEl.hidden = false;
    const hasSeriesParam = Boolean(getSeriesFromSearch(window.location.search).value);
    renderPhotoSkeletons(photoGridEl, hasSeriesParam ? 3 : 12);
  }

  try {
    const data = await loadPortfolioData('photos.json');
    allPhotos = data.photos;
    orderedCategories = data.categories;

    const { key, needsNormalize } = resolveCategoryFromQuery();
    currentCategory = key;
    if (needsNormalize) {
      syncSeriesQueryParam(currentCategory, { historyMode: 'replace' });
    }

    renderFilters();
    renderGallery();
    handleHashDeepLink();
  } catch (error) {
    renderLoadError(error);
  }
}

function init() {
  initThemeToggle('#themeToggle');
  initStickyHeader('.site-header');
  initBackToTop('#backToTop');
  if (galleryShowAllBtnEl) {
    galleryShowAllBtnEl.addEventListener('click', () => {
      setCategory('all', { historyMode: 'push' });
    });
  }
  window.addEventListener('hashchange', handleHashDeepLink);
  window.addEventListener('popstate', handlePopState);
  initGalleryData();
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', init);
} else {
  init();
}
