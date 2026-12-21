#!/usr/bin/env node
/* =====================================================================================
   Kenz fix-14  -  two small changes on top of fix-13
   1) the login code lives for 2 minutes instead of 1, and every text that says the
      lifetime says 2 minutes with it (email HTML and text, Arabic and English, WhatsApp)
   2) a link under the code boxes, "افتح Gmail", next to "تغيير الإيميل أو الرقم", that
      opens the Gmail inbox in a new tab

   How to run it:
     put this file in the project folder and rename it to install-kenz-fix-14.js
     then, in the project folder:   node .\install-kenz-fix-14.js

   This one is built for a project that already has fix-13. It checks every change
   before it writes anything, backs each file up into .assistant-backup\fix-14-<time>\,
   and stops with "PATCH FAILED ... Nothing was changed" if the project is not that state.
   ===================================================================================== */
'use strict'
const fs = require('fs')
const path = require('path')

const DATA = {"version": "fix-14", "anchors": {"api/otp.py": [["Rules: 6 digits, valid 1 minute, 5 wrong tries lock the identifier for 10 minutes,", "Rules: 6 digits, valid 2 minutes, 5 wrong tries lock the identifier for 10 minutes,"], ["TTL = timedelta(minutes=1)", "TTL = timedelta(minutes=2)"], ["            \"الكود صالح دقيقة واحدة. لو مش أنت اللي طلبه، تجاهل الرسالة.\\n\\n\"\n            \"Your Kenz login code: \" + code + \" (valid for 1 minute).\")", "            \"الكود صالح دقيقتين. لو مش أنت اللي طلبه، تجاهل الرسالة.\\n\\n\"\n            \"Your Kenz login code: \" + code + \" (valid for 2 minutes).\")"], ["        'الكود صالح دقيقة واحدة.<br>لو مش أنت اللي طلبه، تجاهل الرسالة.</div>'", "        'الكود صالح دقيقتين.<br>لو مش أنت اللي طلبه، تجاهل الرسالة.</div>'"], ["    <div style=\"text-align:center;font-size:13px;color:#6b6285;line-height:1.9;margin-top:22px\">الزرار بيفتح الموقع ويحط الرمز لوحده، مش محتاج تنسخه.<br>الرمز صالح دقيقة واحدة. لو مش أنت اللي طلبه، تجاهل الرسالة.</div>\n    <div style=\"margin-top:22px;padding-top:16px;border-top:1px solid #f0ebff;text-align:center;font-size:11px;color:#a29bb8;direction:ltr\">Your Kenz login code, valid for 1 minute</div>", "    <div style=\"text-align:center;font-size:13px;color:#6b6285;line-height:1.9;margin-top:22px\">الزرار بيفتح الموقع ويحط الرمز لوحده، مش محتاج تنسخه.<br>الرمز صالح دقيقتين. لو مش أنت اللي طلبه، تجاهل الرسالة.</div>\n    <div style=\"margin-top:22px;padding-top:16px;border-top:1px solid #f0ebff;text-align:center;font-size:11px;color:#a29bb8;direction:ltr\">Your Kenz login code, valid for 2 minutes</div>"], ["             \"كود الدخول بتاعك في Kenz. الرمز صالح دقيقة واحدة.\\n\"", "             \"كود الدخول بتاعك في Kenz. الرمز صالح دقيقتين.\\n\""], ["             \"Your Kenz login code: \" + code + \" (valid for 1 minute).\")", "             \"Your Kenz login code: \" + code + \" (valid for 2 minutes).\")"], ["        _step = \"start\"\n        try:\n            import base64 as _b64g, json as _jsong, urllib.request as _urg\n            from urllib.parse import urlencode as _urlenc\n            _step = \"token\"\n            _tok = _urg.Request(\n                \"https://oauth2.googleapis.com/token\",\n                data=_urlenc({\n                    \"client_id\": g_client,\n                    \"client_secret\": g_secret,\n                    \"refresh_token\": g_refresh,\n                    \"grant_type\": \"refresh_token\",\n                }).encode(\"utf-8\"),\n                headers={\"Content-Type\": \"application/x-www-form-urlencoded\", \"Accept\": \"application/json\"},\n            )\n            _access = _jsong.loads(_urg.urlopen(_tok, timeout=20).read().decode(\"utf-8\"))[\"access_token\"]\n            _sender = (os.environ.get(\"MAIL_FROM\") or user or \"\").strip()\n            if msg[\"From\"] is not None:\n                del msg[\"From\"]  # Message.__setitem__ appends, so drop the old From before setting the new one\n            if _sender:\n                msg[\"From\"] = \"Kenz <\" + _sender + \">\"\n            # with no address set the From header stays off and Gmail uses the account that owns the token\n            _step = \"send\"\n            _raw = _b64g.urlsafe_b64encode(msg.as_bytes().replace(b\"\\n\", b\"\\r\\n\")).decode(\"ascii\")\n            _send = _urg.Request(\n                \"https://gmail.googleapis.com/gmail/v1/users/me/messages/send\",\n                data=_jsong.dumps({\"raw\": _raw}).encode(\"utf-8\"),\n                headers={\"Authorization\": \"Bearer \" + _access, \"Content-Type\": \"application/json\", \"Accept\": \"application/json\"},\n            )\n            _urg.urlopen(_send, timeout=20).read()\n            return\n        except Exception as _gx:  # KENZ-GMAILAPI: this branch must never break the login code email\n            _det = \"step=\" + _step + \" \" + type(_gx).__name__ + \": \" + str(_gx)\n            if getattr(_gx, \"code\", None):\n                _det += \" | HTTP \" + str(_gx.code)\n                try:\n                    _body = \" \".join(_gx.read().decode(\"utf-8\", \"replace\").split())[:300]\n                except Exception:\n                    _body = \"\"\n                if _body:\n                    _det += \" | \" + _body\n            print(\"GMAILAPI failed, falling back to Mailjet/SMTP:\", _det)", "        import base64 as _b64g, json as _jsong, urllib.request as _urg\n        from urllib.parse import urlencode as _urlenc\n        _tok = _urg.Request(\n            \"https://oauth2.googleapis.com/token\",\n            data=_urlenc({\n                \"client_id\": g_client,\n                \"client_secret\": g_secret,\n                \"refresh_token\": g_refresh,\n                \"grant_type\": \"refresh_token\",\n            }).encode(\"utf-8\"),\n            headers={\"Content-Type\": \"application/x-www-form-urlencoded\", \"Accept\": \"application/json\"},\n        )\n        _access = _jsong.loads(_urg.urlopen(_tok, timeout=20).read().decode(\"utf-8\"))[\"access_token\"]\n        _sender = (os.environ.get(\"MAIL_FROM\") or user or \"\").strip()\n        if msg[\"From\"] is not None:\n            del msg[\"From\"]  # Message.__setitem__ appends, so drop the old From before setting the new one\n        if _sender:\n            msg[\"From\"] = \"Kenz <\" + _sender + \">\"\n        # with no address set the From header stays off and Gmail uses the account that owns the token\n        _raw = _b64g.urlsafe_b64encode(msg.as_bytes().replace(b\"\\n\", b\"\\r\\n\")).decode(\"ascii\")\n        _send = _urg.Request(\n            \"https://gmail.googleapis.com/gmail/v1/users/me/messages/send\",\n            data=_jsong.dumps({\"raw\": _raw}).encode(\"utf-8\"),\n            headers={\"Authorization\": \"Bearer \" + _access, \"Content-Type\": \"application/json\", \"Accept\": \"application/json\"},\n        )\n        _urg.urlopen(_send, timeout=20).read()\n        return"]], "api/whatsapp.py": [["CODE_TEXT = \"Your Kenz login code: {code}\\nValid for 1 minute. If you did not ask for it, ignore this message.\"", "CODE_TEXT = \"Your Kenz login code: {code}\\nValid for 2 minutes. If you did not ask for it, ignore this message.\""]], "web/src/otp.tsx": [["    setIdent(who); setTab(channel); setLeft(60)\n    setInfo({ channel, expires_in: 60, is_new: false, demo: false })", "    setIdent(who); setTab(channel); setLeft(120)\n    setInfo({ channel, expires_in: 120, is_new: false, demo: false })"], ["        <button type=\"button\" className=\"link\" onClick={() => { setStep('id'); setErr('') }}>تغيير الإيميل أو الرقم</button>", "        <div className=\"otp-links\">\n          <button type=\"button\" className=\"link\" onClick={() => { setStep('id'); setErr('') }}>تغيير الإيميل أو الرقم</button>\n          <a className=\"link\" href=\"https://mail.google.com/mail/u/0/\" target=\"_blank\" rel=\"noreferrer\">افتح Gmail</a>\n        </div>"]], "web/vite.config.ts": [["  define: { __SP_VERSION__: JSON.stringify('fix-13'), __SP_DIR__: JSON.stringify(process.cwd()) },", "  define: { __SP_VERSION__: JSON.stringify('full-v11'), __SP_DIR__: JSON.stringify(process.cwd()) },"]]}, "appends": {"web/src/kenz-addons.css": {"marker": "KENZ-OTP-GMAIL", "text": "\n/* KENZ-OTP-GMAIL: the two small links under the code boxes sit side by side, the same style */\n.otp-card .otp-links{display:flex;align-items:center;justify-content:center;gap:18px;flex-wrap:wrap;margin-top:8px}\n.otp-card .otp-links>button.link,.otp-card .otp-links>a.link{display:inline-block;margin:0;background:none;border:0;padding:0;\n  font:inherit;font-size:.92rem;font-weight:700;color:var(--c1,#7c3aed);cursor:pointer;text-decoration:none}\n.otp-card .otp-links>a.link:hover,.otp-card .otp-links>button.link:hover{text-decoration:underline}\n"}}}

