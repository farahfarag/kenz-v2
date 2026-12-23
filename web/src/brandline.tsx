import { useLang } from './i18n'

/** KENZ-BRANDLINE: her line, «كل مشروع صغير جواه كنز.», with the accent word in the soft gradient.
 *  It is one component so it reads the same everywhere it sits: the landing headline (hero),
 *  the login screen, the market banner kicker, and small under the Kenz wordmark in the sidebar.
 *  In English the same sentence is said in English, so the screen never mixes the two languages. */
export function BrandLine({ hero = false, className = '' }: { hero?: boolean; className?: string }) {
  const ar = useLang() === 'ar'
  if (hero) {
    return <h1 className={'hero-bl ' + (ar ? '' : 'bl-en ') + className}>
      <span className="l1">{ar ? 'كل مشروع صغير' : 'Every small business'}</span>{' '}
      {/* the accent word and its full stop stay on one line, so a narrow screen never leaves the
          dot alone under the word */}
      <span className="l2">{ar ? 'جواه ' : 'holds a '}<span className="nw"><em>{ar ? 'كنز' : 'treasure'}</em>.</span></span>
    </h1>
  }
  return <span className={'bl ' + className}>{ar ? 'كل مشروع صغير جواه ' : 'Every small business holds a '}<span className="nw"><em>{ar ? 'كنز' : 'treasure'}</em>.</span></span>
}
