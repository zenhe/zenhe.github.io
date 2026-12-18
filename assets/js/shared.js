export const CATEGORY_ORDER = [
  'portraits',
  'street',
  'urban',
  'landscapes',
  'travel',
  'furry-friends',
];

export const CATEGORY_DESCRIPTIONS = {
  portraits: 'Faces, expressions, and the quiet moments in between.',
  street: 'Everyday life in motion, captured as it unfolds.',
  urban: 'City geometry, architectural light, and the rhythm of the streets.',
  landscapes: 'Quiet horizons, open skies, and places worth stopping for.',
  travel: 'Distant places, shifting perspectives, and memories along the way.',
  'furry-friends': 'Small companions and the personalities that brighten every frame.',
};

const THEME_STORAGE_KEY = 'he-theme';
const PSWP_LIGHTBOX_URL = 'https://unpkg.com/photoswipe@5.4.4/dist/photoswipe-lightbox.esm.js';
const PSWP_CORE_URL = 'https://unpkg.com/photoswipe@5.4.4/dist/photoswipe.esm.js';
const PSWP_IMPORT_TIMEOUT_MS = 4000;

const ICON_MOON =
  '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"/></svg>';

const ICON_SUN =
  '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M6.34 17.66l-1.41 1.41M19.07 4.93l-1.41 1.41"/></svg>';

const ICON_LINK =
  '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71"/><path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71"/></svg>';

const ICON_CHECK =
  '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="20 6 9 17 4 12"/></svg>';

const ICON_CLOSE =
  '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>';

const ICON_PREV =
  '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="15 18 9 12 15 6"/></svg>';

const ICON_NEXT =
  '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="9 18 15 12 9 6"/></svg>';

/**
 * Safely escape HTML special characters.
 * @param {unknown} value
 * @returns {string}
 */
export function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/**
 * Format a kebab-case category key into Title Case.
 * @param {string} category
 * @returns {string}
 */
export function formatCategory(category) {
  if (!category) return '';
  return String(category)
    .split('-')
    .filter(Boolean)
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join(' ');
}

/**
 * Return a new Fisher-Yates shuffled copy without mutating the input array.
 * @template T
 * @param {readonly T[]} array
 * @returns {T[]}
 */
export function shuffle(array) {
  const copy = Array.isArray(array) ? [...array] : [];
  for (let i = copy.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

function formatFocalLength(value) {
  if (value === null || value === undefined || value === '') return '';
  const text = String(value).trim();
  if (!text) return '';
  return /mm$/i.test(text) ? text : `${text}mm`;
}

function formatAperture(value) {
  if (value === null || value === undefined || value === '') return '';
  const text = String(value).trim();
  if (!text) return '';
  return /^f\//i.test(text) ? text.replace(/^F\//, 'f/') : `f/${text}`;
}

function formatShutter(value) {
  if (value === null || value === undefined || value === '') return '';
  const text = String(value).trim();
  if (!text) return '';
  return /s$/i.test(text) ? text : `${text}s`;
}

function formatIso(value) {
  if (value === null || value === undefined || value === '') return '';
  const text = String(value).trim();
  if (!text) return '';
  return /^iso\b/i.test(text) ? text.toUpperCase() : `ISO ${text}`;
}

/**
 * Build a concise full EXIF string for lightbox captions or hero metadata.
 * Example: "FUJIFILM X-T5 · 35mm · f/2.0 · 1/500s · ISO 160"
 * @param {Record<string, unknown>|null|undefined} exif
 * @returns {string}
 */
export function formatExifSummary(exif) {
  if (!exif || typeof exif !== 'object') return '';
  const parts = [
    typeof exif.camera === 'string' ? exif.camera.trim() : '',
    formatFocalLength(exif.focalLength),
    formatAperture(exif.aperture),
    formatShutter(exif.shutter),
    formatIso(exif.iso),
  ].filter(Boolean);
  return parts.join(' · ');
}

/**
 * Build a short hover EXIF hint for grid cards.
 * Prefers "35mm · f/2.0", falling back to camera model if optics are absent.
 * @param {Record<string, unknown>|null|undefined} exif
 * @returns {string}
 */
export function formatExifShort(exif) {
  if (!exif || typeof exif !== 'object') return '';
  const focal = formatFocalLength(exif.focalLength);
  const aperture = formatAperture(exif.aperture);
  const optics = [focal, aperture].filter(Boolean);
  if (optics.length) return optics.join(' · ');
  if (typeof exif.camera === 'string' && exif.camera.trim()) {
    return exif.camera.trim();
  }
  const exposure = [formatShutter(exif.shutter), formatIso(exif.iso)].filter(Boolean);
  return exposure.join(' · ');
}

async function copyTextToClipboard(text) {
  if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      // Fall through to textarea fallback
    }
  }
  try {
    const textarea = document.createElement('textarea');
    textarea.value = text;
    textarea.setAttribute('readonly', '');
    textarea.style.position = 'fixed';
    textarea.style.opacity = '0';
    textarea.style.pointerEvents = 'none';
    document.body.appendChild(textarea);
    textarea.select();
    const ok = document.execCommand('copy');
    document.body.removeChild(textarea);
    return ok;
  } catch {
    return false;
  }
}

