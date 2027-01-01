import type { ReactNode } from 'react';

/** Three layers of paper clouds; the front one has the colour of the page, so the sky ends in it. */
const LAYERS = [
  'M-60 260V120a101 90 0 0 1 201 3a102 80 0 0 1 204 -3a77 61 0 0 1 153 0a131 92 0 0 1 263 -22a68 56 0 0 1 136 37a64 58 0 0 1 128 9a119 77 0 0 1 238 -19a61 38 0 0 1 123 -5a77 47 0 0 1 154 -15a102 88 0 0 1 204 10a107 81 0 0 1 213 10V260z',
  'M-60 260V158a95 81 0 0 1 190 11a120 108 0 0 1 241 -0a47 43 0 0 1 95 -12a97 62 0 0 1 194 19a83 64 0 0 1 165 -29a91 61 0 0 1 182 -10a67 57 0 0 1 135 40a58 37 0 0 1 116 -5a94 57 0 0 1 189 -29a115 77 0 0 1 229 4a124 86 0 0 1 247 29V260z',
  'M-60 260V200a81 71 0 0 1 162 -5a62 44 0 0 1 123 5a71 45 0 0 1 142 15a73 52 0 0 1 147 -24a115 91 0 0 1 230 3a71 53 0 0 1 143 13a53 39 0 0 1 106 -9a99 66 0 0 1 199 4a91 69 0 0 1 181 -8a56 48 0 0 1 113 4a79 66 0 0 1 157 11a84 61 0 0 1 168 -3a86 55 0 0 1 173 4V260z',
];

interface CloudsProps {
  className?: string;
  /** What looks out from behind the front layer. */
  children?: ReactNode;
}

export function Clouds({ className = '', children }: CloudsProps) {
  const layers = LAYERS.map((path, index) => (
    <svg
      key={path}
      className={`clouds__layer clouds__layer--${index + 1}`}
      viewBox="0 0 1800 260"
      preserveAspectRatio="xMidYMax slice"
    >
      <path d={path} />
    </svg>
  ));
  return (
    <div className={`clouds ${className}`.trim()} aria-hidden="true">
      {layers.slice(0, -1)}
      {children}
      {layers.slice(-1)}
    </div>
  );
}
