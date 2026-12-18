import type { CSSProperties } from 'react'

/** KENZ-LOADER: the Kenz cat inside a ring that fills with the purple-to-pink gradient.
 *  Pure CSS + SVG (about 2 KB, no image request, no library), and it holds still when the phone
 *  asks for reduced motion. Used by the boot screen, the lazy screens and the market. */
export function CatLoader({ size = 96, label }: { size?: number; label?: string }) {
  const box: CSSProperties = { width: size, height: size }
  return <div className="kz-loadwrap">
    <div className="kz-loader" style={box} role="status" aria-live="polite" aria-busy="true">
      <span className="kz-loader-ring" />
      <svg className="kz-loader-cat" viewBox="0 0 100 100" aria-hidden="true">
        <path d="M22 40 L26 8 L48 24 Z" fill="#8b46f0" /><path d="M78 40 L74 8 L52 24 Z" fill="#8b46f0" />
        <path d="M27 34 L29 15 L42 26 Z" fill="#ff8cc6" /><path d="M73 34 L71 15 L58 26 Z" fill="#ff8cc6" />
        <ellipse cx="50" cy="58" rx="34" ry="30" fill="#8b46f0" />
        <ellipse cx="38" cy="56" rx="9" ry="10" fill="#fff" /><ellipse cx="62" cy="56" rx="9" ry="10" fill="#fff" />
        <circle cx="38" cy="57" r="5.2" fill="#2b1650" /><circle cx="62" cy="57" r="5.2" fill="#2b1650" />
        <circle cx="36" cy="54" r="1.8" fill="#fff" /><circle cx="60" cy="54" r="1.8" fill="#fff" />
        <rect className="kz-lid" x="28" y="44" width="20" height="22" rx="10" fill="#8b46f0" />
        <rect className="kz-lid" x="52" y="44" width="20" height="22" rx="10" fill="#8b46f0" />
        <path d="M46 68 Q50 65 54 68 Q52 72 50 73 Q48 72 46 68Z" fill="#ff6fb5" />
      </svg>
    </div>
    {label ? <span className="kz-loadwrap-t">{label}</span> : null}
  </div>
}
