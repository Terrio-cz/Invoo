import { useState } from 'react';
import { isIsoDate } from '../../domain/dates';
import type { Invoice } from '../../domain/invoice';
import { periodRange, type Period } from '../../domain/period';
import { downloadText } from '../../storage/backupFile';
import { accountantCsv, accountantFileName, exportDateOf, selectForExport, type ExportDate } from '../accountantExport';
import { todayIso } from '../clock';
import { czechPlural, INVOICES } from '../czechPlural';
import { useLoadHold } from '../linkedFileContext';
import { Field } from './Field';
import { IconDownload } from './Icons';
import { useToast } from './Toast';
import './accountantExport.css';

const MONTHS = [
  'Leden',
  'Únor',
  'Březen',
  'Duben',
  'Květen',
  'Červen',
  'Červenec',
  'Srpen',
  'Září',
  'Říjen',
  'Listopad',
  'Prosinec',
];
const NAMED_UNDATED = 5;

interface AccountantExportProps {
  invoices: Invoice[];
  /** Whether the saved supplier pays VAT: it decides the date offered first. */
  vatPayer: boolean;
  today: string;
}

function undatedNumbers(undated: Invoice[]): string {
  const numbers = undated.map((invoice) => invoice.number).sort((a, b) => a.localeCompare(b, 'cs', { numeric: true }));
  const named = numbers.slice(0, NAMED_UNDATED).join(', ');
  return numbers.length > NAMED_UNDATED ? `${named} a další` : named;
}

function Form({ invoices, vatPayer, today }: AccountantExportProps) {
  const toast = useToast();
  const thisYear = Number(today.slice(0, 4));
  const thisMonth = Number(today.slice(5, 7));
  const lastMonth = thisMonth === 1 ? 12 : thisMonth - 1;
  const [kind, setKind] = useState<Period['kind']>('month');
  const [by, setBy] = useState<ExportDate>(vatPayer ? 'taxableSupplyDate' : 'issueDate');
  const [year, setYear] = useState(thisMonth === 1 ? thisYear - 1 : thisYear);
  const [month, setMonth] = useState(lastMonth);
  const [quarter, setQuarter] = useState(Math.ceil(lastMonth / 3));
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  // The period lives only on this page: it would be gone if the page opened anew before the download.
  const [choosing, setChoosing] = useState(false);
  useLoadHold(choosing);

  const period: Period =
    kind === 'month'
      ? { kind, year, month }
      : kind === 'quarter'
        ? { kind, year, quarter }
        : kind === 'year'
          ? { kind, year }
          : { kind, from, to };
  const range = periodRange(period);
  const reversed = kind === 'custom' && isIsoDate(from) && isIsoDate(to) && from > to;
  const { selected, undated } = selectForExport(invoices, by, range);

  const dataYears = invoices
    .map((invoice) => exportDateOf(invoice, by))
    .filter(isIsoDate)
    .map((date) => Number(date.slice(0, 4)));
  const years = [...new Set([thisYear, thisYear - 1, year, ...dataYears])].sort((a, b) => b - a);

  const chooseKind = (next: Period['kind']) => {
    if (next === 'custom' && range) {
      setFrom(range.from);
      setTo(range.to);
    }
    setKind(next);
  };

  const download = () => {
    const name = accountantFileName(period, by);
    downloadText(accountantCsv(selected, todayIso()), name, 'text/csv;charset=utf-8');
    toast(`Export se stahuje jako ${name}.`);
    setChoosing(false);
  };

  let status = '';
  if (range) {
    status =
      selected.length === 0
        ? 'V tomhle období není žádná faktura.'
        : `V souboru bude: ${czechPlural(selected.length, INVOICES)}`;
  } else if (!reversed) {
    status = 'Vyplň začátek i konec období.';
  }

  return (
    <div className="accountant-export__body" onChange={() => setChoosing(true)}>
      <p>
        Stáhne seznam faktur za zvolené období jako CSV pro Excel nebo LibreOffice. Počítá se všemi fakturami, hledání a
        filtr seznamu na něj nemají vliv.
      </p>
      <div className="accountant-export__fields">
        <Field label="Období" htmlFor="ae-kind">
          <select
            id="ae-kind"
            className="input"
            value={kind}
            onChange={(event) => chooseKind(event.target.value as Period['kind'])}
          >
            <option value="month">Měsíc</option>
            <option value="quarter">Čtvrtletí</option>
            <option value="year">Rok</option>
            <option value="custom">Vlastní</option>
          </select>
        </Field>
        <Field label="Podle data" htmlFor="ae-by">
          <select id="ae-by" className="input" value={by} onChange={(event) => setBy(event.target.value as ExportDate)}>
            <option value="issueDate">Vystavení</option>
            <option value="taxableSupplyDate">DUZP</option>
          </select>
        </Field>
        {kind === 'custom' ? (
          <>
            <Field label="Od" htmlFor="ae-from">
              <input
                id="ae-from"
                className="input"
                type="date"
                value={from}
                onChange={(event) => setFrom(event.target.value)}
              />
            </Field>
            <Field label="Do" htmlFor="ae-to" error={reversed ? 'Konec období je dřív než začátek.' : null}>
              <input
                id="ae-to"
                className="input"
                type="date"
                value={to}
                onChange={(event) => setTo(event.target.value)}
              />
            </Field>
          </>
        ) : (
          <>
            <Field label="Rok" htmlFor="ae-year">
              <select
                id="ae-year"
                className="input"
                value={year}
                onChange={(event) => setYear(Number(event.target.value))}
              >
                {years.map((option) => (
                  <option key={option} value={option}>
                    {String(option).padStart(4, '0')}
                  </option>
                ))}
              </select>
            </Field>
            {kind === 'month' ? (
              <Field label="Měsíc" htmlFor="ae-month">
                <select
                  id="ae-month"
                  className="input"
                  value={month}
                  onChange={(event) => setMonth(Number(event.target.value))}
                >
                  {MONTHS.map((name, index) => (
                    <option key={name} value={index + 1}>
                      {name}
                    </option>
                  ))}
                </select>
              </Field>
            ) : null}
            {kind === 'quarter' ? (
              <Field label="Čtvrtletí" htmlFor="ae-quarter">
                <select
                  id="ae-quarter"
                  className="input"
                  value={quarter}
                  onChange={(event) => setQuarter(Number(event.target.value))}
                >
                  {[1, 2, 3, 4].map((option) => (
                    <option key={option} value={option}>
                      {option}. čtvrtletí
                    </option>
                  ))}
                </select>
              </Field>
            ) : null}
          </>
        )}
      </div>
      {/* Always in the page: a live region that appears together with its text is not announced. */}
      <p role="status">{status}</p>
      {undated.length > 0 && (
        <p className="accountant-export__note">
          {by === 'issueDate' ? 'Bez data vystavení' : 'Bez data pro zařazení do období'}, a tedy mimo export:{' '}
          {czechPlural(undated.length, INVOICES)} ({undatedNumbers(undated)}).
        </p>
      )}
      <button type="button" className="btn btn--primary" disabled={!range || selected.length === 0} onClick={download}>
        <IconDownload />
        Stáhnout CSV
      </button>
    </div>
  );
}

/** The CSV of a period's invoices for the accountant, collapsed until asked for. */
export function AccountantExport(props: AccountantExportProps) {
  if (props.invoices.length === 0) return null;
  return (
    <details className="card accountant-export">
      <summary>Export pro účetní</summary>
      <Form {...props} />
    </details>
  );
}
