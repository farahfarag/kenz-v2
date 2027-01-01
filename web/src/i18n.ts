import { useSyncExternalStore } from 'react'
import { EXTRA, RULES } from './i18n_extra'
import { EXTRA2, RULES2 } from './i18n_en2'
import { KZ_TABLE } from './kz-i18n-table'

export type Lang = 'ar' | 'en'
const KEY = 'sp_lang'
let lang: Lang = (typeof localStorage !== 'undefined' && localStorage.getItem(KEY) === 'en') ? 'en' : 'ar'
const subs = new Set<() => void>()

function apply() {
  document.documentElement.lang = lang
  document.documentElement.dir = lang === 'ar' ? 'rtl' : 'ltr'
  document.title = lang === 'ar' ? 'Kenz' : 'Kenz'
}
apply()

export const getLang = () => lang
export const dir = () => (lang === 'ar' ? 'rtl' : 'ltr')
export function setLang(l: Lang) {
  lang = l
  try { localStorage.setItem(KEY, l) } catch { /* private mode */ }
  apply(); subs.forEach((f) => f()); sweep()
}
export const useLang = () => useSyncExternalStore((f) => { subs.add(f); return () => { subs.delete(f) } }, getLang)

/** Arabic is the source text. In English mode each Arabic string is looked up here. Unknown strings stay as they are. */
export function t(s: string): string {
  if (lang === 'ar' || !s) return s
  const m = /^(\s*)([\s\S]*?)(\s*)$/.exec(s)!
  const hit = EN[m[2]]
  return hit === undefined ? s : m[1] + hit + m[3]
}

const AR_ERR: Record<string, string> = {
  'Login required': 'لازم تسجّل دخول', 'Invalid token': 'الجلسة انتهت، سجّل دخول تاني', 'Sellers only': 'للبائعين بس',
  'Create your store first': 'اعمل متجرك الأول', 'Buyers only': 'للمشترين بس', 'Email already used': 'الإيميل مستخدم قبل كده',
  'Wrong email or password': 'الإيميل أو كلمة السر غلط', 'You already have a store': 'عندك متجر بالفعل', 'Slug already used': 'الرابط ده مستخدم',
  'Product not found': 'المنتج مش موجود', 'Stock cannot go below zero': 'المخزون مينفعش يبقى أقل من صفر', 'Order not found': 'الطلب مش موجود',
  'Order already canceled': 'الطلب ملغي بالفعل', 'Store not found': 'المتجر مش موجود', 'Cart item not found': 'المنتج مش في السلة', 'Cart is empty': 'السلة فاضية', 'Out of stock': 'المنتج خلص',
}
const EN_ERR: Record<string, string> = { 'اللون غير متاح': 'Color not available for' }
/** Server errors come in English (and one in Arabic); show them in the chosen language. */
export function errText(d: string): string {
  if (lang === 'ar') {
    if (AR_ERR[d]) return AR_ERR[d]
    const ns = /^Not enough stock for (.+)$/.exec(d); if (ns) return `المخزون مش كفاية لـ ${ns[1]}`
    return d
  }
  const m = /^اللون غير متاح لـ (.+)$/.exec(d); if (m) return `${EN_ERR['اللون غير متاح']} ${m[1]}`
  return d
}