function readStoredTheme() {
  try {
    const stored = window.localStorage.getItem(THEME_STORAGE_KEY);
    if (stored === 'light' || stored === 'dark') return stored;
  } catch {
    // Ignore storage access errors
  }
  return null;
}

function writeStoredTheme(theme) {
  try {
    window.localStorage.setItem(THEME_STORAGE_KEY, theme);
  } catch {
    // Ignore storage access errors
  }
}

function resolveInitialTheme() {
  const stored = readStoredTheme();
  if (stored) return stored;
  if (
    document.documentElement.dataset.theme === 'dark' ||
    document.documentElement.dataset.theme === 'light'
  ) {
    return document.documentElement.dataset.theme;
  }
  const prefersDark =
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-color-scheme: dark)').matches;
  return prefersDark ? 'dark' : 'light';
}

function syncThemeColorMeta(isDark) {
  const color = isDark ? '#0e0e10' : '#f5f3ee';
  const existing = document.querySelectorAll('meta[name="theme-color"]');
  existing.forEach((node) => node.remove());
  const nextMeta = document.createElement('meta');
  nextMeta.setAttribute('name', 'theme-color');
  nextMeta.setAttribute('content', color);
  document.head.appendChild(nextMeta);
}

/**
 * Initialize Light / Darkroom theme toggling and persist preference in localStorage.
 * @param {string|Element} [buttonSelector='#themeToggle']
 */
export function initThemeToggle(buttonSelector = '#themeToggle') {
  const button =
    typeof buttonSelector === 'string'
      ? document.querySelector(buttonSelector)
      : buttonSelector;

  const applyTheme = (theme) => {
    const normalized = theme === 'dark' ? 'dark' : 'light';
    const isDark = normalized === 'dark';
    document.documentElement.dataset.theme = normalized;
    syncThemeColorMeta(isDark);

    if (button) {
      const nextLabel = isDark ? 'Switch to editorial light mode' : 'Switch to darkroom mode';
      button.setAttribute('aria-label', nextLabel);
      button.setAttribute('title', nextLabel);
      button.setAttribute('aria-pressed', String(isDark));
      button.innerHTML = isDark
        ? `${ICON_SUN}<span class="theme-toggle-label">Paper</span>`
        : `${ICON_MOON}<span class="theme-toggle-label">Darkroom</span>`;
    }
  };

  let currentTheme = resolveInitialTheme();
  applyTheme(currentTheme);

  if (button) {
    button.addEventListener('click', () => {
      currentTheme = currentTheme === 'dark' ? 'light' : 'dark';
      writeStoredTheme(currentTheme);
      applyTheme(currentTheme);
    });
  }

  if (typeof window.matchMedia === 'function') {
    const media = window.matchMedia('(prefers-color-scheme: dark)');
    const onSystemChange = (event) => {
      if (readStoredTheme()) return;
      currentTheme = event.matches ? 'dark' : 'light';
      applyTheme(currentTheme);
    };
    if (typeof media.addEventListener === 'function') {
      media.addEventListener('change', onSystemChange);
    }
  }

  return {
    getTheme: () => currentTheme,
    setTheme: (next) => {
      currentTheme = next === 'dark' ? 'dark' : 'light';
      writeStoredTheme(currentTheme);
      applyTheme(currentTheme);
    },
  };
}

/**
 * Toggle `.is-scrolled` on the sticky site header once the page scrolls.
 * @param {string} [headerSelector='.site-header']
 */
export function initStickyHeader(headerSelector = '.site-header') {
  const header = document.querySelector(headerSelector);
  if (!header) return;

  const update = () => {
    header.classList.toggle('is-scrolled', window.scrollY > 12);
  };

  update();
  window.addEventListener('scroll', update, { passive: true });
}

/**
 * Show a subtle back-to-top button after scrolling past 480px.
 * @param {string} [buttonSelector='#backToTop']
 * @param {number} [threshold=480]
 */
export function initBackToTop(buttonSelector = '#backToTop', threshold = 480) {
  const button = document.querySelector(buttonSelector);
  if (!button) return;

  const update = () => {
    button.classList.toggle('is-visible', window.scrollY > threshold);
  };

  update();
  window.addEventListener('scroll', update, { passive: true });

  button.addEventListener('click', () => {
    const reduceMotion =
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    window.scrollTo({
      top: 0,
      behavior: reduceMotion ? 'auto' : 'smooth',
    });
  });
}

/**
 * Compute ordered non-empty category summaries with photo counts.
 * @param {Array<{category?: string}>} photos
 * @returns {Array<{key: string, label: string, count: number}>}
 */
