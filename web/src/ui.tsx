import { useEffect, type ReactNode } from 'react'
import { Icon } from './theme'

// one map for the whole app: a known category is shown in Arabic, anything else as she wrote it
const CAT_AR: Record<string, string> = {
  shoes: 'أحذية', shoe: 'أحذية', accessories: 'إكسسوارات', accessory: 'إكسسوارات',
  cloths: 'ملابس', clothes: 'ملابس', clothing: 'ملابس', tops: 'توبات', top: 'توبات',
  bags: 'شنط', bag: 'شنط', dresses: 'فساتين', dress: 'فساتين', jewelry: 'مجوهرات',
  jewellery: 'مجوهرات', gold: 'ذهب', silver: 'فضة', scarves: 'أوشحة', abayas: 'عبايات',
}
export const catAr = (c?: string) => { const k = (c || '').trim().toLowerCase(); return CAT_AR[k] || (c || '') }

/** One empty state for every list in the app: an icon, one line, and the action that fills it. */
export function Empty({ icon = 'bag', title, text, action }: { icon?: string; title: string; text?: string; action?: ReactNode }) {
  return <div className="empty">
    <span className="empty-ring"><Icon name={icon} size={26} /></span>
    <b>{title}</b>
    {text && <p>{text}</p>}
    {action}
  </div>
}

/** While a dialog is open the page behind it must not scroll. */
export function useBodyLock(active: boolean) {
  useEffect(() => {
    if (!active) return
    const prev = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => { document.body.style.overflow = prev }
  }, [active])
}