const first = (s) => String(s).split('\n')[0].slice(0, 90)

function fail(msg) {
  console.log('')
  console.log('PATCH FAILED: ' + msg)
  console.log('Nothing was changed. Send me this whole window.')
  process.exit(1)
}

function findRoot() {
  const looks = (d) => fs.existsSync(path.join(d, 'web', 'src', 'App.tsx')) && fs.existsSync(path.join(d, 'api', 'otp.py'))
  const tries = [process.cwd(), __dirname, path.join(process.cwd(), 'shoppilot instinct'), path.join(process.cwd(), 'kenz-v2'), path.join(process.cwd(), 'kenz')]
  for (const d of tries) if (looks(d)) return d
  let d = process.cwd()
  for (let i = 0; i < 5; i++) { d = path.dirname(d); if (looks(d)) return d }
  return ''
}

const root = findRoot()
if (!root) {
  console.log('PATCH FAILED: I cannot find the Kenz project folder from here.')
  console.log('Put this file inside the project folder (the one that has web and api in it) and run it again.')
  process.exit(1)
}

const read = (p) => {
  const raw = fs.readFileSync(p, 'utf8')
  const crlf = raw.indexOf('\r\n') !== -1
  return { text: crlf ? raw.split('\r\n').join('\n') : raw, crlf }
}
const write = (p, text, crlf) => fs.writeFileSync(p, crlf ? text.split('\n').join('\r\n') : text, 'utf8')

