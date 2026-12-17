# Upload Inbox (`images/originals`)

Drop new `.jpg`, `.jpeg`, or `.png` photos into a category folder here (for example `images/originals/street/` or `images/originals/portraits/`).

When `scripts/generate-photos.js` (or the `Update photo gallery` GitHub Action) runs, it automatically:
1. Extracts EXIF metadata into `photos.json`.
2. Generates a `2000px` WebP in `images/optimized/<category>/` and a `900px` thumbnail in `images/thumbs/<category>/`.
3. Deletes the processed raw original from this folder so large source files do not bloat the repository.

Keep your full-resolution original backups locally or in cloud storage.
