const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');

let sharp = null;
try {
    sharp = require('sharp');
} catch (error) {
    if (error && error.code !== 'MODULE_NOT_FOUND') {
        throw error;
    }
}

const rootDir = path.join(__dirname, '..');
const imagesDir = path.join(rootDir, 'images');
const originalsDir = path.join(imagesDir, 'originals');
const optimizedDir = path.join(imagesDir, 'optimized');
const thumbsDir = path.join(imagesDir, 'thumbs');
const outputFile = path.join(rootDir, 'photos.json');
const metaFile = path.join(rootDir, 'photo-meta.json');

const IMAGE_EXTENSIONS = new Set(['.jpg', '.jpeg', '.png']);
const CATEGORY_ORDER = ['portraits', 'street', 'urban', 'landscapes', 'travel', 'furry-friends'];
const IGNORED_CATEGORIES = new Set(['originals', 'optimized', 'thumbs']);

// Full lightbox size (high detail for desktop) and fast grid thumbnail size.
const MAX_OPTIMIZED_SIZE = 2000;
const OPTIMIZED_QUALITY = 86;
const MAX_THUMB_SIZE = 900;
const THUMB_QUALITY = 80;
const WEBP_EFFORT = 5;

function formatCategory(category) {
    return category
        .split('-')
        .filter(Boolean)
        .map(word => word.charAt(0).toUpperCase() + word.slice(1))
        .join(' ');
}

function slugifySegment(value) {
    return String(value)
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-+|-+$/g, '');
}

function cleanString(value) {
    if (typeof value !== 'string') return null;
    const cleaned = value.replace(/\0/g, '').replace(/\s+/g, ' ').trim();
    return cleaned.length > 0 ? cleaned : null;
}

const FORCE_REGEN = process.argv.includes('--force');
const KEEP_ORIGINALS = process.argv.includes('--keep-originals');

function needsRegeneration(sourcePath, outputPath, force = false) {
    if (force || FORCE_REGEN || !fs.existsSync(outputPath)) {
        return true;
    }
    // In CI (e.g. GitHub Actions checkout), file mtimes reflect alphabetical checkout order
    // ("optimized" is written before "originals"), so mtime cannot indicate edited originals.
    if (process.env.CI) {
        return false;
    }
    const sourceStat = fs.statSync(sourcePath);
    const outputStat = fs.statSync(outputPath);
    return sourceStat.mtimeMs - outputStat.mtimeMs > 5000;
}

function sortCategories(categories) {
    const ordered = CATEGORY_ORDER.filter(cat => categories.includes(cat));
    const extras = categories
        .filter(cat => !CATEGORY_ORDER.includes(cat))
        .sort((a, b) => a.localeCompare(b));
    return [...ordered, ...extras];
}

// ---------------------------------------------------------------------------
// Dependency-free TIFF / EXIF binary parser (IFD0 + ExifIFD)
// ---------------------------------------------------------------------------

const TIFF_TYPE_SIZES = {
    1: 1,  // BYTE
    2: 1,  // ASCII
    3: 2,  // SHORT
    4: 4,  // LONG
    5: 8,  // RATIONAL
    7: 1,  // UNDEFINED
    9: 4,  // SLONG
    10: 8  // SRATIONAL
};

function extractJpegExifBuffer(filePath) {
    const buf = fs.readFileSync(filePath);
    if (buf.length < 4 || buf[0] !== 0xFF || buf[1] !== 0xD8) {
        return null;
    }
    let offset = 2;
    while (offset + 4 <= buf.length) {
        if (buf[offset] !== 0xFF) break;
        while (offset < buf.length && buf[offset] === 0xFF) offset++;
        if (offset >= buf.length) break;
        const marker = buf[offset++];
        if (marker === 0xD9 || marker === 0xDA) break; // EOI or SOS
        if (marker >= 0xD0 && marker <= 0xD7) continue; // RSTn
        if (offset + 2 > buf.length) break;
        const segLen = buf.readUInt16BE(offset);
        if (segLen < 2 || offset + segLen > buf.length) break;
        if (marker === 0xE1 && segLen >= 8 && buf.toString('ascii', offset + 2, offset + 8) === 'Exif\0\0') {
            return buf.subarray(offset + 2, offset + segLen);
        }
        offset += segLen;
    }
    return null;
}

