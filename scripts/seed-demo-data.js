/**
 * Demo data with photos for the public directory pages:
 *   - adds logo/cover photo + details to the existing demo companies
 *   - inserts demo care agencies   (/agencies)
 *   - inserts demo carers          (/find-care)
 *
 * Every record is tagged `isDemo: true`. Emails use example.com and phone
 * numbers use the Ofcom drama ranges, so nobody real can be contacted.
 * Photos are free-to-use Unsplash images.
 *
 *   npm run seed:demo-data              -> insert / update (safe to re-run)
 *   npm run seed:demo-data -- --remove  -> delete demo agencies + carers
 *                                          and strip photos from demo companies
 */
require('dotenv').config();
const mongoose = require('mongoose');

const REMOVE = process.argv.includes('--remove');

const img = (id, w = 1200, h = 700) =>
  `https://images.unsplash.com/photo-${id}?auto=format&fit=crop&w=${w}&h=${h}&q=80`;
const face = (id) => img(id, 600, 600);

// Unsplash photos checked by hand: care / clinical / team scenes and portraits.
const SCENES = {
  elderlyCare: '1576765608535-5f04d1e3f289',
  bedside: '1581056771107-24ca5f033842',
  hands: '1582213782179-e0d53f98f2ca',
  meeting: '1551836022-d5d88e9218df',
  office: '1600880292203-757bb62b4baf',
  room: '1586105251261-72a756497a11',
  team: '1521737711867-e3b97375f902',
  clinical: '1576091160550-2173dba999ef',
};

// ---------- companies (update the 8 existing demo companies) ----------
const COMPANY_EXTRAS = {
  'Bromsgrove Home Care Services': {
    scene: 'elderlyCare',
    about:
      'Family-run home care team supporting older adults across Bromsgrove with daily visits, personal care and companionship.',
    serviceHours: 'Mon–Sun, 7am–10pm',
    founded: '2012',
    staffCount: '45',
    cqcRating: 'Good',
  },
  'Birmingham Live-In Care Partners': {
    scene: 'bedside',
    about:
      'Live-in carers matched to each client, specialising in dementia support so people can stay safely in their own homes.',
    serviceHours: '24/7',
    founded: '2015',
    staffCount: '120',
    cqcRating: 'Good',
  },
  'Worcester Community Care': {
    scene: 'hands',
    about:
      'Community care provider offering home visits and short respite breaks for family carers in and around Worcester.',
    serviceHours: 'Mon–Sun, 8am–9pm',
    founded: '2009',
    staffCount: '60',
    cqcRating: 'Outstanding',
  },
  'Coventry Companion Care': {
    scene: 'meeting',
    about:
      'Companionship and palliative support delivered by a small, consistent team so clients always see familiar faces.',
    serviceHours: 'Mon–Sat, 8am–8pm',
    founded: '2017',
    staffCount: '28',
    cqcRating: 'Good',
  },
  'Manchester Specialist Nursing': {
    scene: 'clinical',
    about:
      'Registered nurses providing complex, dementia and end-of-life care at home across Greater Manchester.',
    serviceHours: '24/7',
    founded: '2006',
    staffCount: '210',
    cqcRating: 'Good',
  },
  'Bristol Harbour Care': {
    scene: 'room',
    about:
      'Home and live-in care for adults in Bristol and North Somerset, built around flexible, person-centred care plans.',
    serviceHours: 'Mon–Sun, 7am–11pm',
    founded: '2014',
    staffCount: '75',
    cqcRating: 'Requires Improvement',
  },
  'Westminster Elderly Care': {
    scene: 'office',
    about:
      'Central London elderly care service covering home visits, dementia care and respite for families.',
    serviceHours: 'Mon–Sun, 7am–10pm',
    founded: '2011',
    staffCount: '95',
    cqcRating: 'Good',
  },
  'Leeds City Care Group': {
    scene: 'team',
    about:
      'Personal care and learning disability support helping adults in Leeds live independently.',
    serviceHours: 'Mon–Fri, 8am–6pm',
    founded: '2018',
    staffCount: '40',
    cqcRating: 'Good',
  },
};

