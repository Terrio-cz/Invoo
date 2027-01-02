// Apart from texts.ts: that one is part of the first load, these are needed only with the income summary's own code.

export const TAX_RETURN_TITLE = 'Předvyplněné daňové přiznání';

export const TAX_RETURN_WHO =
  'Pro OSVČ (živnostníka nebo jinou samostatnou činnost) s výdaji procentem a jednou sazbou. Není pro paušální daň ' +
  'ani pro firmu, třeba s.r.o.';

export const TAX_RETURN_PREFILL_ONLY =
  'Je to jen předvyplnění z faktur v Invoo. Přiznání zkontroluješ, doplníš a podáš ty.';

export const TAX_RETURN_REGION_HINT = 'Nemáš v Česku trvalý pobyt? Vyber kraj, kde se převážně zdržuješ.';

export const TAX_RETURN_REGION_MISSING = 'Vyber kraj, podle něj se pozná tvůj finanční úřad.';

export const TAX_RETURN_VAT_PAYER = 'U faktur s DPH je v souboru částka bez DPH.';

/** Opens the portal's dialog for loading a file. */
export const TAX_RETURN_PORTAL_URL = 'https://mojedane.gov.cz/pmd/epo/formulare?nacteni=1';

/** The cases the file does not cover, for the return of `year`. */
export const taxReturnMore = (year: number): string[] => [
  `Přiznání za rok ${year} už máš podané? Dokud běží lhůta pro podání, nech v řádku 03 Řádné a přidej Opravné. ` +
    'Po lhůtě vyber Dodatečné, doplň datum, kdy se na změnu přišlo, poslední známou daň (řádek 78) a důvody.',
  `Byly v přiznání za rok ${year - 1} skutečné výdaje? Když za rok ${year} přecházíš na výdaje procentem, uprav ` +
    `přiznání za rok ${year - 1} dodatečným přiznáním.`,
  'Podává za tebe přiznání daňový poradce? V řádku 05 vyber Ano.',
  'Máš z podnikání i příjmy, které v Invoo nejsou? V příloze č. 1 uprav příjmy i výdaje.',
];

export const taxReturnStarted = (fileName: string): string =>
  `Soubor se stahuje jako ${fileName}. Teď ho nahraj na MOJE daně.`;
