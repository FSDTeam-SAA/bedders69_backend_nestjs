/**
 * Demo login accounts for every role, with linked data so each dashboard has
 * something to show: jobs, applications, staffing requests, enquiries,
 * products, services and paid orders.
 *
 * Every demo user has an email ending in @demo-bedders.test (a reserved test
 * domain, so no mail can ever be delivered). Everything is created through the
 * backend's own models/services, so passwords are hashed and defaults apply.
 *
 * Needs the compiled backend (`npm run build`, or a running `npm run start:dev`).
 *
 *   npm run seed:demo-accounts              -> (re)create all demo accounts + data,
 *                                              with a fresh password, written to
 *                                              DEMO_ACCOUNTS.md (git-ignored)
 *   npm run seed:demo-accounts -- --remove  -> delete every demo account and its data
 */
require('dotenv').config({ quiet: true });
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const { Types } = require('mongoose');
const { NestFactory } = require('@nestjs/core');
const { getModelToken } = require('@nestjs/mongoose');

const DIST = path.join(__dirname, '..', 'dist');
const { AppModule } = require(path.join(DIST, 'app.module'));
const { AuthService } = require(path.join(DIST, 'app/module/auth/auth.service'));
const { CompanyService } = require(path.join(DIST, 'app/module/company/company.service'));
const { JobApplicationService } = require(
  path.join(DIST, 'app/module/job-application/job-application.service'),
);

const DOMAIN = 'demo-bedders.test';
const REMOVE = process.argv.includes('--remove');
const OUT_FILE = path.join(__dirname, '..', 'DEMO_ACCOUNTS.md');
const email = (local) => `${local}@${DOMAIN}`;

const img = (id, w = 1200, h = 700) =>
  `https://images.unsplash.com/photo-${id}?auto=format&fit=crop&w=${w}&h=${h}&q=80`;

// ---------------------------------------------------------------- accounts
const ACCOUNTS = {
  admin: { local: 'admin', fullName: 'Demo Admin', role: 'admin' },
  companyA: {
    local: 'company', fullName: 'Oakfield Care Services (Demo)', role: 'care_company',
    phoneNumber: '0121 496 0101', address: '12 Colmore Row, Birmingham', postCode: 'B3 2BJ',
  },
  companyB: {
    local: 'company2', fullName: 'Riverside Home Care (Demo)', role: 'care_company',
    phoneNumber: '0161 496 0202', address: '45 Deansgate, Manchester', postCode: 'M3 2BW',
  },
  companyPending: {
    local: 'company-pending', fullName: 'Hilltop Nursing Home (Demo)', role: 'care_company',
    phoneNumber: '0113 496 0303', address: '8 Park Row, Leeds', postCode: 'LS1 5HD', pending: true,
  },
  agency: {
    local: 'agency', fullName: 'Northstar Care Recruitment (Demo)', role: 'agency',
    phoneNumber: '020 7946 0404', address: '20 Fenchurch Street, London', postCode: 'EC3M 3BY',
  },
  carerA: {
    local: 'carer', fullName: 'Amelia Hughes', role: 'carer',
    phoneNumber: '07700 900101', address: 'Edgbaston, Birmingham', postCode: 'B15 2TT',
  },
  carerB: {
    local: 'carer2', fullName: 'Daniel Okafor', role: 'carer',
    phoneNumber: '07700 900202', address: 'Salford, Manchester', postCode: 'M5 4WT',
  },
  supplier: {
    local: 'supplier', fullName: 'CareKit Supplies (Demo)', role: 'supplier',
    phoneNumber: '0117 496 0505', address: '3 Temple Way, Bristol', postCode: 'BS1 6HG',
  },
  serviceProvider: {
    local: 'service', fullName: 'SafeSteps Training (Demo)', role: 'service_provider',
    phoneNumber: '0115 496 0606', address: '10 Market Square, Nottingham', postCode: 'NG1 2DP',
  },
  family: {
    local: 'family', fullName: 'Sarah Bennett', role: 'family',
    phoneNumber: '07700 900303', address: 'Harborne, Birmingham', postCode: 'B17 9QS',
  },
};

