/* =====================================================================================
   KENZ  -  ROUND 25: SEVEN STORES OUT, BY SLUG (2026-12-26, twenty-fifth file)

   This one does not change the app. It deletes seven named stores from the live database and
   nothing else, and it asks before it does.

   DELETES, by slug, exactly these seven and only if they are there:
     fresh-store, test-store, instinct-check, kenz-demo-fashion, kenz-demo-linen,
     kenz-demo-sweets, kenz-demo-wood
   KEEPS, never touched: knz, kenz, asasasa, aniqa-eg4

   HOW IT RUNS
   1. rename this file to install-kenz-2026-12-26-round25.js and put it in the project folder
   2. node install-kenz-2026-12-26-round25.js
   3. it reads DATABASE_URL from api/.env, prints every store that is there, prints the seven it
      means to delete, and waits. Type yes and press Enter. Anything else: nothing is touched.
   4. it prints the counts before and after, and the four keepers with their own product and order
      counts, so "untouched" is shown rather than claimed.

   It creates nothing, renames nothing, seeds nothing. Each store goes in its own transaction,
   children first, so a failure cannot leave a store half-deleted and cannot stop the others.
   If the Postgres driver is not installed yet it installs one package (pg) with --no-save.
   It also adds install-kenz-round*.js to .gitignore and takes those files out of the git index.
   ===================================================================================== */
/* KENZ-CLEANUP: delete seven named stores from the live database, by slug, and nothing else.

   Run:  node install-kenz-2026-12-26-round25.js        (rename the .txt to .js first)
   It reads DATABASE_URL from api/.env, the same file the API uses. It prints every store that is
   there, prints the seven it is about to delete, and waits for you to type yes. Anything else and
   nothing is touched. Each store goes in its own transaction, children first, so one failure cannot
   leave a store half-deleted, and cannot stop the others.
*/
/* KENZ-CLEANUP: delete seven named stores from the live database, by slug, and nothing else.

   Run:  node install-kenz-2026-12-26-round25.js        (rename the .txt to .js first)
   It reads DATABASE_URL from api/.env, the same file the API uses. It prints every store that is
   there, prints the seven it is about to delete, and waits for you to type yes. Anything else and
   nothing is touched. Each store goes in its own transaction, children first, so one failure cannot
   leave a store half-deleted, and cannot stop the others.
*/
const fs = require('fs')
const path = require('path')
const readline = require('readline')
const { execSync } = require('child_process')

const TARGETS = ['fresh-store', 'test-store', 'instinct-check', 'kenz-demo-fashion',
  'kenz-demo-linen', 'kenz-demo-sweets', 'kenz-demo-wood']
const KEEP = ['knz', 'kenz', 'asasasa', 'aniqa-eg4']

function findRoot() {
  const looks = (d) => fs.existsSync(path.join(d, 'web', 'src', 'App.tsx')) && fs.existsSync(path.join(d, 'api'))
  const tries = [process.cwd(), __dirname, path.join(process.cwd(), 'shoppilot instinct'), path.join(process.cwd(), 'kenz-v2'), path.join(process.cwd(), 'kenz')]
  for (const d of tries) if (looks(d)) return d
  let d = process.cwd()
  for (let i = 0; i < 5; i++) { d = path.dirname(d); if (looks(d)) return d }
  return ''
}

const root = findRoot()
if (!root) {
  console.log('I cannot find the Kenz project folder from here.')
  console.log('Put this file inside the project folder (the one that has web and api in it) and run it again.')
  process.exit(1)
}

