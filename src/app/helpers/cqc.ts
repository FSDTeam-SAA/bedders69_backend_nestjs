/**
 * CQC (Care Quality Commission) helpers.
 *
 * CQC IDs look like "1-101634206": the digit 1, a dash, then digits. Both
 * provider and location IDs share this shape, so public links point at the
 * CQC search page, which finds either kind.
 */

export const ORGANIZATION_TYPES = [
  'care_company',
  'care_home',
  'nursing_home',
] as const;

export type OrganizationType = (typeof ORGANIZATION_TYPES)[number];

export const ORGANIZATION_TYPE_LABELS: Record<OrganizationType, string> = {
  care_company: 'Care Company',
  care_home: 'Care Home',
  nursing_home: 'Nursing Home',
};

export const CQC_NUMBER_PATTERN = /^1-\d{6,12}$/;

export const CQC_NUMBER_MESSAGE =
  'CQC registration number must look like 1-101234567 (the digit 1, a dash, then 6–12 digits)';

/** " 1 - 101 234 567 " -> "1-101234567"; returns "" for empty input. */
export const normalizeCqcNumber = (value?: unknown): string =>
  typeof value === 'string' ? value.replace(/\s+/g, '').trim() : '';

export const isValidCqcNumber = (value?: unknown): boolean =>
  CQC_NUMBER_PATTERN.test(normalizeCqcNumber(value));

export const isOrganizationType = (value: unknown): value is OrganizationType =>
  typeof value === 'string' &&
  (ORGANIZATION_TYPES as readonly string[]).includes(value);

export const cqcPublicUrl = (cqcNumber: string): string =>
  `https://www.cqc.org.uk/search/all?query=${encodeURIComponent(cqcNumber)}`;
