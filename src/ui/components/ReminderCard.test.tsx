import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { ReminderCard } from './ReminderCard';

const TOO_LONG = 'Text je pro odkaz do e-mailu moc dlouhý, zkopíruj ho.';

describe('ReminderCard', () => {
  it('links to the mail program with the text', () => {
    const html = renderToStaticMarkup(<ReminderCard reminder={{ subject: 'a', body: 'b' }} incomplete={false} />);
    expect(html).toContain('href="mailto:?subject=a&amp;body=b"');
    expect(html).not.toContain(TOO_LONG);
  });

  it('shows a hint instead of a dead link when the text is too long for one', () => {
    const html = renderToStaticMarkup(
      <ReminderCard reminder={{ subject: 'a', body: 'b'.repeat(2_000) }} incomplete={false} />,
    );
    expect(html).toContain(TOO_LONG);
    expect(html).not.toContain('<a ');
  });

  it('says that the account or variable symbol is missing only when it is', () => {
    const missing = 'chybí účet nebo variabilní symbol';
    const reminder = { subject: 'a', body: 'b' };
    expect(renderToStaticMarkup(<ReminderCard reminder={reminder} incomplete />)).toContain(missing);
    expect(renderToStaticMarkup(<ReminderCard reminder={reminder} incomplete={false} />)).not.toContain(missing);
  });
});