async function main() {
  const app = await NestFactory.createApplicationContext(AppModule, { logger: ['error'] });
  const M = (name) => app.get(getModelToken(name));
  const User = M('User');
  const models = {
    Company: M('Company'),
    Agency: M('Agency'),
    Care: M('Care'),
    ProductSupplier: M('ProductSupplier'),
    ServiceProvider: M('ServiceProvider'),
    Service: M('Service'),
    Product: M('Product'),
    ProductCategory: M('ProductCategory'),
    Job: M('Job'),
    JobApplication: M('JobApplication'),
    ContactRequest: M('ContactRequest'),
    Order: M('Order'),
    NotificationLog: M('NotificationLog'),
  };

  try {
    await removeDemoData(User, models);
    if (REMOVE) {
      if (fs.existsSync(OUT_FILE)) fs.unlinkSync(OUT_FILE);
      console.log('Demo accounts and their data removed.');
      return;
    }

    const password = `Demo-${crypto.randomBytes(6).toString('base64url')}9!`;
    const auth = app.get(AuthService);
    const companyService = app.get(CompanyService);
    const applications = app.get(JobApplicationService);

    // ---- users (admin directly: public sign-up refuses the admin role)
    const U = {};
    for (const [key, a] of Object.entries(ACCOUNTS)) {
      const base = {
        fullName: a.fullName,
        email: email(a.local),
        password,
        role: a.role,
        phoneNumber: a.phoneNumber,
        address: a.address,
        postCode: a.postCode,
        country: 'United Kingdom',
      };
      if (a.role === 'admin') {
        U[key] = await User.create({ ...base, status: 'active' });
      } else {
        const created = await auth.register(base);
        U[key] = await User.findById(created.id || created._id);
      }
      U[key].status = a.pending ? 'pending' : 'active';
      await U[key].save();
    }
    const id = (key) => U[key]._id;

    // ---- care companies (profile created by register; fill it in + approve)
    const companyDetails = {
      companyA: {
        tradingName: 'Oakfield Care', cqcRegistrationNumber: '1-000000001', registerNumber: '09000001',
        about: 'Home care team supporting older adults across Birmingham with daily visits, personal care and companionship.',
        serviceOffered: ['Home Care', 'Dementia Care', 'Respite Care'], coverageRegions: ['Birmingham', 'Solihull'],
        serviceHours: 'Mon–Sun, 7am–10pm', founded: '2014', staffCount: '60', cqcRating: 'Good',
        websiteLink: 'https://www.example.com', coverPhoto: img('1576765608535-5f04d1e3f289'),
      },
      companyB: {
        tradingName: 'Riverside Care', cqcRegistrationNumber: '1-000000002', registerNumber: '09000002',
        about: 'Live-in and visiting care across Greater Manchester, with a specialist team for complex needs.',
        serviceOffered: ['Live-in Care', 'Complex Care'], coverageRegions: ['Manchester', 'Salford'],
        serviceHours: '24/7', founded: '2017', staffCount: '35', cqcRating: 'Outstanding',
        websiteLink: 'https://www.example.com', coverPhoto: img('1581056771107-24ca5f033842'),
      },
      companyPending: {
        tradingName: 'Hilltop Nursing', cqcRegistrationNumber: '1-000000003', registerNumber: '09000003',
        about: 'Nursing home in Leeds, waiting for admin approval (use it to test the Approvals page).',
        organizationType: 'nursing_home',
      },
    };
    for (const [key, extra] of Object.entries(companyDetails)) {
      const pending = !!ACCOUNTS[key].pending;
      const doc = await models.Company.findOne({ userId: id(key) });
      Object.assign(doc, extra, {
        postCode: ACCOUNTS[key].postCode,
        status: pending ? 'pending' : 'approved',
        profileCompletionStatus: 'complete',
        profileCompletionPercentage: 100,
      });
      await doc.save();
    }

    // ---- agency
    await models.Agency.findOneAndUpdate(
      { userId: id('agency') },
      {
        registerNumber: '09000004',
        website: 'https://www.example.com',
        discription: 'Supplies vetted carers and support workers to care homes and home care providers across London and the South East.',
        specialisations: ['Healthcare Assistants', 'Support Workers', 'Night Care'],
        bannerUrl: img('1521737711867-e3b97375f902'),
        status: 'approved',
        profileCompletionStatus: 'complete',
        profileCompletionPercentage: 100,
      },
    );

    // ---- carers
    const carerDetails = {
      carerA: {
        gender: 'female', region: 'West Midlands', yearsOfExperience: 6, rightToWorkInUk: true,
        hasDrivingLicense: true, hasVehicle: true, isAvailable: true, isActive: true,
        professionalSummary: 'Experienced senior carer with a background in dementia and end-of-life care.',
        skills: ['Personal Care', 'Medication Administration', 'Dementia Care'],
        specialisms: ['Dementia', 'Palliative Care'], preferredWorkType: ['Full-time'], preferredShift: ['Day'],
        currentAvailability: 'Immediately', maximumTravelDistance: '15 miles', profileViews: 24,
      },
      carerB: {
        gender: 'male', region: 'North West', yearsOfExperience: 2, rightToWorkInUk: true,
        hasDrivingLicense: false, hasVehicle: false, isAvailable: true, isActive: true,
        professionalSummary: 'Support worker experienced with learning disabilities and community outreach.',
        skills: ['Personal Care', 'Mobility Support', 'Companionship'],
        specialisms: ['Learning Disabilities'], preferredWorkType: ['Part-time'], preferredShift: ['Night'],
        currentAvailability: 'Within 2 weeks', maximumTravelDistance: '10 miles', profileViews: 9,
      },
    };
    for (const [key, extra] of Object.entries(carerDetails)) {
      await models.Care.findOneAndUpdate(
        { userId: id(key) },
        { ...extra, profileCompletionStatus: 'complete', profileCompletionPercentage: 100 },
      );
    }

    // ---- supplier profile, categories, products
    await models.ProductSupplier.create({
      userId: id('supplier'), name: ACCOUNTS.supplier.fullName, email: email('supplier'),
      phoneNumber: ACCOUNTS.supplier.phoneNumber, storeName: 'CareKit Supplies',
      description: 'Mobility aids, daily-living equipment and PPE for care homes and families.',
      websiteLink: 'https://www.example.com', country: 'United Kingdom', address: ACCOUNTS.supplier.address,
      postCode: ACCOUNTS.supplier.postCode, location: { latitude: 51.4545, longitude: -2.5879 },
      status: 'approved', profileCompletionStatus: 'complete', profileCompletionPercentage: 100,
    });
    const [mobility, ppe] = await models.ProductCategory.create([
      { categoryName: 'Mobility Aids', description: 'Walking frames, wheelchairs and transfer aids', status: 'active', supplierId: id('supplier') },
      { categoryName: 'PPE & Hygiene', description: 'Gloves, aprons and hand hygiene', status: 'active', supplierId: id('supplier') },
    ]);
    const products = await models.Product.create([
      { supplierId: id('supplier'), categoryId: mobility._id, productName: 'Folding Walking Frame', description: 'Lightweight aluminium frame with height adjustment.', status: 'active', quantity: 25, price: 34.99, photo: [] },
      { supplierId: id('supplier'), categoryId: mobility._id, productName: 'Transfer Board', description: 'Smooth board for bed-to-chair transfers, up to 150 kg.', status: 'active', quantity: 12, price: 49.5, photo: [] },
      { supplierId: id('supplier'), categoryId: ppe._id, productName: 'Nitrile Gloves (box of 100)', description: 'Powder-free, medium.', status: 'active', quantity: 200, price: 8.99, photo: [] },
      { supplierId: id('supplier'), categoryId: ppe._id, productName: 'Hand Sanitiser 500ml', description: '70% alcohol gel with pump.', status: 'active', quantity: 80, price: 4.5, photo: [] },
    ]);

    // ---- paid orders from the family account (no real payment involved)
    const orderSpecs = [
      { items: [[0, 1], [2, 2]], fulfillmentStatus: 'delivered', daysAgo: 40, shippingOption: 'standard', shippingCost: 5 },
      { items: [[1, 1]], fulfillmentStatus: 'shipped', daysAgo: 6, shippingOption: 'express', shippingCost: 10 },
      { items: [[3, 4]], fulfillmentStatus: 'processing', daysAgo: 1, shippingOption: 'standard', shippingCost: 5 },
    ];
    const feePct = Number(process.env.PLATFORM_FEE_PERCENT || 0);
    for (const [i, spec] of orderSpecs.entries()) {
      const items = spec.items.map(([p, qty]) => ({
        itemId: products[p]._id, source: 'product', title: products[p].productName,
        image: '', unitPrice: products[p].price, quantity: qty,
      }));
      const subtotal = round2(items.reduce((s, l) => s + l.unitPrice * l.quantity, 0));
      const total = round2(subtotal + spec.shippingCost);
      const when = new Date(Date.now() - spec.daysAgo * 864e5);
      await models.Order.create({
        orderNumber: `DEMO-${Date.now().toString(36).toUpperCase()}${i}`,
        checkoutGroupId: `demo-${crypto.randomUUID()}`,
        buyer: id('family'), supplier: id('supplier'), items, subtotal,
        shippingCost: spec.shippingCost, discount: 0, total,
        platformFee: round2((total * feePct) / 100), currency: 'GBP',
        shippingOption: spec.shippingOption, shippingName: ACCOUNTS.family.fullName,
        shippingAddress: `${ACCOUNTS.family.address}, ${ACCOUNTS.family.postCode}`,
        paymentStatus: 'paid', fulfillmentStatus: spec.fulfillmentStatus, paidAt: when,
        createdAt: when, updatedAt: when,
      });
    }

    // ---- service provider profile + services
    await models.ServiceProvider.create({
      userId: id('serviceProvider'), name: ACCOUNTS.serviceProvider.fullName, email: email('service'),
      phoneNumber: ACCOUNTS.serviceProvider.phoneNumber, companyName: 'SafeSteps Training',
      bussinessDescription: 'Accredited care-sector training: moving & handling, first aid and medication awareness.',
      websiteLink: 'https://www.example.com', serviceCoverArea: 'East Midlands',
      bussinessResgistrationNumber: '09000005', location: { latitude: 52.9536, longitude: -1.1505 },
      status: 'approved', profileCompletionStatus: 'complete', profileCompletionPercentage: 100,
    });
    await models.Service.create([
      { serviceName: 'Moving & Handling Training', description: 'Half-day practical course for up to 12 staff.', price: 450, duration: 4, location: true, status: 'active', serviceProviderId: id('serviceProvider') },
      { serviceName: 'Emergency First Aid at Work', description: 'One-day HSE-compliant course.', price: 690, duration: 8, location: true, status: 'active', serviceProviderId: id('serviceProvider') },
      { serviceName: 'Medication Awareness (online)', description: 'Self-paced e-learning with certificate.', price: 25, duration: 2, location: false, status: 'active', serviceProviderId: id('serviceProvider') },
    ]);

    // ---- jobs (approved + published, one waiting for admin approval)
    const now = Date.now();
    const jobSpecs = [
      { org: 'companyA', title: 'Senior Care Assistant', city: 'Birmingham', postCode: 'B3 2BJ', jobType: 'full_time', salaryMin: 25000, salaryMax: 28500, skills: ['Personal Care', 'Medication Administration'], exp: 2, urgent: true },
      { org: 'companyA', title: 'Night Support Worker', city: 'Solihull', postCode: 'B91 3QB', jobType: 'part_time', salaryMin: 21000, salaryMax: 23000, skills: ['Night Care', 'Companionship'], exp: 1 },
      { org: 'companyA', title: 'Dementia Care Lead', city: 'Birmingham', postCode: 'B15 2TT', jobType: 'permanent', salaryMin: 30000, salaryMax: 34000, skills: ['Dementia Care', 'Team Leadership'], exp: 4 },
      { org: 'companyB', title: 'Live-in Carer', city: 'Manchester', postCode: 'M3 2BW', jobType: 'contract', salaryMin: 32000, salaryMax: 36000, skills: ['Live-in Care', 'Personal Care'], exp: 2 },
      { org: 'companyA', title: 'Care Coordinator', city: 'Birmingham', postCode: 'B3 2BJ', jobType: 'full_time', salaryMin: 27000, salaryMax: 30000, skills: ['Scheduling', 'Communication'], exp: 3, pending: true },
    ];
    const jobs = [];
    for (const [i, j] of jobSpecs.entries()) {
      const publishedAt = new Date(now - (i + 1) * 2 * 864e5);
      jobs.push(
        await models.Job.create({
          organizationUserId: id(j.org), title: j.title,
          description: `${j.title} needed to join our team in ${j.city}. Full training, paid DBS and flexible rotas.`,
          location: j.city, city: j.city, postCode: j.postCode, jobType: j.jobType,
          salaryMin: j.salaryMin, salaryMax: j.salaryMax, salaryCurrency: 'GBP',
          requiredSkills: j.skills, requiredExperience: j.exp,
          requirements: ['Right to work in the UK', 'Enhanced DBS (or willing to apply)'],
          benefits: ['Paid training', '28 days holiday', 'Pension'], department: 'Care',
          isUrgentHire: !!j.urgent, status: j.pending ? 'pending_approval' : 'approved',
          isPublished: !j.pending, publishedAt: j.pending ? undefined : publishedAt,
          closesAt: new Date(now + 30 * 864e5),
        }),
      );
    }

    // ---- applications (through the real service)
    const apply = async (carer, job, coverLetter, extra) =>
      applications.applyToJob(String(id(carer)), String(job._id), coverLetter, extra);
    const app1 = await apply('carerA', jobs[0], 'I have six years of senior care experience and can start straight away.', { expectedSalary: '£27,000', availableFrom: new Date(now + 7 * 864e5).toISOString() });
    await apply('carerA', jobs[2], 'Dementia care is my specialism and I have led small teams.', { expectedSalary: '£32,000' });
    const app3 = await apply('carerB', jobs[1], 'Night shifts suit me well and I live nearby.', { expectedSalary: '£11.50/hour' });
    await apply('carerB', jobs[3], 'I would like to move into live-in care.', {});
    await models.JobApplication.updateOne({ _id: app1._id || app1.id }, { status: 'interview' });
    await models.JobApplication.updateOne({ _id: app3._id || app3.id }, { status: 'shortlisted' });

    // ---- contact requests (through the real service): recipient = target user
    const contact = (from, to, dto) =>
      companyService.createContactRequest(String(id(from)), { targetUserId: String(id(to)), ...dto });
    await contact('companyA', 'agency', { category: 'Healthcare Assistant', message: 'We need 3 healthcare assistants for weekend day shifts in Birmingham, starting next month.' });
    await contact('companyB', 'agency', { category: 'Support Worker', message: 'Looking for 2 night support workers in Salford for a 6-week cover.', status: 'Accepted' });
    await contact('companyA', 'serviceProvider', { category: 'Moving & Handling Training', message: 'Can you run moving & handling training for 10 staff at our Birmingham office?' });
    await contact('companyB', 'serviceProvider', { category: 'First Aid', message: 'We need first aid refreshers for our live-in team in March.' });
    await contact('family', 'companyA', { category: 'Home Care', message: 'My mother needs a morning visit each day in Harborne. Do you cover this area?' });
    await contact('agency', 'carerA', { category: 'Agency', message: 'We have weekend shifts near Edgbaston that match your profile. Interested?' });

    writeCredentials(password);
    console.log(`Demo accounts created. Logins written to ${OUT_FILE}`);
  } finally {
    await app.close();
  }
}

