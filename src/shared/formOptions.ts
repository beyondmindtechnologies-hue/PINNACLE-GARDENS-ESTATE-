export interface BudgetOption {
  label: string;
  min: number;
  max: number;
}

export function getTodayIso(): string {
  return new Date().toISOString().slice(0, 10);
}

export const HOUSE_TYPE_OPTIONS = [
  'Detached House',
  'Semi-Detached House',
  'Terrace House',
  'Duplex',
  'Apartment',
  'Bungalow',
  'Other',
] as const;

export const LAND_TYPE_OPTIONS = [
  'Residential Land',
  'Commercial Land',
  'Mixed-Use Land',
  'Other',
] as const;

export const COMMERCIAL_TYPE_OPTIONS = [
  'Commercial Building',
  'Mixed-Use Space',
  'Office Suite',
  'Other',
] as const;

export const ESTATE_PHASE_OPTIONS = [
  'Phase 1',
  'Phase 2',
  'Phase 3',
  'Other',
] as const;

export const LAND_SIZE_OPTIONS = [
  '300 sqm',
  '450 sqm',
  '600 sqm',
  '900 sqm',
] as const;

export const BEDROOM_OPTIONS = [
  { label: '1 Bedroom', value: '1' },
  { label: '2 Bedrooms', value: '2' },
  { label: '3 Bedrooms', value: '3' },
  { label: '4 Bedrooms', value: '4' },
  { label: '5 Bedrooms', value: '5' },
  { label: '6+ Bedrooms', value: '6' },
] as const;

export const BATHROOM_OPTIONS = [
  { label: '1 Bathroom', value: '1' },
  { label: '2 Bathrooms', value: '2' },
  { label: '3 Bathrooms', value: '3' },
  { label: '4 Bathrooms', value: '4' },
  { label: '5 Bathrooms', value: '5' },
  { label: '6+ Bathrooms', value: '6' },
] as const;

export const OCCUPANT_OPTIONS = [
  { label: '1 Person', value: '1' },
  { label: '2 People', value: '2' },
  { label: '3 People', value: '3' },
  { label: '4 People', value: '4' },
  { label: '5 People', value: '5' },
  { label: '6+ People', value: '6' },
] as const;

export const OCCUPATION_OPTIONS = [
  'Employed (Private Sector)',
  'Civil Servant / Public Sector',
  'Business Owner / Entrepreneur',
  'Self-Employed / Freelancer',
  'Professional (Doctor, Lawyer, Engineer, etc.)',
  'Corporate Executive',
  'Investor / Diaspora',
  'Retired',
  'Student',
  'Other',
] as const;

export const RENTAL_DURATION_OPTIONS = [
  '6 Months',
  '1 Year',
  '2 Years',
  '3 Years',
  '4 Years',
  'Other',
] as const;

export const HOUSE_BUDGET_OPTIONS: BudgetOption[] = [
  { label: '₦30 million – ₦80 million', min: 30_000_000, max: 80_000_000 },
  { label: '₦80 million – ₦150 million', min: 80_000_000, max: 150_000_000 },
  { label: '₦150 million – ₦200 million', min: 150_000_000, max: 200_000_000 },
  { label: '₦200 million and above', min: 200_000_000, max: 1_000_000_000 },
];

export const LAND_BUDGET_OPTIONS: BudgetOption[] = [
  { label: '₦3.5 million – ₦16.5 million', min: 3_500_000, max: 16_500_000 },
  { label: '₦16.5 million – ₦35 million', min: 16_500_000, max: 35_000_000 },
  { label: '₦35 million – ₦100 million', min: 35_000_000, max: 100_000_000 },
  { label: '₦100 million and above', min: 100_000_000, max: 500_000_000 },
];

export const RENTAL_BUDGET_OPTIONS: BudgetOption[] = [
  { label: 'Under ₦2 million / year', min: 500_000, max: 2_000_000 },
  { label: '₦2 million – ₦4 million / year', min: 2_000_000, max: 4_000_000 },
  { label: '₦4 million – ₦6 million / year', min: 4_000_000, max: 6_000_000 },
  { label: '₦6 million – ₦10 million / year', min: 6_000_000, max: 10_000_000 },
  { label: '₦10 million and above / year', min: 10_000_000, max: 50_000_000 },
];

export const LOCATION_OPTIONS = [
  'Ikeja, Lagos',
  'Ikeja GRA',
  'Opebi, Ikeja',
  'Alausa, Ikeja',
  'Other',
] as const;

export const CONSULTATION_TYPE_OPTIONS = [
  'Property Purchase',
  'Land Acquisition',
  'Investment',
  'Rental',
  'Property Information',
  'General Enquiry',
] as const;

export function getBudgetOptionsForCategory(category: string): BudgetOption[] {
  if (category === 'Land') return LAND_BUDGET_OPTIONS;
  if (category === 'Rental') return RENTAL_BUDGET_OPTIONS;
  return HOUSE_BUDGET_OPTIONS;
}

export function findMatchingBudgetLabel(price: number | undefined, options: BudgetOption[]): string {
  if (!price || !Number.isFinite(price)) return '';
  const exact = options.find((o) => price >= o.min && price <= o.max);
  if (exact) return exact.label;
  if (price > options[options.length - 1].max) return options[options.length - 1].label;
  if (price < options[0].min) return options[0].label;
  return '';
}

export function parseBudgetRange(label: string, options: BudgetOption[]): BudgetOption | null {
  return options.find((o) => o.label === label) || null;
}

export function getPropertyTypeOptions(category: string): readonly string[] {
  if (category === 'Land') return LAND_TYPE_OPTIONS;
  if (category === 'House' || category === 'Apartment') return HOUSE_TYPE_OPTIONS;
  return COMMERCIAL_TYPE_OPTIONS;
}

export function matchHouseTypeOption(rawType: string | undefined, category: string): string {
  const options = getPropertyTypeOptions(category);
  if (!rawType) return '';
  const found = options.find((o) => o.toLowerCase() === rawType.toLowerCase());
  if (found) return found;
  if (/detached duplex/i.test(rawType) || /duplex/i.test(rawType)) {
    return options.includes('Duplex') ? 'Duplex' : options[0];
  }
  if (/semi-detached/i.test(rawType)) {
    return options.includes('Semi-Detached House') ? 'Semi-Detached House' : options[0];
  }
  if (/terrace/i.test(rawType)) {
    return options.includes('Terrace House') ? 'Terrace House' : options[0];
  }
  return '';
}
