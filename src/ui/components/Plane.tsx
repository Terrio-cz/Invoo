interface PlaneProps {
  /** Width in pixels; the height follows. */
  size?: number;
  className?: string;
}

/** The folded invoice as a small drawing: the outline of the 3D sheet at the end of its folding, flying to the right. */
export function Plane({ size = 64, className = '' }: PlaneProps) {
  return (
    <svg
      className={`plane ${className}`.trim()}
      width={size}
      height={size * 0.635}
      viewBox="0 0 100 63.5"
      aria-hidden="true"
    >
      <path fill="#8fa9c0" d="M100 0 21.3 36.7 30.4 30.3z" />
      <path fill="#a9c0d4" d="M100 0 99.3 1.3 25 40.7 30.4 30.3z" />
      <path fill="#e4edf5" d="M98.8.8 10.3 2.6 0 9.2l21.3 27.5z" />
      <path className="plane__band" fill="#ff5b1f" d="M50.2 23.3 34.1 2.5h-6l17.8 22.9z" />
      <path fill="#fff" d="M99.3 1.3 60.7 58.8l-12 4.7L25 40.7z" />
      <path className="plane__band" fill="#ff5b1f" d="m52.7 26 18 17.3-2.5 3.9-19.7-18.9z" />
    </svg>
  );
}
