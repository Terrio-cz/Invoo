import { useId, useRef } from 'react';
import { copyText } from '../copyText';
import { mailtoLink, type MailText } from '../mailtoLink';
import { Field } from './Field';
import { IconCopy } from './Icons';
import { useToast } from './Toast';

interface ReminderCardProps {
  reminder: MailText;
  /** The invoice has no account or no variable symbol, so the text leaves that line out. */
  incomplete: boolean;
}

/** The reminder text to copy or to open in the user's mail program; neither marks the invoice as reminded. */
export function ReminderCard({ reminder, incomplete }: ReminderCardProps) {
  const toast = useToast();
  const textId = useId();
  const textarea = useRef<HTMLTextAreaElement>(null);
  const link = mailtoLink(reminder);

  const copy = async () => {
    if (await copyText(reminder.body)) {
      toast('Text připomínky je ve schránce.', 'happy');
      return;
    }
    textarea.current?.focus();
    textarea.current?.select();
    toast('Zkopírovat se nepodařilo. Text je označený, zkopíruj ho ručně.');
  };

  return (
    <section className="card detail__reminder">
      <h2>Připomínka platby</h2>
      <Field
        label="Text připomínky"
        htmlFor={textId}
        hint={incomplete ? 'Na faktuře chybí účet nebo variabilní symbol, proto není ani v textu.' : undefined}
      >
        <textarea id={textId} ref={textarea} className="input textarea" readOnly value={reminder.body} />
      </Field>
      <button type="button" className="btn btn--primary" onClick={() => void copy()}>
        <IconCopy size={18} />
        Zkopírovat text
      </button>
      {link !== null ? (
        <>
          <a className="btn btn--outline" href={link}>
            Otevřít v e-mailu
          </a>
          <p className="field__hint">
            Invoo nic neposílá. Otevře se tvůj e-mail s předvyplněným textem, adresu doplníš tam.
          </p>
        </>
      ) : (
        <p className="field__hint">Text je pro odkaz do e-mailu moc dlouhý, zkopíruj ho.</p>
      )}
    </section>
  );
}
