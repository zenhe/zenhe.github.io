import {
  buildResponsiveImageAttrs,
  buildSeriesGalleryHref,
  CATEGORY_DESCRIPTIONS,
  createLightbox,
  formatCategory,
  formatExifSummary,
  formatLensDisplay,
  getPhotoSlugFromHash,
  getSeriesFromSearch,
  initBackToTop,
  initCopyEmail,
  initStickyHeader,
  initThemeToggle,
  loadPortfolioData,
  preloadImageUrl,
  renderJustifiedGrid,
  renderPhotoSkeletons,
  revealImageOnDecode,
  shuffle,
  syncSeriesQueryParam,
} from './shared.js?v=3.2';

const PREVIEW_LIMIT = 12;
const HERO_SIZES = '(max-width: 900px) calc(100vw - 36px), min(860px, 62vw)';
const HERO_FOCUS_BLUR_PX = 14;
const HERO_SWIPE_SPAN_RATIO = 0.68;
const HERO_GLIDE_EASING = 'cubic-bezier(0.22, 1, 0.36, 1)';

let allPhotos = [];
let previewPhotos = [];
let visiblePhotos = [];
let orderedCategories = [];
let currentFilter = 'all';

let heroPool = [];
let heroIndex = 0;
let heroSwitchToken = 0;
let heroBackdropSlot = 0;
let heroApertureInitialized = false;
let userInteractedWithScroll = false;

const heroCleanupTimers = new Set();

const heroSection = document.getElementById('home');
const heroBackdropLayers = [
  document.getElementById('heroBackdropA'),
  document.getElementById('heroBackdropB'),
].filter(Boolean);
const featuredTitleEl = document.getElementById('featuredTitle');
const featuredDescriptionEl = document.getElementById('featuredDescription');
const featuredExifEl = document.getElementById('featuredExif');
const featuredButtonEl = document.getElementById('featuredButton');
const heroCounterEl = document.getElementById('heroCounter');
const heroPlateFrameEl = document.getElementById('heroPlateFrame');
const heroPhotoBtnEl = document.getElementById('heroPhotoBtn');
let activeHeroImg = document.getElementById('heroPhoto');
const heroPlateNavEl = document.getElementById('heroPlateNav');
const prevHeroBtnEl = document.getElementById('prevHeroBtn');
const cycleHeroBtnEl = document.getElementById('cycleHeroBtn');

const filtersEl = document.getElementById('filters');
const photoGridEl = document.getElementById('photoGrid');
const galleryStatusEl = document.getElementById('galleryStatus');
const galleryPreviewCountEl = document.getElementById('galleryPreviewCount');
const galleryPreviewFooterEl = document.getElementById('galleryPreviewFooter');
const galleryPreviewNoteEl = document.getElementById('galleryPreviewNote');
const fullGalleryCtaEl = document.getElementById('fullGalleryCta');

const photoCountEl = document.getElementById('photoCount');
const categoryCountEl = document.getElementById('categoryCount');

const exploringLabelEl = document.getElementById('exploringLabel');
const exploringTitleEl = document.getElementById('exploringTitle');
const exploringBodyEl = document.getElementById('exploringBody');
const exploringActionEl = document.getElementById('exploringAction');

const seriesCardEl = document.getElementById('seriesCard');
const seriesListEl = document.getElementById('seriesList');
const gearCardEl = document.getElementById('gearCard');
const gearGroupsEl = document.getElementById('gearGroups');

const lightbox = createLightbox(() => visiblePhotos);

function prefersReducedMotion() {
  return (
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches
  );
}

function scheduleHeroTimer(callback, delayMs) {
  const id = window.setTimeout(() => {
    heroCleanupTimers.delete(id);
    callback();
  }, delayMs);
  heroCleanupTimers.add(id);
  return id;
}

function clearHeroTimers() {
  heroCleanupTimers.forEach((id) => window.clearTimeout(id));
  heroCleanupTimers.clear();
}

function resetActiveHeroInlineStyles(img) {
  if (!img) return;
  img.classList.remove('hero-photo--incoming', 'hero-photo--peek');
  img.style.transition = 'none';
  img.style.transform = '';
  img.style.opacity = '';
  img.style.filter = '';
  img.style.backgroundColor = '';
  void img.offsetWidth;
  img.style.transition = '';
}

function cleanupHeroLayers() {
  clearHeroTimers();
  if (!heroPhotoBtnEl) return;
  heroPhotoBtnEl.querySelectorAll('.hero-photo').forEach((img) => {
    if (img !== activeHeroImg) {
      img.remove();
    }
  });
  heroPhotoBtnEl.classList.remove('is-swiping', 'is-transitioning');
  resetActiveHeroInlineStyles(activeHeroImg);
}

function toCssUrl(path) {
  if (!path) return 'none';
  let resolved = String(path);
  try {
    resolved = new URL(resolved, window.location.href).href;
  } catch {
    resolved = encodeURI(resolved);
  }
  return `url("${resolved.replace(/"/g, '\\"')}")`;
}

function getSectionHashTarget() {
  const rawHash = window.location.hash || '';
  if (!rawHash || rawHash.startsWith('#photo=')) return null;
  const id = decodeURIComponent(rawHash.slice(1)).trim();
  if (!id) return null;
  return document.getElementById(id);
}

function alignToSectionHash(behavior = 'instant') {
  const target = getSectionHashTarget();
  if (!target) return;
  try {
    target.scrollIntoView({ behavior, block: 'start' });
  } catch {
    target.scrollIntoView({ behavior: 'auto', block: 'start' });
  }
}

