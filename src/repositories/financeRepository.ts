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
  return {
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
    source: tx.source,
    import_session_id: tx.importSessionId ?? null,
    running_balance: tx.runningBalance ?? null,
    account_number: tx.accountNumber ?? null,
    bank_name: tx.bankName ?? null,
    reference_number: tx.referenceNumber ?? null,
    confidence: tx.confidence ?? null,
    created_at: tx.createdAt,
    updated_at: tx.updatedAt,
  }
}

export const financeRepository = {
  async initialize({ seedCategories, seedTransactions, owner }: InitPayload) {
    ensureConfigured()
    const [{ count: catCount, error: catCountError }, { count: txCount, error: txCountError }] =
      await Promise.all([
        supabase.from('categories').select('*', { count: 'exact', head: true }).eq('owner', owner),
        supabase.from('transactions').select('*', { count: 'exact', head: true }).eq('owner', owner),
      ])

    if (catCountError) throw catCountError
    if (txCountError) throw txCountError

    if ((catCount ?? 0) === 0) {
      const { error } = await supabase
        .from('categories')
        .upsert(seedCategories.map((x) => toCategoryRow({ ...x, userId: owner })), {
          onConflict: 'id,owner',
        })
      if (error) throw error
    }
    if ((txCount ?? 0) === 0) {
      const { error } = await supabase
        .from('transactions')
        .upsert(seedTransactions.map((x) => toTransactionRow({ ...x, userId: owner })), {
          onConflict: 'id,owner',
        })
      if (error) throw error
    }
  },

  async getTransactions(owner: string): Promise<Transaction[]> {
    ensureConfigured()
    const { data, error } = await supabase
      .from('transactions')
      .select('*')
      .eq('owner', owner)
      .order('date', { ascending: false })
      .order('created_at', { ascending: false })
    if (error) throw error
    return (data ?? []).map(rowToTransaction)
  },

  async getCategories(owner: string): Promise<Category[]> {
    ensureConfigured()
    const { data, error } = await supabase
      .from('categories')
      .select('*')
      .eq('owner', owner)
      .order('type', { ascending: true })
      .order('name', { ascending: true })
    if (error) throw error
    return (data ?? []).map(rowToCategory)
  },

  async addTransaction(tx: Transaction, owner: string) {
    ensureConfigured()
    const { error } = await supabase
      .from('transactions')
      .upsert(toTransactionRow({ ...tx, userId: owner }), { onConflict: 'id,owner' })
    if (error) throw error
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
    if (error) throw error
  },

  async deleteTransaction(id: string, owner: string) {
    ensureConfigured()
    const { error } = await supabase
      .from('transactions')
      .delete()
      .eq('id', id)
      .eq('owner', owner)
    if (error) throw error
  },

  async bulkDeleteTransactions(ids: string[], owner: string) {
    ensureConfigured()
    if (!ids.length) return
    const { error } = await supabase
      .from('transactions')
      .delete()
      .eq('owner', owner)
      .in('id', ids)
    if (error) throw error
  },

  async importTransactions(items: Transaction[], owner: string) {
    ensureConfigured()
    if (!items.length) return
    const { error } = await supabase
      .from('transactions')
      .upsert(items.map((x) => toTransactionRow({ ...x, userId: owner })), {
        onConflict: 'id,owner',
      })
    if (error) throw error
  },

  async addCategory(category: Category, owner: string) {
    ensureConfigured()
    const { error } = await supabase
      .from('categories')
      .upsert(toCategoryRow({ ...category, userId: owner }), { onConflict: 'id,owner' })
    if (error) throw error
  },
}
