-- add enrichment persistence columns
alter table public.transactions add column if not exists merchant_normalized text null;
alter table public.transactions add column if not exists payment_method text null;
alter table public.transactions add column if not exists payment_channel text null;
alter table public.transactions add column if not exists institution text null;
alter table public.transactions add column if not exists counterparty text null;
alter table public.transactions add column if not exists parser_confidence text null;
alter table public.transactions add column if not exists parser_evidence text[] null;
alter table public.transactions add column if not exists parser_version text null;
alter table public.transactions add column if not exists merchant_source text null;
alter table public.transactions add column if not exists payment_method_source text null;

-- dry-run: count unknown rows
-- select count(*) as unknown_rows
-- from public.transactions
-- where coalesce(nullif(trim(payment_method), ''), 'unknown') = 'unknown';

-- safe backfill only unknown/null
update public.transactions
set
  payment_method = case
    when description ~* '(QRIS|PEMBAYARAN\\s+QR|QR\\s+KE)' then 'qris'
    when description ~* '(TRANSAKSI\\s+DI\\s+EDC|\\bEDC\\b|KARTU\\s+DEBIT|DB\\s*CRD)' then 'debit_card'
    when description ~* '(CREDIT\\s+CARD|KARTU\\s+KREDIT|CR\\s*CRD|\\bCC\\b|VISA|MASTERCARD)' then 'credit_card'
    when description ~* '(GOPAY|GO\\s*PAY)' then 'gopay'
    when description ~* '\\bOVO\\b' then 'ovo'
    when description ~* '(TRANSFER\\s+BI[-\\s]*FAST|BI[-\\s]*FAST|TRANSFER\\s+DARI|TRANSFER\\s+FROM|TRANSFER\\s+KE|TRANSFER\\s+ANTAR|\\bTRF\\b|\\bSKN\\b|\\bRTGS\\b|ANTAR\\s+MANDIRI|\\bVA\\b|VIRTUAL\\s+ACCOUNT)' then 'bank_transfer'
    when description ~* '(CASH|TUNAI)' then 'cash'
    else payment_method
  end,
  payment_method_source = case
    when description ~* '(QRIS|PEMBAYARAN\\s+QR|QR\\s+KE|TRANSAKSI\\s+DI\\s+EDC|\\bEDC\\b|KARTU\\s+DEBIT|DB\\s*CRD|CREDIT\\s+CARD|KARTU\\s+KREDIT|CR\\s*CRD|\\bCC\\b|VISA|MASTERCARD|GOPAY|GO\\s*PAY|\\bOVO\\b|TRANSFER\\s+BI[-\\s]*FAST|BI[-\\s]*FAST|TRANSFER\\s+DARI|TRANSFER\\s+FROM|TRANSFER\\s+KE|TRANSFER\\s+ANTAR|\\bTRF\\b|\\bSKN\\b|\\bRTGS\\b|ANTAR\\s+MANDIRI|\\bVA\\b|VIRTUAL\\s+ACCOUNT|CASH|TUNAI)' then 'parser'
    else payment_method_source
  end,
  parser_confidence = case
    when description ~* '(QRIS|PEMBAYARAN\\s+QR|QR\\s+KE|TRANSAKSI\\s+DI\\s+EDC|\\bEDC\\b|KARTU\\s+DEBIT|DB\\s*CRD|CREDIT\\s+CARD|KARTU\\s+KREDIT|CR\\s*CRD|\\bCC\\b|VISA|MASTERCARD|GOPAY|GO\\s*PAY|\\bOVO\\b|TRANSFER\\s+BI[-\\s]*FAST|BI[-\\s]*FAST|TRANSFER\\s+DARI|TRANSFER\\s+FROM|TRANSFER\\s+KE|TRANSFER\\s+ANTAR|\\bTRF\\b|\\bSKN\\b|\\bRTGS\\b|ANTAR\\s+MANDIRI|\\bVA\\b|VIRTUAL\\s+ACCOUNT|CASH|TUNAI)' then 'high'
    else parser_confidence
  end
where coalesce(nullif(trim(payment_method), ''), 'unknown') = 'unknown';

-- post-check grouped counts
-- select coalesce(payment_method, 'null') as payment_method, count(*) as total
-- from public.transactions
-- group by 1
-- order by total desc;
