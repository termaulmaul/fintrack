# FinTrack

Dashboard keuangan personal berbasis React + Vite, persist data ke Supabase (Postgres), dengan import transaksi dari PDF statement bank.

---

## 1. Project Overview

FinTrack dipakai untuk:
- input transaksi manual
- import transaksi dari PDF/TXT statement
- klasifikasi kategori
- analitik dashboard berbasis rentang waktu
- simpan data ke Supabase

Kemampuan utama:
- filter periode: `This Month`, `Last 30 Days`, `This Year`, `All Time`, `Custom Range`
- visualisasi: bar chart, line chart, pie chart
- KPI: income, expense, net cashflow, financial freedom target
- CRUD transaksi + bulk delete + CSV export
- manajemen kategori

---

## 2. Tech Stack

- Frontend: `React 19`, `Vite 8`
- Chart: `recharts`
- PDF parsing: `pdfjs-dist`
- Backend/data: `Supabase` (`@supabase/supabase-js`)
- DB: `Postgres` (hosted Supabase)
- Lint: `ESLint`
- QA responsive/runtime: `Playwright` (dev dependency)

---

## 3. Features

- Dashboard analytics:
  - KPI cards
  - trend chart income/expense/net
  - expense-by-category
  - financial freedom estimate (4% rule)
- Transactions:
  - create / edit / delete
  - bulk delete
  - search + filter + sort + pagination
  - mobile card-list mode
- Import:
  - upload PDF/TXT
  - parse ke transaksi
  - preview + edit sebelum import
- Categories:
  - list expense/income category
  - add custom category
- Export:
  - CSV export dari transaksi terfilter
- Persistence:
  - semua data read/write ke Supabase (`owner='admin'`)
- Auth:
  - login UI lokal `admin/admin`
  - helper Supabase Auth tersedia di `src/auth/supabaseAuth.ts` tapi belum jadi auth flow utama (TODO hardening)

---

## Screenshots

## Login

![Login](./images/login.png)

## Dashboard

![Dashboard](./images/dashboard.png)

## Transactions

![Transactions](./images/transactions.png)

## Import

![Import](./images/import.png)

## Categories

![Categories](./images/categories.png)

## Add Transaction Modal

![Add Transaction Modal](./images/modal-add-transaction.png)

---

## Step-by-Step Usage (Visual)

### 1. Login

- Buka aplikasi di browser.
- Isi `admin` / `admin`.
- Klik `Launch Dashboard`.

![Login](./images/login.png)

---

### 2. Dashboard

- Lihat KPI: income, expense, net cashflow.
- Gunakan filter range: `This Month`, `Last 30 Days`, `This Year`, `All Time`, `Custom Range`.
- Review chart trend dan financial freedom card.

![Dashboard](./images/dashboard.png)

---

### 3. Transactions

- Buka tab `Transactions`.
- Lakukan search/filter/sort.
- Klik `+ Add` untuk tambah transaksi.

![Transactions](./images/transactions.png)

#### Modal Add Transaction

![Add Transaction Modal](./images/modal-add-transaction.png)

---

### 4. Import PDF/Text

- Buka tab `Import`.
- Upload file PDF/TXT atau paste text statement.
- Klik `Parse Statement`, review hasil, lalu `Import`.

![Import](./images/import.png)

---

### 5. Categories

- Buka tab `Categories`.
- Review daftar kategori income/expense.
- Tambah kategori baru lewat tombol `+ Add Category`.

![Categories](./images/categories.png)

---

## 4. System Architecture

Alur inti:
- user action di UI
- data diolah frontend (parse/filter/aggregate)
- repository call ke Supabase
- data balik ke store
- chart/card render dari dataset terfilter

```mermaid
flowchart TD
    A["User Login (admin/admin)"] --> B["React App Shell"]
    B --> C["Input Source: Manual Tx / PDF Upload / Category Form"]
    C --> D["PDF Parser (pdfjs-dist + parser engine)"]
    D --> E["Normalized Transactions"]
    E --> F["useFinanceStore"]
    F --> G["financeRepository"]
    G --> H["Supabase Client"]
    H --> I["Supabase Postgres (categories, transactions)"]
    I --> J["Fetched Transactions + Categories"]
    J --> K["Canonical Filter (date range state)"]
    K --> L["useAnalytics Aggregation"]
    L --> M["Dashboard Cards + Charts + Tables"]
```

---

## 5. Project Structure

