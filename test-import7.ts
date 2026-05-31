import { financeRepository } from './src/repositories/financeRepository';

async function test() {
  // Test with NaN amount
  try {
    await financeRepository.importTransactions([{
      id: "nan-test",
      userId: "admin",
      date: "2026-05-29",
      type: "expense",
      amount: NaN,
      category: "other_exp",
      description: "test NaN",
      source: "pdf-import",
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    } as any], "admin");
    console.log("NaN amount: OK");
  } catch (e: any) { console.error("NaN amount FAIL:", e.message); }

  // Test with invalid date
  try {
    await financeRepository.importTransactions([{
      id: "baddate-test",
      userId: "admin",
      date: "invalid",
      type: "expense",
      amount: 1000,
      category: "other_exp",
      description: "test bad date",
      source: "pdf-import",
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    } as any], "admin");
    console.log("Bad date: OK");
  } catch (e: any) { console.error("Bad date FAIL:", e.message); }

  // Test with missing description
  try {
    await financeRepository.importTransactions([{
      id: "nodesc-test",
      userId: "admin",
      date: "2026-05-29",
      type: "expense",
      amount: 1000,
      category: "other_exp",
      description: "",
      source: "pdf-import",
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    } as any], "admin");
    console.log("Empty desc: OK");
  } catch (e: any) { console.error("Empty desc FAIL:", e.message); }
}
test();
