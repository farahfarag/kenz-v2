#!/usr/bin/env node
/* =====================================================================================
   Kenz fix-15  -  one word

   On the code screen the link under the code boxes says "افتح Gmail". When the site is
   switched to English, every other word on that screen turns English, but this one stayed
   Arabic, because it was not in the English dictionary yet. This adds it:

       "افتح Gmail": "Open Gmail"

   That is the whole change: one line, in web/src/i18n.ts. Nothing else is touched.

   How to run it:
     put this file in the project folder and rename it to install-kenz-fix-15.js
     then, in the project folder:   node .\install-kenz-fix-15.js

   This one is built for a project that already has fix-14 (the link itself). It checks
   everything before it writes anything, backs the file up into .assistant-backup\fix-15-<time>\,
   and stops with "PATCH FAILED ... Nothing was changed" if the project is not that state.
   Safe to run twice: the second run says "already patched - nothing changed".
   ===================================================================================== */
'use strict'
const fs = require('fs')
const path = require('path')

const DATA = {"version": "fix-15", "anchors": {"web/src/otp.tsx": [["          <a className=\"link\" href=\"https://mail.google.com/mail/u/0/\" target=\"_blank\" rel=\"noreferrer\">افتح Gmail</a>", "          <a className=\"link\" href=\"https://mail.google.com/mail/u/0/\" target=\"_blank\" rel=\"noreferrer\">افتح Gmail</a>"]], "web/src/i18n.ts": [["  \"اسم المتجر\": \"Store name\",", "  \"اسم المتجر\": \"Store name\",\n  \"افتح Gmail\": \"Open Gmail\","]]}, "appends": {}}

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
console.log('Kenz fix-15')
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
const backupDir = path.join(root, '.assistant-backup', 'fix-15-' + stamp)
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
console.log('  1. restart the web window (Ctrl+C in it, then start-both.ps1 again)')
console.log('  2. open the site, switch it to English, and go to the login screen:')
console.log('     the link under the code boxes should say Open Gmail')
console.log('  3. when it looks right: git add -A, then git commit -m "' + DATA.version + '", then git push')
console.log('')
console.log('The footer still says web full-v11 - that is expected. This change is one word and')
console.log('I did not touch the version; you will see it on the login screen itself.')
console.log('')
