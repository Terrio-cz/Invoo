import './linkedFile.css';

// Longer than any usual invoice number: a longer word has to be allowed to break, or it would not fit a phone.
const LONGEST = 24;

const isNumbered = (word: string) => word.length <= LONGEST && word.includes('-') && /\d/.test(word);

/**
 * Text whose hyphenated numbers (an invoice number such as 2026-09-001) stay on one line: a line that ends in
 * "2026-09-" reads as another number.
 */
export function Unbroken({ text }: { text: string }) {
  return text.split(/(\S+)/).map((part, index) =>
    isNumbered(part) ? (
      <span key={index} className="linked-file__number">
        {part}
      </span>
    ) : (
      part
    ),
  );
}
