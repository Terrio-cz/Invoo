import { sentenceAmount } from './sentenceAmount';

interface CreditIntent {
  part: boolean;
  /** The invoice is paid, so the money goes back. */
  refund: boolean;
  invoiceCents: number;
  /** What is left of the invoice after earlier credit notes; null when there is none. */
  restCents: number | null;
}

/** What the button is about to do, said before it does it. */
export function creditSentence({ part, refund, invoiceCents, restCents }: CreditIntent): string {
  const unpaid = ' Zákazník ještě neplatil, takže nic nevracíš.';
  if (part) {
    const total = sentenceAmount(invoiceCents);
    return refund
      ? `Z faktury na ${total} vrátíš jen část a zákazníkovi ty peníze pošleš.`
      : `Fakturu na ${total} snížíš jen o část.${unpaid}`;
  }
  const what = restCents === null ? 'celou fakturu' : 'zbytek faktury';
  const amount = sentenceAmount(restCents ?? invoiceCents);
  return `Zrušíš ${what} na ${amount}${refund ? ' a zákazníkovi tyhle peníze vrátíš.' : `.${unpaid}`}`;
}