function trackManualScrollInteraction() {
  const markInteracted = () => {
    userInteractedWithScroll = true;
  };
  const onNavKey = (event) => {
    if (
      event.key === 'ArrowDown' ||
      event.key === 'ArrowUp' ||
      event.key === 'PageDown' ||
      event.key === 'PageUp' ||
      event.key === 'Home' ||
      event.key === 'End' ||
      event.key === ' '
    ) {
      markInteracted();
    }
  };
  window.addEventListener('wheel', markInteracted, { passive: true, once: true });
  window.addEventListener('touchmove', markInteracted, { passive: true, once: true });
  window.addEventListener('keydown', onNavKey, { passive: true });
}

function scrollToGallery() {
  const gallerySection = document.getElementById('gallery');
  if (!gallerySection) return;
  gallerySection.scrollIntoView({
    behavior: prefersReducedMotion() ? 'auto' : 'smooth',
    block: 'start',
  });
}

function resolveFilterFromQuery() {
  const { value, source } = getSeriesFromSearch(window.location.search);
  if (!value) return { key: 'all', needsNormalize: false };
  const match = orderedCategories.find((item) => item.key.toLowerCase() === value);
  if (match) return { key: match.key, needsNormalize: source === 'category' };
  return { key: 'all', needsNormalize: true };
}

function buildHeroPool(photos) {
  const featured = photos.filter((photo) => photo.featured);
  const landscapes = photos.filter((photo) => photo.orientation === 'landscape');

  if (featured.length >= 2) {
    return shuffle(featured);
  }

  if (featured.length === 1) {
    const primary = featured[0];
    const extras = shuffle(
      (landscapes.length ? landscapes : photos).filter((photo) => photo.slug !== primary.slug)
    );
    return [primary, ...extras];
  }

  if (landscapes.length > 0) {
    return shuffle(landscapes);
  }

  return shuffle(photos);
}

function getHeroSrc(photo) {
  return window.innerWidth >= 768 ? photo.path : photo.thumb || photo.path;
}

function preloadHeroPhoto(photo) {
  if (!photo) return;
  if (photo.thumb) preloadImageUrl(photo.thumb);
  const dpr = window.devicePixelRatio || 1;
  const targetPx = Math.min(window.innerWidth, 860) * dpr;
  if (photo.path && (window.innerWidth >= 768 || targetPx > 680)) {
    preloadImageUrl(photo.path);
  }
}

function applyHeroImageProps(img, photo) {
  const categoryLabel = formatCategory(photo.category);
  const responsive = buildResponsiveImageAttrs(photo, HERO_SIZES);
  const nextSrc = getHeroSrc(photo);
  const fallbackSrc = nextSrc === photo.path ? photo.thumb : photo.path;

  img.width = photo.width;
  img.height = photo.height;
  img.alt = photo.alt || `${categoryLabel} featured photograph`;
  if (responsive.srcset) {
    img.sizes = responsive.sizes;
    img.srcset = responsive.srcset;
  } else {
    img.removeAttribute('srcset');
    img.removeAttribute('sizes');
  }
  img.src = nextSrc;

  return {
    nextSrc,
    fallbackSrc: fallbackSrc && fallbackSrc !== nextSrc ? fallbackSrc : null,
  };
}

function createHeroImageEl(photo, extraClasses = '', { syncDecode = false } = {}) {
  const img = document.createElement('img');
  img.className = extraClasses ? `hero-photo ${extraClasses}` : 'hero-photo';
  img.loading = 'eager';
  img.decoding = syncDecode ? 'sync' : 'async';
  img.draggable = false;
  if (photo.dominantColor) {
    img.style.backgroundColor = photo.dominantColor;
  }
  const { fallbackSrc } = applyHeroImageProps(img, photo);
  if (fallbackSrc) {
    img.addEventListener(
      'error',
      () => {
        if (img.dataset.fallbackApplied) return;
        img.dataset.fallbackApplied = '1';
        img.removeAttribute('srcset');
        img.removeAttribute('sizes');
        img.src = fallbackSrc;
      },
      { once: true }
    );
  }
  return { img, fallbackSrc };
}

function waitForImageReady(img, fallbackSrc) {
  return new Promise((resolve) => {
    let settled = false;
    let triedFallback = false;

    const finish = () => {
      if (settled) return;
      settled = true;
      resolve();
    };

    const decodeAndFinish = () => {
      if (typeof img.decode === 'function') {
        img.decode().catch(() => {}).finally(finish);
      } else {
        finish();
      }
    };

    if (img.complete && img.naturalWidth > 0) {
      decodeAndFinish();
      return;
    }

    const onLoad = () => decodeAndFinish();
    const onError = () => {
      if (fallbackSrc && !triedFallback && !img.dataset.fallbackApplied) {
        triedFallback = true;
        img.dataset.fallbackApplied = '1';
        img.removeAttribute('srcset');
        img.removeAttribute('sizes');
        img.addEventListener('load', onLoad, { once: true });
        img.addEventListener('error', finish, { once: true });
        img.src = fallbackSrc;
      } else {
        finish();
      }
    };

    img.addEventListener('load', onLoad, { once: true });
    img.addEventListener('error', onError, { once: true });
  });
}

function triggerHeroTextSettle(el) {
  if (!el || prefersReducedMotion()) return;
  el.classList.remove('hero-text-settle');
  void el.offsetWidth;
  el.classList.add('hero-text-settle');
}