export function getOrderedCategories(photos) {
  const counts = new Map();
  for (const photo of photos || []) {
    if (!photo || !photo.category) continue;
    counts.set(photo.category, (counts.get(photo.category) || 0) + 1);
  }

  const keys = [...counts.keys()];
  const orderedKeys = [
    ...CATEGORY_ORDER.filter((key) => counts.has(key)),
    ...keys.filter((key) => !CATEGORY_ORDER.includes(key)).sort((a, b) => a.localeCompare(b)),
  ];

  return orderedKeys.map((key) => ({
    key,
    label: formatCategory(key),
    count: counts.get(key) || 0,
  }));
}

function normalizePhoto(raw, index) {
  const category = String(raw.category || 'uncategorized');
  const width = Number(raw.width) > 0 ? Number(raw.width) : 3;
  const height = Number(raw.height) > 0 ? Number(raw.height) : 2;
  const aspectRatio =
    Number(raw.aspectRatio) > 0
      ? Number(raw.aspectRatio)
      : Number((width / height).toFixed(3));
  const orientation =
    raw.orientation ||
    (Math.abs(width - height) / Math.max(width, height) < 0.05
      ? 'square'
      : width > height
        ? 'landscape'
        : 'portrait');
  const slug =
    typeof raw.slug === 'string' && raw.slug.trim()
      ? raw.slug.trim()
      : `${category}-${String(raw.id ?? index + 1).padStart(2, '0')}`;
  const title = typeof raw.title === 'string' && raw.title.trim() ? raw.title.trim() : null;
  const alt =
    typeof raw.alt === 'string' && raw.alt.trim()
      ? raw.alt.trim()
      : title || `${formatCategory(category)} photography — frame ${index + 1}`;

  return {
    ...raw,
    id: raw.id ?? index + 1,
    slug,
    category,
    path: raw.path,
    thumb: raw.thumb || raw.path,
    title,
    alt,
    location: typeof raw.location === 'string' && raw.location.trim() ? raw.location.trim() : null,
    featured: Boolean(raw.featured),
    width,
    height,
    aspectRatio,
    orientation,
    dominantColor: typeof raw.dominantColor === 'string' ? raw.dominantColor : null,
    exif: raw.exif && typeof raw.exif === 'object' ? raw.exif : null,
  };
}

/**
 * Fetch and validate portfolio data from photos.json.
 * @param {string} [url='photos.json']
 * @returns {Promise<{photos: Array<object>, categories: Array<{key: string, label: string, count: number}>, generatedAt: string|null}>}
 */
export async function loadPortfolioData(url = 'photos.json') {
  const response = await fetch(url);
  if (!response.ok) {
    throw new Error(`Failed to load ${url} (HTTP ${response.status})`);
  }

  const data = await response.json();
  if (!data || !Array.isArray(data.photos)) {
    throw new Error('Invalid portfolio data: expected a { photos: [] } payload');
  }

  const photos = data.photos
    .filter((item) => item && typeof item.path === 'string' && item.path.length > 0)
    .map(normalizePhoto);

  return {
    photos,
    categories: getOrderedCategories(photos),
    generatedAt: typeof data.generatedAt === 'string' ? data.generatedAt : null,
  };
}

/**
 * Create an accessible, zero-CLS `<button class="photo-card">` element for the grid.
 * @param {object} photo
 * @param {number} index
 * @param {(index: number, photo: object) => void} onOpen
 * @returns {HTMLButtonElement}
 */
export function createPhotoCard(photo, index, onOpen) {
  const width = Number(photo.width) > 0 ? Number(photo.width) : 3;
  const height = Number(photo.height) > 0 ? Number(photo.height) : 2;
  const ratio = Number(photo.aspectRatio) > 0 ? Number(photo.aspectRatio) : width / height;
  const categoryLabel = formatCategory(photo.category);
  const altText = photo.alt || photo.title || `${categoryLabel} photograph`;
  const shortExif = formatExifShort(photo.exif);

  const card = document.createElement('button');
  card.type = 'button';
  card.className = 'photo-card';
  card.dataset.index = String(index);
  if (photo.slug) card.dataset.slug = photo.slug;
  if (photo.category) card.dataset.category = photo.category;
  card.setAttribute('aria-label', `View ${altText}`);
  card.style.setProperty('--photo-ratio', String(ratio));
  card.style.setProperty('--photo-aspect', `${width} / ${height}`);
  if (photo.dominantColor) {
    card.style.setProperty('--photo-bg', photo.dominantColor);
  }

  const img = document.createElement('img');
  img.src = photo.thumb || photo.path;
  img.width = width;
  img.height = height;
  img.alt = altText;
  img.loading = index < 6 ? 'eager' : 'lazy';
  img.decoding = 'async';

  const markLoaded = () => {
    img.classList.add('is-loaded');
    card.classList.add('is-loaded');
  };

  img.addEventListener('load', markLoaded, { once: true });
  img.addEventListener('error', () => {
    if (photo.thumb && photo.path && photo.thumb !== photo.path && img.dataset.fallback !== '1') {
      img.dataset.fallback = '1';
      img.src = photo.path;
    } else {
      markLoaded();
    }
  });

  if (img.complete && img.naturalWidth > 0) {
    markLoaded();
  }

  const overlay = document.createElement('span');
  overlay.className = 'photo-overlay';
  overlay.setAttribute('aria-hidden', 'true');

  const catEl = document.createElement('span');
  catEl.className = 'photo-overlay-cat';
  catEl.textContent = photo.title || categoryLabel;
  overlay.appendChild(catEl);

  const metaText = photo.title
    ? [categoryLabel, shortExif].filter(Boolean).join(' · ')
    : shortExif;
  if (metaText) {
    const metaEl = document.createElement('span');
    metaEl.className = 'photo-overlay-meta';
    metaEl.textContent = metaText;
    overlay.appendChild(metaEl);
  }

  card.appendChild(img);
  card.appendChild(overlay);

  card.addEventListener('click', () => {
    if (typeof onOpen === 'function') {
      onOpen(index, photo);
    }
  });

  return card;
}