function parseExifBuffer(buffer) {
    if (!Buffer.isBuffer(buffer) || buffer.length < 14) {
        return null;
    }

    let tiffStart = 0;
    if (buffer.length >= 6 && buffer.toString('ascii', 0, 6) === 'Exif\0\0') {
        tiffStart = 6;
    }

    if (tiffStart + 8 > buffer.length) {
        return null;
    }

    const byteOrder = buffer.toString('ascii', tiffStart, tiffStart + 2);
    let littleEndian;
    if (byteOrder === 'II') {
        littleEndian = true;
    } else if (byteOrder === 'MM') {
        littleEndian = false;
    } else {
        return null;
    }

    const readU16 = offset => {
        if (offset < 0 || offset + 2 > buffer.length) return null;
        return littleEndian ? buffer.readUInt16LE(offset) : buffer.readUInt16BE(offset);
    };

    const readU32 = offset => {
        if (offset < 0 || offset + 4 > buffer.length) return null;
        return littleEndian ? buffer.readUInt32LE(offset) : buffer.readUInt32BE(offset);
    };

    const readI32 = offset => {
        if (offset < 0 || offset + 4 > buffer.length) return null;
        return littleEndian ? buffer.readInt32LE(offset) : buffer.readInt32BE(offset);
    };

    // TIFF magic number must be 42 (0x002A).
    if (readU16(tiffStart + 2) !== 42) {
        return null;
    }

    const ifd0Offset = readU32(tiffStart + 4);
    if (ifd0Offset === null) {
        return null;
    }

    function readIfd(relOffset) {
        const tags = new Map();
        const dirStart = tiffStart + relOffset;
        const entryCount = readU16(dirStart);
        if (entryCount === null || entryCount <= 0 || entryCount > 512) {
            return tags;
        }

        for (let i = 0; i < entryCount; i++) {
            const entryOffset = dirStart + 2 + i * 12;
            if (entryOffset + 12 > buffer.length) break;

            const tag = readU16(entryOffset);
            const type = readU16(entryOffset + 2);
            const count = readU32(entryOffset + 4);
            const typeSize = TIFF_TYPE_SIZES[type];
            if (!typeSize || !count || count > 100000) continue;

            const byteLength = typeSize * count;
            let valueOffset;
            if (byteLength <= 4) {
                valueOffset = entryOffset + 8;
            } else {
                const relValueOffset = readU32(entryOffset + 8);
                if (relValueOffset === null) continue;
                valueOffset = tiffStart + relValueOffset;
            }

            if (valueOffset < 0 || valueOffset + byteLength > buffer.length) {
                continue;
            }

            let value = null;
            if (type === 2) {
                const raw = buffer.subarray(valueOffset, valueOffset + count).toString('utf8');
                value = cleanString(raw.split('\0')[0]);
            } else if (type === 3) {
                if (count === 1) {
                    value = readU16(valueOffset);
                } else {
                    const arr = [];
                    for (let j = 0; j < count; j++) {
                        arr.push(readU16(valueOffset + j * 2));
                    }
                    value = arr;
                }
            } else if (type === 4) {
                if (count === 1) {
                    value = readU32(valueOffset);
                } else {
                    const arr = [];
                    for (let j = 0; j < count; j++) {
                        arr.push(readU32(valueOffset + j * 4));
                    }
                    value = arr;
                }
            } else if (type === 5) {
                const num = readU32(valueOffset);
                const den = readU32(valueOffset + 4);
                value = den ? num / den : null;
            } else if (type === 9) {
                value = readI32(valueOffset);
            } else if (type === 10) {
                const num = readI32(valueOffset);
                const den = readI32(valueOffset + 4);
                value = den ? num / den : null;
            }

            if (value !== null) {
                tags.set(tag, value);
            }
        }

        return tags;
    }

    const ifd0 = readIfd(ifd0Offset);
    const exifPointer = ifd0.get(0x8769);
    const exifIfd = typeof exifPointer === 'number' ? readIfd(exifPointer) : new Map();

    const make = cleanString(ifd0.get(0x010F));
    const model = cleanString(ifd0.get(0x0110));
    const camera = formatCameraName(make, model);

    const lensModel = cleanString(exifIfd.get(0xA434));
    const lens = formatLensName(lensModel);

    const focalRaw = exifIfd.get(0x920A);
    const focal35Raw = exifIfd.get(0xA405);
    const focalLength = formatFocalLength(focalRaw, focal35Raw);

    const fNumber = exifIfd.get(0x829D);
    const aperture = formatAperture(fNumber);

    const exposureTime = exifIfd.get(0x829A);
    const shutter = formatShutterSpeed(exposureTime);

    const isoRaw = exifIfd.get(0x8827);
    const iso = formatIso(isoRaw);

    const dateRaw =
        exifIfd.get(0x9003) || // DateTimeOriginal
        exifIfd.get(0x9004) || // DateTimeDigitized
        ifd0.get(0x0132);      // DateTime
    const date = formatExifDate(dateRaw);

    const exif = {};
    if (camera) exif.camera = camera;
    if (lens) exif.lens = lens;
    if (focalLength) exif.focalLength = focalLength;
    if (aperture) exif.aperture = aperture;
    if (shutter) exif.shutter = shutter;
    if (iso !== null) exif.iso = iso;
    if (date) exif.date = date;

    return Object.keys(exif).length > 0 ? exif : null;
}

