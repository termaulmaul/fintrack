## Learned User Preferences
- Jawab dalam Bahasa Indonesia.
- Gaya jawaban sangat ringkas, teknis, dan minim basa-basi (caveman mode).
- Utamakan bukti langsung dari code/runtime/config sebelum asumsi.
- Fokus ke akar masalah dan perbaikan berdampak tertinggi dulu.
- Saat debugging/validasi UI, user sering minta verifikasi end-to-end dengan Playwright.
- User cenderung meminta pemakaian MCP yang tersedia saat investigasi/eksekusi.
- Untuk eksekusi JavaScript tooling, user prefer `bun` dibanding `npx` bila memungkinkan.

## Learned Workspace Facts
- Workspace utama ada di repo `fintrack`.
- Transcript agent tersimpan di `.cursor/projects/Users-maul-github-fintrack/agent-transcripts`.
- Proyek ini sering diuji dengan alur upload/parsing PDF dan verifikasi UI dashboard.
- Integrasi backend yang sering dipakai di workspace ini adalah Supabase.


<claude-mem-context>
# Memory Context

# [fintrack] recent context, 2026-05-29 4:49am GMT+7

Legend: 🎯session 🔴bugfix 🟣feature 🔄refactor ✅change 🔵discovery ⚖️decision 🚨security_alert 🔐security_note
Format: ID TIME TYPE TITLE
Fetch details: get_observations([IDs]) | Search: mem-search skill

Stats: 20 obs (6,108t read) | 68,744t work | 91% savings

### May 29, 2026
827 4:27a 🔵 Import persistence error located in finance-dashboard.jsx
828 " 🔵 Import data flow and transaction enrichment pipeline
829 4:28a 🔴 RLS policies hardcoded to owner='admin' blocks import persistence
830 " 🔵 App hardcodes owner='admin' matching RLS policy constraint
831 " 🔵 Import transactions require matching category records in Supabase
832 4:29a ✅ Added error diagnostics to import persistence flow
833 " 🔴 Import fails due to missing category foreign key constraint
834 " 🔴 Fixed import FK constraint by validating and remapping categories
835 " 🔵 Categories exist in Supabase for autoCategorize mappings
836 " 🔵 Category resolution uses display names not IDs; potential mismatch
837 4:30a 🔵 Category name mismatch: inferred "Food" vs DB "Food & Groceries"
838 " 🔵 Import with enrichment and category validation now succeeds
839 " 🔵 Batch import validates categories successfully; enrichment respects existing categories
840 4:31a 🔴 Fixed import persistence: FK constraint + error diagnostics + category validation
841 " 🔵 RLS policies permit anonymous session inserts with owner="admin"
842 4:33a 🔵 Missing userId field causes RLS violation (error 42501)
843 " 🔵 Large batch import (50 transactions) succeeds end-to-end
844 " 🔵 Enrichment preserves pre-set categories even with empty categories array
845 4:34a 🔵 Data validation: amount and date constraints enforced; description optional
S145 Fix import persistence failure to Supabase (PGRST204 schema cache stale). Error messages hidden by silent catch blocks and missing enrichment field mappings. (May 29 at 4:34 AM)
846 4:49a 🔵 Supabase MCP Server Not Registered

Access 69k tokens of past work via get_observations([IDs]) or mem-search skill.
</claude-mem-context>