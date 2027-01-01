import { useAccountantChoice } from '../accountantChoice';
import { useLazyModule } from '../useLazyModule';
import type { AccountantExportProps } from './AccountantExportBody';
import { IconDownload } from './Icons';

const loadBody = () => import('./AccountantExportBody');

/** The CSV of a period's invoices for the accountant, collapsed until asked for. */
export function AccountantExport(props: AccountantExportProps) {
  const [choice, choose] = useAccountantChoice();
  const open = choice.open ?? false;
  const { module, failed } = useLazyModule(open ? loadBody : null);
  if (props.invoices.length === 0) return null;
  return (
    <details className="accountant-export" open={open} onToggle={(event) => choose({ open: event.currentTarget.open })}>
      <summary>
        <span>Pro účetní</span>
        <IconDownload size={18} />
      </summary>
      {open && module ? <module.AccountantExportBody {...props} choice={choice} choose={choose} /> : null}
      {open && failed ? (
        <p className="field__hint field__hint--error" role="alert">
          Export se nepodařilo načíst. Obnov stránku a zkus to znovu.
        </p>
      ) : null}
    </details>
  );
}
