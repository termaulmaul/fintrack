import { supabase, isSupabaseConfigured } from '../lib/supabaseClient'
import type { Category, Transaction } from '../types/finance'

type InitPayload = {
  seedCategories: Category[]
  seedTransactions: Transaction[]
  owner: string
}

function rowToTransaction(row: any): Transaction {
  return {
    id: String(row.id),
    userId: String(row.owner),
    date: String(row.date),
    type: row.type,
    amount: Number(row.amount),
    category: String(row.category),
    subcategory: row.subcategory ?? undefined,
    description: String(row.description),
    merchant: row.merchant ?? undefined,
    merchantNormalized: row.merchant_normalized ?? undefined,
    paymentMethod: row.payment_method ?? undefined,
    paymentChannel: row.payment_channel ?? undefined,
    institution: row.institution ?? undefined,
    counterparty: row.counterparty ?? undefined,
    parserConfidence: row.parser_confidence ?? undefined,
    parserEvidence: row.parser_evidence ?? undefined,
    parserVersion: row.parser_version ?? undefined,
    merchantSource: row.merchant_source ?? undefined,
    paymentMethodSource: row.payment_method_source ?? undefined,
    rawRemarks: row.raw_remarks ?? undefined,
    source: row.source,
    importSessionId: row.import_session_id ?? undefined,
    runningBalance: row.running_balance == null ? undefined : Number(row.running_balance),
    accountNumber: row.account_number ?? undefined,
    bankName: row.bank_name ?? undefined,
    referenceNumber: row.reference_number ?? undefined,
    confidence: row.confidence == null ? undefined : Number(row.confidence),
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at),
  }
}

function rowToCategory(row: any): Category {
  return {
    id: String(row.id),
    userId: String(row.owner),
    name: String(row.name),
    type: row.type,
    color: String(row.color),
    icon: String(row.icon),
  }
}

function ensureConfigured() {
  if (!isSupabaseConfigured()) throw new Error('Supabase not configured')
}

function toCategoryRow(category: Category) {
  const now = new Date().toISOString()
  return {
    id: category.id,
    owner: category.userId,
    name: category.name,
    type: category.type,
    color: category.color,
    icon: category.icon,
    created_at: now,
    updated_at: now,
  }
}

function toTransactionRow(tx: Transaction) {
  const row: Record<string, any> = {
    id: tx.id,
    owner: tx.userId,
    date: tx.date,
    type: tx.type,
    amount: tx.amount,
    category: tx.category,
    subcategory: tx.subcategory ?? null,
    description: tx.description,
    merchant: tx.merchant ?? null,
    raw_remarks: tx.rawRemarks ?? null,
    source: tx.source ?? 'manual', // form-created rows carry no source; the column is NOT NULL
    import_session_id: tx.importSessionId ?? null,
    running_balance: tx.runningBalance ?? null,
    account_number: tx.accountNumber ?? null,
    bank_name: tx.bankName ?? null,
    reference_number: tx.referenceNumber ?? null,
    confidence: tx.confidence ?? null,
    created_at: tx.createdAt ?? new Date().toISOString(),
    updated_at: tx.updatedAt ?? new Date().toISOString(),
  }

  // Safely include enrichment fields only if they are defined (to avoid sending undefined to supabase)
  if (tx.merchantNormalized !== undefined) row.merchant_normalized = tx.merchantNormalized ?? null;
  if (tx.paymentMethod !== undefined) row.payment_method = tx.paymentMethod ?? null;
  if (tx.paymentChannel !== undefined) row.payment_channel = tx.paymentChannel ?? null;
  if (tx.institution !== undefined) row.institution = tx.institution ?? null;
  if (tx.counterparty !== undefined) row.counterparty = tx.counterparty ?? null;
  if (tx.parserConfidence !== undefined) row.parser_confidence = tx.parserConfidence ?? null;
  if (tx.parserEvidence !== undefined) row.parser_evidence = tx.parserEvidence ?? null;
  if (tx.parserVersion !== undefined) row.parser_version = tx.parserVersion ?? null;
  if (tx.merchantSource !== undefined) row.merchant_source = tx.merchantSource ?? null;
  if (tx.paymentMethodSource !== undefined) row.payment_method_source = tx.paymentMethodSource ?? null;

  return row;
}