function getGridLayoutSpec(containerWidth) {
  if (containerWidth < 640) {
    return { bucket: 'mobile', width: containerWidth, targetHeight: 320, gap: 18, maxPerRow: 1 };
  }
  if (containerWidth < 1040) {
    return { bucket: 'tablet', width: containerWidth, targetHeight: 300, gap: 14, maxPerRow: 3 };
  }
  return { bucket: 'desktop', width: containerWidth, targetHeight: 380, gap: 18, maxPerRow: 4 };
}

/**
 * Partition photos into balanced justified rows using dynamic programming on
 * natural aspect ratios so no photo is cropped and row heights remain harmonious.
 * @param {Array<object>} photos
 * @param {number} containerWidth
 * @returns {Array<{items: Array<{photo: object, index: number}>, incomplete: boolean, maxWidth: number|null}>}
 */
function packJustifiedRows(photos, containerWidth) {
  const n = photos.length;
  if (!n) return [];

  const { bucket, width, targetHeight, gap, maxPerRow } = getGridLayoutSpec(containerWidth);
  if (bucket === 'mobile') {
    return photos.map((photo, index) => ({
      items: [{ photo, index }],
      incomplete: false,
      maxWidth: null,
    }));
  }

  const ratios = photos.map((p) => {
    const w = Number(p.width) > 0 ? Number(p.width) : 3;
    const h = Number(p.height) > 0 ? Number(p.height) : 2;
    return Number(p.aspectRatio) > 0 ? Number(p.aspectRatio) : w / h;
  });

  const dp = new Array(n + 1).fill(Infinity);
  const nextBreak = new Array(n).fill(n);
  dp[n] = 0;

  for (let i = n - 1; i >= 0; i -= 1) {
    let ratioSum = 0;
    const limit = Math.min(n, i + maxPerRow);

    for (let j = i + 1; j <= limit; j += 1) {
      ratioSum += ratios[j - 1];
      const count = j - i;
      const availWidth = Math.max(120, width - gap * (count - 1));
      const rowHeight = availWidth / ratioSum;
      const isLastRow = j === n;

      let cost;
      if (isLastRow && rowHeight > targetHeight * 1.24) {
        const cappedWidth = ratioSum * targetHeight + gap * (count - 1);
        const emptiness = Math.max(0, 1 - cappedWidth / width);
        cost = emptiness * emptiness * 1.8 + (count === 1 && n >= 2 ? 0.9 : 0);
      } else {
        const logDiff = Math.log(rowHeight / targetHeight);
        cost = logDiff * logDiff * 4.2;
        if (rowHeight > targetHeight * 1.42) {
          cost += count === 1 ? 6 : 12;
        } else if (rowHeight < targetHeight * 0.56) {
          cost += 12;
        }
      }

      const total = cost + dp[j];
      if (total < dp[i]) {
        dp[i] = total;
        nextBreak[i] = j;
      }
    }
  }

  const rows = [];
  let cursor = 0;
  while (cursor < n) {
    const end = nextBreak[cursor];
    const slice = [];
    let ratioSum = 0;
    for (let k = cursor; k < end; k += 1) {
      slice.push({ photo: photos[k], index: k });
      ratioSum += ratios[k];
    }
    const count = slice.length;
    const availWidth = Math.max(120, width - gap * (count - 1));
    const justifiedHeight = availWidth / ratioSum;
    const isLastRow = end === n;
    const incomplete = isLastRow && justifiedHeight > targetHeight * 1.24;
    const maxWidth = incomplete
      ? Math.round(ratioSum * targetHeight * 1.08 + gap * (count - 1))
      : null;

    rows.push({ items: slice, incomplete, maxWidth });
    cursor = end;
  }

  return rows;
}

const justifiedGridState = new WeakMap();