const EN: Record<string, string> = {
  "+ طلب من إنستجرام / واتساب": "+ Order from Instagram / WhatsApp",
  "+ لون جديد": "+ New color",
  "+ مصروف": "+ Expense",
  "+ منتج جديد": "+ New product",
  "+1 مخزون": "+1 stock",
  "-1 مخزون": "-1 stock",
  "3 شهور": "3 months",
  "30 يوم": "30 days",
  "7 أيام": "7 days",
  "= صافي الربح": "= Net profit",
  "· مصاريف": "· expenses",
  "آخر الطلبات": "Latest orders",
  "أدِر منتجاتك وطلباتك ومخزونك وأرباحك في منصة واحدة ذكية، وخلّي عملاءك يشتروا منك من مكان واحد.": "Manage your products, orders, stock and profit in one smart platform, and let your customers buy from you in one place.",
  "أضف للسلة": "Add to cart",
  "ألوان": "colors",
  "إجمالي": "Total",
  "إجمالي الإيرادات": "Total revenue",
  "إجمالي المبيعات": "Total sales",
  "إجمالي المصاريف": "Total expenses",
  "إدارة متجرك بسهولة": "Manage your store with ease",
  "إضافة": "Add",
  "إغلاق": "Close",
  "إلغاء": "Cancel",
  "أنت داخل كبائع. اعمل خروج وبعدين سجّل حساب جديد بنوع \"مشتري\".": "You are signed in as a seller. Log out, then sign up with a new \"Buyer\" account.",
  "إنستجرام": "Instagram",
  "إنشاء الحساب": "Create account",
  "إنشاء المتجر": "Create store",
  "إنشاء حساب": "Sign up",
  "ابدأ دلوقتي ←": "Get started →",
  "اتحفظ": "Saved",
  "اتسلم": "Delivered",
  "اتشحن": "Shipped",
  "اختر": "Choose",
  "اختر صورة من جهازك": "Choose a photo from your device",
  "اختر لوجو المتجر": "Choose store logo",
  "اسم العميل": "Customer name",
  "اسم اللون (مثلاً أحمر)": "Color name (e.g. red)",
  "اسم المتجر": "Store name",
  "افتح Gmail": "Open Gmail",
  "اشتري من متاجر موثوقة في مكان واحد.": "Shop from trusted stores in one place.",
  "اعمل متجرك": "Create your store",
  "اكتشف منتجات حلوة": "Discover lovely products",
  "اكتشف واشتري": "Discover and shop",
  "الأداء": "Performance",
  "الأكثر مبيعاً": "Best sellers",
  "الأكثر مبيعاً ←": "Best sellers →",
  "الألوان (اختياري)": "Colors (optional)",
  "الإجمالي": "Total",
  "الإجمالي:": "Total:",
  "الإيرادات": "Revenue",
  "الإيميل": "Email",
  "الاسم": "Name",
  "التحليلات": "Analytics",
  "التصنيف": "Category",
  "التصنيفات": "Categories",
  "التكلفة": "Cost",
  "التليفون": "Phone",
  "الدفع عند الاستلام": "Cash on delivery",
  "الرابط (حروف إنجليزي صغيرة وأرقام وشرطة)": "Link (lowercase English letters, numbers and dashes)",
  "الربح يوم بيوم (آخر 14 يوم)": "Daily profit (last 14 days)",
  "السلة": "Cart",
  "السلة فاضية.": "Your cart is empty.",
  "السوق": "Market",
  "الطلبات": "Orders",
  "الطلبات (": "Orders (",
  "العنوان": "Address",
  "الكل": "All",
  "الكمية": "Quantity",
  "الكمية:": "Quantity:",
  "اللون": "Color",
  "المبلغ (ج.م)": "Amount (EGP)",
  "المبيعات آخر 14 يوم ←": "Sales, last 14 days →",
  "المصاريف": "Expenses",
  "المصاريف:": "Expenses:",
  "المنتج": "Product",
  "المنتجات": "Products",
  "المنتجات (": "Products (",
  "بائع (صاحب متجر)": "Seller (store owner)",
  "باقي": "left:",
  "بيحمل...": "Loading...",
  "تأكيد الطلب": "Confirm order",
  "تابع أداءك وأرباحك": "Track your performance and profit",
  "تانية": "Other",
  "تحت السيطرة.": "under control.",
  "تسجيل الدخول": "Log in",
  "تسجيل الطلب": "Save order",
  "تصفح السوق": "Browse the market",
  "تعديل": "Edit",
  "تفاصيل المبيعات": "Sales details",
  "تفاصيل صافي الربح": "Net profit details",
  "تكلفة": "cost",
  "تلغي الطلب؟ المخزون هيرجع.": "Cancel this order? The stock will be restored.",
  "ج": "EGP",
  "ج · تكلفة": "EGP · cost",
  "جه منين": "Source",
  "حد التنبيه": "Alert level",
  "حفظ": "Save",
  "حفظ التعديل": "Save changes",
  "خروج": "Log out",
  "دخول": "Log in",
  "دخول / حساب جديد": "Log in / Sign up",
  "دوّر على منتج...": "Search for a product...",
  "رابط المتجر:": "Store link:",
  "سجّل دخول أو اعمل حساب جديد بنوع \"مشتري\" عشان تضيف للسلة.": "Log in or sign up with a \"Buyer\" account to add to your cart.",
  "سعر البيع": "Selling price",
  "شوف السوق": "See the market",
  "شوف صفحة المتجر للمشترين ←": "See the store page buyers see →",
  "صافي الربح": "Net profit",
  "صباح الخير": "Good morning",
  "صورة اللون": "Color photo",
  "طلب #": "Order #",
  "طلب (من غير الملغي)": "orders (excluding canceled)",
  "طلباتي": "My orders",
  "عدد الطلبات": "Number of orders",
  "عرض الكل": "View all",
  "عندي حساب": "I have an account",
  "فتح صفحة التحليلات ←": "Open analytics →",
  "فتح صفحة الطلبات ←": "Open orders →",
  "قطعة": "pcs",
  "كل المنتجات كميتها كويسة.": "All products have enough stock.",
  "كلمة السر": "Password",
  "لازم حساب مشتري": "A buyer account is needed",
  "لسه مفيش طلبات.": "No orders yet.",
  "لسه مفيش مبيعات.": "No sales yet.",
  "لسه مفيش مبيعات. سجّل طلب من صفحة الطلبات.": "No sales yet. Add an order from the Orders page.",
  "لسه مفيش منتجات. دوس \"منتج جديد\".": "No products yet. Tap \"New product\".",
  "لو المنتج بأكتر من لون، ضيف كل لون بصورته، والمشتري يختار اللون ويشوف صورته.": "If the product comes in several colors, add each color with its photo, and the buyer picks a color and sees its photo.",
  "لوحة التحكم": "Dashboard",
  "مبيعات": "sales",
  "متاح:": "Available:",
  "متجر على Kenz": "A store on Kenz",
  "متجري": "My store",
  "مساء الخير": "Good evening",
  "مسح": "Delete",
  "مسح الصورة": "Remove photo",
  "مسح اللوجو": "Remove logo",
  "مشتري": "Buyer",
  "مشروعك،": "Your business,",
  "معنديش حساب": "I don't have an account",
  "مفيش حركة لسه.": "No activity yet.",
  "مفيش طلبات.": "No orders.",
  "مفيش مبيعات لسه.": "No sales yet.",
  "مفيش مصاريف.": "No expenses.",
  "مفيش منتجات مطابقة.": "No matching products.",
  "ملاحظة": "Note",
  "من": "from",
  "منتج كميته قليلة": "products are low on stock",
  "منتج متاح": "products available",
  "منتجات المتجر": "Store products",
  "منتجات مميزة": "Featured products",
  "نوع الحساب": "Account type",
  "هامش الربح": "Profit margin",
  "هامش الربح ←": "Profit margin →",
  "واتساب": "WhatsApp",
  "وصف المتجر (بيظهر للمشترين)": "Store description (shown to buyers)",
  "وصف قصير": "Short description",
  "← كل المتاجر": "← All stores",
  "← لوحة التحكم": "← Dashboard",
  "− المصاريف": "− Expenses",
  "− تكلفة البضاعة": "− Cost of goods",
  "⚠️ تنبيه المخزون ←": "⚠️ Stock alert →",
  "✕ إلغاء فلتر المتجر": "✕ Clear store filter",
  "الموقع": "Website",
  "قربت تخلص": "almost out",
  "اتضاف": "Added",
  "للسلة": "to cart",
  "تمسح": "Delete",
  "؟": "?",
  "منتج": "Product",
  "بيانات غلط: راجع الحقول": "Invalid data: please check the fields",
  "حصل خطأ": "Something went wrong",
  "ملابس": "Clothing",
  "إكسسوارات": "Accessories",
  "شنط": "Bags",
  "شحن": "Shipping",
  "إعلانات": "Ads",
  "خامات": "Materials",
  "إيجار": "Rent",
  "جديد": "New",
  "اتلغى": "Canceled",
  "إعلان": "Ads",
  "طلب": "Order",
  "العربون المطلوب": "Deposit due",
  "متاح": "In stock",
  "لسه مفيش طلبات": "No orders yet",
  "طلباتك من السوق بتظهر هنا، وتقدر تتابع حالتها.": "Your market orders show up here, and you can follow their status.",
  "ابعت المبلغ على الرقم ده، وأول ما يوصل الطلب هيتأكد.": "Send the amount to this number, and the order is confirmed as soon as it arrives.",
  "مستني العربون": "Deposit pending",
  "عربون": "Deposit",
  // KENZ-PROOF: the transfer receipt on a deposit order
  "صورة التحويل": "Transfer receipt",
  "صورة التحويل (اختياري)": "Transfer receipt (optional)",
  "لو حوّلت العربون، ارفع صورة التحويل عشان البائع يشوفها مع الطلب.": "If you already sent the deposit, upload the transfer receipt so the seller sees it with the order.",
  "ارفع صورة التحويل": "Upload the transfer receipt",
  "تغيير الصورة": "Change the photo",
  "امسح الصورة": "Remove the photo",
  "الصورة مش مقروءة، جرّب صورة تانية": "That photo did not load, try another one",
  // KENZ-WEEKLY / KENZ-INTEL / KENZ-QR / KENZ-INVOICE
  "ملخص الأسبوع من كنز": "Kenz weekly summary",
  "تحديث": "Refresh",
  "بجهز ملخص الأسبوع...": "Preparing this week's summary...",
  "مكتوب من كنز على أرقام متجرك": "Written by Kenz from your store's numbers",
  "من أرقام متجرك مباشرة": "Straight from your store's numbers",
  "متاح في PRO": "Available on PRO",
  "أرقام متجرك تتحول لإجابات: مين بيكسب، مين بيخسر، والمصاريف، وتوقع الشهر الجاي.": "Your numbers turned into answers: what earns, what loses, your expenses and next month's forecast.",
  "من أرقام متجرك": "From your store's numbers",
  "بحسب...": "Calculating...",
  "صافي ربح الشهر": "Net profit this month",
  "أكتر منتج بيكسب": "Top earning product",
  "مفيش مبيعات لسه": "No sales yet",
  "منتج بيخسر": "Losing product",
  "مفيش": "None",
  "عن الشهر اللي فات": "vs last month",
  "توقع الشهر الجاي": "Next month forecast",
  "التوقع تقدير من أرقام الشهر ده والشهر اللي فات، مش وعد.": "The forecast is an estimate from this month and last month, not a promise.",
  "لينك المتجر والـ QR": "Store link and QR",
  "ده لينك متجرك. اطبعه أو حطه في المحل، وأي حد يصوّره بكاميرا الموبايل يفتح صفحة متجرك على كنز.": "This is your store's link. Print it or put it in the shop: anyone who scans it with their phone camera opens your store page on Kenz.",
  "انسخ اللينك": "Copy the link",
  "اتنسخ": "Copied",
  "نزّل صورة الـ QR": "Download the QR image",
  "كود QR لصفحة المتجر": "QR code for the store page",
  "الاسم على الكود": "Name on the code",
  "فاتورة": "Invoice",
  "فاتورة للعميل (PDF)": "Invoice for the customer (PDF)",
  // KENZ-NOTE: the optional notes box at checkout
  "ملاحظات": "Notes",
  "ملاحظات (اختياري)": "Notes (optional)",
  "أي حاجة تحب تقولها للبائع: المقاس، وقت التسليم، لون تاني...": "Anything you want the seller to know: size, delivery time, another colour...",
}

