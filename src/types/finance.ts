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
  merchantNormalized?: string
  paymentMethod?: string
  paymentChannel?: string
  institution?: string
  counterparty?: string
  parserConfidence?: 'high' | 'medium' | 'low' | 'unknown'
  parserEvidence?: string[]
  parserVersion?: string
  merchantSource?: 'user' | 'parser' | 'import' | 'unknown'
  paymentMethodSource?: 'user' | 'parser' | 'import' | 'unknown'
  categorySource?: 'user' | 'parser' | 'import' | 'unknown'
  categoryConfidence?: 'high' | 'medium' | 'low' | 'unknown'
  categoryEvidence?: string[]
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
