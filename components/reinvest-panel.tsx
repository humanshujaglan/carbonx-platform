"use client";

import { useState } from "react";
import { formatUnits, parseUnits } from "viem";
import { CardReceive, Flash, Refresh2, TrendUp, Wallet3 } from "iconsax-react";
import { platformAbi } from "@/lib/abi";
import { MIN_DEPOSIT_USDT } from "@/lib/config";
import { money } from "@/lib/format";
import type { PlatformAddresses, PlatformMarket, PlatformUser } from "@/lib/platform";
import { useLiveIncomeStreams } from "./incomes-dashboard";
import { InfoSheet, SheetBlock } from "./info-sheet";
import { Notice, Spinner, useTx } from "./ui";
import { useWallet } from "./wallet";

type Send = {
  id: "roi" | "booster" | "rank";
  icon: typeof Wallet3;
  name: string;
  /** What the send call would move right now. */
  amount: number;
  fn: "sendRoiToReinvest" | "sendBoosterToReinvest" | "sendRankIncomeToReinvest";
};

const MIN_REINVEST_USD = Number(formatUnits(MIN_DEPOSIT_USDT, 18));

/**
 * Reinvest in two steps, like the contract: send income to the reinvest balance (no fee, no cooldown),
 * then `reinvest()` turns the whole balance into one reinvest package (2.5x cap, flexible schedule).
 */