async function removeDemoData(User, m) {
  const demoEmail = new RegExp('@' + DOMAIN.replace('.', '\\.') + '$');
  await m.NotificationLog.deleteMany({ recipientEmail: demoEmail });
  const users = await User.find({ email: demoEmail }).select('_id').lean();
  const ids = users.map((u) => u._id);
  if (!ids.length) return;
  const jobIds = (await m.Job.find({ organizationUserId: { $in: ids } }).select('_id').lean()).map((j) => j._id);
  await Promise.all([
    m.Company.deleteMany({ userId: { $in: ids } }),
    m.Agency.deleteMany({ userId: { $in: ids } }),
    m.Care.deleteMany({ userId: { $in: ids } }),
    m.ProductSupplier.deleteMany({ userId: { $in: ids } }),
    m.ServiceProvider.deleteMany({ userId: { $in: ids } }),
    m.Service.deleteMany({ serviceProviderId: { $in: ids } }),
    m.Product.deleteMany({ supplierId: { $in: ids } }),
    m.ProductCategory.deleteMany({ supplierId: { $in: ids } }),
    m.JobApplication.deleteMany({ $or: [{ carerUserId: { $in: ids } }, { organizationUserId: { $in: ids } }, { jobId: { $in: jobIds } }] }),
    m.Job.deleteMany({ _id: { $in: jobIds } }),
    m.ContactRequest.deleteMany({ userId: { $in: ids } }),
    m.Order.deleteMany({ $or: [{ buyer: { $in: ids } }, { supplier: { $in: ids } }] }),
  ]);
  await User.deleteMany({ _id: { $in: ids } });
}

