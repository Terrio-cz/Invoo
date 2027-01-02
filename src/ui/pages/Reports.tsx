import { savedProfile } from '../../domain/supplierProfile';
import { vatLimitWarning } from '../../domain/vatTurnover';
import { AccountantExport } from '../components/AccountantExport';
import { IconArrowLeft } from '../components/Icons';
import { IncomeSummary } from '../components/IncomeSummary';
import { StatsPanel } from '../components/StatsPanel';
import { VatSummary } from '../components/VatSummary';
import { VatTurnover } from '../components/VatTurnover';
import { toHash } from '../router';
import { useStore } from '../StoreProvider';
import { useDocumentTitle } from '../useDocumentTitle';
import { useToday } from '../useToday';
import { useTone } from '../useTone';
import './reports.css';

/** The summaries, taxes and exports of the stored invoices. */
export function Reports() {
  const { data } = useStore();
  const { today } = useToday();
  useDocumentTitle('Přehledy a daně');
  useTone('calm');
  const { invoices } = data;
  const profile = savedProfile(data);
  const saved = data.supplier !== null;
  // Whoever is warned on the list finds the answer first.
  const warned = vatLimitWarning(invoices, profile, today) !== null;

  // Each card stays a direct child of .page (a printed summary hides what stands beside it), one import and one line
  // each, in page order.
  return (
    <div className="page reports-page">
      <div className="container reports-page__head">
        <a className="back" href={toHash({ name: 'faktury' })}>
          <IconArrowLeft size={20} />
          Všechny faktury
        </a>
        <h1>Přehledy a daně</h1>
      </div>
      {invoices.length === 0 ? (
        <section className="card">
          <p>Zatím tu není co počítat. Přehledy se ukážou po první faktuře.</p>
          <a className="btn btn--primary" href={toHash({ name: 'nova' })}>
            Vystavit první fakturu
          </a>
        </section>
      ) : (
        <>
          {warned ? (
            <section className="card vat-turnover-card">
              <VatTurnover invoices={invoices} profile={profile} today={today} heading="h2" />
            </section>
          ) : null}
          <StatsPanel invoices={invoices} profile={profile} today={today} showTurnover={!warned} />
          <VatSummary invoices={invoices} profile={profile} profileSaved={saved} />
          <IncomeSummary invoices={invoices} profile={profile} profileSaved={saved} />
          <AccountantExport invoices={invoices} vatPayer={profile?.vatPayer ?? false} today={today} />
          {/* The cards are not on paper: Ctrl+P must not give a sheet with the heading alone. */}
          <p className="container reports-page__paper">
            Vytisknout si můžeš Příjmy pro daňové přiznání{profile?.vatPayer ? ' a DPH za měsíc nebo čtvrtletí' : null}.
            Na obrazovce je otevři a klikni na „Vytisknout nebo uložit PDF“.
          </p>
        </>
      )}
    </div>
  );
}
