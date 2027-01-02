"""KENZ-FIX-52: the buyer's invoice, by email, once the order is placed.

Her decision (WhatsApp, 2 January 2027): the invoice goes to the buyer automatically when they order,
and there is also a download button on the tracking page. This module builds the same invoice the
seller prints - store, order number, the customer, the items with their size and colour, the delivery
and the total - as an email that reads on a phone, and sends it through the same transports the login
code uses (Gmail SMTP first, then the Gmail API, then Mailjet).

It never raises into an order. No email on the account (a buyer who signed up with a phone number has
"<number>@phone.shoppilot"), no transport configured, or a refused send: the order still stands and
nothing is lost - the buyer can always download the invoice from /track.
"""
import os
from email.mime.multipart import MIMEMultipart
from email.mime.text import MIMEText
from html import escape

PHONE_MAIL = "@phone.shoppilot"


def buyer_address(user_email: str) -> str:
    """The address the invoice goes to, or "" when there is none worth writing to."""
    e = (user_email or "").strip()
    if not e or "@" not in e or e.endswith(PHONE_MAIL):
        return ""
    return e


# KENZ-FIX-53: the sheet speaks one language all the way through. The payment method and the payment
# state used to print their raw values («cod», «unpaid»); they are written out now, in the language the
# invoice is written in, and every amount carries the currency it is in.
PAY_M_AR = {"cod": "الدفع عند الاستلام", "deposit": "عربون", "instapay": "إنستاباي", "vodafone": "فودافون كاش"}
PAY_M_EN = {"cod": "Cash on delivery", "deposit": "Deposit", "instapay": "InstaPay", "vodafone": "Vodafone Cash"}
PAY_S_AR = {"unpaid": "لسه مدفوعش", "deposit_pending": "مستني العربون", "deposit_received": "العربون وصل",
            "transfer_pending": "مستني تأكيد المبلغ", "paid": "مدفوع"}
PAY_S_EN = {"unpaid": "Not paid yet", "deposit_pending": "Deposit pending", "deposit_received": "Deposit received",
            "transfer_pending": "Waiting for the transfer to be confirmed", "paid": "Paid"}


def _money(x, ar: bool = True) -> str:
    v = float(x or 0)
    s = f"{v:,.2f}"
    if s.endswith(".00"):
        s = s[:-3]
    return s + (" ج.م" if ar else " EGP")


def _deliver(msg) -> bool:
    """Send a ready message through the chain the login code uses. True when one transport took it."""
    try:
        from otp import _smtp_send
        if (os.getenv("SMTP_USER") or "").strip() and (os.getenv("SMTP_PASS") or "").strip():
            _smtp_send(msg)
            return True
    except Exception as x:
        print("invoice mail: SMTP failed:", type(x).__name__, x)
    try:
        from otp import _gmail_api_send
        if (os.getenv("GOOGLE_REFRESH_TOKEN") or "").strip():
            _gmail_api_send(msg)
            return True
    except Exception as x:
        print("invoice mail: Gmail API failed:", type(x).__name__, x)
    try:
        pub = (os.getenv("MJ_APIKEY_PUBLIC") or "").strip()
        priv = (os.getenv("MJ_APIKEY_PRIVATE") or "").strip()
        if pub and priv:
            import base64, json, urllib.request
            from_addr = (os.getenv("MAIL_FROM") or os.getenv("SMTP_USER") or "").strip()
            to_addr = (msg["To"] or "").split(",")[0].strip()
            payload = {"Messages": [{
                "From": {"Email": from_addr, "Name": "Kenz"},
                "To": [{"Email": to_addr}],
                "Subject": msg["Subject"],
                "HTMLPart": _html_of(msg),
            }]}
            req = urllib.request.Request(
                "https://api.mailjet.com/v3.1/send",
                data=json.dumps(payload).encode(),
                headers={"Content-Type": "application/json",
                         "Authorization": "Basic " + base64.b64encode(f"{pub}:{priv}".encode()).decode()})
            urllib.request.urlopen(req, timeout=20).read()
            return True
    except Exception as x:
        print("invoice mail: Mailjet failed:", type(x).__name__, x)
    return False


