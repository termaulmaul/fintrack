#!/bin/bash
# 1. Update UI to show real error
sed -i '' 's/toast("Import failed to persist to Supabase.", "error");/toast("Import failed: " + String(err?.message || err), "error"); console.error(err);/g' /Users/maul/github/fintrack/finance-dashboard.jsx
sed -i '' 's/} catch {/} catch (err) {/g' /Users/maul/github/fintrack/finance-dashboard.jsx

