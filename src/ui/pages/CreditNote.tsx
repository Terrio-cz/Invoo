import { toHash } from '../router';
import { useDocumentTitle } from '../useDocumentTitle';
import { useTone } from '../useTone';

/** Issuing a credit note for the invoice with this id. */
export function CreditNote({ id }: { id: string }) {
  useDocumentTitle('Dobropis');
  useTone('draft');
  return (
    <div className="page container">
      <h1>Dobropis</h1>
      <a href={toHash({ name: 'faktura', id })}>Zpátky na fakturu</a>
    </div>
  );
}