// ---------- agencies ----------
const DEMO_AGENCIES = [
  {
    name: 'Midlands Care Staffing',
    address: 'Waterloo Street, Birmingham, B2 5PS',
    specialisations: ['Care Assistants', 'Support Workers', 'Night Staff'],
    discription:
      'Supplies trained care assistants and support workers to care homes and home care providers across the West Midlands.',
    scene: 'team',
  },
  {
    name: 'NurseLink Recruitment',
    address: 'Deansgate, Manchester, M3 2BW',
    specialisations: ['Registered Nurses', 'Nursing Homes', 'Agency Shifts'],
    discription:
      'Nursing recruitment agency placing registered nurses into nursing homes and hospitals on temporary and permanent contracts.',
    scene: 'clinical',
  },
  {
    name: 'CarePath Recruitment',
    address: 'Queen Street, Cardiff, CF10 2BU',
    specialisations: ['Domiciliary Care', 'Live-In Carers', 'Senior Carers'],
    discription:
      'Recruits domiciliary and live-in carers for home care companies across South Wales and the South West.',
    scene: 'meeting',
  },
  {
    name: 'Capital Care Agency',
    address: 'Borough High Street, London, SE1 1JX',
    specialisations: ['Dementia Care', 'Care Assistants', 'Emergency Cover'],
    discription:
      'London care agency providing same-day emergency cover and long-term staffing for dementia and residential care settings.',
    scene: 'office',
  },
];

// ---------- carers ----------
const DEMO_CARERS = [
  {
    careName: 'Amelia Hughes',
    gender: 'female',
    photo: '1573496359142-b8d87734a5a2',
    address: 'Bromsgrove, Worcestershire',
    postCode: 'B61 8DA',
    yearsOfExperience: 4,
    skills: ['Personal Care', 'Medication Administration', 'Companionship'],
    specialisms: ['Elderly Care', 'Dementia Care'],
    shifts: 'Day shifts, weekends',
    professionalSummary:
      'Care assistant with four years in home care, supporting older adults with personal care, medication and staying independent at home.',
    hasDrivingLicense: true,
    hasVehicle: true,
    dbs: true,
  },
  {
    careName: 'Grace Okafor',
    gender: 'female',
    photo: '1573497019940-1c28c88b4f3e',
    address: 'Edgbaston, Birmingham',
    postCode: 'B15 1TR',
    yearsOfExperience: 12,
    skills: ['Moving & Handling', 'Catheter Care', 'End of Life Care'],
    specialisms: ['Palliative Care', 'Elderly Care', 'Stroke Recovery'],
    shifts: 'Live-in, two weeks on / one week off',
    professionalSummary:
      'Senior live-in carer with twelve years of experience, including palliative and post-stroke care. NVQ Level 3 in Health & Social Care.',
    hasDrivingLicense: true,
    hasVehicle: false,
    dbs: true,
  },
  {
    careName: 'Sarah Whitfield',
    gender: 'female',
    photo: '1559839734-2b71ea197ec2',
    address: 'Worcester',
    postCode: 'WR1 2HU',
    yearsOfExperience: 8,
    skills: ['Medication Administration', 'First Aid', 'Diabetes Management'],
    specialisms: ['Diabetes Care', 'Mental Health Support'],
    shifts: 'Day and night shifts',
    professionalSummary:
      'Experienced senior carer focused on diabetes and mental health support, used to leading small home care teams.',
    hasDrivingLicense: true,
    hasVehicle: true,
    dbs: true,
  },
  {
    careName: 'Daniel Reyes',
    gender: 'male',
    photo: '1507003211169-0a1dd7228f2d',
    address: 'Coventry',
    postCode: 'CV1 2GT',
    yearsOfExperience: 3,
    skills: ['Personal Care', 'Companionship', 'Meal Preparation'],
    specialisms: ['Autism Support', 'Learning Disabilities'],
    shifts: 'Flexible, evenings',
    professionalSummary:
      'Support worker helping young adults with autism and learning disabilities build routines, confidence and independence.',
    hasDrivingLicense: false,
    hasVehicle: false,
    dbs: false,
  },
  {
    careName: 'Thomas Bennett',
    gender: 'male',
    photo: '1537368910025-700350fe46c7',
    address: 'Bristol',
    postCode: 'BS1 4DJ',
    yearsOfExperience: 6,
    skills: ['Moving & Handling', 'Hoist Use', 'Personal Care'],
    specialisms: ['Brain Injury Support', 'Physical Disabilities'],
    shifts: 'Night shifts',
    professionalSummary:
      'Carer with six years supporting adults with brain injuries and physical disabilities, confident with hoists and complex moving and handling.',
    hasDrivingLicense: true,
    hasVehicle: true,
    dbs: true,
  },
  {
    careName: 'Marcus Alvarez',
    gender: 'male',
    photo: '1622253692010-333f2da6031d',
    address: 'Manchester',
    postCode: 'M4 1HN',
    yearsOfExperience: 5,
    skills: ['Wound Care', 'Medication Administration', 'Observations'],
    specialisms: ["Parkinson's Care", 'Elderly Care'],
    shifts: 'Day shifts, on-call',
    professionalSummary:
      'Healthcare assistant moving into home care, with hospital ward experience in observations, wound care and Parkinson’s support.',
    hasDrivingLicense: true,
    hasVehicle: false,
    dbs: true,
  },
];