function buildJustifiedRowsDom(container, photos, onOpen) {
  const rectWidth = container.getBoundingClientRect().width;
  const effectiveWidth =
    rectWidth > 0 ? rectWidth : Math.min(1360, Math.max(320, window.innerWidth - 80));
  const { bucket } = getGridLayoutSpec(effectiveWidth);
  const rows = packJustifiedRows(photos, effectiveWidth);

  container.innerHTML = '';
  const fragment = document.createDocumentFragment();

  for (const row of rows) {
    const rowEl = document.createElement('div');
    rowEl.className = row.incomplete ? 'photo-row photo-row--incomplete' : 'photo-row';
    if (row.incomplete && row.maxWidth) {
      rowEl.style.setProperty('--row-max-width', `${row.maxWidth}px`);
    }
    for (const { photo, index } of row.items) {
      rowEl.appendChild(createPhotoCard(photo, index, onOpen));
    }
    fragment.appendChild(rowEl);
  }

  container.appendChild(fragment);
  return bucket;
}

/**
 * Render an aspect-ratio-preserving justified editorial grid that reflows cleanly
 * across desktop, tablet, and single-column mobile breakpoints without cropping.
 * @param {HTMLElement|null} container
 * @param {Array<object>} photos
 * @param {(index: number, photo: object) => void} onOpen
 */
export function renderJustifiedGrid(container, photos, onOpen) {
  if (!container) return;

  const bucket = buildJustifiedRowsDom(container, photos, onOpen);
  let state = justifiedGridState.get(container);
  if (!state) {
    state = { photos, onOpen, bucket, observer: null };
    justifiedGridState.set(container, state);

    if (typeof ResizeObserver === 'function') {
      state.observer = new ResizeObserver((entries) => {
        const entry = entries[0];
        const nextWidth = entry ? entry.contentRect.width : container.getBoundingClientRect().width;
        if (!nextWidth) return;
        const nextBucket = getGridLayoutSpec(nextWidth).bucket;
        if (nextBucket !== state.bucket && state.photos.length) {
          state.bucket = buildJustifiedRowsDom(container, state.photos, state.onOpen);
        }
      });
      state.observer.observe(container);
    }
  } else {
    state.photos = photos;
    state.onOpen = onOpen;
    state.bucket = bucket;
  }
}

/**
 * Render justified editorial placeholder skeleton rows into a grid container.
 * @param {Element|null} container
 * @param {number} [count=9]
 */
export function renderPhotoSkeletons(container, count = 9) {
  if (!container) return;
  const rowPatterns = [
    [
      { ratio: 1.5, aspect: '3 / 2' },
      { ratio: 0.666, aspect: '2 / 3' },
      { ratio: 1.5, aspect: '3 / 2' },
    ],
    [
      { ratio: 0.666, aspect: '2 / 3' },
      { ratio: 1.5, aspect: '3 / 2' },
      { ratio: 0.666, aspect: '2 / 3' },
      { ratio: 0.666, aspect: '2 / 3' },
    ],
    [
      { ratio: 1.5, aspect: '3 / 2' },
      { ratio: 1.5, aspect: '3 / 2' },
      { ratio: 0.666, aspect: '2 / 3' },
    ],
  ];

  container.innerHTML = '';
  let rendered = 0;
  let patternIndex = 0;

  while (rendered < count) {
    const pattern = rowPatterns[patternIndex % rowPatterns.length];
    const rowEl = document.createElement('div');
    rowEl.className = 'photo-row';
    rowEl.setAttribute('aria-hidden', 'true');

    for (const item of pattern) {
      if (rendered >= count) break;
      const el = document.createElement('div');
      el.className = 'photo-skeleton';
      el.style.setProperty('--photo-ratio', String(item.ratio));
      el.style.setProperty('--photo-aspect', item.aspect);
      rowEl.appendChild(el);
      rendered += 1;
    }

    container.appendChild(rowEl);
    patternIndex += 1;
  }
}

/**
 * Parse `#photo=<slug>` from a hash string (defaults to `window.location.hash`).
 * @param {string} [hash=window.location.hash]
 * @returns {string|null}
 */
