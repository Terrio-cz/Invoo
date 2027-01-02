import type { ReactNode } from 'react';

interface YearlyTableProps {
  titleId: string;
  title: string;
  columns: { label: string; num?: boolean }[];
  /** The rows. */
  children: ReactNode;
}

/** A titled table of a yearly summary. */
export function YearlyTable({ titleId, title, columns, children }: YearlyTableProps) {
  return (
    // Focusable so that a keyboard can scroll a table wider than a phone.
    <div className="yearly__scroll" role="region" aria-labelledby={titleId} tabIndex={0}>
      <h3 className="yearly__subtitle" id={titleId}>
        {title}
      </h3>
      {/* Explicit roles: the narrow layout changes `display`, which drops the implicit table semantics. */}
      <table role="table">
        <thead role="rowgroup">
          <tr role="row">
            {columns.map(({ label, num }) => (
              <th key={label} scope="col" role="columnheader" className={num ? 'num' : undefined}>
                {label}
              </th>
            ))}
          </tr>
        </thead>
        <tbody role="rowgroup">{children}</tbody>
      </table>
    </div>
  );
}
