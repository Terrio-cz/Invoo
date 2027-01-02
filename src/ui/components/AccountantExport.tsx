import { useAccountantChoice } from '../accountantChoice';
import { useLazyModule } from '../useLazyModule';
import type { AccountantExportProps } from './AccountantExportBody';
import { LoadFailed } from './LoadFailed';

import './accountantExport.css';

const loadBody = () => import('./AccountantExportBody');

/** The CSV of a period's invoices for the accountant, collapsed until asked for. */
export function AccountantExport(props: AccountantExportProps) {
  const [choice, choose] = useAccountantChoice();
  const open = choice.open ?? false;
  const body = useLazyModule(open ? loadBody : null);
  if (props.invoices.length === 0) return null;
  return (
    <details
      className="card yearly accountant-export"
      open={open}
      onToggle={(event) => choose({ open: event.currentTarget.open })}
    >
      <summary>
        <span className="yearly__title">Pro účetní</span>
        <span className="yearly__for">Faktury za měsíc, čtvrtletí nebo rok v souboru pro účetní.</span>
      </summary>
      {open && body.module ? <body.module.AccountantExportBody {...props} choice={choice} choose={choose} /> : null}
      {open && body.failed ? <LoadFailed what="Export se nepodařilo načíst." part={body} /> : null}
    </details>
  );
}