```text
.
├── finance-dashboard.jsx          # Main app logic + pages + analytics + parser
├── src/
│   ├── App.jsx                    # Auth gate + lazy load dashboard
│   ├── Login.jsx                  # Login page
│   ├── main.jsx                   # React entry
│   ├── lib/supabaseClient.ts      # Supabase client init
│   ├── repositories/financeRepository.ts
│   ├── types/finance.ts
│   └── auth/supabaseAuth.ts       # Supabase auth helpers (not primary flow yet)
├── supabase/schema.sql            # DB schema + indexes + RLS policies
├── pdf/                           # Sample PDF files
└── scripts/                       # QA scripts (responsive matrix)
```

---

## 6. Environment Variables

Buat `.env.local` dari `.env.example`.

```env
VITE_SUPABASE_URL=https://<project-ref>.supabase.co
VITE_SUPABASE_PUBLISHABLE_KEY=sb_publishable_xxx
VITE_SUPABASE_ENABLE_AUTH=false
```

Validasi dari project aktif:
- project id: `ntljlooqeltzeowbajui`
- url: `https://ntljlooqeltzeowbajui.supabase.co`
- publishable key format: `sb_publishable_...`

---

## 7. Supabase Setup SOP

### 7.1 Prerequisites
- Node/Bun terinstall
- akses project Supabase

### 7.2 Apply schema
1. Buka SQL Editor Supabase.
2. Jalankan `supabase/schema.sql`.
3. Pastikan tabel ini ada:
   - `public.categories`
   - `public.transactions`
4. Pastikan RLS aktif di dua tabel.

### 7.3 Verify minimum state
- `categories` dan `transactions` bisa `select/insert/update/delete` untuk `owner='admin'`
- index owner/date tersedia

---

## 8. Local Development SOP

```bash
bun install
bun run dev --host
```

Default Vite biasanya:
- `http://localhost:5173`
- kalau port bentrok: `5174`, dst

Build production:
```bash
bun run build
```

Lint:
```bash
bun run lint
```

---

## 9. Data Flow SOP (End-to-End)

### 9.1 Manual transaction
1. Login.
2. Buka `Transactions`.
3. `+ Add` -> isi form -> save.
4. Data upsert ke Supabase via repository.

### 9.2 PDF import
1. Buka `Import`.
2. Upload PDF/TXT atau paste text statement.
3. Klik `Parse Statement`.
4. Review/edit hasil parse.
5. Klik `Import`.
6. Data upsert ke Supabase.
7. Dashboard update dari dataset terfilter.

### 9.3 Dashboard filter
1. Pilih range filter.
2. App hitung `filteredTransactions` (canonical source).
3. Semua chart/card derive dari source yang sama.

---

## 10. Financial Freedom Metric

Implementasi saat ini:
- `avgMonthlyExpense = totalExpense / max(observedDays/30.44, 1)`
- `annualExpenseEstimate = avgMonthlyExpense * 12`
- `freedomTarget = annualExpenseEstimate / 0.04` (4% rule / 25x annual expense)

Guardrail:
- tampilkan confidence (`high`, `medium`, `low`) berdasarkan panjang observasi hari.
- metric berbasis expense saja.

---

## 11. Responsive + QA SOP

Script QA matrix:
```bash
node scripts/responsive-matrix.mjs
```

Output:
- `scripts/responsive-matrix-result.clean.json`
- berisi status tiap viewport + page + modal

Matrix viewport:
- Phone: `320x568` s/d `430x932`
- Tablet: `768x1024`, `820x1180`, `834x1112`, `912x1368`
- Desktop: `1024x768` s/d `1920x1080`

---

## 12. API/DB Contract Ringkas

### `categories`
- PK: `(id, owner)`
- type: `income | expense`

### `transactions`
- PK: `(id, owner)`
- wajib: `date, type, amount, category, description, source`
- source: `manual | pdf-import`
- FK: `(category, owner)` -> `categories`

---

## 13. Known Constraints / TODO

- Auth utama masih local gate (`admin/admin`), bukan Supabase Auth end-to-end.
- RLS policy sekarang hard-coded `owner='admin'` (single-owner mode).
- Parser fokus format statement yang sudah diobservasi; format bank lain mungkin perlu rule tambahan.

---

## 14. Troubleshooting

- `Supabase env missing`
  - cek `.env.local` (`VITE_SUPABASE_URL`, `VITE_SUPABASE_PUBLISHABLE_KEY`)
- `AuthSessionMissingError`
  - pastikan pakai mode owner `admin` sesuai schema/policy sekarang
- import 0 transaksi
  - cek format text hasil ekstraksi PDF
  - coba mode paste text langsung
- page blank setelah dev run
  - cek port Vite aktif (`5173/5174`) dan console error
