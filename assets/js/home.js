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

let allPhotos = [];
let previewPhotos = [];
let visiblePhotos = [];
let orderedCategories = [];
let currentFilter = 'all';

let heroPool = [];
let heroIndex = 0;
let heroSwitchToken = 0;
let heroBackdropSlot = 0;
let userInteractedWithScroll = false;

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
const heroPhotoEl = document.getElementById('heroPhoto');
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

function renderHeroFrame(animate = false) {
  if (!heroPool.length) return;

  const photo = heroPool[heroIndex];
  const categoryLabel = formatCategory(photo.category);
  const description =
    CATEGORY_DESCRIPTIONS[photo.category] || 'A selection of moments from the gallery.';
  const exifSummary = formatExifSummary(photo.exif);
  const frameTitle = photo.title || categoryLabel;
  const ratio = Number(photo.aspectRatio) > 0 ? photo.aspectRatio : photo.width / photo.height;

  updateHeroBackdrop(toCssUrl(photo.thumb || photo.path), animate);

  if (heroCounterEl) {
    const current = String(heroIndex + 1).padStart(2, '0');
    const total = String(heroPool.length).padStart(2, '0');
    heroCounterEl.textContent = `${current} / ${total}`;
  }
  if (featuredTitleEl) {
    featuredTitleEl.textContent = categoryLabel;
  }
  if (featuredDescriptionEl) {
    featuredDescriptionEl.textContent = description;
  }
  if (featuredExifEl) {
    featuredExifEl.textContent = exifSummary;
  }
  if (featuredButtonEl) {
    featuredButtonEl.textContent = `Explore ${categoryLabel} →`;
    featuredButtonEl.dataset.category = photo.category;
  }
  if (heroPlateFrameEl) {
    heroPlateFrameEl.style.setProperty('--hero-aspect', `${photo.width} / ${photo.height}`);
    heroPlateFrameEl.style.setProperty('--hero-ratio', String(ratio));
  }
  if (heroPhotoBtnEl) {
    heroPhotoBtnEl.setAttribute('aria-label', `Open ${photo.alt || frameTitle} in lightbox`);
    heroPhotoBtnEl.style.setProperty('--hero-aspect', `${photo.width} / ${photo.height}`);
    heroPhotoBtnEl.style.setProperty('--hero-ratio', String(ratio));
    if (photo.dominantColor) {
      heroPhotoBtnEl.style.setProperty('--photo-bg', photo.dominantColor);
      heroPhotoBtnEl.dataset.dominantColor = photo.dominantColor;
    }
  }

  if (heroPhotoEl) {
    const responsive = buildResponsiveImageAttrs(
      photo,
      '(max-width: 900px) calc(100vw - 36px), min(860px, 62vw)'
    );
    const nextSrc = getHeroSrc(photo);
    const fallbackSrc = nextSrc === photo.path ? photo.thumb : photo.path;
    const token = ++heroSwitchToken;

    if (animate) {
      heroPhotoEl.classList.add('is-switching');
      heroPhotoEl.classList.remove('is-loaded');
      if (heroPhotoBtnEl) heroPhotoBtnEl.classList.remove('is-loaded');
    }

    heroPhotoEl.width = photo.width;
    heroPhotoEl.height = photo.height;
    heroPhotoEl.alt = photo.alt || `${categoryLabel} featured photograph`;
    if (responsive.srcset) {
      heroPhotoEl.sizes = responsive.sizes;
      heroPhotoEl.srcset = responsive.srcset;
    } else {
      heroPhotoEl.removeAttribute('srcset');
      heroPhotoEl.removeAttribute('sizes');
    }
    heroPhotoEl.src = nextSrc;

    revealImageOnDecode(heroPhotoEl, {
      container: heroPhotoBtnEl,
      fallbackSrc: fallbackSrc && fallbackSrc !== nextSrc ? fallbackSrc : null,
      isCurrent: () => token === heroSwitchToken,
      onReveal: () => {
        heroPhotoEl.classList.remove('is-switching');
      },
    });
  }

  if (heroPool.length > 1) {
    const nextPhoto = heroPool[(heroIndex + 1) % heroPool.length];
    const prevPhoto = heroPool[(heroIndex - 1 + heroPool.length) % heroPool.length];
    if (nextPhoto) {
      preloadImageUrl(getHeroSrc(nextPhoto));
      if (nextPhoto.thumb) preloadImageUrl(nextPhoto.thumb);
    }
    if (prevPhoto && prevPhoto !== nextPhoto) {
      preloadImageUrl(getHeroSrc(prevPhoto));
    }
  }

  if (heroPlateNavEl) {
    heroPlateNavEl.hidden = heroPool.length <= 1;
  } else if (cycleHeroBtnEl) {
    cycleHeroBtnEl.hidden = heroPool.length <= 1;
  }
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
    renderHeroFrame(true);
  };

  let suppressHeroClickUntil = 0;

  if (heroPhotoBtnEl) {
    heroPhotoBtnEl.addEventListener('click', () => {
      if (Date.now() < suppressHeroClickUntil) return;
      openCurrentHeroPhoto();
    });

    let startX = 0;
    let startY = 0;
    let deltaX = 0;
    let deltaY = 0;
    let tracking = false;
    let horizontalLock = false;

    const resetHeroSwipe = () => {
      tracking = false;
      horizontalLock = false;
      deltaX = 0;
      deltaY = 0;
      heroPhotoBtnEl.classList.remove('is-dragging');
      heroPhotoBtnEl.style.transform = '';
    };

    heroPhotoBtnEl.addEventListener(
      'touchstart',
      (event) => {
        if (heroPool.length <= 1 || event.touches.length !== 1) return;
        const touch = event.touches[0];
        startX = touch.clientX;
        startY = touch.clientY;
        deltaX = 0;
        deltaY = 0;
        tracking = true;
        horizontalLock = false;
      },
      { passive: true }
    );

    heroPhotoBtnEl.addEventListener(
      'touchmove',
      (event) => {
        if (!tracking || event.touches.length !== 1) return;
        const touch = event.touches[0];
        deltaX = touch.clientX - startX;
        deltaY = touch.clientY - startY;

        if (!horizontalLock && Math.abs(deltaX) > 10) {
          if (Math.abs(deltaX) > Math.abs(deltaY) * 1.2) {
            horizontalLock = true;
            heroPhotoBtnEl.classList.add('is-dragging');
          } else {
            tracking = false;
            return;
          }
        }

        if (horizontalLock) {
          if (event.cancelable) event.preventDefault();
          if (!prefersReducedMotion()) {
            const clamped = Math.max(-56, Math.min(56, deltaX * 0.45));
            heroPhotoBtnEl.style.transform = `translateX(${clamped}px)`;
          }
        }
      },
      { passive: false }
    );

    heroPhotoBtnEl.addEventListener('touchend', () => {
      if (!tracking) return;
      const finalDx = deltaX;
      const finalDy = deltaY;
      const wasHorizontal = horizontalLock;
      resetHeroSwipe();

      if (wasHorizontal) {
        suppressHeroClickUntil = Date.now() + 360;
      }
      if (wasHorizontal && Math.abs(finalDx) >= 44 && Math.abs(finalDx) > Math.abs(finalDy) * 1.15) {
        stepHeroFrame(finalDx < 0 ? 1 : -1);
      }
    });

    heroPhotoBtnEl.addEventListener('touchcancel', resetHeroSwipe);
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