console.log('')
console.log('Kenz fix-14')
console.log('project: ' + root)
console.log('')

// ---------- 1. work out every change in memory, write nothing yet ----------
const plans = []
for (const [rel, pairs] of Object.entries(DATA.anchors)) {
  const full = path.join(root, rel)
  if (!fs.existsSync(full)) fail('missing file ' + rel)
  const { text, crlf } = read(full)
  let out = text, n = 0
  for (const [oldT, newT] of pairs) {
    if (out.indexOf(newT) !== -1) continue
    if (out.indexOf(oldT) === -1) fail(rel + ': I cannot find this part in your file:\n     ' + first(oldT))
    const times = out.split(oldT).length - 1
    if (times > 1) fail(rel + ': this part appears ' + times + ' times, so I will not guess which one:\n     ' + first(oldT))
    out = out.split(oldT).join(newT)
    n++
  }
  plans.push({ rel, full, text, out, crlf, n })
}
const appendPlan = []
for (const [rel, info] of Object.entries(DATA.appends)) {
  const full = path.join(root, rel)
  if (!fs.existsSync(full)) fail('missing file ' + rel)
  const { text, crlf } = read(full)
  if (text.indexOf(info.marker) !== -1) continue
  appendPlan.push({ rel, full, text, out: text + info.text, crlf, n: 0 })
}

// ---------- 2. nothing to do? ----------
const changed = plans.filter((p) => p.n > 0).concat(appendPlan)
if (!changed.length) {
  console.log('already patched - nothing changed')
  console.log('')
  process.exit(0)
}

// ---------- 3. back up, then write ----------
const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19)
const backupDir = path.join(root, '.assistant-backup', 'fix-14-' + stamp)
function backup(rel) {
  const from = path.join(root, rel)
  if (!fs.existsSync(from)) return
  const to = path.join(backupDir, rel)
  fs.mkdirSync(path.dirname(to), { recursive: true })
  fs.copyFileSync(from, to)
}
function say(tag, name, note) {
  console.log('  ' + tag.padEnd(9) + ' ' + (name + ' ').padEnd(34, ' ') + (note || ''))
}
for (const p of changed) {
  backup(p.rel)
  write(p.full, p.out, p.crlf)
  say(appendPlan.indexOf(p) !== -1 ? 'APPENDED' : 'PATCHED', p.rel, p.n ? p.n + ' edits' : '')
}
for (const p of plans) if (!p.n) say('same', p.rel, '')

console.log('')
console.log('backup: ' + path.relative(root, backupDir))
console.log('')
console.log('DONE. SETUP VERSION: ' + DATA.version)
console.log('')
console.log('Next:')
console.log('  1. restart the API window (Ctrl+C in it, then start-both.ps1 again)')
console.log('  2. Ctrl+Shift+R in the browser; the footer should say: web ' + DATA.version)
console.log('  3. when it looks right: git add -A, then git commit -m "' + DATA.version + '", then git push')
console.log('')