function formatCameraName(make, model) {
    if (!make && !model) return null;
    if (!make) return model;
    if (!model) return make;

    const cleanMake = make.replace(/\b(CORPORATION|CORP\.?|INC\.?|CO\.?,?\s*LTD\.?)\b/gi, '').trim();
    const makeLower = cleanMake.toLowerCase();
    const modelLower = model.toLowerCase();

    if (makeLower && modelLower.startsWith(makeLower)) {
        return model;
    }
    if (makeLower === 'apple' && modelLower.startsWith('iphone')) {
        return model;
    }
    return cleanMake ? `${cleanMake} ${model}` : model;
}

function formatLensName(lensModel) {
    if (!lensModel) return null;
    return lensModel;
}

function formatFocalLength(focalRaw, focal35Raw) {
    if (typeof focalRaw === 'number' && Number.isFinite(focalRaw) && focalRaw > 0) {
        if (focalRaw < 12 && typeof focal35Raw === 'number' && Number.isFinite(focal35Raw) && focal35Raw > 0) {
            return `${Math.round(focal35Raw)}mm`;
        }
        const rounded = Math.abs(focalRaw - Math.round(focalRaw)) < 0.1
            ? Math.round(focalRaw)
            : Number(focalRaw.toFixed(1));
        return `${rounded}mm`;
    }
    if (typeof focal35Raw === 'number' && Number.isFinite(focal35Raw) && focal35Raw > 0) {
        return `${Math.round(focal35Raw)}mm`;
    }
    return null;
}

function formatAperture(fNumber) {
    if (typeof fNumber !== 'number' || !Number.isFinite(fNumber) || fNumber <= 0) {
        return null;
    }
    const rounded = Number(fNumber.toFixed(1));
    return `f/${rounded}`;
}

function formatShutterSpeed(exposureTime) {
    if (typeof exposureTime !== 'number' || !Number.isFinite(exposureTime) || exposureTime <= 0) {
        return null;
    }
    if (exposureTime >= 1) {
        const secs = Number(exposureTime.toFixed(1));
        return `${secs}s`;
    }
    const inverse = 1 / exposureTime;
    if (exposureTime >= 0.3 && Math.abs(inverse - Math.round(inverse)) > 0.1) {
        return `${Number(exposureTime.toFixed(2))}s`;
    }
    return `1/${Math.max(1, Math.round(inverse))}s`;
}

function formatIso(isoRaw) {
    if (Array.isArray(isoRaw)) {
        const first = isoRaw.find(n => typeof n === 'number' && Number.isFinite(n) && n > 0);
        return first ? Math.round(first) : null;
    }
    if (typeof isoRaw === 'number' && Number.isFinite(isoRaw) && isoRaw > 0) {
        return Math.round(isoRaw);
    }
    return null;
}

function formatExifDate(dateRaw) {
    if (typeof dateRaw !== 'string') return null;
    const match = dateRaw.trim().match(/^(\d{4}):(\d{2}):(\d{2})/);
    if (!match) return null;
    const [, year, month, day] = match;
    if (year === '0000' || month === '00' || day === '00') return null;
    return `${year}-${month}-${day}`;
}