export function ReinvestPanel({
  user,
  addresses,
  market,
  onDone,
}: {
  user?: PlatformUser;
  addresses?: PlatformAddresses;
  market?: PlatformMarket;
  onDone: () => void;
}) {
  const { account, write } = useWallet();
  const tx = useTx(onDone);
  const { settledRoi, settledBooster, settledRank } = useLiveIncomeStreams(user, market?.lhrTier ?? 0);
  const [workingStr, setWorkingStr] = useState("");

  const toUsd = (v: bigint) => Number(formatUnits(v, 18));
  const balance = user ? toUsd(user.reinvestBalance) : 0;
  // Direct bonuses already unlocked are moved into the working balance by the send call itself
  const workingMax = user ? user.workingIncomePending + user.pendingDirectBonusAvailable : 0n;
  const workingTyped = workingStr ? Number(workingStr) : 0;
  const workingHint = !user
    ? null
    : workingMax === 0n
    ? "Nothing to send yet"
    : workingStr && (!(workingTyped > 0) || workingTyped > toUsd(workingMax) + 1e-9)
    ? "More than your working balance"
    : null;

  const sends: Send[] = [
    { id: "roi", icon: TrendUp, name: "Daily ROI", amount: settledRoi, fn: "sendRoiToReinvest" },
    { id: "booster", icon: Flash, name: "Booster Income", amount: settledBooster, fn: "sendBoosterToReinvest" },
    { id: "rank", icon: CardReceive, name: "Rank Income", amount: settledRank, fn: "sendRankIncomeToReinvest" },
  ];

  if (user?.isTopId) {
    return <Notice tone="info">The Top ID cannot reinvest.</Notice>;
  }

  async function sendIncome(s: Send) {
    if (!user || !addresses || !account || s.amount <= 0) return;
    await tx.run(
      `Sending ${s.name} to reinvest...`,
      async () => {
        let hash: Awaited<ReturnType<typeof write>> | undefined;
        // Rank salary unlocks weekly: claim the unlocked weeks into the rank balance first, then send it
        if (s.id === "rank" && user.rankSalary.totalClaimable > 0n) {
          hash = await write({ address: addresses.platform, abi: platformAbi, functionName: "claimWeeklySalaryBonus", args: [] });
        }
        hash = await write({ address: addresses.platform, abi: platformAbi, functionName: s.fn, args: [] });
        return hash;
      },
      () => <span>{s.name} added to your reinvest balance.</span>
    );
  }

  async function sendWorking() {
    if (!user || !addresses || !account || workingHint) return;
    const amount = workingStr ? parseUnits(workingStr, 18) : workingMax;
    if (amount === 0n) return;
    await tx.run(
      "Sending working income to reinvest...",
      async () =>
        write({ address: addresses.platform, abi: platformAbi, functionName: "sendWorkingIncomeToReinvest", args: [amount] }),
      () => <span>Working income added to your reinvest balance.</span>
    );
    setWorkingStr("");
  }

  async function reinvestNow() {
    if (!user || !addresses || !account || balance < MIN_REINVEST_USD) return;
    await tx.run(
      "Reinvesting...",
      async () => write({ address: addresses.platform, abi: platformAbi, functionName: "reinvest", args: [] }),
      () => <span>Reinvested. Your new reinvest package is under Invest.</span>
    );
  }

  const busy = !!tx.busy;

  return (
    <section className="flex flex-col gap-3" aria-label="Reinvest">
      {tx.result && <Notice tone={tx.result.tone}>{tx.result.text}</Notice>}

      <div className="flex items-center justify-between gap-3 px-1">
        <h3 className="text-sm font-medium text-text">Reinvest your incomes</h3>
        <InfoSheet title="Reinvest">
          <p>
            Send any income to your reinvest balance, then reinvest the whole balance as one new package. Sending has no
            fee, no cooldown and no limit. A reinvest package earns on the flexible schedule up to a 2.5x cap.
          </p>
          <SheetBlock title="Good to know">
            <p>
              Daily ROI, Booster and Rank Income are sent in full. Working income can be sent in part. Sending ROI counts
              as an ROI withdrawal: your 30-day ROI cycle restarts and the 90-day loyalty bonus clock resets. The
              minimum to reinvest is ${MIN_REINVEST_USD}.
            </p>
          </SheetBlock>
        </InfoSheet>
      </div>

      {/* Reinvest balance and the one button that invests it */}
      <div className="card torch flex flex-col gap-4 border border-white/[0.08] p-5">
        <div className="flex items-center justify-between gap-3">
          <div>
            <div className="text-xs text-muted">Reinvest balance</div>
            <div className="mt-0.5 text-2xl font-medium text-white">{money(balance)}</div>
          </div>
          <span className="flex size-10 items-center justify-center rounded-2xl bg-neon/10 text-neon">
            <Refresh2 size={22} color="currentColor" variant="Bulk" />
          </span>
        </div>
        <button
          type="button"
          disabled={!user || busy || balance < MIN_REINVEST_USD}
          onClick={reinvestNow}
          className="btn btn-primary w-full py-3 text-sm font-semibold"
        >
          {tx.busy === "Reinvesting..." ? <Spinner /> : balance < MIN_REINVEST_USD ? `Minimum is $${MIN_REINVEST_USD}` : `Reinvest ${money(balance)}`}
        </button>
      </div>

      {/* Full-amount sends */}
      <div className="grid grid-cols-2 gap-3">
        {sends.map((s) => {
          const Icon = s.icon;
          const ready = s.amount > 0;
          return (
            <div key={s.id} className="card torch flex flex-col gap-4 border border-white/[0.08] p-4">
              <span
                className={`flex size-10 items-center justify-center rounded-2xl ${
                  ready ? "bg-neon/10 text-neon" : "bg-white/[0.06] text-muted"
                }`}
              >
                <Icon size={22} color="currentColor" variant="Bulk" />
              </span>
              <div className="flex flex-col gap-1">
                <span className="text-xs text-muted">{s.name}</span>
                <div className="flex items-center justify-between gap-2">
                  <span className={`text-lg ${ready ? "text-white" : "text-muted"}`}>{money(s.amount)}</span>
                  <button
                    type="button"
                    disabled={!user || !ready || busy}
                    onClick={() => sendIncome(s)}
                    className="btn btn-primary !rounded-lg !px-2.5 !py-1 text-2xs font-semibold"
                  >
                    {tx.busy === `Sending ${s.name} to reinvest...` ? <Spinner /> : "Send"}
                  </button>
                </div>
              </div>
            </div>
          );
        })}
      </div>

      {/* Working income: any amount up to the working balance */}
      <div className="card flex flex-col gap-3 border border-white/[0.08] p-4">
        <div className="flex items-center justify-between gap-3">
          <span className="flex items-center gap-2 text-xs text-muted">
            <Wallet3 size={18} color="currentColor" variant="Bulk" /> Working income
          </span>
          <span className="text-xs text-white">Available {money(toUsd(workingMax))}</span>
        </div>
        <div className="flex items-center gap-2">
          <input
            type="number"
            inputMode="decimal"
            min="0"
            value={workingStr}
            onChange={(e) => setWorkingStr(e.target.value)}
            placeholder={workingMax > 0n ? `Max ${toUsd(workingMax).toFixed(2)}` : "0"}
            aria-label="Working income to send"
            className="well min-w-0 flex-1 px-3.5 py-2.5 text-sm text-white outline-none"
          />
          <button
            type="button"
            disabled={!user || workingMax === 0n}
            onClick={() => setWorkingStr(formatUnits(workingMax, 18))}
            className="cursor-pointer rounded-xl border border-white/10 bg-[#14171d] px-3 py-2.5 text-xs font-medium text-[#b9c2bc] transition hover:text-white disabled:opacity-40"
          >
            Max
          </button>
          <button
            type="button"
            disabled={!user || busy || !!workingHint || (!workingStr && workingMax === 0n)}
            onClick={sendWorking}
            className="btn btn-primary !rounded-xl px-4 py-2.5 text-xs font-semibold"
          >
            {tx.busy === "Sending working income to reinvest..." ? <Spinner /> : "Send"}
          </button>
        </div>
        {workingHint && <div className="text-xs text-danger">{workingHint}</div>}
      </div>
    </section>
  );
}
