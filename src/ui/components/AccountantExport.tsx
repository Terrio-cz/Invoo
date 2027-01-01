import { isIsoDate } from '../../domain/dates';
import type { Invoice } from '../../domain/invoice';
import { periodRange, type Period } from '../../domain/period';
import { downloadText } from '../../storage/backupFile';
import { accountantCsv, accountantFileName, exportDateOf, selectForExport, type ExportDate } from '../accountantExport';
import { todayIso } from '../clock';
import { czechPlural, INVOICES } from '../czechPlural';
import { isFlag, isOneOf, isWholeWithin, usePanelChoice, type ChoiceChecks } from '../panelChoice';
import { Field } from './Field';
import { IconDownload } from './Icons';
import { useToast } from './Toast';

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

/** What the user picked; the rest follows the day and the supplier. */
interface Choice {
  open: boolean;
  kind: Period['kind'];
  by: ExportDate;
  year: number;
  month: number;
  quarter: number;
  from: string;
  to: string;
}

const isDay = (value: unknown): value is string => value === '' || (typeof value === 'string' && isIsoDate(value));
const CHECKS: ChoiceChecks<Choice> = {
  open: isFlag,
  kind: isOneOf(['month', 'quarter', 'year', 'custom']),
  by: isOneOf(['issueDate', 'taxableSupplyDate']),
  year: isWholeWithin(1, 9999),
  month: isWholeWithin(1, 12),
  quarter: isWholeWithin(1, 4),
  from: isDay,
  to: isDay,
};

interface FormProps extends AccountantExportProps {
  choice: Partial<Choice>;
  choose: (change: Partial<Choice>) => void;
}

function Form({ invoices, vatPayer, today, choice, choose }: FormProps) {
  const toast = useToast();
  const thisYear = Number(today.slice(0, 4));
  const thisMonth = Number(today.slice(5, 7));
  const lastMonth = thisMonth === 1 ? 12 : thisMonth - 1;
  const kind = choice.kind ?? 'month';
  const by = choice.by ?? (vatPayer ? 'taxableSupplyDate' : 'issueDate');
  const year = choice.year ?? (thisMonth === 1 ? thisYear - 1 : thisYear);
  const month = choice.month ?? lastMonth;
  const quarter = choice.quarter ?? Math.ceil(lastMonth / 3);
  const from = choice.from ?? '';
  const to = choice.to ?? '';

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

  // A period is picked whole: its year must not move on with the day under a picked month, or the other way round.
  const pick = (change: Partial<Choice>) => choose({ year, month, quarter, ...change });
  const chooseKind = (next: Period['kind']) => {
    pick(next === 'custom' && range ? { kind: next, from: range.from, to: range.to } : { kind: next });
  };

  const download = () => {
    const name = accountantFileName(period, by);
    downloadText(accountantCsv(selected, todayIso()), name, 'text/csv;charset=utf-8');
    toast(`Export se stahuje jako ${name}.`);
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
    <div className="accountant-export__body">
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
          <select
            id="ae-by"
            className="input"
            value={by}
            onChange={(event) => choose({ by: event.target.value as ExportDate })}
          >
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
                onChange={(event) => choose({ from: event.target.value })}
              />
            </Field>
            <Field label="Do" htmlFor="ae-to" error={reversed ? 'Konec období je dřív než začátek.' : null}>
              <input
                id="ae-to"
                className="input"
                type="date"
                value={to}
                onChange={(event) => choose({ to: event.target.value })}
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
                onChange={(event) => pick({ year: Number(event.target.value) })}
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
                  onChange={(event) => pick({ month: Number(event.target.value) })}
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
                  onChange={(event) => pick({ quarter: Number(event.target.value) })}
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
  // Kept over a page that opens anew, as after the access to Google Drive was renewed.
  const [choice, choose] = usePanelChoice('accountantExport', CHECKS);
  if (props.invoices.length === 0) return null;
  return (
    <details
      className="accountant-export"
      open={choice.open ?? false}
      onToggle={(event) => choose({ open: event.currentTarget.open })}
    >
      <summary>
        <span>Pro účetní</span>
        <IconDownload size={18} />
      </summary>
      <Form {...props} choice={choice} choose={choose} />
    </details>
  );
}
