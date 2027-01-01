import type { ReactNode } from 'react';

interface GrowProps {
  /** The text the field shows, or its placeholder: the field is as wide as this. */
  text: string;
  className?: string;
  children: ReactNode;
}

/** A field inside a sentence: it is as wide as what is written in it and wraps with the words around. */
export function Grow({ text, className = '', children }: GrowProps) {
  return (
    <span className={`grow ${className}`.trim()} data-text={text}>
      {children}
    </span>
  );
}
