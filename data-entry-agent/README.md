# Data Entry Agent

Excel, CSV ya Google Sheet ka data utha ke **khud se entry karta hai**: kisi bhi website ka form, ERP/CRM (Tally, Zoho), ya government portal. Har row ka hisaab rakhta hai (done / failed / pending), galti pe retry karta hai, screenshot leta hai, aur end mein report CSV deta hai. Ek chhota dashboard bhi hai jo mobile aur laptop dono pe chalta hai.

```
CSV / Excel / Google Sheet  ──▶  Agent  ──▶  Web form (browser)       ← koi bhi website, govt portal, Zoho Books, Odoo…
                                        └─▶  API (bina browser)       ← Tally (XML), Zoho CRM (REST), webhooks
                                 Progress + report + screenshots ◀──┘
```

## 1. Setup (ek baar)

Node.js 20+ chahiye.

```bash
cd data-entry-agent
npm install
npm run setup          # Chromium browser download
cp .env.example .env   # passwords / tokens yahan, config mein nahi
```

## 2. Demo chalao (2 minute)

```bash
npm run demo           # demo/customers.csv ko demo/form.html mein bharega, browser dikhega
npm run dashboard      # http://localhost:3030 kholo, wahan se Start dabao
```

Demo data mein jaan-bujh ke 2 galat rows hain: C003 ka mobile 5 digit hai (form khud reject karega) aur C005 ka naam khali hai (agent browser kholne se pehle hi rok dega). Baaki 3 entries done hongi aur har ek ka Reference No report mein aayega.

## 3. Apna form kaise set karein

`configs/` mein ek JSON file = ek job. Sabse aasaan tarika: `configs/demo-csv.json` copy karo aur badlo.

```jsonc
{
  "name": "meri-entry",
  "source": { "type": "excel", "path": "../data/customers.xlsx", "sheet": "Sheet1" },
  "keyColumn": "Customer ID",          // har row ki pehchaan, isse duplicate entry nahi hoti
  "required": ["Full Name", "Mobile"], // ye khali ho to row skip + failed
  "retries": 2,
  "perRow": {
    "steps": [
      { "action": "goto",   "url": "https://example.com/new-customer" },
      { "action": "fill",   "label": "Full Name", "value": "{{Full Name}}" },
      { "action": "fill",   "selector": "#mobile", "value": "{{Mobile|digits}}" },
      { "action": "select", "selector": "#state", "value": "{{State}}" },
      { "action": "click",  "text": "Submit" }
    ],
    "success": { "text": "Saved successfully", "errorSelector": ".error" }
  }
}
```

`{{Column ka naam}}` likhoge to us row ki cell ki value aa jayegi. Column naam bilkul Excel header jaisa hona chahiye.

### Field kaise dhoondein

Har step mein in mein se koi ek do:

| Option | Kab use karein | Example |
|---|---|---|
| `label` | Field ke upar jo naam likha hai | `"label": "Mobile Number"` |
| `placeholder` | Box ke andar halka likha text | `"placeholder": "Enter PAN"` |
| `name` | HTML `name=` attribute | `"name": "pan_no"` |
| `selector` | CSS selector (Chrome → right click → Inspect) | `"selector": "#txtPan"` |
| `text` | Button / link ka text | `"text": "Save & Next"` |
| `frame` | Form iframe ke andar ho | `"frame": "#mainFrame"` |

### Actions

| Action | Kaam |
|---|---|
| `goto` | Page kholo (`url`) |
| `fill` | Text bharo (khali cell ho to skip) |
| `type` | Ek-ek akshar type karo (jo form paste nahi lete ya autocomplete wale) |
| `select` | Dropdown: value ya dikhne wala naam, dono chalega ("Bihar" ya "BR") |
| `radio` | Radio button (`name` + `value`) |
| `check` | Checkbox. Cell mein yes / haan / 1 / true → tick, warna untick. `value` na do to hamesha tick |
| `click` | Button / link dabao |
| `press` | Key dabao, jaise `"key": "Enter"` |
| `upload` | File upload, cell mein file path (kai files `;` se) |
| `wait` | `ms` tak ruko, ya kisi element ke aane tak |
| `waitForUrl` | URL mein kuch aane tak ruko |
| `capture` | Page se text padho (jaise Application No) → report mein |
| `screenshot` | Receipt ka screenshot `runs/<job>/screenshots/` mein |
| `pause` | **Insaan wala step**: captcha, OTP, final review. Aap browser mein karo, phir Enter / dashboard pe Continue |
| `http` | API call (Tally, Zoho, webhook), browser ki zarurat nahi |
| `eval` | Apna JavaScript (ajeeb date-picker jaise widgets ke liye) |

Kisi bhi step pe `"onlyIf": { "column": "GST", "equals": "Yes" }` lagao to wo step sirf un rows pe chalega.

### Value filters

`{{Mobile|digits}}` → sirf number · `{{Name|upper}}` / `lower` / `title` · `{{DOB|date:DD/MM/YYYY}}` (31/12/2026 aur 2026-12-31 dono samajhta hai) · `{{Amount|number}}` → "4,500.00" se "4500.00" · `{{Ledger|default:Sales}}` · `{{Name|xml}}` (Tally XML ke liye) · `{{env.PORTAL_PASS}}` → .env se.

## 4. Data source

