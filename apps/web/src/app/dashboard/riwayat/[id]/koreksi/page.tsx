import { ArrowLeft } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { redirect, unstable_rethrow } from "next/navigation";
import { Suspense } from "react";

import { TransactionCorrectionWizard } from "@/components/features/transactions/transaction-correction-wizard";
import { readTransactionQuery, transactionCorrectionUrl, transactionsUrl, type HistorySearchParams } from "@/components/features/transactions/transaction-url";
import { buttonClassName } from "@/components/shared/button";
import { FeedbackState } from "@/components/shared/feedback-state";
import { CenteredLoading } from "@/components/shared/page-data";
import { SonySnackBrand } from "@/components/shared/sony-snack-brand";
import { getCurrentSession } from "@/lib/session";
import { getTransaction, type TransactionQuery } from "@/lib/transactions";

export const metadata: Metadata = { title: "Koreksi Transaksi | Sony Snack" };

export default async function TransactionCorrectionPage({ params, searchParams }: {
  params: Promise<{ id: string }>; searchParams: Promise<HistorySearchParams>;
}) {
  const session = await getCurrentSession();
  if (!session) redirect("/login");

  const [{ id }, search] = await Promise.all([params, searchParams]);
  const query = readTransactionQuery(search);

  return (
    <div className="min-h-dvh bg-asah-surface font-asah-sans text-asah-ink">
      <header className="flex min-h-asah-64 items-center justify-between gap-asah-12 bg-asah-ink px-asah-20 py-asah-10 text-asah-white min-[810px]:px-asah-32">
        <SonySnackBrand variant="masthead" />
        <p className="min-w-0 text-right text-xs font-medium wrap-anywhere">{session.name}</p>
      </header>
      <main className="mx-auto grid w-full max-w-[944px] gap-asah-16 px-asah-20 pt-asah-12 pb-asah-24 min-[810px]:px-asah-24 min-[810px]:pt-asah-20 min-[810px]:pb-asah-32">
        <Suspense fallback={<CenteredLoading title="Memuat transaksi untuk dikoreksi" />}>
          <CorrectionData id={id} query={query} />
        </Suspense>
      </main>
    </div>
  );
}

async function CorrectionData({ id, query }: { id: string; query: TransactionQuery }) {
  const transaction = await getTransaction(id).catch(error => {
    unstable_rethrow(error);
    return undefined;
  });
  if (transaction === undefined) return <FeedbackState state="error" title="Transaksi belum bisa dimuat"
    action={{ label: "Coba lagi", href: transactionCorrectionUrl(id, query) }} />;
  const backHref = transactionsUrl(query, transaction?.id);
  if (!transaction || transaction.type === "penyesuaian_stok") redirect(backHref);
  return (
    <>
      <Link href={backHref} className={buttonClassName({ variant: "ghost", className: "justify-self-start px-0! text-asah-action-strong!" })}>
        <ArrowLeft aria-hidden="true" size={16} /> Detail transaksi / {transaction.number}
      </Link>
      <TransactionCorrectionWizard initialTransaction={transaction} backHref={backHref} />
    </>
  );
}