function ensureStableHeroAperture() {
  if (heroApertureInitialized || !heroPool.length) return;
  heroApertureInitialized = true;

  const hasLandscape = heroPool.some((item) => item.orientation === 'landscape');
  const first = heroPool[0];
  const rawRatio = Number(first.aspectRatio) > 0 ? first.aspectRatio : first.width / first.height;
  // Lock exhibition aperture at 3:2 for landscape pools so switching frames never shifts page height.
  const lockedRatio = hasLandscape ? 1.5 : Math.max(0.75, Math.min(1.6, rawRatio));
  const aspectCss = hasLandscape ? '3 / 2' : `${first.width} / ${first.height}`;

  if (heroPlateFrameEl) {
    heroPlateFrameEl.style.setProperty('--hero-aspect', aspectCss);
    heroPlateFrameEl.style.setProperty('--hero-ratio', String(lockedRatio));
  }
  if (heroPhotoBtnEl) {
    heroPhotoBtnEl.style.setProperty('--hero-aspect', aspectCss);
    heroPhotoBtnEl.style.setProperty('--hero-ratio', String(lockedRatio));
  }
}

function updateHeroBackdrop(bgUrl, animate = false) {
  if (heroSection) {
    heroSection.style.setProperty('--hero-bg', bgUrl);
  }
  if (!heroBackdropLayers.length) return;

  if (!animate || heroBackdropLayers.length < 2 || prefersReducedMotion()) {
    const activeLayer = heroBackdropLayers[heroBackdropSlot] || heroBackdropLayers[0];
    activeLayer.style.backgroundImage = bgUrl;
    heroBackdropLayers.forEach((layer, idx) => {
      layer.classList.toggle('is-active', idx === heroBackdropSlot);
    });
    return;
  }

  const nextSlot = (heroBackdropSlot + 1) % heroBackdropLayers.length;
  const currentLayer = heroBackdropLayers[heroBackdropSlot];
  const nextLayer = heroBackdropLayers[nextSlot];
  nextLayer.style.backgroundImage = bgUrl;
  nextLayer.classList.add('is-active');
  currentLayer.classList.remove('is-active');
  heroBackdropSlot = nextSlot;
}

function updateHeroMetadata(photo, { animate = false } = {}) {
  const categoryLabel = formatCategory(photo.category);
  const description =
    CATEGORY_DESCRIPTIONS[photo.category] || 'A selection of moments from the gallery.';
  const exifSummary = formatExifSummary(photo.exif);
  const frameTitle = photo.title || categoryLabel;

  updateHeroBackdrop(toCssUrl(photo.thumb || photo.path), animate);

  if (heroCounterEl) {
    const current = String(heroIndex + 1).padStart(2, '0');
    const total = String(heroPool.length).padStart(2, '0');
    heroCounterEl.textContent = `${current} / ${total}`;
  }
  if (featuredTitleEl && featuredTitleEl.textContent !== categoryLabel) {
    featuredTitleEl.textContent = categoryLabel;
    if (animate) triggerHeroTextSettle(featuredTitleEl);
  }
  if (featuredDescriptionEl && featuredDescriptionEl.textContent !== description) {
    featuredDescriptionEl.textContent = description;
    if (animate) triggerHeroTextSettle(featuredDescriptionEl);
  }
  if (featuredExifEl && featuredExifEl.textContent !== exifSummary) {
    featuredExifEl.textContent = exifSummary;
    if (animate) triggerHeroTextSettle(featuredExifEl);
  }
  if (featuredButtonEl) {
    featuredButtonEl.textContent = `Explore ${categoryLabel} →`;
    featuredButtonEl.dataset.category = photo.category;
  }
  if (heroPhotoBtnEl) {
    heroPhotoBtnEl.setAttribute('aria-label', `Open ${photo.alt || frameTitle} in lightbox`);
    if (photo.dominantColor) {
      heroPhotoBtnEl.style.setProperty('--photo-bg', photo.dominantColor);
      heroPhotoBtnEl.dataset.dominantColor = photo.dominantColor;
    }
  }

  if (heroPool.length > 1) {
    const nextPhoto = heroPool[(heroIndex + 1) % heroPool.length];
    const prevPhoto = heroPool[(heroIndex - 1 + heroPool.length) % heroPool.length];
    preloadHeroPhoto(nextPhoto);
    if (prevPhoto && prevPhoto !== nextPhoto) {
      preloadHeroPhoto(prevPhoto);
    }
  }

  if (heroPlateNavEl) {
    heroPlateNavEl.hidden = heroPool.length <= 1;
  } else if (cycleHeroBtnEl) {
    cycleHeroBtnEl.hidden = heroPool.length <= 1;
  }
}

