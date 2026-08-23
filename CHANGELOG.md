# Changelog

All notable changes to this project will be documented in this file.

## [Unreleased]
### Added
- **Multi-Statement PDF / TXT Import**: Support uploading and parsing multiple bank statement PDFs (or TXT files) simultaneously in batch mode.
  - Added `multiple` file input and multi-file drag-and-drop handler.
  - Implemented per-file asynchronous text extraction and parsing with real-time loading progress (`Processing file X of Y`).
  - Added multi-file card list UI showing file names, sizes, transaction counts, and individual remove (✕) / clear all actions.
  - Automatic transaction aggregation and deduplication across multiple statement files based on content fingerprint.
  - Combined import summary and review table supporting bulk preview and import to Supabase.
- **Indonesian Context Auto-Categorization & Merchant Parsing**:
  - Expanded merchant aliases and dynamic pattern extraction for QRIS (`Pembayaran QR ke ...`), EDC (`Transaksi di EDC ...`), bill payments, and fintech transfer gateways (`Flip`, `Xendit`, `Midtrans`, `iPaymu`, `ShopBack`).
  - Added rich coverage for Indonesian merchants (F&B chains, minimarkets/supermarkets, street food / warung / warteg, coffee shops, telco, fuel/SPBU, digital services, subscriptions, and logistics).
  - Prioritized Bank Fees (`Biaya administrasi rekening`, `Biaya kartu debit`, `Biaya transaksi bank`) and accurate type mapping (income vs expense).
  - Unified auto-categorization rules across UI runtime (`CATEGORIZATION_RULES` in `finance-dashboard.jsx`) and backend enrichment engine (`src/lib/transaction-enrichment.ts`).

### Fixed
- **Vercel MCP Auth**: Fixed invalid `bearer_token_env_var` format in `.codex/config.toml` that was causing MCP auth failures. Token is now correctly passed via `http_headers`.
- **Category Dropdown Sync**: Fixed a UI bug in the `TransactionForm` where editing a transaction with a category source other than `"user"` (e.g. from the PDF parser) would cause the form to overwrite the user's category selection upon save.
  - Implemented strict category source tracking: `categoryTouched` now correctly handles initial state, and changing category explicitly sets `categorySource = "user"`.
  - Added safety check in `financeRepository.updateTransaction` to preserve user-selected categories from being overwritten by `enrichTransaction`.
  - Allowed out-of-sync categories (i.e. `income` type with an `expense` category ID) to render gracefully in the dropdown menu with a ⚠️ warning instead of defaulting to the first option, ensuring visibility of corrupted data.
- **Database Consistency**: Remapped 54 transactions via remote migration where `type` and `category` were out of sync due to prior parser misclassification (e.g. mapping income transfer fees to the expense Bank Fees category).
- **Schema Cache**: Applied pending migration directly to the Supabase remote DB and forced a PostgREST schema cache reload to resolve missing columns (`counterparty`, `merchant_source`, etc.) after the local migration file mismatch.

### Updated
- **Screenshots**: Re-captured all `README.md` screenshots (`login.png`, `dashboard.png`, `transactions.png`, `import.png`, `categories.png`, `modal-add-transaction.png`) using the local Playwright CLI.
