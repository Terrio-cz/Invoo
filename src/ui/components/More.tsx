import { useState, type ReactNode } from 'react';

interface MoreProps {
  title: string;
  /** What is set inside now, so that nobody has to open it to check. */
  note: string;
  /** A new value opens it: the field with a problem may be inside. */
  openFor?: unknown;
  children: ReactNode;
}

/** The choices most people never need, one click away. */
export function More({ title, note, openFor = null, children }: MoreProps) {
  const [open, setOpen] = useState(Boolean(openFor));
  const [seen, setSeen] = useState(openFor);
  if (openFor !== seen) {
    setSeen(openFor);
    if (openFor) setOpen(true);
  }
  return (
    <details className="more" open={open} onToggle={(event) => setOpen(event.currentTarget.open)}>
      <summary>
        <span>
          <strong>{title}</strong>
          <span className="more__note">{note}</span>
        </span>
      </summary>
      <div className="more__body">{children}</div>
    </details>
  );
}