function renderHeroFrame(animate = false, { direction = 1 } = {}) {
  if (!heroPool.length) return;

  ensureStableHeroAperture();
  const photo = heroPool[heroIndex];
  updateHeroMetadata(photo, { animate });

  if (!activeHeroImg || !heroPhotoBtnEl) return;

  const token = ++heroSwitchToken;

  if (!animate || prefersReducedMotion()) {
    cleanupHeroLayers();
    const { fallbackSrc } = applyHeroImageProps(activeHeroImg, photo);
    revealImageOnDecode(activeHeroImg, {
      container: heroPhotoBtnEl,
      fallbackSrc,
      isCurrent: () => token === heroSwitchToken,
    });
    return;
  }

  const { img: nextImg, fallbackSrc } = createHeroImageEl(photo, 'hero-photo--incoming');

  waitForImageReady(nextImg, fallbackSrc).then(() => {
    if (token !== heroSwitchToken || !heroPhotoBtnEl) return;

    clearHeroTimers();
    heroPhotoBtnEl.querySelectorAll('.hero-photo').forEach((img) => {
      if (img !== activeHeroImg) img.remove();
    });

    const outgoing = activeHeroImg;
    const dir = direction >= 0 ? 1 : -1;
    const outDuration = 460;
    const inDelay = 110;
    const inDuration = 540;

    nextImg.style.transition = 'none';
    nextImg.style.opacity = '0';
    nextImg.style.filter = `blur(${HERO_FOCUS_BLUR_PX}px)`;
    nextImg.style.transform = `translate3d(${dir * 8}px, 0, 0) scale(1.055)`;
    heroPhotoBtnEl.appendChild(nextImg);
    heroPhotoBtnEl.classList.add('is-loaded', 'is-transitioning');

    if (outgoing) {
      outgoing.removeAttribute('id');
      outgoing.classList.remove('hero-photo--incoming', 'hero-photo--peek');
      outgoing.classList.add('hero-photo--outgoing');
      outgoing.setAttribute('aria-hidden', 'true');
    }

    nextImg.id = 'heroPhoto';
    nextImg.classList.add('is-loaded');
    activeHeroImg = nextImg;

    // Commit starting bokeh state before starting two-beat rack-focus dissolve.
    void nextImg.offsetWidth;

    if (outgoing) {
      outgoing.style.transition = `filter ${outDuration}ms ${HERO_GLIDE_EASING}, transform ${outDuration}ms ${HERO_GLIDE_EASING}`;
      outgoing.style.filter = `blur(${HERO_FOCUS_BLUR_PX}px)`;
      outgoing.style.transform = `translate3d(${-dir * 8}px, 0, 0) scale(1.055)`;
    }

    nextImg.style.transition = [
      `opacity ${inDuration}ms ${HERO_GLIDE_EASING} ${inDelay}ms`,
      `filter ${inDuration}ms ${HERO_GLIDE_EASING} ${inDelay}ms`,
      `transform ${inDuration}ms ${HERO_GLIDE_EASING} ${inDelay}ms`,
    ].join(', ');
    nextImg.style.opacity = '1';
    nextImg.style.filter = 'blur(0px)';
    nextImg.style.transform = 'translate3d(0, 0, 0) scale(1)';

    let cleaned = false;
    const finish = () => {
      if (cleaned) return;
      cleaned = true;
      if (outgoing && outgoing.parentNode) outgoing.remove();
      if (nextImg === activeHeroImg && !heroPhotoBtnEl.classList.contains('is-swiping')) {
        resetActiveHeroInlineStyles(nextImg);
        heroPhotoBtnEl.classList.remove('is-transitioning');
      }
    };

    nextImg.addEventListener(
      'transitionend',
      (event) => {
        if (event.target === nextImg && event.propertyName === 'transform') {
          finish();
        }
      },
      { once: true }
    );
    scheduleHeroTimer(finish, inDelay + inDuration + 180);
  });
}

function openCurrentHeroPhoto() {
  if (!heroPool.length) return;
  const current = heroPool[heroIndex];
  const fullIndex = allPhotos.findIndex((photo) => photo.slug === current.slug);
  if (fullIndex >= 0) {
    lightbox.open(fullIndex, allPhotos);
  } else {
    lightbox.open(heroIndex, heroPool);
  }
}

function renderFilters() {
  if (!filtersEl) return;
  filtersEl.innerHTML = '';

  const createTab = (key, label, count) => {
    const button = document.createElement('button');
    button.type = 'button';
    button.dataset.category = key;
    const isActive = currentFilter === key;
    button.classList.toggle('active', isActive);
    button.setAttribute('aria-pressed', String(isActive));

    const labelSpan = document.createElement('span');
    labelSpan.textContent = label;
    const countSpan = document.createElement('span');
    countSpan.className = 'filter-count';
    countSpan.textContent = String(count);

    button.append(labelSpan, countSpan);
    button.addEventListener('click', () => applyFilter(key, { updateUrl: true }));
    return button;
  };

  filtersEl.appendChild(createTab('all', 'All', allPhotos.length));
  for (const category of orderedCategories) {
    filtersEl.appendChild(createTab(category.key, category.label, category.count));
  }
}

function updateFilterStates() {
  if (!filtersEl) return;
  filtersEl.querySelectorAll('button').forEach((button) => {
    const active = button.dataset.category === currentFilter;
    button.classList.toggle('active', active);
    button.setAttribute('aria-pressed', String(active));
  });
}

function renderGalleryPreview() {
  if (!photoGridEl) return;

  const isAll = currentFilter === 'all';
  const matching = isAll
    ? previewPhotos
    : previewPhotos.filter((photo) => photo.category === currentFilter);

  visiblePhotos = isAll ? matching.slice(0, PREVIEW_LIMIT) : matching;

  photoGridEl.hidden = false;
  if (galleryStatusEl) {
    galleryStatusEl.hidden = true;
    galleryStatusEl.innerHTML = '';
  }

  renderJustifiedGrid(photoGridEl, visiblePhotos, (idx) => lightbox.open(idx, visiblePhotos));

  if (galleryPreviewCountEl) {
    galleryPreviewCountEl.textContent = isAll
      ? `${visiblePhotos.length} of ${allPhotos.length} Photos`
      : `${visiblePhotos.length} ${visiblePhotos.length === 1 ? 'Photo' : 'Photos'}`;
  }

  if (galleryPreviewFooterEl && galleryPreviewNoteEl && fullGalleryCtaEl) {
    galleryPreviewFooterEl.hidden = false;
    if (isAll) {
      galleryPreviewNoteEl.textContent =
        allPhotos.length > visiblePhotos.length
          ? `Showing a curated selection of ${visiblePhotos.length} from ${allPhotos.length} photographs.`
          : `Showing all ${allPhotos.length} photographs from the archive.`;
      fullGalleryCtaEl.href = 'gallery.html';
      fullGalleryCtaEl.textContent = 'View All Photos in Full Gallery →';
    } else {
      const label = formatCategory(currentFilter);
      galleryPreviewNoteEl.textContent = `Showing all ${visiblePhotos.length} ${label} ${
        visiblePhotos.length === 1 ? 'photograph' : 'photographs'
      }.`;
      fullGalleryCtaEl.href = buildSeriesGalleryHref(currentFilter);
      fullGalleryCtaEl.textContent = `View ${label} in Full Gallery →`;
    }
  }
}