function formatError(error: any) {
  if (error?.code === 'PGRST204') {
    return new Error(`Schema cache stale. Please reload Supabase Schema Cache. DB Column missing: ${error.message}`);
  }
  const msg = error?.message || String(error);
  if (msg.includes('Failed to fetch') || msg.includes('typo in the url') || msg.includes('Unable to connect') || msg.includes('NetworkError')) {
    return new Error("Gagal terhubung ke server Supabase. Pastikan koneksi internet stabil dan matikan AdBlock/Brave Shields jika menghalangi.");
  }
  return error instanceof Error ? error : new Error(msg);
}

export const financeRepository = {
  async initialize({ seedCategories, seedTransactions, owner }: InitPayload) {
    ensureConfigured()
    const [{ count: catCount, error: catCountError }, { count: txCount, error: txCountError }] =
      await Promise.all([
        supabase.from('categories').select('*', { count: 'exact', head: true }).eq('owner', owner),
        supabase.from('transactions').select('*', { count: 'exact', head: true }).eq('owner', owner),
      ])

    if (catCountError) throw formatError(catCountError)
    if (txCountError) throw formatError(txCountError)

    if ((catCount ?? 0) === 0) {
      const { error } = await supabase
        .from('categories')
        .upsert(seedCategories.map((x) => toCategoryRow({ ...x, userId: owner })), {
          onConflict: 'id,owner',
        })
      if (error) throw formatError(error)
    }
    if ((txCount ?? 0) === 0) {
      const { error } = await supabase
        .from('transactions')
        .upsert(seedTransactions.map((x) => toTransactionRow({ ...x, userId: owner })), {
          onConflict: 'id,owner',
        })
      if (error) throw formatError(error)
    }
  },

  async getTransactions(owner: string): Promise<Transaction[]> {
    ensureConfigured()
    const rows: any[] = []
    // PostgREST caps one response at 1000 rows, so page until a short page; id breaks created_at ties
    for (let from = 0; ; from += 1000) {
      const { data, error } = await supabase
        .from('transactions')
        .select('*')
        .eq('owner', owner)
        .order('date', { ascending: false })
        .order('created_at', { ascending: false })
        .order('id', { ascending: true })
        .range(from, from + 999)
      if (error) throw formatError(error)
      rows.push(...(data ?? []))
      if ((data ?? []).length < 1000) break
    }
    return rows.map(rowToTransaction)
  },

  async getCategories(owner: string): Promise<Category[]> {
    ensureConfigured()
    const { data, error } = await supabase
      .from('categories')
      .select('*')
      .eq('owner', owner)
      .order('type', { ascending: true })
      .order('name', { ascending: true })
    if (error) throw formatError(error)
    return (data ?? []).map(rowToCategory)
  },

  async addTransaction(tx: Transaction, owner: string) {
    ensureConfigured()
    const { error } = await supabase
      .from('transactions')
      .upsert(toTransactionRow({ ...tx, userId: owner }), { onConflict: 'id,owner' })
    if (error) throw formatError(error)
  },

  async updateTransaction(id: string, updates: Partial<Transaction>, owner: string) {
    ensureConfigured()
    const payload: Record<string, unknown> = {}
    if ('date' in updates) payload.date = updates.date
    if ('type' in updates) payload.type = updates.type
    if ('amount' in updates) payload.amount = updates.amount
    if ('category' in updates) payload.category = updates.category
    if ('subcategory' in updates) payload.subcategory = updates.subcategory ?? null
    if ('description' in updates) payload.description = updates.description
    if ('merchant' in updates) payload.merchant = updates.merchant ?? null
    if ('merchantNormalized' in updates) payload.merchant_normalized = updates.merchantNormalized ?? null
    if ('paymentMethod' in updates) payload.payment_method = updates.paymentMethod ?? null
    if ('paymentChannel' in updates) payload.payment_channel = updates.paymentChannel ?? null
    if ('institution' in updates) payload.institution = updates.institution ?? null
    if ('counterparty' in updates) payload.counterparty = updates.counterparty ?? null
    if ('parserConfidence' in updates) payload.parser_confidence = updates.parserConfidence ?? null
    if ('parserEvidence' in updates) payload.parser_evidence = updates.parserEvidence ?? null
    if ('parserVersion' in updates) payload.parser_version = updates.parserVersion ?? null
    if ('merchantSource' in updates) payload.merchant_source = updates.merchantSource ?? null
    if ('paymentMethodSource' in updates) payload.payment_method_source = updates.paymentMethodSource ?? null
    if ('rawRemarks' in updates) payload.raw_remarks = updates.rawRemarks ?? null
    if ('source' in updates) payload.source = updates.source
    if ('importSessionId' in updates) payload.import_session_id = updates.importSessionId ?? null
    if ('runningBalance' in updates) payload.running_balance = updates.runningBalance ?? null
    if ('accountNumber' in updates) payload.account_number = updates.accountNumber ?? null
    if ('bankName' in updates) payload.bank_name = updates.bankName ?? null
    if ('referenceNumber' in updates) payload.reference_number = updates.referenceNumber ?? null
    if ('confidence' in updates) payload.confidence = updates.confidence ?? null
    if ('updatedAt' in updates) payload.updated_at = updates.updatedAt
    if (!Object.keys(payload).length) return

    const { error } = await supabase
      .from('transactions')
      .update(payload)
      .eq('id', id)
      .eq('owner', owner)
    if (error) throw formatError(error)
  },

  async deleteTransaction(id: string, owner: string) {
    ensureConfigured()
    const { error } = await supabase
      .from('transactions')
      .delete()
      .eq('id', id)
      .eq('owner', owner)
    if (error) throw formatError(error)
  },

  async bulkDeleteTransactions(ids: string[], owner: string) {
    ensureConfigured()
    if (!ids.length) return
    const { error } = await supabase
      .from('transactions')
      .delete()
      .eq('owner', owner)
      .in('id', ids)
    if (error) throw formatError(error)
  },

  async importTransactions(items: Transaction[], owner: string) {
    ensureConfigured()
    if (!items.length) return
    try {
      const { error } = await supabase
        .from('transactions')
        .upsert(items.map((x) => toTransactionRow({ ...x, userId: owner })), {
          onConflict: 'id,owner',
        })
      if (error) throw formatError(error)
    } catch (err) {
      throw formatError(err)
    }
  },

  async addCategory(category: Category, owner: string) {
    ensureConfigured()
    const { error } = await supabase
      .from('categories')
      .upsert(toCategoryRow({ ...category, userId: owner }), { onConflict: 'id,owner' })
    if (error) throw formatError(error)
  },

  async updateCategory(id: string, updates: Partial<Category>, owner: string) {
    ensureConfigured()
    const payload: Record<string, unknown> = {}
    if ('name' in updates) payload.name = updates.name
    if ('type' in updates) payload.type = updates.type
    if ('color' in updates) payload.color = updates.color
    if ('icon' in updates) payload.icon = updates.icon
    if (!Object.keys(payload).length) return
    payload.updated_at = new Date().toISOString()

    const { error } = await supabase
      .from('categories')
      .update(payload)
      .eq('id', id)
      .eq('owner', owner)
    if (error) throw formatError(error)
  },

  async getUserBudget(owner: string): Promise<any | null> {
    if (!isSupabaseConfigured()) return null;
    try {
      const { data, error } = await supabase
        .from('user_budgets')
        .select('budget_data')
        .eq('owner', owner)
        .maybeSingle();
      if (error) return null;
      return data?.budget_data ?? null;
    } catch {
      return null;
    }
  },

  async saveUserBudget(budget: any, owner: string) {
    if (!isSupabaseConfigured()) return;
    try {
      const { error } = await supabase
        .from('user_budgets')
        .upsert({
          owner,
          budget_data: budget,
          updated_at: new Date().toISOString(),
        }, { onConflict: 'owner' });
      if (error) {
        console.warn('Failed to save user budget to Supabase:', error.message);
      }
    } catch (err) {
      console.warn('Failed to save user budget:', err);
    }
  },

  async resetUserBudget(owner: string) {
    if (!isSupabaseConfigured()) return;
    try {
      const { error } = await supabase
        .from('user_budgets')
        .delete()
        .eq('owner', owner);
      if (error) {
        console.warn('Failed to reset user budget in Supabase:', error.message);
      }
    } catch (err) {
      console.warn('Failed to reset user budget:', err);
    }
  },
}

