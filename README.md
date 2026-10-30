# ◈ FinTrack/ID

> Personal finance tracker for Indonesia — PDF bank statement import, QRIS-aware categorization, and financial freedom calculator.

![React](https://img.shields.io/badge/React-19-blue) ![Vite](https://img.shields.io/badge/Vite-8-purple) ![Supabase](https://img.shields.io/badge/Supabase-Postgres-green) ![License](https://img.shields.io/badge/License-MIT-yellow)

---

## ✨ Features

- 🏦 **PDF Bank Statement Import** — Parse Mandiri e-Statement PDFs automatically (multi-fallback parser)
- 📊 **Dashboard Analytics** — Income vs expense charts, category breakdown, cashflow trends
- 🎯 **Financial Freedom Calculator** — 25x rule with inflation adjustment, sustainability analysis, progress tracking
- 🏷️ **Smart Categorization** — 19 expense + 7 income categories with auto-inference from descriptions
- 💳 **Indonesian Payment Methods** — QRIS, Bank Transfer, E-Wallet, Virtual Account, ATM, Kartu Debit, and more
- 🏪 **Merchant Recognition** — 173+ Indonesian merchants identified (Shopee, Tokopedia, Alfamart, GoPay, etc.)
- 📱 **Mobile-First Design** — Bottom navigation bar, collapsible filters, responsive glassmorphism UI
- ♿ **Accessible** — Focus trap modals, ARIA roles, skip-to-content, keyboard navigation

## 🛠️ Tech Stack

| Layer | Technology |
|-------|-----------|
| **Frontend** | React 19, Vite 8, Recharts 3 |
| **Backend** | Supabase (PostgreSQL, Auth, Edge Functions) |
| **PDF Parsing** | pdf.js (browser-side) |
| **Styling** | CSS Variables, Glassmorphism, Inline Styles + CSS Classes |
| **FX Rate** | CoinGecko API (USDC/IDR proxy) |
| **Deployment** | Static build (Vite) |

## 📁 Project Structure

```
fintrack/
├── finance-dashboard.jsx      # Main SPA (Dashboard, Transactions, Import, Categories)
├── src/
│   ├── App.tsx                 # App entry — renders FinanceDashboard
│   ├── Login.jsx               # Login page (verifikasi via RPC app_login)
│   ├── main.tsx                # React root
│   ├── index.css               # Global styles, CSS variables, accessibility
│   ├── lib/
│   │   ├── supabaseClient.ts   # Supabase client config
│   │   └── transaction-enrichment.ts  # Transaction parser & enrichment engine
│   ├── repositories/
│   │   └── financeRepository.ts  # Supabase CRUD operations
│   └── types/
│       └── finance.ts          # TypeScript type definitions
├── supabase/
│   ├── functions/
│   │   └── fx-usd-idr/        # Edge Function for USD/IDR rate
│   ├── migrations/             # Database migrations
│   └── schema.sql              # Database schema
├── pdf/                        # Sample bank statement PDFs
└── images/                     # App screenshots
```

## 🔄 Data Pipeline

```
PDF Upload/Paste → Mandiri Parser (4 fallback strategies)
    → Transaction Extraction (date, amount, description)
    → Auto-Categorization (regex rules)
    → Enrichment Engine:
        ├── Merchant identification (173+ merchants)
        ├── Payment method inference (12 types)
        ├── Payment channel detection
        ├── Institution identification
        └── Counterparty extraction
    → Dedup (fingerprint check)
    → Supabase Upsert
    → Dashboard Analytics
```

### Enrichment Engine (`transaction-enrichment.ts`)
- **Additive-only** — never overwrites existing DB values
- Infers merchant from description patterns (QRIS, EDC, transfer)
- Detects payment method from transaction context
- Extracts counterparty names from transfer descriptions
- Category inference with confidence scoring

## 📂 Categories

### Expense (19)
| Icon | Category | Examples |
|------|----------|---------|
| 🍔 | Food & Groceries | Alfamart, Indomaret, warung, restaurant |
| 🛍️ | Shopping | Shopee, Tokopedia, Uniqlo, MR.DIY |
| ⚡ | Bills & Utilities | XL Axiata, Indosat, ICONNET, GoPay top-up |
| 🚗 | Transport | KAI, E-Bike, JG Motor, e-money top-up |
| ✈️ | Travel | Traveloka |
| 🏠 | Housing & Rent | Kost payments |
| 💊 | Health | Guardian, Apotek |
| 📚 | Education | Gramedia |
| 🎮 | Entertainment | Botani XXI, Itemku, Coda Payments |
| 📱 | Subscriptions | Hostinger |
| 🧺 | Laundry | Summer Clean, Sobi Laundry |
| 💵 | Cash Withdrawal | ATM Mandiri, ATM Link |
| ↗️ | Transfer Out | Personal transfers |
| 💳 | Bank Fees | Admin fees, transaction fees |
| 📦 | Other | Uncategorized |

### Income (7)
| Icon | Category |
|------|----------|
| 💼 | Salary |
| ↙️ | Transfer In |
| 💰 | Cashback (ShopBack) |
| ↩️ | Refund |
| 🛒 | Sales |
| 🎁 | Bonus |
| 💡 | Other Income |

## 💳 Payment Methods

| ID | Label | Description |
|----|-------|-------------|
| `qris` | QRIS | QR Indonesian Standard payments |
| `bank_transfer` | Bank Transfer | Mandiri, BI Fast, interbank |
| `debit_card` | Kartu Debit | EDC transactions |
| `atm_withdrawal` | Tarik Tunai ATM | ATM cash withdrawals |
| `cash_deposit` | Setor Tunai | ATM cash deposits |
| `marketplace` | Marketplace | Shopee/Tokopedia order payments |
| `va_transfer` | Virtual Account | DOKU, Traveloka VA payments |
| `e_wallet` | E-Wallet | GoPay, OVO, DANA, ShopeePay |
| `auto_debit` | Auto Debit | Bank fees, insurance auto-charges |
| `e_money` | E-Money | Mandiri e-money top-up |
| `cash` | Tunai | Cash payments |
| `credit_card` | Kartu Kredit | Credit card transactions |

## 🎯 Financial Freedom Calculator

Based on the **4% Rule (25x annual expenses)**:

- **Freedom Target** = Annual Expense × 25 (inflation-adjusted)
- **Sustainability** = Real Net Return ≥ Withdrawal Rate
- **Real Net Return** = Expected Return - Tax/Fee Drag - Inflation
- **Progress Tracking** = Current Net Worth / Freedom Target
- **Per-filter mode** — track net worth independently for each time period

### Assumptions (configurable)
| Parameter | Default |
|-----------|---------|
| Withdrawal Rate | 4% |
| Inflation Rate | 3.5% |
| Expected Return | 10% |
| Tax/Fee Drag | 1.5% |
| Emergency Buffer | 6 months |

## 🚀 Getting Started

### Prerequisites
- Node.js 18+
- Supabase project (or use local Supabase)

### Setup

```bash
# Clone
git clone https://github.com/maulanarafi/fintrack.git
cd fintrack

# Install dependencies
npm install

# Configure environment
cp .env.example .env.local
# Edit .env.local with your Supabase URL and anon key:
# VITE_SUPABASE_URL=https://your-project.supabase.co
# VITE_SUPABASE_ANON_KEY=your-anon-key

# Run dev server
npm run dev
```

### Login
Kredensial disimpan di tabel `public.app_users` (bcrypt, pgcrypto), bukan di kode. Cek lewat RPC `app_login`.

## 📄 PDF Import

### Supported Banks
- **Bank Mandiri** e-Statement (primary support, 4 parser strategies)

### How It Works
1. **Upload PDF** or **paste text** from bank statement
2. Parser extracts transactions (date, amount, description, balance)
3. Auto-categorization assigns categories based on description patterns
4. Review & edit before importing
5. Deduplication prevents duplicate imports
6. Enrichment engine fills in merchant, payment method, and more

## 📸 Screenshots

| Dashboard | Transactions |
|-----------|-------------|
| ![Dashboard](images/dashboard.png) | ![Transactions](images/transactions.png) |

| Import | Categories |
|--------|-----------|
| ![Import](images/import.png) | ![Categories](images/categories.png) |

| Login | Add Transaction |
|-------|----------------|
| ![Login](images/login.png) | ![Modal](images/modal-add-transaction.png) |

## 📝 License

MIT © 2025-2026 Maulana Rafi Nurdiansyah