function applyFilter(category, { updateUrl = true } = {}) {
  const valid =
    category === 'all' || orderedCategories.some((item) => item.key === category);
  currentFilter = valid ? category : 'all';
  if (updateUrl) {
    syncSeriesQueryParam(currentFilter, { historyMode: 'replace' });
  }
  updateFilterStates();
  renderGalleryPreview();
}

function renderExploringCard() {
  if (!exploringLabelEl || !exploringTitleEl || !exploringBodyEl || !exploringActionEl) return;

  const portraitCount = allPhotos.filter((photo) => photo.category === 'portraits').length;
  exploringActionEl.innerHTML = '';

  if (portraitCount === 0) {
    exploringLabelEl.textContent = 'Upcoming Series';
    exploringTitleEl.textContent = 'Portraits';
    exploringBodyEl.textContent = 'Currently shooting & curating the first portrait set.';
    exploringActionEl.hidden = true;
    return;
  }

  exploringLabelEl.textContent = 'Currently Exploring';
  exploringTitleEl.textContent = 'Portraits';
  exploringBodyEl.textContent =
    CATEGORY_DESCRIPTIONS.portraits || 'Faces, expressions, and the quiet moments in between.';

  const actionBtn = document.createElement('button');
  actionBtn.type = 'button';
  actionBtn.className = 'button button-subtle';
  actionBtn.textContent = `Explore Portraits (${portraitCount}) →`;
  actionBtn.addEventListener('click', () => {
    applyFilter('portraits', { updateUrl: true });
    scrollToGallery();
  });

  exploringActionEl.appendChild(actionBtn);
  exploringActionEl.hidden = false;
}

function renderLoadError(error) {
  console.error('Error loading portfolio data:', error);
  if (photoGridEl) {
    photoGridEl.innerHTML = '';
    photoGridEl.hidden = true;
  }
  if (galleryPreviewFooterEl) {
    galleryPreviewFooterEl.hidden = true;
  }
  if (!galleryStatusEl) return;

  galleryStatusEl.hidden = false;
  galleryStatusEl.innerHTML = `
    <div class="load-error" role="alert">
      <p>Unable to load the gallery right now. Please check your connection and try again.</p>
      <button type="button" class="button button-subtle" id="retryLoadBtn">Retry</button>
    </div>
  `;

  const retryBtn = document.getElementById('retryLoadBtn');
  if (retryBtn) {
    retryBtn.addEventListener('click', () => initPortfolio());
  }
}

function handleHashDeepLink() {
  const slug = getPhotoSlugFromHash();
  if (!slug || !allPhotos.length) return;
  lightbox.openBySlug(slug, allPhotos);
}

function handlePopState() {
  if (!allPhotos.length) return;
  const { key } = resolveFilterFromQuery();
  if (key !== currentFilter) {
    applyFilter(key, { updateUrl: false });
  }
  const slug = getPhotoSlugFromHash();
  if (slug) {
    lightbox.openBySlug(slug, allPhotos);
  } else {
    lightbox.close();
  }
}

function renderSeriesIndex() {
  if (!seriesCardEl || !seriesListEl) return;
  if (!orderedCategories.length) {
    seriesCardEl.hidden = true;
    return;
  }

  seriesListEl.innerHTML = '';
  const fragment = document.createDocumentFragment();

  orderedCategories.forEach((cat, idx) => {
    const li = document.createElement('li');
    const link = document.createElement('a');
    link.className = 'series-item';
    link.href = buildSeriesGalleryHref(cat.key);

    const left = document.createElement('span');
    left.className = 'series-item-left';

    const num = document.createElement('span');
    num.className = 'series-index';
    num.textContent = String(idx + 1).padStart(2, '0');

    const name = document.createElement('span');
    name.className = 'series-name';
    name.textContent = cat.label;

    left.append(num, name);

    const right = document.createElement('span');
    right.className = 'series-item-right';

    const count = document.createElement('span');
    count.textContent = String(cat.count).padStart(2, '0');

    const arrow = document.createElement('span');
    arrow.className = 'series-arrow';
    arrow.setAttribute('aria-hidden', 'true');
    arrow.textContent = '→';

    right.append(count, arrow);
    link.append(left, right);
    li.appendChild(link);
    fragment.appendChild(li);
  });

  seriesListEl.appendChild(fragment);
  seriesCardEl.hidden = false;
}

function renderGearCard() {
  if (!gearCardEl || !gearGroupsEl) return;

  const cameraCounts = new Map();
  const lensCounts = new Map();

  allPhotos.forEach((photo) => {
    const camera = photo.exif?.camera?.trim();
    if (camera) {
      cameraCounts.set(camera, (cameraCounts.get(camera) || 0) + 1);
    }
    const rawLens = photo.exif?.lens?.trim();
    if (rawLens) {
      const lens = formatLensDisplay(rawLens);
      if (lens) {
        lensCounts.set(lens, (lensCounts.get(lens) || 0) + 1);
      }
    }
  });

  const cameras = [...cameraCounts.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
  const lenses = [...lensCounts.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));

  if (!cameras.length && !lenses.length) {
    gearCardEl.hidden = true;
    return;
  }

  gearGroupsEl.innerHTML = '';
  const fragment = document.createDocumentFragment();

  const buildGroup = (labelText, items) => {
    if (!items.length) return;
    const group = document.createElement('div');
    group.className = 'gear-group';

    const label = document.createElement('p');
    label.className = 'gear-group-label';
    label.textContent = labelText;

    const list = document.createElement('ul');
    list.className = 'gear-list';

    items.forEach(([nameText]) => {
      const li = document.createElement('li');
      li.className = 'gear-item';

      const name = document.createElement('span');
      name.className = 'gear-name';
      name.textContent = nameText;

      li.append(name);
      list.appendChild(li);
    });

    group.append(label, list);
    fragment.appendChild(group);
  };

  buildGroup('Bodies', cameras);
  buildGroup('Lenses', lenses);

  gearGroupsEl.appendChild(fragment);
  gearCardEl.hidden = false;
}