export function getPhotoSlugFromHash(hash = window.location.hash) {
  if (!hash || typeof hash !== 'string') return null;
  const match = hash.match(/^#photo=([^&]+)/i);
  if (!match || !match[1]) return null;
  try {
    return decodeURIComponent(match[1]).trim() || null;
  } catch {
    return match[1].trim() || null;
  }
}

function updatePhotoHash(slug) {
  if (!slug) return;
  const nextHash = `#photo=${encodeURIComponent(slug)}`;
  if (window.location.hash !== nextHash) {
    try {
      window.history.replaceState(null, '', nextHash);
    } catch {
      // Ignore history errors
    }
  }
}

function clearPhotoHash() {
  if (/^#photo=/i.test(window.location.hash)) {
    try {
      window.history.replaceState(null, '', window.location.pathname + window.location.search);
    } catch {
      // Ignore history errors
    }
  }
}

function buildCaptionHtml(photo) {
  if (!photo) return '';
  const categoryLabel = formatCategory(photo.category);
  const exifSummary = formatExifSummary(photo.exif);
  const mainParts = [];

  if (photo.title) {
    mainParts.push(`<strong class="pswp-caption-title">${escapeHtml(photo.title)}</strong>`);
  }
  if (categoryLabel) {
    if (mainParts.length) {
      mainParts.push('<span class="pswp-caption-sep" aria-hidden="true">·</span>');
    }
    mainParts.push(`<span class="pswp-caption-cat">${escapeHtml(categoryLabel)}</span>`);
  }
  if (photo.location) {
    mainParts.push('<span class="pswp-caption-sep" aria-hidden="true">·</span>');
    mainParts.push(`<span class="pswp-caption-cat">${escapeHtml(photo.location)}</span>`);
  }

  let html = '';
  if (mainParts.length) {
    html += `<div class="pswp-caption-main">${mainParts.join('')}</div>`;
  }
  if (exifSummary) {
    html += `<div class="pswp-exif">${escapeHtml(exifSummary)}</div>`;
  }
  return html;
}

function createFallbackLightbox() {
  let photos = [];
  let currentIndex = 0;
  let overlayEl = null;
  let previouslyFocused = null;
  let copyTimer = null;

  const resetCopyBtn = (shareBtn) => {
    if (copyTimer) {
      clearTimeout(copyTimer);
      copyTimer = null;
    }
    if (shareBtn) {
      shareBtn.classList.remove('is-copied');
      shareBtn.innerHTML = `${ICON_LINK}<span>Copy link</span>`;
    }
  };

  const close = () => {
    if (!overlayEl) return;
    document.removeEventListener('keydown', onKeyDown);
    document.documentElement.classList.remove('zen-lightbox-open');
    if (copyTimer) {
      clearTimeout(copyTimer);
      copyTimer = null;
    }
    overlayEl.remove();
    overlayEl = null;
    clearPhotoHash();
    if (previouslyFocused && typeof previouslyFocused.focus === 'function') {
      previouslyFocused.focus();
    }
    previouslyFocused = null;
  };

  const renderSlide = () => {
    if (!overlayEl || !photos.length) return;
    const photo = photos[currentIndex];
    const imgEl = overlayEl.querySelector('.zen-fallback-img');
    const counterEl = overlayEl.querySelector('.pswp__counter');
    const captionEl = overlayEl.querySelector('.pswp__custom-caption');
    const shareBtn = overlayEl.querySelector('.pswp-share-btn');
    const prevBtn = overlayEl.querySelector('.zen-fallback-prev');
    const nextBtn = overlayEl.querySelector('.zen-fallback-next');

    resetCopyBtn(shareBtn);

    if (counterEl) {
      counterEl.textContent = `${currentIndex + 1} / ${photos.length}`;
    }
    if (captionEl) {
      captionEl.innerHTML = buildCaptionHtml(photo);
    }
    if (prevBtn) prevBtn.hidden = photos.length <= 1;
    if (nextBtn) nextBtn.hidden = photos.length <= 1;

    if (imgEl && photo) {
      imgEl.classList.remove('is-loaded');
      imgEl.alt = photo.alt || photo.title || formatCategory(photo.category);
      imgEl.onload = () => imgEl.classList.add('is-loaded');
      imgEl.onerror = () => imgEl.classList.add('is-loaded');
      imgEl.src = photo.path;
      if (imgEl.complete && imgEl.naturalWidth > 0) {
        imgEl.classList.add('is-loaded');
      }
    }

    if (photo?.slug) {
      updatePhotoHash(photo.slug);
    }
  };

  const step = (delta) => {
    if (photos.length <= 1) return;
    currentIndex = (currentIndex + delta + photos.length) % photos.length;
    renderSlide();
  };

  const onKeyDown = (event) => {
    if (!overlayEl) return;
    if (event.key === 'Escape') {
      event.preventDefault();
      close();
    } else if (event.key === 'ArrowLeft') {
      event.preventDefault();
      step(-1);
    } else if (event.key === 'ArrowRight') {
      event.preventDefault();
      step(1);
    } else if (event.key === 'Tab') {
      const focusables = [...overlayEl.querySelectorAll('button:not([hidden])')];
      if (!focusables.length) return;
      const first = focusables[0];
      const last = focusables[focusables.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    }
  };

  const open = (index, list) => {
    if (!Array.isArray(list) || !list.length) return;
    photos = list;
    currentIndex = Math.max(0, Math.min(Number(index) || 0, list.length - 1));

    if (!overlayEl) {
      previouslyFocused = document.activeElement;
      overlayEl = document.createElement('div');
      overlayEl.className = 'zen-pswp zen-fallback-pswp';
      overlayEl.setAttribute('role', 'dialog');
      overlayEl.setAttribute('aria-modal', 'true');
      overlayEl.setAttribute('aria-label', 'Photo lightbox');
      overlayEl.innerHTML = `
        <div class="zen-fallback-topbar">
          <div class="pswp__counter" aria-live="polite"></div>
          <div class="zen-fallback-actions">
            <button type="button" class="pswp-share-btn" aria-label="Copy direct link to this photo" title="Copy link">
              ${ICON_LINK}<span>Copy link</span>
            </button>
            <button type="button" class="zen-fallback-close" aria-label="Close lightbox" title="Close (Esc)">
              ${ICON_CLOSE}
            </button>
          </div>
        </div>
        <div class="zen-fallback-stage">
          <button type="button" class="zen-fallback-nav zen-fallback-prev" aria-label="Previous photo" title="Previous">
            ${ICON_PREV}
          </button>
          <img class="zen-fallback-img pswp__img" alt="">
          <button type="button" class="zen-fallback-nav zen-fallback-next" aria-label="Next photo" title="Next">
            ${ICON_NEXT}
          </button>
        </div>
        <div class="pswp__custom-caption"></div>
      `;

      const stage = overlayEl.querySelector('.zen-fallback-stage');
      const closeBtn = overlayEl.querySelector('.zen-fallback-close');
      const prevBtn = overlayEl.querySelector('.zen-fallback-prev');
      const nextBtn = overlayEl.querySelector('.zen-fallback-next');
      const shareBtn = overlayEl.querySelector('.pswp-share-btn');

      closeBtn.addEventListener('click', close);
      prevBtn.addEventListener('click', () => step(-1));
      nextBtn.addEventListener('click', () => step(1));

      stage.addEventListener('click', (event) => {
        if (event.target === stage) close();
      });

      shareBtn.addEventListener('click', async () => {
        const photo = photos[currentIndex];
        if (!photo) return;
        const shareUrl = new URL(window.location.href);
        if (photo.slug) {
          shareUrl.hash = `photo=${encodeURIComponent(photo.slug)}`;
          updatePhotoHash(photo.slug);
        }
        const copied = await copyTextToClipboard(shareUrl.toString());
        if (copied) {
          if (copyTimer) clearTimeout(copyTimer);
          shareBtn.classList.add('is-copied');
          shareBtn.innerHTML = `${ICON_CHECK}<span>Copied</span>`;
          copyTimer = setTimeout(() => resetCopyBtn(shareBtn), 1800);
        }
      });

      document.body.appendChild(overlayEl);
      document.documentElement.classList.add('zen-lightbox-open');
      document.addEventListener('keydown', onKeyDown);

      window.requestAnimationFrame(() => {
        if (overlayEl) overlayEl.classList.add('is-open');
      });
      closeBtn.focus();
    }

    renderSlide();
  };

  return { open, close };
}

/**
 * Initialize the upgraded PhotoSwipe 5.4.4 lightbox lazily on demand, with a
 * built-in accessible fallback overlay if the CDN is unreachable.
 * Supports glass caption, EXIF strip, top-bar Copy Link button, and `#photo=<slug>` hash sync.
 * @param {() => Array<object>} getVisiblePhotos
 * @returns {{ open: (index?: number, customPhotos?: Array<object>|null) => Promise<void>, openBySlug: (slug: string, fallbackPhotos?: Array<object>|null) => Promise<boolean>, lightbox: object|null }}
 */
export function createLightbox(getVisiblePhotos) {
  let activePhotos = [];
  let copyTimer = null;
  let pswpLightbox = null;
  let pswpLoadPromise = null;
  let pswpUnavailable = false;
  const fallbackLightbox = createFallbackLightbox();

  const loadPhotoSwipe = async () => {
    if (pswpLightbox) return pswpLightbox;
    if (pswpUnavailable) return null;

    if (!pswpLoadPromise) {
      const timeoutPromise = new Promise((_, reject) => {
        setTimeout(() => reject(new Error('PhotoSwipe CDN timeout')), PSWP_IMPORT_TIMEOUT_MS);
      });

      pswpLoadPromise = Promise.race([
        Promise.all([import(PSWP_LIGHTBOX_URL), import(PSWP_CORE_URL)]),
        timeoutPromise,
      ])
        .then(([lightboxMod, coreMod]) => {
          const PhotoSwipeLightbox = lightboxMod?.default;
          if (typeof PhotoSwipeLightbox !== 'function' || !coreMod) {
            throw new Error('Invalid PhotoSwipe module');
          }

          const instance = new PhotoSwipeLightbox({
            dataSource: [],
            bgOpacity: 0.95,
            showHideAnimationType: 'fade',
            showAnimationDuration: 280,
            hideAnimationDuration: 280,
            easing: 'cubic-bezier(0.22, 1, 0.36, 1)',
            initialZoomLevel: 'fit',
            secondaryZoomLevel: 1.5,
            preload: [1, 2],
            escKey: true,
            arrowKeys: true,
            trapFocus: true,
            returnFocus: true,
            mainClass: 'zen-pswp',
            pswpModule: () => Promise.resolve(coreMod),
          });

          instance.on('uiRegister', () => {
            instance.pswp.ui.registerElement({
              name: 'custom-caption',
              order: 9,
              isButton: false,
              appendTo: 'root',
              html: '',
              onInit: (el, pswp) => {
                const renderCaption = () => {
                  const photo = activePhotos[pswp.currIndex];
                  el.innerHTML = buildCaptionHtml(photo);
                  if (photo?.slug) {
                    updatePhotoHash(photo.slug);
                  }
                };
                pswp.on('change', renderCaption);
                renderCaption();
              },
            });

            instance.pswp.ui.registerElement({
              name: 'share-link',
              className: 'pswp-share-btn',
              order: 9,
              isButton: true,
              appendTo: 'bar',
              ariaLabel: 'Copy direct link to this photo',
              title: 'Copy link',
              html: `${ICON_LINK}<span>Copy link</span>`,
              onInit: (el, pswp) => {
                const resetLabel = () => {
                  if (copyTimer) {
                    clearTimeout(copyTimer);
                    copyTimer = null;
                  }
                  el.classList.remove('is-copied');
                  el.innerHTML = `${ICON_LINK}<span>Copy link</span>`;
                };
                pswp.on('change', resetLabel);
                pswp.on('destroy', resetLabel);
              },
              onClick: async (_event, el, pswp) => {
                const photo = activePhotos[pswp.currIndex];
                if (!photo) return;
                const shareUrl = new URL(window.location.href);
                if (photo.slug) {
                  shareUrl.hash = `photo=${encodeURIComponent(photo.slug)}`;
                  updatePhotoHash(photo.slug);
                }
                const copied = await copyTextToClipboard(shareUrl.toString());
                if (copied) {
                  if (copyTimer) clearTimeout(copyTimer);
                  el.classList.add('is-copied');
                  el.innerHTML = `${ICON_CHECK}<span>Copied</span>`;
                  copyTimer = setTimeout(() => {
                    el.classList.remove('is-copied');
                    el.innerHTML = `${ICON_LINK}<span>Copy link</span>`;
                    copyTimer = null;
                  }, 1800);
                }
              },
            });
          });

          instance.on('close', () => {
            clearPhotoHash();
          });

          instance.init();
          pswpLightbox = instance;
          return instance;
        })
        .catch(() => {
          pswpUnavailable = true;
          pswpLoadPromise = null;
          return null;
        });
    }

    return pswpLoadPromise;
  };

  const buildDataSource = (photos) =>
    photos.map((photo) => ({
      src: photo.path,
      msrc: photo.thumb || photo.path,
      width: Number(photo.width) || 2000,
      height: Number(photo.height) || 1333,
      alt: photo.alt || photo.title || formatCategory(photo.category),
    }));

  const open = async (index = 0, customPhotos = null) => {
    const list = Array.isArray(customPhotos)
      ? customPhotos
      : typeof getVisiblePhotos === 'function'
        ? getVisiblePhotos()
        : [];
    if (!list || !list.length) return;

    activePhotos = list;
    const safeIndex = Math.max(0, Math.min(Number(index) || 0, list.length - 1));

    const pswp = await loadPhotoSwipe();
    if (pswp) {
      pswp.loadAndOpen(safeIndex, buildDataSource(list));
    } else {
      fallbackLightbox.open(safeIndex, list);
    }
  };

  const openBySlug = async (slug, fallbackPhotos = null) => {
    if (!slug) return false;
    const target = String(slug).trim();
    const visible = typeof getVisiblePhotos === 'function' ? getVisiblePhotos() || [] : [];
    const visibleIdx = visible.findIndex((p) => p && p.slug === target);
    if (visibleIdx >= 0) {
      await open(visibleIdx, visible);
      return true;
    }
    if (Array.isArray(fallbackPhotos)) {
      const fallbackIdx = fallbackPhotos.findIndex((p) => p && p.slug === target);
      if (fallbackIdx >= 0) {
        await open(fallbackIdx, fallbackPhotos);
        return true;
      }
    }
    return false;
  };

  return {
    open,
    openBySlug,
    get lightbox() {
      return pswpLightbox;
    },
  };
}

/**
 * Wire up the Copy Email micro-interaction button.
 * @param {string} [buttonSelector='#copyEmailBtn']
 * @param {string} [email='zenhestudio@gmail.com']
 */
export function initCopyEmail(buttonSelector = '#copyEmailBtn', email = 'zenhestudio@gmail.com') {
  const button = document.querySelector(buttonSelector);
  if (!button) return;

  const originalText = button.textContent.trim() || 'Copy';
  const originalAriaLabel = button.getAttribute('aria-label') || `Copy email address ${email}`;
  let timer = null;

  button.addEventListener('click', async () => {
    const ok = await copyTextToClipboard(email);
    if (!ok) return;

    if (timer) clearTimeout(timer);
    button.classList.add('is-copied');
    button.textContent = 'Copied';
    button.setAttribute('aria-label', 'Email address copied to clipboard');

    timer = setTimeout(() => {
      button.classList.remove('is-copied');
      button.textContent = originalText;
      button.setAttribute('aria-label', originalAriaLabel);
      timer = null;
    }, 2000);
  });
}
