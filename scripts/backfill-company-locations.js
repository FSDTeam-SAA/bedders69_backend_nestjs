/**
 * Fill `location` for existing care companies from their `postCode`
 * (postcodes.io). New and updated companies get this automatically via the
 * Company schema hooks; this script is only for records saved before that.
 *
 *   npm run backfill:company-locations            -> dry run, changes nothing
 *   npm run backfill:company-locations -- --apply -> writes to the database
 */
require('dotenv').config();
const mongoose = require('mongoose');

const APPLY = process.argv.includes('--apply');
const FULL = /^[A-Z]{1,2}\d[A-Z\d]?\s*\d[A-Z]{2}$/i;
const OUTWARD = /^[A-Z]{1,2}\d[A-Z\d]?$/i;

async function geocode(postCode) {
  const pc = String(postCode || '')
    .trim()
    .toUpperCase()
    .replace(/\s+/g, '');
  if (!FULL.test(pc) && !OUTWARD.test(pc)) return null;
  if (FULL.test(pc)) {
    // Terminated full postcode -> fall back to its outward code.
    return (
      (await lookup(
        `https://api.postcodes.io/postcodes/${encodeURIComponent(pc)}`,
      )) ||
      (await lookup(
        `https://api.postcodes.io/outcodes/${encodeURIComponent(pc.slice(0, -3))}`,
      ))
    );
  }
  return lookup(`https://api.postcodes.io/outcodes/${encodeURIComponent(pc)}`);
}

async function lookup(url) {
  try {
    const res = await fetch(url, { signal: AbortSignal.timeout(8000) });
    if (!res.ok) return null;
    const { result } = await res.json();
    const lat = Number(result?.latitude);
    const lng = Number(result?.longitude);
    return Number.isFinite(lat) && Number.isFinite(lng)
      ? { type: 'Point', coordinates: [lng, lat] }
      : null;
  } catch {
    return null;
  }
}

(async () => {
  await mongoose.connect(process.env.MONGO_URI);
  const companies = mongoose.connection.db.collection('companies');

  const todo = await companies
    .find({ 'location.coordinates.1': { $exists: false } })
    .project({ companyName: 1, postCode: 1 })
    .toArray();

  console.log(
    `${APPLY ? 'APPLY' : 'DRY RUN'}: ${todo.length} companies without a location`,
  );
  let updated = 0;
  let skipped = 0;

  for (const c of todo) {
    const point = await geocode(c.postCode);
    if (!point) {
      skipped += 1;
      console.log(
        `  skip  ${c.companyName} (postCode: "${c.postCode || ''}" not a findable UK postcode)`,
      );
      continue;
    }
    console.log(
      `  ${APPLY ? 'set ' : 'would set'} ${c.companyName} (${c.postCode}) -> ${point.coordinates.join(', ')}`,
    );
    if (APPLY) {
      await companies.updateOne({ _id: c._id }, { $set: { location: point } });
    }
    updated += 1;
  }

  console.log(
    `done: ${updated} ${APPLY ? 'updated' : 'would be updated'}, ${skipped} skipped`,
  );
  await mongoose.disconnect();
})().catch((err) => {
  console.error(err.message);
  process.exit(1);
});
