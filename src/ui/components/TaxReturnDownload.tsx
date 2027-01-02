import { useRef, useState } from 'react';
import type { IncomeSummary } from '../../domain/incomeSummary';
import { isCreditNote } from '../../domain/invoice';
import type { LumpSumRate } from '../../domain/lumpSum';
import { formatCzk, formatCzkRound } from '../../domain/money';
import { TAX_OFFICES, type TaxOfficeCode } from '../../domain/taxOffice';
import { taxReturn } from '../../domain/taxReturn';
import { taxReturnFigures } from '../../domain/taxReturnFigures';
import { downloadText } from '../../storage/backupFile';
import { documentCount } from '../czechPlural';
import {
  TAX_RETURN_PORTAL_URL,
  TAX_RETURN_PREFILL_ONLY,
  TAX_RETURN_REGION_HINT,
  TAX_RETURN_REGION_MISSING,
  TAX_RETURN_TITLE,
  TAX_RETURN_VAT_PAYER,
  TAX_RETURN_WHO,
  taxReturnMore,
  taxReturnStarted,
} from '../taxReturnText';
import { INCOME_ALL_SUPPLIERS, INCOME_UNSAVED_PROFILE } from '../texts';
import { Field } from './Field';
import { IconDownload } from './Icons';
import { useToast } from './Toast';
import './taxReturnDownload.css';

interface TaxReturnDownloadProps {
  summary: IncomeSummary;
  rate: LumpSumRate;
  /** False when the own IČO is only taken from the newest invoice. */
  profileSaved: boolean;
}

/** What the user has to know before the file leaves: none of it blocks the download. */
function notices({ counted, undated, otherSupplier, allSuppliers }: IncomeSummary, profileSaved: boolean): string[] {
  const left = (what: string, { entries, cents }: IncomeSummary['undated']) => {
    const documents = entries.map(({ invoice }) => invoice);
    const credits = documents.filter(isCreditNote).length;
    const named = credits === 0 ? 'Faktury' : credits === documents.length ? 'Dobropisy' : 'Faktury a dobropisy';
    return `${named} ${what} nejsou v souboru (${documentCount(documents)}, ${formatCzk(cents)}).`;
  };
  // A refund has its own date; any other credit note takes the one of its invoice.
  const refundUndated = undated.entries.some(({ invoice }) => invoice.creditOf?.refund);
  return [
    undated.entries.length > 0 &&
      `${left('bez data úhrady', undated)} Datum doplníš v detailu faktury${refundUndated ? ', u vrácených peněz v detailu dobropisu' : ''}.`,
    otherSupplier.entries.length > 0 && left('s jiným IČO dodavatele', otherSupplier),
    allSuppliers && INCOME_ALL_SUPPLIERS,
    !allSuppliers && !profileSaved && INCOME_UNSAVED_PROFILE,
    counted.entries.some(({ invoice }) => invoice.supplier.vatPayer) && TAX_RETURN_VAT_PAYER,
  ].filter((notice) => typeof notice === 'string');
}

/** The prefilled income tax return of the year as a file for the tax portal, or why there is none. */
export function TaxReturnDownload({ summary, rate, profileSaved }: TaxReturnDownloadProps) {
  const toast = useToast();
  const select = useRef<HTMLSelectElement>(null);
  // Never stored: where a person lives is nothing Invoo needs to keep.
  const [region, setRegion] = useState<TaxOfficeCode | null>(null);
  const [missing, setMissing] = useState(false);
  const figures = taxReturnFigures(summary, rate);
  const before = figures.ok ? notices(summary, profileSaved) : [];

  const download = () => {
    if (region === null) {
      setMissing(true);
      select.current?.focus();
      return;
    }
    const file = taxReturn(summary, rate, region);
    if (!file.ok) return;
    downloadText(file.xml, file.fileName, 'application/xml;charset=utf-8');
    toast(taxReturnStarted(file.fileName));
  };

  return (
    <div className="tax-return">
      <h3 className="yearly__subtitle">{TAX_RETURN_TITLE}</h3>
      <p>{TAX_RETURN_WHO}</p>
      {!figures.ok ? (
        <p>{figures.problem}</p>
      ) : (
        <>
          <p className="field__hint">V souboru, na celé koruny:</p>
          <dl className="income-report__figures">
            <div>
              <dt>Příjmy</dt>
              <dd>{formatCzkRound(figures.lines.income * 100)}</dd>
            </div>
            <div>
              <dt>Výdaje paušálem {rate} %</dt>
              <dd>{formatCzkRound(figures.lines.expenses * 100)}</dd>
            </div>
            <div>
              <dt>Rozdíl</dt>
              <dd>{formatCzkRound(figures.lines.difference * 100)}</dd>
            </div>
          </dl>
          {before.length > 0 && (
            <div>
              <h4>Než soubor stáhneš</h4>
              <ul className="tax-return__list">
                {before.map((notice) => (
                  <li key={notice}>{notice}</li>
                ))}
              </ul>
            </div>
          )}
          <Field
            label="Kraj trvalého pobytu"
            htmlFor="tr-region"
            hint={TAX_RETURN_REGION_HINT}
            error={missing ? `${TAX_RETURN_REGION_MISSING} ${TAX_RETURN_REGION_HINT}` : null}
            className="tax-return__region"
          >
            <select
              id="tr-region"
              ref={select}
              className="input"
              value={region ?? ''}
              onChange={(event) => {
                setRegion(TAX_OFFICES.find(({ code }) => String(code) === event.target.value)?.code ?? null);
                setMissing(false);
              }}
            >
              <option value="">Vyber kraj</option>
              {TAX_OFFICES.map(({ code, region: name }) => (
                <option key={code} value={code}>
                  {name}
                </option>
              ))}
            </select>
          </Field>
          <p>{TAX_RETURN_PREFILL_ONLY}</p>
          <button type="button" className="btn btn--primary tax-return__button" onClick={download}>
            <IconDownload />
            Stáhnout soubor pro přiznání
          </button>
          <div>
            <h4>Jak dál</h4>
            <ol className="tax-return__list">
              <li>Stáhni soubor tlačítkem „Stáhnout soubor pro přiznání“.</li>
              <li>
                Otevři portál, klikni na „Procházet“ a vyber stažený soubor.
                <br />
                <a
                  className="tax-return__portal"
                  href={TAX_RETURN_PORTAL_URL}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  Otevřít MOJE daně (nové okno)
                </a>
              </li>
              <li>
                Portál nejdřív ukáže „Chyby v souboru“. To je v pořádku: v souboru chybí DIČ nebo rodné číslo, Invoo se
                na ně nikdy neptá. Stiskni „Úprava ve formuláři“.
              </li>
              <li>
                Doplň územní pracoviště, jméno, adresu, DIČ nebo rodné číslo, hlavní činnost a počet měsíců činnosti,
                další příjmy (třeba ze zaměstnání nebo nájmu), slevy, děti a zaplacené zálohy. Přiznání tam zkontroluj a
                podej.
              </li>
            </ol>
          </div>
          <details className="tax-return__more">
            <summary>Platí pro tebe něco z tohohle?</summary>
            <ul className="tax-return__list">
              {taxReturnMore(summary.year).map((text) => (
                <li key={text}>{text}</li>
              ))}
            </ul>
          </details>
        </>
      )}
    </div>
  );
}