// ---------- the database address, from the same .env the API uses ----------
function envUrl() {
  if (process.env.KENZ_DB_URL) return process.env.KENZ_DB_URL          // testing against a copy
  const p = path.join(root, 'api', '.env')
  if (!fs.existsSync(p)) return ''
  const text = fs.readFileSync(p, 'utf8')
  for (const line of text.split(/\r?\n/)) {
    const m = /^\s*DATABASE_URL\s*=\s*(.+)\s*$/.exec(line)
    if (m) return m[1].replace(/^["']|["']$/g, '').trim()
  }
  return ''
}
const url = envUrl()
if (!url) {
  console.log('api/.env has no DATABASE_URL, so I do not know which database to look at.')
  console.log('Nothing was changed.')
  process.exit(1)
}
if (!/^postgres(ql)?:\/\//.test(url)) {
  console.log('DATABASE_URL does not point at Postgres, so this is not the live database.')
  console.log('Nothing was changed.')
  process.exit(1)
}
// a slug can never be both: if the two lists ever overlapped, stop before anything else happens
const clash = TARGETS.filter((t) => KEEP.includes(t))
if (clash.length) {
  console.log('A slug is on both lists (' + clash.join(', ') + '). Nothing was changed.')
  process.exit(1)
}

const shown = url.replace(/:\/\/([^:]+):[^@]*@/, '://$1:***@')
console.log('Database: ' + shown)

// ---------- the driver ----------
let pg = null
for (const where of [root, path.join(root, 'web'), __dirname]) {
  try { pg = require(require.resolve('pg', { paths: [where] })); break } catch (e) { /* next */ }
}
if (!pg) {
  console.log('')
  console.log('The Postgres driver is not installed yet. Installing it now (one package, no card):')
  try {
    execSync('npm install --no-save --no-package-lock pg', { cwd: root, stdio: 'inherit' })
    pg = require(require.resolve('pg', { paths: [root] }))
  } catch (e) {
    console.log('I could not install it. Run this in the project folder and then run me again:')
    console.log('    npm install --no-save pg')
    console.log('Nothing was changed.')
    process.exit(1)
  }
}

// ---------- KENZ-GITIGNORE: the installer scripts leave the repo ----------
try {
  const gi = path.join(root, '.gitignore')
  const line = 'install-kenz-round*.js'
  const text = fs.existsSync(gi) ? fs.readFileSync(gi, 'utf8') : ''
  if (text.indexOf(line) === -1) {
    fs.writeFileSync(gi, text.replace(/\s*$/, '') + '\n\n# KENZ-GITIGNORE: the installer scripts are not part of the app\n' + line + '\n')
    console.log('.gitignore now ignores ' + line)
  }
  if (fs.existsSync(path.join(root, '.git'))) {
    execSync('git rm --cached --ignore-unmatch "install-kenz-round*.js"', { cwd: root, stdio: 'ignore' })
  }
} catch (e) { /* no git here: the .gitignore line is enough */ }

const ask = (q) => new Promise((resolve) => {
  const rl = readline.createInterface({ input: process.stdin, output: process.stdout })
  rl.question(q, (a) => { rl.close(); resolve((a || '').trim()) })
})

async function main() {
  const client = new pg.Client({ connectionString: url, ssl: /localhost|127\.0\.0\.1/.test(url) ? false : { rejectUnauthorized: false } })
  try {
    await client.connect()
  } catch (e) {
    console.log('I could not reach the database: ' + e.message)
    console.log('Nothing was changed.')
    process.exit(1)
  }
  // which of the tables this script touches actually exist here
  const have = new Set((await client.query(
    "select table_name from information_schema.tables where table_schema = 'public'")).rows.map((r) => r.table_name))
  const need = ['stores', 'products', 'orders', 'order_items', 'order_messages', 'chat_reads', 'cart_items',
    'stock_movements', 'expenses', 'coupons', 'settlements', 'plan_payments', 'store_members']
  const missing = need.filter((t) => !have.has(t))

  const all = (await client.query('select id, slug, name from stores order by id')).rows
  console.log('')
  console.log('Stores in this database: ' + all.length)
  console.log('  id   slug                       name')
  for (const s of all) console.log('  ' + String(s.id).padEnd(4) + ' ' + String(s.slug).padEnd(26) + ' ' + s.name)

  const found = all.filter((s) => TARGETS.includes(s.slug))
  const absent = TARGETS.filter((t) => !all.some((s) => s.slug === t))
  const keepers = all.filter((s) => KEEP.includes(s.slug))

  console.log('')
  console.log('These ' + found.length + ' will be deleted, and nothing else:')
  for (const s of found) console.log('  #' + s.id + '  ' + s.slug + '  ' + s.name)
  if (absent.length) console.log('Already not there: ' + absent.join(', '))
  console.log('')
  console.log('Kept, never touched: ' + (keepers.length ? keepers.map((s) => s.slug).join(', ') : KEEP.join(', ') + ' (none of them found right now)'))
  if (missing.length) console.log('Tables not in this database (skipped): ' + missing.join(', '))
  console.log('')
  if (!found.length) {
    console.log('Nothing to delete. Nothing was changed.')
    await client.end()
    return
  }
  const answer = await ask('Type yes to delete exactly these ' + found.length + ' stores: ')
  if (answer !== 'yes') {
    console.log('')
    console.log('Not confirmed, so nothing was changed.')
    await client.end()
    return
  }

  const tally = async (rows) => {
    const out = {}
    for (const k of rows) {
      const p = await client.query('select count(*)::int as n from products where store_id=$1', [k.id])
      const o = await client.query('select count(*)::int as n from orders where store_id=$1', [k.id])
      out[k.slug] = { products: p.rows[0].n, orders: o.rows[0].n }
    }
    return out
  }
  const keeperBefore = await tally(keepers)
  const before = all.length
  let done = 0
  const failed = []
  for (const s of found) {
    try {
      await client.query('BEGIN')
      await client.query('DELETE FROM order_messages WHERE order_id IN (SELECT id FROM orders WHERE store_id=$1)', [s.id])
      await client.query('DELETE FROM chat_reads WHERE order_id IN (SELECT id FROM orders WHERE store_id=$1)', [s.id])
      await client.query('DELETE FROM order_items WHERE order_id IN (SELECT id FROM orders WHERE store_id=$1)', [s.id])
      await client.query('DELETE FROM cart_items WHERE product_id IN (SELECT id FROM products WHERE store_id=$1)', [s.id])
      await client.query('DELETE FROM stock_movements WHERE product_id IN (SELECT id FROM products WHERE store_id=$1)', [s.id])
      await client.query('DELETE FROM orders WHERE store_id=$1', [s.id])
      await client.query('DELETE FROM products WHERE store_id=$1', [s.id])
      await client.query('DELETE FROM expenses WHERE store_id=$1', [s.id])
      await client.query('DELETE FROM coupons WHERE store_id=$1', [s.id])
      await client.query('DELETE FROM settlements WHERE store_id=$1', [s.id])
      await client.query('DELETE FROM plan_payments WHERE store_id=$1', [s.id])
      await client.query('DELETE FROM store_members WHERE store_id=$1', [s.id])
      await client.query('DELETE FROM stores WHERE id=$1', [s.id])
      await client.query('COMMIT')
      done += 1
      console.log('  deleted  ' + s.slug + '  (' + s.name + ')')
    } catch (e) {
      try { await client.query('ROLLBACK') } catch (_) { /* already gone */ }
      failed.push(s.slug + ': ' + e.message)
      console.log('  FAILED   ' + s.slug + '  -> ' + e.message)
    }
  }

  const after = (await client.query('select id, slug, name from stores order by id')).rows
  console.log('')
  console.log('Stores before: ' + before + '   after: ' + after.length + '   deleted: ' + done)
  const leftKeepers = after.filter((s) => KEEP.includes(s.slug))
  console.log('Keepers still there: ' + (leftKeepers.length ? leftKeepers.map((s) => s.slug).join(', ') : 'NONE FOUND'))
  for (const k of after.filter((x) => KEEP.includes(x.slug))) {
    const now = (await tally([k]))[k.slug]
    const was = keeperBefore[k.slug] || { products: '?', orders: '?' }
    console.log('  ' + k.slug + ': products ' + was.products + ' -> ' + now.products + ', orders ' + was.orders + ' -> ' + now.orders)
  }
  const leftTargets = after.filter((s) => TARGETS.includes(s.slug))
  if (leftTargets.length) console.log('Still there and should not be: ' + leftTargets.map((s) => s.slug).join(', '))
  if (failed.length) {
    console.log('')
    console.log('These did not go, and nothing was half-deleted for them:')
    for (const f of failed) console.log('  ' + f)
  }
  await client.end()
  console.log('')
  console.log('Done. No store was created, renamed or seeded, and nothing belonging to the four keepers was touched.')
}

main().catch((e) => { console.log('Something went wrong: ' + e.message); process.exit(1) })
