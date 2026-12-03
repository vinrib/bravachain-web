import { DepositHeader } from "@/components/deposit/deposit-header";
import { DepositFlow } from "@/components/deposit/deposit-flow";
import { RecentDepositsCard } from "@/components/deposit/recent-deposits-card";

export default function DepositoPage() {
  return (
    <div className="mx-auto max-w-5xl space-y-6">
      <DepositHeader />
      <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
        <div className="min-w-0">
          <DepositFlow />
        </div>
        <div className="min-w-0">
          <RecentDepositsCard />
        </div>
      </div>
    </div>
  );
}
