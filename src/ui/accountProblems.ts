import type { AccountProblem } from '../czech/bankAccountText';

/** What to do about an account that could not be read. */
export const ACCOUNT_PROBLEMS: Record<AccountProblem, string> = {
  unreadable: 'Tady má být jen číslo účtu, třeba 19-2000145399/0800, nebo IBAN. Jiný text smaž.',
  missingDash:
    'Mezi předčíslí a číslo účtu patří pomlčka, třeba 19-2000145399/0800. Jestli předčíslí nemáš, smaž mezeru.',
  prefixLong: 'Část před pomlčkou je moc dlouhá, má nejvýš 6 číslic.',
  numberLong: 'Číslo účtu je moc dlouhé, má nejvýš 10 číslic. Předčíslí odděl pomlčkou a kód banky lomítkem.',
  numberShort: 'Číslo účtu je moc krátké. Zkontroluj, jestli je tu celé.',
  missingBank: 'Chybí kód banky. Za číslo účtu dopiš lomítko a čtyři číslice, najdeš je ve svém bankovnictví.',
  bankLength: 'Kód banky za lomítkem má čtyři číslice.',
  unknownBank: 'Tenhle kód banky není v seznamu českých bank. Zkontroluj číslo účtu.',
  zero: 'Číslo účtu nemůžou být samé nuly.',
  prefixCheck: 'V části před pomlčkou je nejspíš překlep. Zkontroluj ji podle výpisu z banky.',
  numberCheck: 'V čísle účtu je nejspíš překlep. Zkontroluj ho podle výpisu z banky.',
  ibanShort: 'IBAN není celý. Český má CZ a za ním 22 číslic.',
  ibanLong: 'IBAN je moc dlouhý. Český má CZ a za ním 22 číslic.',
  ibanCheck: 'V IBANu je nejspíš překlep. Zkontroluj ho podle výpisu z banky.',
  ibanAccount: 'Číslo účtu v tomhle IBANu nesedí. Opiš sem radši číslo účtu s kódem banky.',
  foreign: 'Tohle je zahraniční účet. Zatím jde zadat jen český, jeho IBAN začíná CZ.',
};
