import { useSyncExternalStore } from 'react'

export type Lang = 'ar' | 'en'
const KEY = 'sp_lang'
let lang: Lang = (typeof localStorage !== 'undefined' && localStorage.getItem(KEY) === 'en') ? 'en' : 'ar'
const subs = new Set<() => void>()

function apply() {
  document.documentElement.lang = lang
  document.documentElement.dir = lang === 'ar' ? 'rtl' : 'ltr'
  document.title = lang === 'ar' ? 'ShopPilot' : 'ShopPilot'
}
apply()

export const getLang = () => lang
export const dir = () => (lang === 'ar' ? 'rtl' : 'ltr')
export function setLang(l: Lang) {
  lang = l
  try { localStorage.setItem(KEY, l) } catch { /* private mode */ }
  apply(); subs.forEach((f) => f())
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
  'Login required': 'لازم تسجلي دخول', 'Invalid token': 'الجلسة انتهت، سجلي دخول تاني', 'Sellers only': 'للبائعات بس',
  'Create your store first': 'اعملي متجرك الأول', 'Buyers only': 'للمشتريات بس', 'Email already used': 'الإيميل مستخدم قبل كده',
  'Wrong email or password': 'الإيميل أو كلمة السر غلط', 'You already have a store': 'عندك متجر بالفعل', 'Slug already used': 'الرابط ده مستخدم',
  'Product not found': 'المنتج مش موجود', 'Stock cannot go below zero': 'المخزون مينفعش يبقى أقل من صفر', 'Order not found': 'الطلب مش موجود',
  'Order already canceled': 'الطلب ملغي بالفعل', 'Store not found': 'المتجر مش موجود', 'Cart item not found': 'المنتج مش في السلة', 'Cart is empty': 'السلة فاضية',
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
  "أدّي منتجاتك وطلباتك ومخزونك وأرباحك في منصة واحدة ذكية، وخلّي عملاءك يشتروا منك من مكان واحد.": "Manage your products, orders, stock and profit in one smart platform, and let your customers buy from you in one place.",
  "أضيفي للسلة": "Add to cart",
  "ألوان": "colors",
  "إجمالي": "Total",
  "إجمالي الإيرادات": "Total revenue",
  "إجمالي المبيعات": "Total sales",
  "إجمالي المصاريف": "Total expenses",
  "إدارة متجرك بسهولة": "Manage your store with ease",
  "إضافة": "Add",
  "إغلاق": "Close",
  "إلغاء": "Cancel",
  "إنتي داخلة كبائعة. اعملي خروج وبعدين سجلي حساب جديد بنوع \"مشترية\".": "You are signed in as a seller. Log out, then sign up with a new \"Buyer\" account.",
  "إنستجرام": "Instagram",
  "إنشاء الحساب": "Create account",
  "إنشاء المتجر": "Create store",
  "إنشاء حساب": "Sign up",
  "ابدأ دلوقتي ←": "Get started →",
  "اتحفظ": "Saved",
  "اتسلم": "Delivered",
  "اتشحن": "Shipped",
  "اختاري": "Choose",
  "اختاري صورة من جهازك": "Choose a photo from your device",
  "اختاري لوجو المتجر": "Choose store logo",
  "اسم العميلة": "Customer name",
  "اسم اللون (مثلاً أحمر)": "Color name (e.g. red)",
  "اسم المتجر": "Store name",
  "اشتري من متاجر موثوقة في مكان واحد.": "Shop from trusted stores in one place.",
  "اعملي متجرك": "Create your store",
  "اكتشفي منتجات حلوة": "Discover lovely products",
  "اكتشفي واشتري": "Discover and shop",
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
  "المبلغ (ج)": "Amount (EGP)",
  "المبيعات آخر 14 يوم ←": "Sales, last 14 days →",
  "المصاريف": "Expenses",
  "المصاريف:": "Expenses:",
  "المنتج": "Product",
  "المنتجات": "Products",
  "المنتجات (": "Products (",
  "بائعة (صاحبة متجر)": "Seller (store owner)",
  "باقي": "left:",
  "بيحمل...": "Loading...",
  "تأكيد الطلب": "Confirm order",
  "تابعي أداءك وأرباحك": "Track your performance and profit",
  "تانية": "Other",
  "تحت السيطرة.": "under control.",
  "تسجيل الدخول": "Log in",
  "تسجيل الطلب": "Save order",
  "تصفحي السوق": "Browse the market",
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
  "دوري على منتج...": "Search for a product...",
  "رابط المتجر:": "Store link:",
  "سجلي دخول أو اعملي حساب جديد بنوع \"مشترية\" عشان تضيفي للسلة.": "Log in or sign up with a \"Buyer\" account to add to your cart.",
  "سعر البيع": "Selling price",
  "شوفي السوق": "See the market",
  "شوفي صفحة المتجر للمشترين ←": "See the store page buyers see →",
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
  "لازم حساب مشترية": "A buyer account is needed",
  "لسه مفيش طلبات.": "No orders yet.",
  "لسه مفيش مبيعات.": "No sales yet.",
  "لسه مفيش مبيعات. سجلي طلب من صفحة الطلبات.": "No sales yet. Add an order from the Orders page.",
  "لسه مفيش منتجات. دوسي \"منتج جديد\".": "No products yet. Tap \"New product\".",
  "لو المنتج بأكتر من لون، ضيفي كل لون بصورته، والمشترية تختار اللون وتشوف صورته.": "If the product comes in several colors, add each color with its photo, and the buyer picks a color and sees its photo.",
  "لوحة التحكم": "Dashboard",
  "مبيعات": "sales",
  "متاح:": "Available:",
  "متجر على ShopPilot": "A store on ShopPilot",
  "متجري": "My store",
  "مساء الخير": "Good evening",
  "مسح": "Delete",
  "مسح الصورة": "Remove photo",
  "مسح اللوجو": "Remove logo",
  "مشترية": "Buyer",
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
  "تمسحي": "Delete",
  "؟": "?",
  "منتج": "Product",
  "بيانات غلط: راجعي الحقول": "Invalid data: please check the fields",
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
}