// ---------------------------------------------------------------------------
// Metadata overrides (photo-meta.json)
// ---------------------------------------------------------------------------

function loadPhotoMeta() {
    if (!fs.existsSync(metaFile)) {
        return {};
    }
    try {
        const raw = JSON.parse(fs.readFileSync(metaFile, 'utf8'));
        if (raw && typeof raw === 'object') {
            if (raw.photos && typeof raw.photos === 'object' && !Array.isArray(raw.photos)) {
                return raw.photos;
            }
            const flat = {};
            for (const [key, val] of Object.entries(raw)) {
                if (!key.startsWith('_') && val && typeof val === 'object') {
                    flat[key] = val;
                }
            }
            return flat;
        }
    } catch (error) {
        console.warn(`Warning: Failed to parse photo-meta.json (${error.message}). Ignoring overrides.`);
    }
    return {};
}

function resolvePhotoOverride(metaMap, category, originalFilename, outputFilename) {
    const baseName = path.basename(originalFilename, path.extname(originalFilename));
    const candidates = [
        `images/optimized/${category}/${outputFilename}`,
        `${category}/${outputFilename}`,
        `${category}/${originalFilename}`,
        outputFilename,
        originalFilename,
        baseName
    ];
    for (const key of candidates) {
        if (Object.prototype.hasOwnProperty.call(metaMap, key)) {
            const entry = metaMap[key];
            if (entry && typeof entry === 'object') {
                return entry;
            }
        }
    }
    return {};
}

// ---------------------------------------------------------------------------
// Image processing & dominant color (sharp primary, Pillow fallback if offline)
// ---------------------------------------------------------------------------

const PILLOW_HELPER = `
import json, sys
from PIL import Image, ImageOps

cmd = sys.argv[1]
if cmd == "resize":
    src, dst, max_size, quality = sys.argv[2], sys.argv[3], int(sys.argv[4]), int(sys.argv[5])
    with Image.open(src) as img:
        img = ImageOps.exif_transpose(img)
        if img.mode not in ("RGB", "RGBA"):
            img = img.convert("RGB")
        img.thumbnail((max_size, max_size), Image.Resampling.LANCZOS)
        img.save(dst, format="WEBP", quality=quality, method=5)
elif cmd == "inspect":
    opt_path, thumb_path = sys.argv[2], sys.argv[3]
    with Image.open(opt_path) as opt:
        w, h = opt.size
    with Image.open(thumb_path) as th:
        px = th.convert("RGB").resize((1, 1), Image.Resampling.BOX).getpixel((0, 0))
    color = "#{:02x}{:02x}{:02x}".format(px[0], px[1], px[2])
    print(json.dumps({"width": w, "height": h, "dominantColor": color}))
`;

async function generateWebpVariant(inputPath, outputPath, maxSize, quality, force = false) {
    fs.mkdirSync(path.dirname(outputPath), { recursive: true });
    if (!needsRegeneration(inputPath, outputPath, force)) {
        return false;
    }

    if (sharp) {
        await sharp(inputPath)
            .rotate()
            .resize({
                width: maxSize,
                height: maxSize,
                fit: 'inside',
                withoutEnlargement: true
            })
            .webp({
                quality,
                effort: WEBP_EFFORT
            })
            .toFile(outputPath);
    } else {
        execFileSync('python3', ['-c', PILLOW_HELPER, 'resize', inputPath, outputPath, String(maxSize), String(quality)], {
            stdio: ['ignore', 'pipe', 'inherit']
        });
    }

    return true;
}

async function extractExifFromFile(filePath) {
    if (sharp) {
        try {
            const meta = await sharp(filePath).metadata();
            const exifBuffer = meta.exif || extractJpegExifBuffer(filePath);
            return parseExifBuffer(exifBuffer);
        } catch {
            // Fall through to raw JPEG parser
        }
    }
    const exifBuffer = extractJpegExifBuffer(filePath);
    return parseExifBuffer(exifBuffer);
}

