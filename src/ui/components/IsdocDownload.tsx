import { useEffect, useId, useRef, useState } from 'react';
import type { Invoice } from '../../domain/invoice';
import { isdocFileName, isdocUuid, isdocXml } from '../../domain/isdoc';
import { isdocPayment } from '../../domain/isdocPayment';
import { isdocProblem, type IsdocProblem } from '../../domain/isdocProblem';
import { downloadText } from '../../storage/backupFile';
import { toHash } from '../router';
import { IconDownload } from './Icons';
import { useToast } from './Toast';
import './isdocDownload.css';

interface Outcome {
  /** The invoice as it was at the click: what is said about it no longer holds once it changes. */
  invoice: Invoice;
  problem?: Pick<IsdocProblem, 'message'> & Partial<IsdocProblem>;
  remark?: string | null;
}

/** Downloads the invoice for an accounting program, or says what it lacks and where to fill it in. */
export function IsdocDownload({ invoice }: { invoice: Invoice }) {
  const toast = useToast();
  const hintId = useId();
  const [last, setLast] = useState<Outcome | null>(null);
  const { problem, remark } = last?.invoice === invoice ? last : {};
  const box = useRef<HTMLDivElement>(null);
  // The button is the last thing in a scrolling panel, so the text under it can appear out of sight.
  useEffect(() => {
    if (problem || remark) box.current?.scrollIntoView({ block: 'nearest', behavior: 'instant' });
  }, [problem, remark]);

  const download = async () => {
    const found = isdocProblem(invoice);
    if (found) {
      setLast({ invoice, problem: found });
      return;
    }
    try {
      const name = isdocFileName(invoice.number);
      downloadText(isdocXml(invoice, await isdocUuid(invoice)), name, 'application/xml;charset=utf-8');
      setLast({ invoice, remark: isdocPayment(invoice).remark });
      toast(`ISDOC se stahuje jako ${name}.`);
    } catch {
      const message = 'Soubor se nepodařilo vytvořit. Zkus to znovu v aktuálním prohlížeči.';
      setLast({ invoice, problem: { message } });
    }
  };

  return (
    <div className="isdoc-download" ref={box}>
      <button type="button" className="btn btn--ghost" aria-describedby={hintId} onClick={() => void download()}>
        <IconDownload size={18} />
        Stáhnout ISDOC
      </button>
      <p className="field__hint" id={hintId}>
        Soubor pro účetní. Načte si ho do svého programu a nemusí fakturu přepisovat.
      </p>
      {problem ? (
        <div className="isdoc-download__problem" role="alert">
          <p className="field__hint field__hint--error">{problem.message}</p>
          {problem.fixIn === 'settings' ? <a href={toHash({ name: 'nastaveni' })}>Otevřít Nastavení</a> : null}
          {problem.fixIn === 'invoice' ? (
            <a href={toHash({ name: 'upravit', id: invoice.id })}>Upravit fakturu</a>
          ) : null}
        </div>
      ) : null}
      {/* Always in the page: a live region that appears together with its text is not announced. */}
      <p className="field__hint isdoc-download__remark" role="status">
        {remark}
      </p>
    </div>
  );
}
