import { Fragment, useEffect, useId, useRef, useState } from 'react';
import type { Invoice } from '../../domain/invoice';
import { isdocProblem, type IsdocProblem } from '../../domain/isdocProblem';
import { isdocRemarks, type IsdocRemark } from '../../domain/isdocRemarks';
import { downloadText } from '../../storage/backupFile';
import { toHash } from '../router';
import { useLoadAdvice } from '../useLoadAdvice';
import { IconDownload } from './Icons';
import { useToast } from './Toast';
import './isdocDownload.css';

interface Outcome {
  /** The invoice as it was at the click: what is said about it no longer holds once it changes. */
  invoice: Invoice;
  problem?: Pick<IsdocProblem, 'message'> & Partial<IsdocProblem>;
  remarks?: IsdocRemark[];
}

/** Downloads the invoice for an accounting program, or says what it lacks and where to fill it in. */
export function IsdocDownload({ invoice }: { invoice: Invoice }) {
  const toast = useToast();
  const advice = useLoadAdvice();
  const hintId = useId();
  const [last, setLast] = useState<Outcome | null>(null);
  const { problem, remarks } = last?.invoice === invoice ? last : {};
  const box = useRef<HTMLDivElement>(null);
  // The button can stand at the bottom of the screen, so the text under it can appear out of sight.
  useEffect(() => {
    if (!problem && !remarks?.length) return;
    // The page scrolls to its top smoothly when an invoice is opened. Still running, that scroll would go on after this
    // one and push the text below the screen again, so it is stopped where it is.
    window.scrollTo({ top: window.scrollY, behavior: 'instant' });
    box.current?.scrollIntoView({ block: 'nearest', behavior: 'instant' });
  }, [problem, remarks]);

  const download = async () => {
    const found = isdocProblem(invoice);
    if (found) {
      setLast({ invoice, problem: found });
      return;
    }
    // The writer of the file is loaded with the first download, not with the app.
    const writer = await import('../../domain/isdoc').catch(() => null);
    if (!writer) {
      setLast({ invoice, problem: { message: `Soubor se nepodařilo vytvořit. ${advice}` } });
      return;
    }
    try {
      const { isdocFileName, isdocUuid, isdocXml } = writer;
      const name = isdocFileName(invoice.number);
      downloadText(isdocXml(invoice, await isdocUuid(invoice)), name, 'application/xml;charset=utf-8');
      setLast({ invoice, remarks: isdocRemarks(invoice) });
      toast(`ISDOC se stahuje jako ${name}.`);
    } catch {
      const message = 'Soubor se nepodařilo vytvořit. Zkus to znovu v aktuálním prohlížeči.';
      setLast({ invoice, problem: { message } });
    }
  };

  const editLink = <a href={toHash({ name: 'upravit', id: invoice.id })}>Upravit fakturu</a>;

  return (
    <div className="isdoc-download" ref={box}>
      <button type="button" className="btn btn--light" aria-describedby={hintId} onClick={() => void download()}>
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
          {problem.fixIn === 'invoice' ? editLink : null}
        </div>
      ) : null}
      {/* Always in the page: a live region that appears together with its text is not announced. */}
      <div className="isdoc-download__remarks" role="status">
        {remarks?.map(({ message, fixInInvoice }) => (
          <Fragment key={message}>
            <p className="field__hint">{message}</p>
            {fixInInvoice ? editLink : null}
          </Fragment>
        ))}
      </div>
    </div>
  );
}
