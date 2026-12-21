/**
 * Copies a company's old "registerNumber" into the new "cqcRegistrationNumber"
 * field when it already has the CQC ID shape (1-101234567).
 * Dry run by default; pass --apply to write.
 *
 *   npm run backfill:cqc-numbers
 *   npm run backfill:cqc-numbers -- --apply
 */
require('dotenv').config();
const mongoose = require('mongoose');

const APPLY = process.argv.includes('--apply');
const CQC = /^1-\d{6,12}$/;

(async () => {
  await mongoose.connect(process.env.MONGO_URI);
  const companies = mongoose.connection.db.collection('companies');
  const rows = await companies
    .find({ $or: [{ cqcRegistrationNumber: { $exists: false } }, { cqcRegistrationNumber: '' }] })
    .project({ companyName: 1, registerNumber: 1 })
    .toArray();

  let matched = 0;
  for (const c of rows) {
    const reg = String(c.registerNumber || '').replace(/\s+/g, '');
    if (!CQC.test(reg)) continue;
    matched += 1;
    console.log(`  ${APPLY ? 'set' : 'would set'}  ${c.companyName}: ${reg}`);
    if (APPLY) {
      await companies.updateOne({ _id: c._id }, { $set: { cqcRegistrationNumber: reg } });
    }
  }
  console.log(
    `${rows.length} companies without a CQC number; ${matched} have a CQC-shaped registerNumber${APPLY ? ' (updated)' : ' (dry run)'}`,
  );
  console.log(
    'registerNumber values seen:',
    [...new Set(rows.map((c) => c.registerNumber).filter(Boolean))].slice(0, 15),
  );
  await mongoose.disconnect();
})().catch((err) => {
  console.error(err.message);
  process.exit(1);
});