function scheduleInitialAnchorAlignment() {
  if (!getSectionHashTarget()) return;

  const alignIfStillIdle = () => {
    if (!userInteractedWithScroll) {
      alignToSectionHash('instant');
    }
  };

  // Re-align after justified grid, hero aspect ratio, and colophon blocks have laid out.
  requestAnimationFrame(() => {
    alignIfStillIdle();
    requestAnimationFrame(alignIfStillIdle);
  });

  if (document.fonts && typeof document.fonts.ready?.then === 'function') {
    document.fonts.ready.then(() => {
      requestAnimationFrame(alignIfStillIdle);
    });
  }

  if (document.readyState !== 'complete') {
    window.addEventListener(
      'load',
      () => {
        requestAnimationFrame(alignIfStillIdle);
      },
      { once: true }
    );
  }
}

async function initPortfolio() {
  if (galleryStatusEl) {
    galleryStatusEl.hidden = true;
    galleryStatusEl.innerHTML = '';
  }
  if (photoGridEl) {
    photoGridEl.hidden = false;
    renderPhotoSkeletons(photoGridEl, 9);
  }

  try {
    const data = await loadPortfolioData('photos.json');
    allPhotos = data.photos;
    orderedCategories = data.categories;
    previewPhotos = shuffle(allPhotos);

    if (photoCountEl) {
      photoCountEl.textContent = String(allPhotos.length);
    }
    if (categoryCountEl) {
      categoryCountEl.textContent = String(orderedCategories.length);
    }

    const { key, needsNormalize } = resolveFilterFromQuery();
    currentFilter = key;
    if (needsNormalize) {
      syncSeriesQueryParam(currentFilter, { historyMode: 'replace' });
    }

    heroPool = buildHeroPool(allPhotos);
    heroIndex = 0;
    renderHeroFrame(false);

    renderFilters();
    renderGalleryPreview();
    renderSeriesIndex();
    renderGearCard();
    renderExploringCard();
    handleHashDeepLink();
    scheduleInitialAnchorAlignment();
  } catch (error) {
    renderLoadError(error);
  }
}

