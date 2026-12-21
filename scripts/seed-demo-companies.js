/**
 * Demo care companies for testing "nearest to postcode" search.
 * Every record is tagged `isDemo: true` so it can be removed in one go.
 *
 *   npm run seed:demo-companies              -> insert (skips names that exist)
 *   npm run seed:demo-companies -- --remove  -> delete every isDemo company
 *
 * Emails use example.com and no phone numbers are set, so nobody real can be
 * contacted through these listings. No images: cards show the placeholder.
 */
require('dotenv').config();
const mongoose = require('mongoose');

const REMOVE = process.argv.includes('--remove');

const DEMO_COMPANIES = [
  {
    companyName: 'Bromsgrove Home Care Services',
    address: 'High Street, Bromsgrove, Worcestershire',
    postCode: 'B61 8DA',
    serviceOffered: ['Home Care', 'Personal Care', 'Companionship'],
    coverageRegions: ['Bromsgrove', 'Worcestershire'],
  },
  {
    companyName: 'Birmingham Live-In Care Partners',
    address: 'Colmore Row, Birmingham',
    postCode: 'B3 2BB',
    serviceOffered: ['Live-In Care', 'Dementia Care'],
    coverageRegions: ['Birmingham', 'West Midlands'],
  },
  {
    companyName: 'Worcester Community Care',
    address: 'Foregate Street, Worcester',
    postCode: 'WR1 1DB',
    serviceOffered: ['Home Care', 'Respite Care'],
    coverageRegions: ['Worcester', 'Worcestershire'],
  },
  {
    companyName: 'Coventry Companion Care',
    address: 'Hertford Street, Coventry',
    postCode: 'CV1 1LF',
    serviceOffered: ['Companionship', 'Palliative Care'],
    coverageRegions: ['Coventry', 'Warwickshire'],
  },
  {
    companyName: 'Manchester Specialist Nursing',
    address: 'Piccadilly, Manchester',
    postCode: 'M1 1AE',
    serviceOffered: ['Nursing Care', 'Dementia Care', 'Palliative Care'],
    coverageRegions: ['Manchester', 'Greater Manchester'],
  },
  {
    companyName: 'Bristol Harbour Care',
    address: 'Baldwin Street, Bristol',
    postCode: 'BS1 1NA',
    serviceOffered: ['Home Care', 'Live-In Care'],
    coverageRegions: ['Bristol', 'Somerset'],
  },
  {
    companyName: 'Westminster Elderly Care',
    address: 'Victoria Street, London',
    postCode: 'SW1E 5ND',
    serviceOffered: ['Home Care', 'Dementia Care', 'Respite Care'],
    coverageRegions: ['London', 'Westminster'],
  },
  {
    companyName: 'Leeds City Care Group',
    address: 'Park Row, Leeds',
    postCode: 'LS1 5JL',
    serviceOffered: ['Personal Care', 'Learning Disability Support'],
    coverageRegions: ['Leeds', 'West Yorkshire'],
  },
];

const FULL = /^[A-Z]{1,2}\d[A-Z\d]?\d[A-Z]{2}$/;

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

async function geocode(postCode) {
  const pc = postCode.toUpperCase().replace(/\s+/g, '');
  if (FULL.test(pc)) {
    const point = await lookup(`https://api.postcodes.io/postcodes/${pc}`);
    if (point) return point;
    return lookup(`https://api.postcodes.io/outcodes/${pc.slice(0, -3)}`);
  }
  return lookup(`https://api.postcodes.io/outcodes/${pc}`);
}

const slug = (name) =>
  name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/(^-|-$)/g, '');

(async () => {
  await mongoose.connect(process.env.MONGO_URI);
  const companies = mongoose.connection.db.collection('companies');

  if (REMOVE) {
    const { deletedCount } = await companies.deleteMany({ isDemo: true });
    console.log(`removed ${deletedCount} demo companies`);
    await mongoose.disconnect();
    return;
  }

  let inserted = 0;
  for (const demo of DEMO_COMPANIES) {
    const exists = await companies.findOne({ companyName: demo.companyName });
    if (exists) {
      console.log(`  exists  ${demo.companyName}`);
      continue;
    }
    const location = await geocode(demo.postCode);
    const now = new Date();
    await companies.insertOne({
      ...demo,
      email: `info@${slug(demo.companyName)}.example.com`,
      ...(location ? { location } : {}),
      status: 'approved',
      profileCompletionStatus: 'complete',
      profileCompletionPercentage: 100,
      isDemo: true,
      createdAt: now,
      updatedAt: now,
    });
    inserted += 1;
    console.log(
      `  added   ${demo.companyName} (${demo.postCode}) -> ${
        location
          ? location.coordinates.map((n) => n.toFixed(4)).join(', ')
          : 'NO LOCATION'
      }`,
    );
  }
  console.log(`done: ${inserted} demo companies added`);
  await mongoose.disconnect();
})().catch((err) => {
  console.error(err.message);
  process.exit(1);
});