const FULL = /^[A-Z]{1,2}\d[A-Z\d]?\d[A-Z]{2}$/;
async function geocode(postCode) {
  const pc = postCode.toUpperCase().replace(/\s+/g, '');
  const tryUrl = async (url) => {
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
  };
  if (FULL.test(pc)) {
    const p = await tryUrl(`https://api.postcodes.io/postcodes/${pc}`);
    if (p) return p;
    return tryUrl(`https://api.postcodes.io/outcodes/${pc.slice(0, -3)}`);
  }
  return tryUrl(`https://api.postcodes.io/outcodes/${pc}`);
}

const slug = (name) =>
  name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/(^-|-$)/g, '');

// UK drama/fiction numbers (Ofcom): never connect to anyone.
const dramaPhone = (i) => `+44 121 496 ${String(i).padStart(4, '0')}`;

(async () => {
  await mongoose.connect(process.env.MONGO_URI);
  const db = mongoose.connection.db;
  const companies = db.collection('companies');
  const agencies = db.collection('agencies');
  const cares = db.collection('cares');

  if (REMOVE) {
    const a = await agencies.deleteMany({ isDemo: true });
    const c = await cares.deleteMany({ isDemo: true });
    const u = await companies.updateMany(
      { isDemo: true },
      {
        $unset: {
          logo: '',
          coverPhoto: '',
          about: '',
          serviceHours: '',
          founded: '',
          staffCount: '',
          cqcRating: '',
          phoneNumber: '',
        },
      },
    );
    console.log(
      `removed ${a.deletedCount} agencies, ${c.deletedCount} carers; cleared ${u.modifiedCount} companies`,
    );
    await mongoose.disconnect();
    return;
  }

  const now = new Date();

  // companies
  let i = 0;
  for (const [companyName, extra] of Object.entries(COMPANY_EXTRAS)) {
    i += 1;
    const { scene, ...fields } = extra;
    const r = await companies.updateOne(
      { companyName, isDemo: true },
      {
        $set: {
          ...fields,
          coverPhoto: img(SCENES[scene]),
          logo: img(SCENES[scene], 300, 300),
          phoneNumber: dramaPhone(i),
          updatedAt: now,
        },
      },
    );
    console.log(
      `  company ${r.matchedCount ? 'updated' : 'NOT FOUND'}  ${companyName}`,
    );
  }

  // agencies
  for (const [n, demo] of DEMO_AGENCIES.entries()) {
    const { scene, ...fields } = demo;
    if (await agencies.findOne({ name: demo.name })) {
      console.log(`  agency  exists   ${demo.name}`);
      continue;
    }
    await agencies.insertOne({
      ...fields,
      email: `info@${slug(demo.name)}.example.com`,
      phoneNumber: dramaPhone(100 + n),
      website: `https://${slug(demo.name)}.example.com`,
      logoUrl: img(SCENES[scene], 300, 300),
      bannerUrl: img(SCENES[scene]),
      status: 'approved',
      profileCompletionStatus: 'complete',
      profileCompletionPercentage: 100,
      isDemo: true,
      createdAt: now,
      updatedAt: now,
    });
    console.log(`  agency  added    ${demo.name}`);
  }

  // carers
  for (const [n, demo] of DEMO_CARERS.entries()) {
    const { photo, dbs, ...fields } = demo;
    if (await cares.findOne({ careName: demo.careName, isDemo: true })) {
      console.log(`  carer   exists   ${demo.careName}`);
      continue;
    }
    const location = await geocode(demo.postCode);
    const [firstName, ...rest] = demo.careName.split(' ');
    await cares.insertOne({
      ...fields,
      firstName,
      lastName: rest.join(' '),
      fullName: demo.careName,
      profilePicture: face(photo),
      email: `${slug(demo.careName)}@carers.example.com`,
      phoneNumber: dramaPhone(200 + n),
      country: 'United Kingdom',
      ...(location ? { location } : {}),
      rightToWorkInUk: true,
      // Marker only: there is no certificate file behind demo profiles.
      ...(dbs ? { dbsCertificate: 'demo-dbs-certificate' } : {}),
      isAvailable: true,
      isActive: true,
      isPremium: false,
      profileCompletionStatus: 'complete',
      profileCompletionPercentage: 100,
      isDemo: true,
      createdAt: new Date(now.getTime() + n), // keep the listed order
      updatedAt: now,
    });
    console.log(
      `  carer   added    ${demo.careName} (${demo.postCode})${location ? '' : ' NO LOCATION'}`,
    );
  }

  console.log('done');
  await mongoose.disconnect();
})().catch((err) => {
  console.error(err.message);
  process.exit(1);
});