| Type | Config |
|---|---|
| CSV | `{ "type": "csv", "path": "../data/file.csv" }` |
| Excel | `{ "type": "excel", "path": "../data/file.xlsx", "sheet": "Sheet1" }` |
| Google Sheet | `{ "type": "gsheet", "url": "https://docs.google.com/spreadsheets/d/…/edit#gid=0" }` Sheet ko **Share → Anyone with the link → Viewer** karna hoga |
| Sirf kuch rows | `"filter": { "Status": "Pending" }` source ke andar |

Dashboard se bhi nayi CSV/Excel upload kar sakte ho, wo us job ka source ban jayegi.

## 5. Teen tarah ke system

### a) Koi bhi website / web ERP / web CRM
Browser mode (default). Zoho Books, Odoo, Busy Web, Shopify admin, apna internal app, sab isi se. Upar wala config.

### b) Government portal
`configs/govt-portal-demo.json` dekho. Teen cheezein alag hain:

1. **Login ek baar**: `login.steps` run ke shuru mein ek hi baar chalta hai. `browser.userDataDir` se cookies save rehti hain, to agli baar `alreadyLoggedIn` check se login skip ho jata hai (jahan portal allow kare).
2. **Captcha / OTP**: `pause` step. Agent ruk jayega, aap browser mein captcha/OTP bharo, phir terminal mein Enter ya dashboard pe **Continue**. Agent captcha khud solve nahi karta, aur karna bhi nahi chahiye.
3. **Dheere chalo**: `"delayBetweenRowsMs": 1500` aur `"retries": 1` rakho, portals jaldi block kar dete hain. Pehle `--limit 2` se test karo.

`pause` ke liye browser dikhna zaroori hai, isliye govt jobs mein "Browser chhupa ke chalao" mat lagao.

### c) Tally / Zoho CRM (API mode, bina browser, sabse fast)

**Tally Prime**: Tally mein F1 (Help) → Settings → Connectivity → "TallyPrime acts as" = Both/Server, Port 9000. Tally khula ho aur company open ho. `.env` mein `TALLY_COMPANY` daalo. Phir:

```bash
node src/agent.mjs --config configs/tally-sales-vouchers.json   # demo/sales.csv → Sales vouchers
node src/agent.mjs --config configs/tally-ledgers.json          # customers → Sundry Debtors ledgers
```
XML templates `templates/` mein hain. Purchase / Receipt / Payment voucher ke liye `tally-sales-voucher.xml` copy karke `VCHTYPE` aur ledgers badlo. Party ledger Tally mein pehle se hona chahiye (ya pehle `tally-ledgers` chalao).

**Zoho CRM**: `.env` mein `ZOHO_TOKEN` (Zoho API console se OAuth access token). India account ke liye URL `zohoapis.in` already set hai; `.com` account ho to config mein `ZOHO_API` badlo. Har lead ka Zoho ID report mein aayega.

Koi aur software jiska API hai (Busy, Marg, Vyapar, HubSpot, webhook, Google Apps Script) usi `http` step se: `url`, `headers`, `body` (JSON) ya `bodyFile` (XML), `expectContains` / `failIfMatches` se success check.

## 6. Chalane ke options

```bash
node src/agent.mjs --config configs/meri-entry.json [options]
  --dry-run        sirf dikhao kya bharega, kuch submit nahi (pehli baar hamesha ye karo)
  --limit 5        sirf 5 rows
  --headless       browser chhupa ke
  --retry-failed   pehle fail hui rows dobara
  --only C003      sirf ek row
  --reset          progress bhool ke shuru se
  --slow-mo 300    har action dheere, dekhne ke liye
```

Ctrl+C dabao to current row khatam karke rukega. Dobara chalao to wahin se shuru karega jahan ruka tha. Jo row done hai wo kabhi dobara nahi bharegi.

## 7. Result kahan milega

`runs/<job>/`:
- `report.csv`: saara input data + Entry Status, Attempts, Error, Result (Reference No / Voucher ID) — Excel mein seedha khulta hai, Hindi bhi theek dikhegi
- `progress.json`: agent ki yaad (kaun si row done)
- `screenshots/`: har fail hui row ka screenshot, aur `screenshot` step wale receipts
- `agent.log`: poora log

## 8. Dashboard (mobile + laptop)

```bash
npm run dashboard      # http://localhost:3030
```
Har job ka card: Done/Failed count, Start, Retry failed, Test (dry run), Start over, Report CSV download, nayi data file upload, live log, failed rows ki wajah, aur captcha/OTP ke time **Continue** button.

VPS (jaise "Jarvis") pe chala ke phone se kholna ho:
```bash
DASHBOARD_HOST=0.0.0.0 DASHBOARD_TOKEN=koi-lamba-secret npm run dashboard
```
Token ke bina public address pe start hi nahi hoga. Phone pe page khol ke token daalo. VPS pe browser dikhta nahi, to wahan sirf API jobs ya bina-captcha wale headless jobs chalao; captcha wale portal apne laptop pe.

## 9. Dhyan rakhne wali baatein

- Pehle `--dry-run`, phir `--limit 2`, phir poora.
- `keyColumn` hamesha do (Invoice No, Customer ID, Aadhaar last 4…), isi se duplicate entry rukti hai.
- Passwords / tokens sirf `.env` mein. `runs/`, `data/`, `.env` git mein nahi jaate.
- Govt portal ki terms padh lo: kuch portals automation allow nahi karte. Captcha/OTP hamesha aap khud bharo.
- Form badal jaye (naya field, naya button naam) to sirf config ka wo step badlo.