def _html_of(msg) -> str:
    for part in msg.walk():
        if part.get_content_type() == "text/html":
            return part.get_payload(decode=True).decode("utf-8", "replace")
    return ""


def _pay_m(v, ar: bool = True) -> str:
    """The payment method as a person reads it, never as it is stored."""
    v = (v or "cod")
    return (PAY_M_AR if ar else PAY_M_EN).get(v, v)


def _pay_s(v, ar: bool = True) -> str:
    """The payment state as a person reads it, never as it is stored."""
    v = (v or "unpaid")
    return (PAY_S_AR if ar else PAY_S_EN).get(v, v)


def invoice_html(store_name: str, order, items: list, subtotal: float, shipping: float, total: float,
                 track_url: str = "", ar: bool = True) -> str:
    rows = []
    for i in items:
        bits = []
        if i.get("color"):
            bits.append(("لون " if ar else "colour ") + escape(str(i["color"])))
        if i.get("size"):
            bits.append(("مقاس " if ar else "size ") + escape(str(i["size"])))
        note = (" <span style='color:#7a6a90'>(" + "، ".join(bits) + ")</span>") if bits else ""
        rows.append(
            "<tr>"
            f"<td style='padding:9px 10px;border-bottom:1px solid #eee2f7'>{escape(str(i.get('name') or ''))}{note}</td>"
            f"<td style='padding:9px 10px;border-bottom:1px solid #eee2f7;text-align:center'>{int(i.get('quantity') or 0)}</td>"
            f"<td style='padding:9px 10px;border-bottom:1px solid #eee2f7;text-align:left;white-space:nowrap'>{_money(i.get('unit_price'), ar)}</td>"
            f"<td style='padding:9px 10px;border-bottom:1px solid #eee2f7;text-align:left;white-space:nowrap'>{_money(float(i.get('unit_price') or 0) * int(i.get('quantity') or 0), ar)}</td>"
            "</tr>")
    ship_row = (f"<tr><td colspan='3' style='padding:6px 10px;text-align:left;color:#6b5b83'>{'الشحن' if ar else 'Delivery'}</td>"
                f"<td style='padding:6px 10px;text-align:left;color:#6b5b83'>{_money(shipping, ar)}</td></tr>") if float(shipping or 0) > 0 else ""
    button = (f"<a href='{escape(track_url)}' style='display:inline-block;background:#ff5fa2;color:#fff;"
              "text-decoration:none;font-weight:800;padding:11px 22px;border-radius:12px'>"
              + ("تابع طلبك" if ar else "Track your order") + "</a>") if track_url else ""
    return f"""<!doctype html><html dir="{'rtl' if ar else 'ltr'}" lang="{'ar' if ar else 'en'}">
<body style="margin:0;background:#f7f2ff;font-family:Segoe UI,Tahoma,Arial,sans-serif;color:#241a33">
<div style="max-width:560px;margin:0 auto;padding:18px">
  <div style="background:linear-gradient(160deg,#2a1152,#4c1d95);color:#f4eeff;border-radius:16px 16px 0 0;padding:20px 22px">
    <div style="font-size:20px;font-weight:900">Kenz</div>
    <div style="opacity:.85;font-size:12.5px;margin-top:4px">{escape(store_name)}</div>
  </div>
  <div style="background:#fff;padding:20px 22px;border-radius:0 0 16px 16px">
    <h1 style="font-size:18px;margin:0 0 4px">{'فاتورة' if ar else 'Invoice'} #{order.id}</h1>
    <p style="margin:0 0 14px;color:#6b5b83;font-size:13px">
      {'العميل' if ar else 'Customer'}: <b>{escape(order.customer_name or '')}</b> ·
      {'التليفون' if ar else 'Phone'}: <span dir="ltr">{escape(order.customer_phone or '')}</span>
    </p>
    <p style="margin:0 0 14px;color:#6b5b83;font-size:13px">
      {'العنوان' if ar else 'Address'}: {escape(order.address or '')}{(' · ' + escape(order.governorate)) if getattr(order, 'governorate', '') else ''}
    </p>
    <table style="width:100%;border-collapse:collapse;font-size:13px">
      <thead><tr style="background:#f7f2ff">
        <th style="padding:8px 10px;text-align:right">{'المنتج' if ar else 'Item'}</th>
        <th style="padding:8px 10px;text-align:center">{'الكمية' if ar else 'Qty'}</th>
        <th style="padding:8px 10px;text-align:left">{'السعر' if ar else 'Price'}</th>
        <th style="padding:8px 10px;text-align:left">{'الإجمالي' if ar else 'Total'}</th>
      </tr></thead>
      <tbody>{''.join(rows)}</tbody>
      <tfoot>
        <tr><td colspan='3' style='padding:8px 10px;text-align:left;color:#6b5b83'>{'الإجمالي الفرعي' if ar else 'Subtotal'}</td>
            <td style='padding:8px 10px;text-align:left;color:#6b5b83'>{_money(subtotal, ar)}</td></tr>
        {ship_row}
        <tr><td colspan='3' style='padding:10px;text-align:left;font-weight:900'>{'الإجمالي' if ar else 'Total'}</td>
            <td style='padding:10px;text-align:left;font-weight:900'>{_money(total, ar)}</td></tr>
      </tfoot>
    </table>
    <p style="margin:16px 0 0;font-size:12.5px;color:#6b5b83">
      {'طريقة الدفع' if ar else 'Payment'}: {escape(_pay_m(order.payment_method, ar))} ·
      {'حالة الدفع' if ar else 'Payment status'}: {escape(_pay_s(order.payment_status, ar))}
    </p>
    <p style="margin:20px 0 0">{button}</p>
    <p style="margin:18px 0 0;font-size:11.5px;color:#9a8cae">Kenz · kenz.eg.app@gmail.com</p>
  </div>
</div></body></html>"""


