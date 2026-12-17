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
} from './shared.js';

let allPhotos = [];
let visiblePhotos = [];
let orderedCategories = [];
let currentCategory = 'all';

const galleryTitleEl = document.getElementById('galleryTitle');
const galleryCountEl = document.getElementById('galleryCount');
const filtersEl = document.getElementById('filters');
const photoGridEl = document.getElementById('photoGrid');
const galleryStatusEl = document.getElementById('galleryStatus');

const lightbox = createLightbox(() => visiblePhotos);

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

function computeVisiblePhotos() {
  const curated = [...allPhotos].sort((a, b) => {
    if (a.featured !== b.featured) return a.featured ? -1 : 1;
    return (Number(a.id) || 0) - (Number(b.id) || 0);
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
    resetBtn.addEventListener('click', () => setCategory('all', true));
  }
}

function renderGallery() {
  visiblePhotos = computeVisiblePhotos();

  if (galleryTitleEl) {
    galleryTitleEl.textContent =
      currentCategory === 'all' ? 'All Photos' : formatCategory(currentCategory);
  }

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

    currentCategory = resolveCategoryFromQuery();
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
  window.addEventListener('hashchange', handleHashDeepLink);
  initGalleryData();
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', init);
} else {
  init();
}
