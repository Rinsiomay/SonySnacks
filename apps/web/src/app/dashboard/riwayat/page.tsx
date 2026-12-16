import type { Metadata } from "next";
import { redirect, unstable_rethrow } from "next/navigation";
import { AdminShell } from "@/components/features/navigation/admin-shell";
import { historyHref } from "@/components/features/navigation/navigation-link";
import { TransactionDetails } from "@/components/features/transactions/transaction-detail";
import { HistoryHeading, TransactionList } from "@/components/features/transactions/transaction-list";
import { firstParam, readTransactionQuery, transactionCorrectionUrl, transactionsUrl, type HistorySearchParams } from "@/components/features/transactions/transaction-url";
import { FeedbackState } from "@/components/shared/feedback-state";
import { PageData } from "@/components/shared/page-data";
import { PageDataSnapshot } from "@/components/shared/page-data-cache";
import { PageBackLink } from "@/components/shared/page-header";
import { pageDataKey } from "@/lib/page-data-key";
import { getActiveProducts, getProduct } from "@/lib/products";
import { getCurrentSession } from "@/lib/session";
import { getTransaction, getTransactions, type TransactionQuery } from "@/lib/transactions";

export const metadata: Metadata = { title: "Riwayat Transaksi | Sony Snack" };

export default async function HistoryPage({ searchParams }: { searchParams: Promise<HistorySearchParams> }) {
  const session = await getCurrentSession();
  if (!session) redirect("/login");
  const params = await searchParams;
  const query = readTransactionQuery(params);
  const transactionId = firstParam(params.transaction);
  const cacheKey = await pageDataKey(transactionsUrl(query, transactionId));
  const heading = transactionId
    ? <PageBackLink href={transactionsUrl(query)} label="Riwayat Transaksi" />
    : <HistoryHeading />;

  return (
    <AdminShell name={session.name} currentHref={historyHref} mainClassName="gap-asah-16 py-asah-24">
      <PageData cacheKey={cacheKey} heading={heading} loading={transactionId ? "Memuat detail transaksi" : "Memuat riwayat transaksi"}
        readOnlyWhileRefreshing>
        <HistoryData cacheKey={cacheKey} query={query} transactionId={transactionId} />
      </PageData>
    </AdminShell>
  );
}

async function HistoryData({ cacheKey, query, transactionId }: { cacheKey: string; query: TransactionQuery; transactionId?: string }) {
  if (transactionId) {
    const detail = await getTransaction(transactionId).catch(error => {
      unstable_rethrow(error);
      return undefined;
    });
    if (detail === undefined) return <FeedbackState state="error" title="Detail transaksi belum bisa dimuat"
      action={{ label: "Coba lagi", href: transactionsUrl(query, transactionId) }} />;
    if (!detail) redirect(transactionsUrl(query));
    return (
      <PageDataSnapshot cacheKey={cacheKey}>
        <TransactionDetails detail={detail} backHref={transactionsUrl(query)}
          correctionHref={detail.type === "penyesuaian_stok" ? undefined : transactionCorrectionUrl(detail.id, query)} />
      </PageDataSnapshot>
    );
  }

  const list = await loadHistoryList(query).catch(error => {
    unstable_rethrow(error);
    return null;
  });
  if (!list) return <FeedbackState state="error" title="Riwayat transaksi belum bisa dimuat"
    action={{ label: "Coba lagi", href: transactionsUrl(query) }} />;
  return (
    <PageDataSnapshot cacheKey={cacheKey}>
      <TransactionList result={list.result} query={list.query} products={list.options} />
    </PageDataSnapshot>
  );
}

async function loadHistoryList(query: TransactionQuery) {
  const [result, products] = await Promise.all([getTransactions(query), getActiveProducts()]);
  const lastPage = Math.max(1, Math.ceil(result.total / result.page_size));
  const listQuery = { ...query, page: Math.min(result.page, lastPage), page_size: result.page_size };
  if (listQuery.page !== result.page) redirect(transactionsUrl(listQuery));

  const options = products.map(({ id, name }) => ({ value: id, label: name }));
  if (query.product_id && !products.some(product => product.id === query.product_id)) {
    const product = await getProduct(query.product_id);
    options.push({ value: query.product_id, label: product?.name ?? "Produk tidak ditemukan" });
  }
  return { result, query: listQuery, options };
}