function writeCredentials(password) {
  const row = (label, key, where) => `| ${label} | \`${email(ACCOUNTS[key].local)}\` | ${where} |`;
  const md = `# Demo accounts (local testing only)

Created by \`npm run seed:demo-accounts\` on ${new Date().toISOString().slice(0, 10)}.
Every account uses the same password:

    ${password}

Re-running the seed creates a new password and rebuilds all demo data.
Remove everything with \`npm run seed:demo-accounts -- --remove\`.
**Do not commit this file** (it is in .gitignore).

| Role | Email | Log in at |
|---|---|---|
${row('Admin', 'admin', 'Admin panel (bedders-admin)')}
${row('Care company (approved, has jobs + applicants)', 'companyA', 'Website → /login')}
${row('Care company 2 (approved)', 'companyB', 'Website → /login')}
${row('Care company (pending approval)', 'companyPending', 'Website → /login')}
${row('Recruitment agency (staffing requests)', 'agency', 'Website → /login')}
${row('Carer (2 applications, 1 interview)', 'carerA', 'Website → /login')}
${row('Carer 2', 'carerB', 'Website → /login')}
${row('Family (has 3 orders)', 'family', 'Website → /login')}
${row('Product supplier (products, orders, payments)', 'supplier', 'Supplier dashboard → /login')}
${row('Service provider (services)', 'serviceProvider', 'Supplier dashboard → /login')}
`;
  fs.writeFileSync(OUT_FILE, md);
}

function round2(n) {
  return Math.round(n * 100) / 100;
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