Object.assign(EN, EXTRA)
Object.assign(EN, EXTRA2)
// KENZ-I18N-ONE: the hand-written screens' strings join the same dictionary, so one pass
// translates them and the same pass puts the Arabic back when the language switches.
for (const [ar, en] of KZ_TABLE) if (EN[ar] === undefined) EN[ar] = en
RULES.push(...RULES2)

/* ---------- live translation of everything on the page ----------
   Arabic stays the source text in the code. In English mode every text node and the
   placeholder/title/aria-label/alt attributes are looked up in the dictionary above
   (or matched by a pattern for texts with numbers/names). The original is remembered so
   switching back to Arabic restores it exactly. */
const ATTRS = ['placeholder', 'title', 'aria-label', 'alt']
const AR_RE = /[\u0600-\u06FF]/
function tr(s: string): string {
  const m = /^(\s*)([\s\S]*?)(\s*)$/.exec(s)!
  const core = m[2]
  if (!core || !AR_RE.test(core)) return s
  let out = EN[core]
  if (out === undefined) for (const [re, rep] of RULES) { if (re.test(core)) { out = core.replace(re, rep); break } }
  return out === undefined ? s : m[1] + out + m[3]
}
const nodeRec = new WeakMap<Node, { orig: string; shown: string }>()
const attrRec = new WeakMap<Element, Record<string, { orig: string; shown: string }>>()

