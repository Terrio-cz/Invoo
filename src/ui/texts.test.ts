import { describe, expect, it } from 'vitest';
import { fixtureCredit, fixtureInvoice } from '../test/invoiceFixture';
import {
  dueDateLabel,
  dueLabel,
  issuedLabel,
  notStored,
  sentLabel,
  stateLabel,
  statusText,
  withStoredNote,
} from './texts';

describe('dueLabel', () => {
  it('describes the due date in Czech', () => {
    expect(dueLabel(fixtureInvoice(), '2026-09-13')).toBe('splatná za 3 dny');
    expect(dueLabel(fixtureInvoice(), '2026-09-11')).toBe('splatná za 5 dní');
    expect(dueLabel(fixtureInvoice(), '2026-09-15')).toBe('splatná za 1 den');
    expect(dueLabel(fixtureInvoice(), '2026-09-16')).toBe('splatná dnes');
    expect(dueLabel(fixtureInvoice(), '2026-09-18')).toBe('2 dny po splatnosti');
  });

  it('shows the payment date only when it is known', () => {
    expect(dueLabel(fixtureInvoice({ paid: true, paidAt: '2026-09-10' }), '2026-12-01')).toBe('zaplaceno 10. 09. 2026');
    expect(dueLabel(fixtureInvoice({ paid: true, paidAt: null }), '2026-12-01')).toBe('zaplaceno');
  });
});

describe('list row dates', () => {
  it('says that the issue date is missing instead of an unfinished sentence', () => {
    expect(issuedLabel(fixtureInvoice({ issueDate: '' }))).toBe('bez data vystavení');
  });

  it('says that the due date is missing instead of leaving it blank', () => {
    expect(dueDateLabel(fixtureInvoice({ dueDate: '' }))).toBe('bez data splatnosti');
  });
});

describe('sentLabel', () => {
  it('shows the sent date in Czech form, and nothing for an invoice not marked as sent', () => {
    expect(sentLabel(fixtureInvoice({ sentAt: '2026-09-10' }))).toBe('odesláno 10. 09. 2026');
    expect(sentLabel(fixtureInvoice())).toBeNull();
  });
});

describe('messages about unsaved changes', () => {
  it('say explicitly that the change is not stored', () => {
    expect(notStored('faktura 2026-09-001 zůstane')).toBe(
      'Neuloženo: faktura 2026-09-001 zůstane jen do zavření stránky.',
    );
  });

  it('leave a message alone when the change is stored and add the note when it is only kept', () => {
    const message = 'Faktura 2026-09-001 je smazaná.';
    expect(withStoredNote(message, { result: 'stored' })).toBe(message);
    expect(withStoredNote(message, { result: 'kept' })).toBe(
      'Faktura 2026-09-001 je smazaná. Neuloženo: změna platí jen do zavření stránky.',
    );
  });

  it('say why a rejected change was not made, never that it was', () => {
    const reason = 'Faktura s číslem 2026-09-001 už existuje.';
    expect(withStoredNote('Faktura 2026-09-001 je zaplacená. Dobrá práce.', { result: 'rejected', reason })).toBe(
      reason,
    );
  });
});

describe('the state of a document with credit notes', () => {
  const invoice = fixtureInvoice();
  const refund = fixtureCredit(invoice, {}, { refund: true });
  const lowering = fixtureCredit(invoice, { paid: true, paidAt: '2026-09-10' }, { refund: false });

  it('speaks of money going back only for a refund', () => {
    expect([statusText(refund, 'refund'), stateLabel(refund, 'refund', '2027-02-01')]).toEqual([
      'K vrácení',
      'k vrácení',
    ]);
    const returned = { ...refund, paid: true, paidAt: '2026-09-10' };
    expect(statusText(returned, 'paid')).toBe('Vráceno');
    expect(stateLabel(returned, 'paid', '2027-02-01')).toBe('vráceno 10. 09. 2026');
    // Paid with its invoice: nothing went back to the customer.
    expect([statusText(lowering, 'paid'), stateLabel(lowering, 'paid', '2027-02-01')]).toEqual([
      'Vyrovnáno',
      'vyrovnáno',
    ]);
  });

  it('says a credited invoice is cancelled, not late', () => {
    expect(statusText(invoice, 'credited')).toBe('Zrušeno dobropisem');
    expect(stateLabel(invoice, 'credited', '2027-02-01')).toBe('zrušeno dobropisem');
    expect(stateLabel(invoice, 'pending', '2026-09-02')).toBe(dueLabel(invoice, '2026-09-02'));
  });
});