async function inspectOptimizedImage(optimizedPath, thumbPath) {
    if (sharp) {
        const [optimizedMeta, colorResult] = await Promise.all([
            sharp(optimizedPath).metadata(),
            sharp(thumbPath)
                .resize(1, 1, { fit: 'cover' })
                .removeAlpha()
                .raw()
                .toBuffer({ resolveWithObject: true })
        ]);
        const { data } = colorResult;
        const dominantColor = `#${data[0].toString(16).padStart(2, '0')}${data[1].toString(16).padStart(2, '0')}${data[2].toString(16).padStart(2, '0')}`;
        return {
            width: Number(optimizedMeta.width),
            height: Number(optimizedMeta.height),
            dominantColor,
            embeddedExif: parseExifBuffer(optimizedMeta.exif)
        };
    }

    const raw = execFileSync('python3', ['-c', PILLOW_HELPER, 'inspect', optimizedPath, thumbPath], {
        encoding: 'utf8',
        stdio: ['ignore', 'pipe', 'inherit']
    });
    const parsed = JSON.parse(raw.trim());
    return {
        width: Number(parsed.width),
        height: Number(parsed.height),
        dominantColor: parsed.dominantColor,
        embeddedExif: null
    };
}

function getOrientation(width, height) {
    const maxDim = Math.max(width, height);
    if (maxDim === 0) return 'square';
    if (Math.abs(width - height) / maxDim <= 0.05) {
        return 'square';
    }
    return width > height ? 'landscape' : 'portrait';
}

function loadExistingPhotosByPath() {
    const byPath = new Map();
    if (!fs.existsSync(outputFile)) {
        return { raw: null, byPath };
    }
    try {
        const raw = JSON.parse(fs.readFileSync(outputFile, 'utf8'));
        if (raw && Array.isArray(raw.photos)) {
            for (const photo of raw.photos) {
                if (photo && typeof photo.path === 'string') {
                    byPath.set(photo.path, photo);
                }
            }
        }
        return { raw, byPath };
    } catch {
        return { raw: null, byPath };
    }
}

function cleanOrphans(targetRoot, expectedByCategory, removeEmptyDirs) {
    if (!fs.existsSync(targetRoot)) {
        return 0;
    }

    let removedCount = 0;
    const categoryEntries = fs.readdirSync(targetRoot, { withFileTypes: true })
        .filter(entry => entry.isDirectory());

    for (const entry of categoryEntries) {
        const category = entry.name;
        const categoryDir = path.join(targetRoot, category);
        const expected = expectedByCategory.get(category) || new Set();

        const files = fs.readdirSync(categoryDir, { withFileTypes: true })
            .filter(file => file.isFile());

        for (const file of files) {
            if (path.extname(file.name).toLowerCase() !== '.webp') {
                // Keep README.md and any non-webp assets untouched.
                continue;
            }
            if (!expected.has(file.name)) {
                fs.unlinkSync(path.join(categoryDir, file.name));
                removedCount++;
                console.log(`Removed orphan: ${path.relative(rootDir, path.join(categoryDir, file.name))}`);
            }
        }

        if (removeEmptyDirs) {
            const remaining = fs.readdirSync(categoryDir);
            if (remaining.length === 0) {
                fs.rmdirSync(categoryDir);
            }
        }
    }

    return removedCount;
}

// ---------------------------------------------------------------------------
// Stage 1: Ingest newly uploaded originals from images/originals/<category>/
// Generates optimized (2000px) + thumb (900px), extracts EXIF, and cleans up
// the raw original so large source files never bloat the Git repository.
// ---------------------------------------------------------------------------

