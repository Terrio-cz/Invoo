import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { LeaveDialog } from './LeaveDialog';

const held = vi.hoisted(() => vi.fn());
vi.mock('../linkedFileContext', () => ({ useLoadHold: held }));

describe('LeaveDialog', () => {
  it('holds the page while the question waits: it must not leave for Google nor take newer data', () => {
    renderToStaticMarkup(
      <LeaveDialog
        title="Neuložené změny"
        saveLabel="Uložit"
        onSave={() => {}}
        onDiscard={() => {}}
        onStay={() => {}}
      />,
    );
    expect(held).toHaveBeenCalledWith(true);
  });
});
