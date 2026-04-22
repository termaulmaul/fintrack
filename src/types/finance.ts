export type TxType = 'income' | 'expense'
export type TxSource = 'manual' | 'pdf-import'

export interface Transaction {
  id: string
  userId?: string
  date: string
  type: TxType
  amount: number
  category: string
  subcategory?: string
  description: string
  merchant?: string
  rawRemarks?: string
  source: TxSource
  importSessionId?: string
  runningBalance?: number
  accountNumber?: string
  bankName?: string
  referenceNumber?: string
  confidence?: number
  createdAt: string
  updatedAt: string
}

export interface Category {
  id: string
  userId?: string
  name: string
  type: TxType
  color: string
  icon: string
}
