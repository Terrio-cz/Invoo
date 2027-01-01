import { useAccountantChoice } from '../accountantChoice';
import { useLazyModule } from '../useLazyModule';
import type { AccountantExportProps } from './AccountantExportBody';
import { IconDownload } from './Icons';
import { LoadFailed } from './LoadFailed';

const loadBody = () => import('./AccountantExportBody');

/** The CSV of a period's invoices for the accountant, collapsed until asked for. */
export function AccountantExport(props: AccountantExportProps) {
  const [choice, choose] = useAccountantChoice();
  const open = choice.open ?? false;
  const body = useLazyModule(open ? loadBody : null);
  if (props.invoices.length === 0) return null;
  return (
    <details className="accountant-export" open={open} onToggle={(event) => choose({ open: event.currentTarget.open })}>
      <summary>
        <span>Pro účetní</span>
        <IconDownload size={18} />
      </summary>
      {open && body.module ? <body.module.AccountantExportBody {...props} choice={choice} choose={choose} /> : null}
      {open && body.failed ? <LoadFailed what="Export se nepodařilo načíst." part={body} /> : null}
    </details>
  );
}
