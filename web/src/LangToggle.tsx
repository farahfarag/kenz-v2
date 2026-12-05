import { useLang, setLang } from './i18n'

export function LangToggle() {
  const lang = useLang()
  const next = lang === 'ar' ? 'en' : 'ar'
  return <button className="langtoggle" onClick={() => setLang(next)} aria-label={lang === 'ar' ? 'Switch to English' : 'التبديل للعربية'} title={lang === 'ar' ? 'English' : 'العربية'}>
    <span aria-hidden="true">🌐</span>
    <span className={lang === 'ar' ? 'on' : ''}>عربي</span>
    <span className={lang === 'en' ? 'on' : ''}>EN</span>
  </button>
}