async function ingestOriginals() {
    const freshExifByPath = new Map();
    const newlyGeneratedPaths = new Set();
    let optimizedGenerated = 0;
    let thumbsGenerated = 0;
    let originalsCleaned = 0;

    if (!fs.existsSync(originalsDir)) {
        return { freshExifByPath, newlyGeneratedPaths, optimizedGenerated, thumbsGenerated, originalsCleaned };
    }

    const categories = fs.readdirSync(originalsDir, { withFileTypes: true })
        .filter(entry => entry.isDirectory() && !IGNORED_CATEGORIES.has(entry.name))
        .map(entry => entry.name)
        .sort((a, b) => a.localeCompare(b));

    for (const category of categories) {
        const categoryOriginalsDir = path.join(originalsDir, category);
        const files = fs.readdirSync(categoryOriginalsDir, { withFileTypes: true })
            .filter(entry => entry.isFile())
            .map(entry => entry.name)
            .filter(filename => IMAGE_EXTENSIONS.has(path.extname(filename).toLowerCase()))
            .sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));

        for (const filename of files) {
            const baseName = path.basename(filename, path.extname(filename));
            const outputFilename = `${baseName}.webp`;
            const relOptimizedPath = `images/optimized/${category}/${outputFilename}`;

            const inputPath = path.join(categoryOriginalsDir, filename);
            const optimizedPath = path.join(optimizedDir, category, outputFilename);
            const thumbPath = path.join(thumbsDir, category, outputFilename);

            // Extract EXIF from the raw original before generating WebP variants & deleting the original.
            const exif = await extractExifFromFile(inputPath);
            freshExifByPath.set(relOptimizedPath, exif);

            // Any image placed in images/originals/ is treated as an upload inbox item:
            // always (re-)generate both variants so replacing a photo works cleanly.
            if (await generateWebpVariant(inputPath, optimizedPath, MAX_OPTIMIZED_SIZE, OPTIMIZED_QUALITY, true)) {
                optimizedGenerated++;
                newlyGeneratedPaths.add(relOptimizedPath);
                console.log(`Optimised: ${category}/${filename} -> ${relOptimizedPath}`);
            }

            if (await generateWebpVariant(inputPath, thumbPath, MAX_THUMB_SIZE, THUMB_QUALITY, true)) {
                thumbsGenerated++;
                console.log(`Thumbnail: ${category}/${filename} -> images/thumbs/${category}/${outputFilename}`);
            }

            if (!KEEP_ORIGINALS) {
                fs.unlinkSync(inputPath);
                originalsCleaned++;
                console.log(`Cleaned processed original: images/originals/${category}/${filename}`);
            }
        }

        // Remove empty category subfolder inside originals/ (preserves README.md if present).
        if (!KEEP_ORIGINALS) {
            const remaining = fs.readdirSync(categoryOriginalsDir);
            if (remaining.length === 0) {
                fs.rmdirSync(categoryOriginalsDir);
            }
        }
    }

    return { freshExifByPath, newlyGeneratedPaths, optimizedGenerated, thumbsGenerated, originalsCleaned };
}

// ---------------------------------------------------------------------------
// Main pipeline (images/optimized is the single source of truth)
// ---------------------------------------------------------------------------