def send_order_invoice(db, order, buyer_email: str, track_base: str = "") -> bool:
    """Build and send one invoice. Returns True when it went out. Never raises."""
    try:
        to = buyer_address(buyer_email)
        if not to:
            return False
        import models as m
        store = db.get(m.Store, order.store_id)
        rows = []
        subtotal = 0.0
        for it in db.query(m.OrderItem).filter(m.OrderItem.order_id == order.id).all():
            p = db.get(m.Product, it.product_id)
            line = float(it.unit_price) * it.quantity
            subtotal += line
            rows.append({"name": (p.name if p else f"#{it.product_id}"), "color": it.color or "",
                         "size": getattr(it, "size", "") or "", "quantity": it.quantity,
                         "unit_price": float(it.unit_price)})
        shipping = float(getattr(order, "shipping_fee", 0) or 0)
        total = subtotal + shipping
        track_url = (track_base.rstrip("/") + "/track") if track_base else ""
        html = invoice_html(store.name if store else "Kenz", order, rows, subtotal, shipping, total, track_url)
        msg = MIMEMultipart("alternative")
        msg["Subject"] = f"فاتورة طلبك #{order.id} من Kenz"
        sender = (os.getenv("MAIL_FROM") or os.getenv("SMTP_USER") or "").strip()
        if sender:
            msg["From"] = "Kenz <" + sender + ">"
        msg["To"] = to
        plain = (f"فاتورة طلبك #{order.id} من {store.name if store else 'Kenz'}\n"
                 f"الإجمالي: {_money(total)}\n"
                 + (f"تابع الطلب: {track_url}\n" if track_url else ""))
        msg.attach(MIMEText(plain, "plain", "utf-8"))
        msg.attach(MIMEText(html, "html", "utf-8"))
        return _deliver(msg)
    except Exception as x:
        print("invoice mail skipped:", type(x).__name__, x)
        return False