function bindEvents() {
  if (featuredButtonEl) {
    featuredButtonEl.addEventListener('click', (event) => {
      event.preventDefault();
      const targetCategory = featuredButtonEl.dataset.category;
      if (targetCategory) {
        applyFilter(targetCategory, { updateUrl: true });
      }
      scrollToGallery();
    });
  }

  const stepHeroFrame = (delta) => {
    if (heroPool.length <= 1) return;
    heroIndex = (heroIndex + delta + heroPool.length) % heroPool.length;
    renderHeroFrame(true, { direction: delta >= 0 ? 1 : -1 });
  };

  let suppressHeroClickUntil = 0;

  if (heroPhotoBtnEl) {
    heroPhotoBtnEl.addEventListener('click', () => {
      if (Date.now() < suppressHeroClickUntil) return;
      openCurrentHeroPhoto();
    });

    let startX = 0;
    let startY = 0;
    let lastX = 0;
    let lastTime = 0;
    let deltaX = 0;
    let deltaY = 0;
    let velocityX = 0;
    let frameWidth = 350;
    let tracking = false;
    let horizontalLock = false;
    let peekDir = 0;
    let peekImg = null;

    const clearSwipeTracking = () => {
      tracking = false;
      horizontalLock = false;
      deltaX = 0;
      deltaY = 0;
      velocityX = 0;
      peekDir = 0;
      peekImg = null;
    };

    const ensurePeekLayer = (dir) => {
      if (!heroPhotoBtnEl || !dir || peekDir === dir) return;
      if (peekImg && peekImg.parentNode) {
        peekImg.remove();
      }
      const targetIndex = (heroIndex + dir + heroPool.length) % heroPool.length;
      const targetPhoto = heroPool[targetIndex];
      const { img } = createHeroImageEl(targetPhoto, 'hero-photo--peek is-loaded', {
        syncDecode: true,
      });
      img.setAttribute('aria-hidden', 'true');
      img.style.opacity = '0';
      img.style.filter = `blur(${HERO_FOCUS_BLUR_PX}px)`;
      img.style.transform = `translate3d(${dir * 10}px, 0, 0) scale(1.055)`;
      heroPhotoBtnEl.appendChild(img);
      peekImg = img;
      peekDir = dir;
    };

    heroPhotoBtnEl.addEventListener(
      'touchstart',
      (event) => {
        if (heroPool.length <= 1 || event.touches.length !== 1 || !activeHeroImg) return;
        // Interrupt any in-flight dissolve cleanly so rapid consecutive swipes stay instant.
        heroSwitchToken += 1;
        cleanupHeroLayers();

        const touch = event.touches[0];
        startX = touch.clientX;
        startY = touch.clientY;
        lastX = touch.clientX;
        lastTime = performance.now();
        deltaX = 0;
        deltaY = 0;
        velocityX = 0;
        frameWidth = heroPhotoBtnEl.clientWidth || 350;
        tracking = true;
        horizontalLock = false;
        peekDir = 0;
        peekImg = null;
      },
      { passive: true }
    );

    heroPhotoBtnEl.addEventListener(
      'touchmove',
      (event) => {
        if (!tracking || event.touches.length !== 1 || !activeHeroImg) return;
        const touch = event.touches[0];
        const now = performance.now();
        const dt = now - lastTime;
        if (dt > 0) {
          const instantV = (touch.clientX - lastX) / dt;
          velocityX = velocityX === 0 ? instantV : velocityX * 0.35 + instantV * 0.65;
          lastX = touch.clientX;
          lastTime = now;
        }

        deltaX = touch.clientX - startX;
        deltaY = touch.clientY - startY;

        if (!horizontalLock && (Math.abs(deltaX) > 6 || Math.abs(deltaY) > 6)) {
          if (Math.abs(deltaX) > Math.abs(deltaY) * 1.15) {
            horizontalLock = true;
            heroPhotoBtnEl.classList.add('is-swiping');
          } else if (Math.abs(deltaY) > 10) {
            tracking = false;
            return;
          }
        }

        if (horizontalLock) {
          if (event.cancelable) event.preventDefault();
          if (prefersReducedMotion()) return;

          if (deltaX !== 0) {
            ensurePeekLayer(deltaX < 0 ? 1 : -1);
          }

          // Continuous optical rack-focus: outgoing pulls out of focus first, incoming blooms from bokeh into sharpness.
          const span = Math.max(180, frameWidth * HERO_SWIPE_SPAN_RATIO);
          const clampedDx = Math.max(-span, Math.min(span, deltaX));
          const progress = Math.min(1, Math.abs(clampedDx) / span);

          const outBlur = (Math.min(1, progress * 1.35) * HERO_FOCUS_BLUR_PX).toFixed(1);
          const outScale = (1 + Math.min(1, progress * 1.2) * 0.055).toFixed(4);
          const outShift = (clampedDx * 0.035).toFixed(1);
          activeHeroImg.style.filter = `blur(${outBlur}px)`;
          activeHeroImg.style.transform = `translate3d(${outShift}px, 0, 0) scale(${outScale})`;

          if (peekImg && peekDir !== 0) {
            const inProgress = Math.max(0, Math.min(1, (progress - 0.12) / 0.88));
            const inOpacity = Math.pow(inProgress, 0.9).toFixed(3);
            const inBlur = ((1 - Math.pow(inProgress, 0.85)) * HERO_FOCUS_BLUR_PX).toFixed(1);
            const inScale = (1 + (1 - inProgress) * 0.055).toFixed(4);
            const inShift = (peekDir * (1 - inProgress) * 10).toFixed(1);

            peekImg.style.opacity = inOpacity;
            peekImg.style.filter = `blur(${inBlur}px)`;
            peekImg.style.transform = `translate3d(${inShift}px, 0, 0) scale(${inScale})`;
          }
        }
      },
      { passive: false }
    );

    const finishHeroSwipe = (event) => {
      if (!tracking) return;
      const isCancelled = event?.type === 'touchcancel';
      const finalDx = deltaX;
      const finalVx = performance.now() - lastTime > 110 ? 0 : velocityX;
      const wasHorizontal = horizontalLock;
      const currentPeek = peekImg;
      const currentDir = peekDir;
      const width = frameWidth;
      clearSwipeTracking();

      heroPhotoBtnEl.classList.remove('is-swiping');

      if (!wasHorizontal) {
        if (currentPeek && currentPeek.parentNode) currentPeek.remove();
        return;
      }

      suppressHeroClickUntil = Date.now() + 380;

      if (prefersReducedMotion()) {
        if (currentPeek && currentPeek.parentNode) currentPeek.remove();
        if (!isCancelled && Math.abs(finalDx) >= 42) {
          stepHeroFrame(finalDx < 0 ? 1 : -1);
        }
        return;
      }

      const span = Math.max(180, width * HERO_SWIPE_SPAN_RATIO);
      const progress = Math.min(1, Math.abs(finalDx) / span);
      const matchesFlickDir =
        (finalVx < 0 && currentDir === 1) || (finalVx > 0 && currentDir === -1);
      const isFlick = matchesFlickDir && Math.abs(finalVx) >= 0.28 && Math.abs(finalDx) >= 14;
      const isPastThreshold = Math.abs(finalDx) >= Math.max(42, width * 0.22);
      const shouldCommit =
        !isCancelled && Boolean(currentPeek) && currentDir !== 0 && (isFlick || isPastThreshold);

      if (shouldCommit && activeHeroImg) {
        const dir = currentDir;
        heroIndex = (heroIndex + dir + heroPool.length) % heroPool.length;
        const photo = heroPool[heroIndex];
        const outgoing = activeHeroImg;
        const incoming = currentPeek;

        outgoing.removeAttribute('id');
        outgoing.classList.remove('hero-photo--incoming', 'hero-photo--peek');
        outgoing.classList.add('hero-photo--outgoing');
        outgoing.setAttribute('aria-hidden', 'true');

        incoming.id = 'heroPhoto';
        incoming.classList.remove('hero-photo--peek');
        incoming.classList.add('hero-photo--incoming', 'is-loaded');
        incoming.removeAttribute('aria-hidden');
        activeHeroImg = incoming;

        updateHeroMetadata(photo, { animate: true });

        if (progress >= 0.99) {
          if (outgoing && outgoing.parentNode) outgoing.remove();
          resetActiveHeroInlineStyles(incoming);
          heroPhotoBtnEl.classList.remove('is-transitioning');
          return;
        }

        // Preserve two-beat blur-out -> focus-in feel even on a quick short flick.
        const inDelay = progress < 0.25 ? 95 : 0;
        const outDuration = Math.round(Math.max(260, Math.min(440, (1 - progress) * 440 + 140)));
        const inDuration = Math.round(Math.max(320, Math.min(540, (1 - progress) * 500 + 180)));

        heroPhotoBtnEl.classList.add('is-loaded', 'is-transitioning');
        void incoming.offsetWidth;

        outgoing.style.transition = `filter ${outDuration}ms ${HERO_GLIDE_EASING}, transform ${outDuration}ms ${HERO_GLIDE_EASING}`;
        outgoing.style.filter = `blur(${HERO_FOCUS_BLUR_PX}px)`;
        outgoing.style.transform = `translate3d(${-dir * 8}px, 0, 0) scale(1.055)`;

        incoming.style.transition = [
          `opacity ${inDuration}ms ${HERO_GLIDE_EASING} ${inDelay}ms`,
          `filter ${inDuration}ms ${HERO_GLIDE_EASING} ${inDelay}ms`,
          `transform ${inDuration}ms ${HERO_GLIDE_EASING} ${inDelay}ms`,
        ].join(', ');
        incoming.style.opacity = '1';
        incoming.style.filter = 'blur(0px)';
        incoming.style.transform = 'translate3d(0, 0, 0) scale(1)';

        let done = false;
        const finalizeCommit = () => {
          if (done) return;
          done = true;
          if (outgoing && outgoing.parentNode) outgoing.remove();
          if (incoming === activeHeroImg && !heroPhotoBtnEl.classList.contains('is-swiping')) {
            resetActiveHeroInlineStyles(incoming);
            heroPhotoBtnEl.classList.remove('is-transitioning');
          }
        };

        incoming.addEventListener(
          'transitionend',
          (e) => {
            if (e.target === incoming && e.propertyName === 'transform') {
              finalizeCommit();
            }
          },
          { once: true }
        );
        scheduleHeroTimer(finalizeCommit, inDelay + inDuration + 180);
        return;
      }

      // Cancel: smoothly pull original photo back into sharp focus and dissolve peek back into bokeh.
      if (!activeHeroImg || Math.abs(finalDx) < 1) {
        if (currentPeek && currentPeek.parentNode) currentPeek.remove();
        cleanupHeroLayers();
        return;
      }

      const duration = 340;
      const settleTransition = `opacity ${duration}ms ${HERO_GLIDE_EASING}, filter ${duration}ms ${HERO_GLIDE_EASING}, transform ${duration}ms ${HERO_GLIDE_EASING}`;
      const settlingImg = activeHeroImg;
      heroPhotoBtnEl.classList.add('is-transitioning');

      void settlingImg.offsetWidth;

      settlingImg.style.transition = settleTransition;
      settlingImg.style.filter = 'blur(0px)';
      settlingImg.style.transform = 'translate3d(0, 0, 0) scale(1)';

      if (currentPeek && currentDir !== 0) {
        currentPeek.style.transition = settleTransition;
        currentPeek.style.opacity = '0';
        currentPeek.style.filter = `blur(${HERO_FOCUS_BLUR_PX}px)`;
        currentPeek.style.transform = `translate3d(${currentDir * 10}px, 0, 0) scale(1.055)`;
      }

      let done = false;
      const finalizeCancel = () => {
        if (done) return;
        done = true;
        if (currentPeek && currentPeek.parentNode) currentPeek.remove();
        if (settlingImg === activeHeroImg && !heroPhotoBtnEl.classList.contains('is-swiping')) {
          resetActiveHeroInlineStyles(settlingImg);
          heroPhotoBtnEl.classList.remove('is-transitioning');
        }
      };

      settlingImg.addEventListener(
        'transitionend',
        (e) => {
          if (e.target === settlingImg && e.propertyName === 'transform') {
            finalizeCancel();
          }
        },
        { once: true }
      );
      scheduleHeroTimer(finalizeCancel, duration + 180);
    };

    heroPhotoBtnEl.addEventListener('touchend', finishHeroSwipe);
    heroPhotoBtnEl.addEventListener('touchcancel', finishHeroSwipe);
  }

  if (prevHeroBtnEl) {
    prevHeroBtnEl.addEventListener('click', () => stepHeroFrame(-1));
  }

  if (cycleHeroBtnEl) {
    cycleHeroBtnEl.addEventListener('click', () => stepHeroFrame(1));
  }

  if (heroSection) {
    heroSection.addEventListener('keydown', (event) => {
      if (heroPool.length <= 1) return;
      if (document.documentElement.classList.contains('zen-lightbox-open')) return;
      if (document.querySelector('.pswp--open')) return;
      if (event.key === 'ArrowLeft') {
        event.preventDefault();
        stepHeroFrame(-1);
      } else if (event.key === 'ArrowRight') {
        event.preventDefault();
        stepHeroFrame(1);
      }
    });
  }

  document.querySelectorAll('a[href="#about"]').forEach((link) => {
    link.addEventListener('click', (event) => {
      const aboutEl = document.getElementById('about');
      if (!aboutEl) return;
      event.preventDefault();
      if (window.location.hash !== '#about') {
        try {
          window.history.pushState(null, '', `${window.location.pathname}${window.location.search}#about`);
        } catch {
          window.location.hash = 'about';
        }
      }
      aboutEl.scrollIntoView({
        behavior: prefersReducedMotion() ? 'auto' : 'smooth',
        block: 'start',
      });
    });
  });

  window.addEventListener('hashchange', () => {
    if (getPhotoSlugFromHash()) {
      handleHashDeepLink();
    } else if (getSectionHashTarget()) {
      alignToSectionHash(prefersReducedMotion() ? 'auto' : 'smooth');
    }
  });
  window.addEventListener('popstate', handlePopState);
}

function init() {
  trackManualScrollInteraction();
  initThemeToggle('#themeToggle');
  initStickyHeader('.site-header');
  initBackToTop('#backToTop');
  initCopyEmail('#copyEmailBtn', 'zenhestudio@gmail.com');
  bindEvents();
  initPortfolio();
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', init);
} else {
  init();
}
