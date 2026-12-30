/**
 * Read-only image asset integrity check for Pinnacle Gardens Estate.
 * NEVER creates, modifies, renames, or deletes any file.
 *
 * Run: node scripts/verify-assets.mjs
 */
import fs from 'node:fs';
import path from 'node:path';

const ROOT = process.cwd();
const PROTECTED_IMAGES = [
  'hero_estate_welcome_1798451445167',
  'prop_detached_duplex_1798451445249',
  'prop_executive_interior_1798451447188',
  'prop_modern_apartment_1798451445979',
  'prop_residential_land_1798451446698',
  'prop_semi_duplex_1798451446572',
];

let missingCount = 0;

console.log('=== Protected Estate Image Assets (src/assets/images/) ===');
for (const base of PROTECTED_IMAGES) {
  for (const suffix of ['.jpg', '.webp', '-thumb.webp']) {
    const rel = path.join('src/assets/images', `${base}${suffix}`);
    const full = path.join(ROOT, rel);
    if (!fs.existsSync(full)) {
      console.error(`MISSING: ${rel}`);
      missingCount += 1;
    } else {
      const size = fs.statSync(full).size;
      if (size === 0) {
        console.error(`EMPTY: ${rel}`);
        missingCount += 1;
      } else {
        console.log(`OK (${Math.round(size / 1024)} KB): ${rel}`);
      }
    }
  }
}

const dbPath = path.join(ROOT, 'data/db.json');
if (fs.existsSync(dbPath)) {
  const db = JSON.parse(fs.readFileSync(dbPath, 'utf8'));
  const ephemeral = [];
  const missingRefs = [];
  for (const prop of db.properties || []) {
    for (const img of prop.images || []) {
      if (typeof img !== 'string') continue;
      if (img.startsWith('/api/public/property-images/')) {
        const localFile = path.join(ROOT, 'data/uploads/properties', path.basename(img));
        if (!fs.existsSync(localFile)) {
          ephemeral.push(`${prop.id} (${prop.referenceCode}): ${img}`);
        }
      } else if (img.startsWith('/src/assets/images/')) {
        const localFile = path.join(ROOT, img.slice(1));
        if (!fs.existsSync(localFile)) {
          missingRefs.push(`${prop.id} (${prop.referenceCode}): ${img}`);
          missingCount += 1;
        }
      }
    }
  }
  if (missingRefs.length > 0) {
    console.error('\n=== Missing /src/assets/images/ References in data/db.json ===');
    for (const line of missingRefs) console.error(`  - ${line}`);
  }
  if (ephemeral.length > 0) {
    console.warn('\n=== WARNING: Ephemeral Local-Upload Image URLs Missing From Disk ===');
    for (const line of ephemeral) console.warn(`  - ${line}`);
    console.warn('These require Supabase Storage (property-images bucket) to survive sync/deploy.');
  }
}

if (missingCount > 0) {
  console.error(`\nAsset check failed: ${missingCount} missing or empty protected image(s).`);
  process.exit(1);
}
console.log('\nProtected asset check passed (18/18 files present and non-empty).');