async function main() {
    if (!sharp) {
        console.log('sharp not installed locally; using Python Pillow fallback for WebP generation.');
    }

    const metaMap = loadPhotoMeta();
    const { raw: existingPayload, byPath: existingByPath } = loadExistingPhotosByPath();

    // Step 1: Process any newly uploaded raw originals and remove them after conversion.
    const {
        freshExifByPath,
        newlyGeneratedPaths,
        optimizedGenerated,
        thumbsGenerated: inboxThumbsGenerated,
        originalsCleaned
    } = await ingestOriginals();

    if (!fs.existsSync(optimizedDir)) {
        throw new Error('images/optimized folder not found');
    }

    // Step 2: Scan images/optimized/ as the authoritative gallery catalog.
    const rawCategories = fs.readdirSync(optimizedDir, { withFileTypes: true })
        .filter(entry => entry.isDirectory() && !IGNORED_CATEGORIES.has(entry.name))
        .map(entry => entry.name);

    const orderedCategories = sortCategories(rawCategories);
    const expectedThumbsByCategory = new Map();
    const photos = [];
    const nonEmptyCategories = [];
    let thumbsGenerated = inboxThumbsGenerated;

    for (const category of orderedCategories) {
        const categoryOptimizedDir = path.join(optimizedDir, category);
        const files = fs.readdirSync(categoryOptimizedDir, { withFileTypes: true })
            .filter(entry => entry.isFile())
            .map(entry => entry.name)
            .filter(filename => path.extname(filename).toLowerCase() === '.webp')
            .sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));

        const expectedSet = new Set();
        expectedThumbsByCategory.set(category, expectedSet);

        if (files.length === 0) {
            continue;
        }

        nonEmptyCategories.push(category);
        const categorySlug = slugifySegment(category);
        const categoryLabel = formatCategory(category);
        let categoryIndex = 0;

        for (const outputFilename of files) {
            expectedSet.add(outputFilename);

            const relOptimizedPath = `images/optimized/${category}/${outputFilename}`;
            const relThumbPath = `images/thumbs/${category}/${outputFilename}`;
            const optimizedPath = path.join(categoryOptimizedDir, outputFilename);
            const thumbPath = path.join(thumbsDir, category, outputFilename);

            // Backfill missing thumbnail if a .webp was added directly to images/optimized/.
            if (!fs.existsSync(thumbPath)) {
                if (await generateWebpVariant(optimizedPath, thumbPath, MAX_THUMB_SIZE, THUMB_QUALITY, true)) {
                    thumbsGenerated++;
                    console.log(`Thumbnail backfilled: ${relOptimizedPath} -> ${relThumbPath}`);
                }
            }

            const existingPhoto = existingByPath.get(relOptimizedPath) || null;
            const wasNewlyGenerated = newlyGeneratedPaths.has(relOptimizedPath);
            const { width, height, dominantColor: computedColor, embeddedExif } =
                await inspectOptimizedImage(optimizedPath, thumbPath);

            // Keep existing dominantColor for unchanged photos to avoid 1-bit Pillow vs sharp drift.
            const dominantColor =
                !wasNewlyGenerated && !FORCE_REGEN && existingPhoto && typeof existingPhoto.dominantColor === 'string'
                    ? existingPhoto.dominantColor
                    : computedColor;

            // Preserve EXIF: prefer freshly extracted from raw original, then cached EXIF from photos.json.
            let exif = null;
            if (freshExifByPath.has(relOptimizedPath)) {
                exif = freshExifByPath.get(relOptimizedPath);
            } else if (existingPhoto && existingPhoto.exif && typeof existingPhoto.exif === 'object') {
                exif = existingPhoto.exif;
            } else if (embeddedExif) {
                exif = embeddedExif;
            }

            const override = resolvePhotoOverride(metaMap, category, outputFilename, outputFilename);

            categoryIndex++;
            const paddedIndex = String(categoryIndex).padStart(2, '0');
            const slug = `${categorySlug}-${paddedIndex}`;

            const customTitle = cleanString(override.title);
            const customLocation = cleanString(override.location);
            const customCaption = cleanString(override.caption);
            const featured = Boolean(override.featured);

            const aspectRatio = Number((width / height).toFixed(3));
            const orientation = getOrientation(width, height);

            const entry = {
                id: photos.length + 1,
                slug,
                category,
                path: relOptimizedPath,
                thumb: relThumbPath,
                title: customTitle,
                alt: customTitle || `${categoryLabel} photography — frame ${categoryIndex}`,
                location: customLocation,
                featured,
                width,
                height,
                aspectRatio,
                orientation,
                dominantColor,
                exif
            };

            if (customCaption) {
                entry.caption = customCaption;
            }

            photos.push(entry);
        }
    }

    // Step 3: Prune only orphaned thumbnails (images/optimized is never auto-deleted).
    const removedThumbs = cleanOrphans(thumbsDir, expectedThumbsByCategory, true);

    const nextData = {
        categories: nonEmptyCategories,
        photos
    };

    let unchanged = false;
    if (existingPayload && typeof existingPayload === 'object') {
        const prevData = {
            categories: existingPayload.categories,
            photos: existingPayload.photos
        };
        unchanged = JSON.stringify(prevData) === JSON.stringify(nextData);
    }

    if (unchanged) {
        console.log(
            `photos.json is already up to date (${photos.length} photos across ${nonEmptyCategories.length} categories` +
            `${originalsCleaned ? `, ${originalsCleaned} originals cleaned` : ''}).`
        );
        return;
    }

    const payload = {
        generatedAt: new Date().toISOString(),
        ...nextData
    };

    fs.writeFileSync(
        outputFile,
        JSON.stringify(payload, null, 2) + '\n',
        'utf8'
    );

    console.log(
        `Generated photos.json: ${photos.length} photos across ${nonEmptyCategories.length} categories ` +
        `(${optimizedGenerated} optimized, ${thumbsGenerated} thumbs generated, ` +
        `${originalsCleaned} originals cleaned, ${removedThumbs} orphan thumbs removed).`
    );
}

main().catch(error => {
    console.error(error);
    process.exit(1);
});
