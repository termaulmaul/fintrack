import { enrichTransaction } from './src/lib/transaction-enrichment';

// Empty categories - simulates categories not loaded yet
const raw = {
  id: "empty-cat-test",
  date: "2026-05-15",
  amount: 50000,
  type: "expense" as const,
  category: "other_exp",
  description: "ALFAMART belanja",
  rawRemarks: "ALFAMART belanja",
  source: "pdf-import" as const,
  confidence: 0.3,
  createdAt: new Date().toISOString(),
  updatedAt: new Date().toISOString(),
};

const enriched = enrichTransaction(raw, []);
console.log("category:", enriched.category);
console.log("categorySource:", (enriched as any).categorySource);
