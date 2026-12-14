import type { Metadata } from "next";
import { redirect, unstable_rethrow } from "next/navigation";

import { AdminShell } from "@/components/features/navigation/admin-shell";
import { historyHref } from "@/components/features/navigation/navigation-link";
import { TransactionDetails } from "@/components/features/transactions/transaction-detail";
import { TransactionList } from "@/components/features/transactions/transaction-list";
import { firstParam, readTransactionQuery, transactionCorrectionUrl, transactionsUrl, type HistorySearchParams } from "@/components/features/transactions/transaction-url";
import { FeedbackState } from "@/components/shared/feedback-state";
import { getActiveProducts } from "@/lib/mock-inventory";
import { getBookedSale } from "@/lib/sales";
import { getCurrentSession } from "@/lib/session";
import { getTransaction, getTransactions } from "@/lib/transactions";

export const metadata: Metadata = { title: "Riwayat Transaksi | Sony Snack" };

export default async function HistoryPage({ searchParams }: { searchParams: Promise<HistorySearchParams> }) {
  const session = await getCurrentSession();
  if (!session) redirect("/login");

  const params = await searchParams;
  const query = readTransactionQuery(params);
  const transactionId = firstParam(params.transaction);
  if (transactionId && firstParam(params.receipt) === "1") {
    // The confirmation page can open the booked sale while the history list and corrections still use fixtures.
    const sale = await getBookedSale(transactionId).catch(error => {
      unstable_rethrow(error);
      return undefined;
    });
    if (sale === null) redirect("/dashboard");
    return (
      <AdminShell name={session.name} currentHref={historyHref} mainClassName="gap-asah-16 py-asah-24">
        {sale ? <TransactionDetails detail={sale} backHref={transactionsUrl(query)} />
          : <FeedbackState state="error" title="Detail penjualan belum bisa dimuat"
            action={{ label: "Coba lagi", href: transactionsUrl(query, transactionId) + "&receipt=1" }} />}
      </AdminShell>
    );
  }
  const result = getTransactions(query);
  const lastPage = Math.max(1, Math.ceil(result.total / result.page_size));
  const listQuery = { ...query, page: Math.min(result.page, lastPage), page_size: result.page_size };
  const detail = transactionId ? getTransaction(transactionId) : null;
  if ((transactionId && !detail) || (!detail && listQuery.page !== result.page)) redirect(transactionsUrl(listQuery));

  const products = detail ? [] : getActiveProducts().map(({ id, name }) => ({ value: id, label: name }));
  if (!detail && query.product_id && !products.some(product => product.value === query.product_id)) {
    products.push({ value: query.product_id, label: "Produk tidak ditemukan" });
  }

  return (
    <AdminShell name={session.name} currentHref={historyHref} mainClassName="gap-asah-16 py-asah-24">
      {detail ? <TransactionDetails detail={detail} backHref={transactionsUrl(listQuery)}
        correctionHref={detail.type !== "penyesuaian_stok" ? transactionCorrectionUrl(detail.id, listQuery) : undefined} />
        : <TransactionList result={result} query={listQuery} products={products} />}
    </AdminShell>
  );
}
