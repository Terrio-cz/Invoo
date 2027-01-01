/**
 * The tax office of each region, from the official list "ufo" valid on 2027-01-01
 * (https://mojedane.gov.cz/pmd/dokumentace/ciselniky/ukazka/ufo). A person belongs to the office of the region of
 * their permanent residence, § 13(1) of Act 280/2009 Sb.
 */
export const TAX_OFFICES = [
  { region: 'Hlavní město Praha', code: 451 },
  { region: 'Středočeský kraj', code: 452 },
  { region: 'Jihočeský kraj', code: 453 },
  { region: 'Plzeňský kraj', code: 454 },
  { region: 'Karlovarský kraj', code: 455 },
  { region: 'Ústecký kraj', code: 456 },
  { region: 'Liberecký kraj', code: 457 },
  { region: 'Královéhradecký kraj', code: 458 },
  { region: 'Pardubický kraj', code: 459 },
  { region: 'Kraj Vysočina', code: 460 },
  { region: 'Jihomoravský kraj', code: 461 },
  { region: 'Olomoucký kraj', code: 462 },
  { region: 'Moravskoslezský kraj', code: 463 },
  { region: 'Zlínský kraj', code: 464 },
] as const;

export type TaxOfficeCode = (typeof TAX_OFFICES)[number]['code'];
