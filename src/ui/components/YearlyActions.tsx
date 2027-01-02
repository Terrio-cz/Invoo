import { IconDownload } from './Icons';

interface YearlyActionsProps {
  className: string;
  onPrint: () => void;
  onDownload: () => void;
}

/** What can be done with the report of a yearly summary. */
export function YearlyActions({ className, onPrint, onDownload }: YearlyActionsProps) {
  return (
    <div className={`yearly__actions ${className}`}>
      <button type="button" className="btn btn--dark" onClick={onPrint}>
        Vytisknout nebo uložit PDF
      </button>
      <button type="button" className="btn btn--light" onClick={onDownload}>
        <IconDownload />
        Stáhnout přehled CSV
      </button>
    </div>
  );
}