function doText(n: Text) {
  const cur = n.nodeValue ?? ''
  let rec = nodeRec.get(n)
  if (rec && cur !== rec.shown) rec = undefined  // React wrote a new value: that is the new original
  const orig = rec ? rec.orig : cur
  const shown = lang === 'en' ? tr(orig) : orig
  if (shown !== cur) n.nodeValue = shown
  if (lang === 'en' && shown !== orig) nodeRec.set(n, { orig, shown }); else nodeRec.delete(n)
}
function doAttrs(el: Element) {
  let recs = attrRec.get(el)
  for (const a of ATTRS) {
    const cur = el.getAttribute(a)
    if (cur === null) continue
    let r = recs?.[a]
    if (r && cur !== r.shown) r = undefined
    const orig = r ? r.orig : cur
    const shown = lang === 'en' ? tr(orig) : orig
    if (shown !== cur) el.setAttribute(a, shown)
    if (lang === 'en' && shown !== orig) { recs = recs ?? {}; recs[a] = { orig, shown }; attrRec.set(el, recs) } else if (recs) delete recs[a]
  }
}
function walk(root: Node) {
  if (root.nodeType === 3) { doText(root as Text); return }
  if (root.nodeType !== 1) return
  const el = root as Element
  if (el.tagName === 'SCRIPT' || el.tagName === 'STYLE' || el.closest('[data-i18n-skip]')) return
  doAttrs(el)
  const w = document.createTreeWalker(el, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT)
  let n: Node | null
  while ((n = w.nextNode())) {
    if (n.nodeType === 3) doText(n as Text)
    else { const e = n as Element; if (e.tagName !== 'SCRIPT' && e.tagName !== 'STYLE') doAttrs(e) }
  }
}
let busy = false
function sweep() { if (typeof document === 'undefined' || !document.body) return; busy = true; try { walk(document.body); document.title = 'Kenz' } finally { busy = false } }
export function initI18n() {
  sweep()
  new MutationObserver((muts) => {
    if (busy) return
    busy = true
    try {
      for (const m of muts) {
        if (m.type === 'characterData') doText(m.target as Text)
        else if (m.type === 'attributes') doAttrs(m.target as Element)
        else m.addedNodes.forEach((n) => walk(n))
      }
    } finally { busy = false }
  }).observe(document.body, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ATTRS })
}
