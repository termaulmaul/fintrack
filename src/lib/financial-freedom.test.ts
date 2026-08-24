import { describe, expect, it } from "bun:test";
import {
  USER_BASELINE_BUDGET,
  PORTFOLIO_PROFILES,
  normalizeUserBudget,
  calculateYearsToFire,
  calculateFinancialFreedom,
} from "../../finance-dashboard.jsx";

describe("Financial Freedom & FIRE Engine", () => {
  it("validates baseline living budget constants", () => {
    expect(USER_BASELINE_BUDGET.monthlyIncome).toBe(7776000);
    expect(USER_BASELINE_BUDGET.monthlyLivingExpense).toBe(3017000);
    expect(USER_BASELINE_BUDGET.targetMonthlySurplus).toBe(4759000);
    expect(USER_BASELINE_BUDGET.savingsRate).toBe(61.2);
    expect(USER_BASELINE_BUDGET.items.length).toBe(9);
  });

  it("normalizes and recalculates custom user budget dynamically", () => {
    const custom = normalizeUserBudget({
      monthlyIncome: 10000000,
      items: [
        { id: "1", name: "Kos", amount: 2000000, bucket: "needs" },
        { id: "2", name: "Makan", amount: 1000000, bucket: "needs" },
        { id: "3", name: "Gym", amount: 500000, bucket: "wants" },
      ],
    });

    expect(custom.monthlyIncome).toBe(10000000);
    expect(custom.monthlyLivingExpense).toBe(3500000);
    expect(custom.targetMonthlySurplus).toBe(6500000);
    expect(custom.savingsRate).toBe(65.0);
    expect(custom.needsAmount).toBe(3000000);
    expect(custom.wantsAmount).toBe(500000);
  });

  it("calculates freedom targets and monthly deposit from custom user budget", () => {
    const custom = normalizeUserBudget({
      monthlyIncome: 10000000,
      items: [
        { id: "1", name: "Kos", amount: 2000000, bucket: "needs" },
        { id: "2", name: "Makan", amount: 1000000, bucket: "needs" },
      ],
    });

    const result = calculateFinancialFreedom({
      transactions: [],
      calculationMode: "baseline",
      fireStrategy: "standard",
      portfolioProfile: "hybrid_defi",
      customBudget: custom,
    });

    expect(result.avgMonthlyExpense).toBe(3000000);
    expect(result.baselineMonthlyIncome).toBe(10000000);
    expect(result.effectiveMonthlySavings).toBe(7000000); // 10jt - 3jt = 7jt

    const totalMonthlyDeposit = result.assetAllocation.reduce((s, a) => s + a.monthlyDeposit, 0);
    expect(Math.round(totalMonthlyDeposit)).toBe(7000000);
  });

  it("calculates compound velocity to FIRE correctly", () => {
    const target = 936000000;
    const starting = 0;
    const monthlySavings = 4759000;
    const netReturn = 0.127; // 12.7% Hybrid DeFi

    const years = calculateYearsToFire(target, starting, monthlySavings, netReturn);
    expect(years).toBeGreaterThan(7.0);
    expect(years).toBeLessThan(11.0);
  });

  it("supports all 4 portfolio allocation profiles with US/Indo stocks and Krystal DLMM vaults", () => {
    expect(PORTFOLIO_PROFILES.tradfi).toBeDefined();
    expect(PORTFOLIO_PROFILES.balanced).toBeDefined();
    expect(PORTFOLIO_PROFILES.hybrid_defi).toBeDefined();
    expect(PORTFOLIO_PROFILES.defi_max).toBeDefined();

    // Verify weights sum to 1.0 (100%)
    Object.values(PORTFOLIO_PROFILES).forEach((profile) => {
      const totalWeight = profile.allocation.reduce((sum, a) => sum + a.weight, 0);
      expect(Math.round(totalWeight * 100) / 100).toBe(1.0);
      expect(profile.netReturn).toBeGreaterThan(0.05);
    });

    // Check Hybrid DeFi allocation details
    const hybrid = PORTFOLIO_PROFILES.hybrid_defi;
    expect(hybrid.allocation.some((a) => a.id === "krystal_dlmm")).toBe(true);
    expect(hybrid.allocation.some((a) => a.id === "us_stocks")).toBe(true);
    expect(hybrid.allocation.some((a) => a.id === "indo_stocks")).toBe(true);
  });

  it("computes FIRE target and asset allocation breakdown for Standard strategy", () => {
    const dummyTransactions = [
      { date: "2026-08-01", type: "income", amount: 7776000, category: "salary", description: "Gaji" },
      { date: "2026-08-05", type: "expense", amount: 1400000, category: "housing", description: "Kos" },
    ];

    const result = calculateFinancialFreedom({
      transactions: dummyTransactions,
      calculationMode: "baseline",
      fireStrategy: "standard",
      portfolioProfile: "hybrid_defi",
      usdIdrRate: 16000,
    });

    expect(result.avgMonthlyExpense).toBe(3017000);
    expect(result.strategyMultiplier).toBe(1.0);
    expect(result.annualExpense).toBe(3017000 * 12);
    expect(result.inflationAdjustedTarget).toBeGreaterThan(900000000);
    expect(result.portfolioProfile).toBe("hybrid_defi");
    expect(result.assetAllocation.length).toBe(3);

    // Sum of nominal amounts in allocation equals total target
    const totalAllocated = result.assetAllocation.reduce((s, a) => s + a.nominalAmount, 0);
    expect(Math.round(totalAllocated)).toBe(Math.round(result.inflationAdjustedTarget));

    // Yield monthly cashflow should be positive
    expect(result.totalMonthlyPortfolioYield).toBeGreaterThan(5000000);

    // Monthly deposit allocation
    const totalMonthlyDeposit = result.assetAllocation.reduce((s, a) => s + a.monthlyDeposit, 0);
    expect(Math.round(totalMonthlyDeposit)).toBe(4759000);

    result.assetAllocation.forEach((asset) => {
      expect(asset.monthlyDeposit).toBeGreaterThan(0);
      expect(asset.annualDeposit).toBe(asset.monthlyDeposit * 12);
      expect(asset.projected1Yr).toBeGreaterThan(asset.annualDeposit);
    });
  });

  it("applies lifestyle multipliers accurately: Lean (75%), Fat (150%), Barista (50%)", () => {
    const dummyTransactions = [];

    const lean = calculateFinancialFreedom({
      transactions: dummyTransactions,
      calculationMode: "baseline",
      fireStrategy: "lean",
    });
    expect(lean.strategyMultiplier).toBe(0.75);
    expect(lean.avgMonthlyExpense).toBe(3017000 * 0.75);

    const fat = calculateFinancialFreedom({
      transactions: dummyTransactions,
      calculationMode: "baseline",
      fireStrategy: "fat",
    });
    expect(fat.strategyMultiplier).toBe(1.5);
    expect(fat.avgMonthlyExpense).toBe(3017000 * 1.5);

    const barista = calculateFinancialFreedom({
      transactions: dummyTransactions,
      calculationMode: "baseline",
      fireStrategy: "barista",
    });
    expect(barista.strategyMultiplier).toBe(0.5);
    expect(barista.avgMonthlyExpense).toBe(3017000 * 0.5);
  });

  it("allows deleting all living expense items cleanly without fallback to baseline defaults", () => {
    const emptyBudget = normalizeUserBudget({
      monthlyIncome: 7776000,
      items: [],
    });

    expect(emptyBudget.items).toEqual([]);
    expect(emptyBudget.monthlyLivingExpense).toBe(0);
    expect(emptyBudget.targetMonthlySurplus).toBe(7776000);
    expect(emptyBudget.savingsRate).toBe(100);
    expect(emptyBudget.needsAmount).toBe(0);
    expect(emptyBudget.wantsAmount).toBe(0);
  });
});
