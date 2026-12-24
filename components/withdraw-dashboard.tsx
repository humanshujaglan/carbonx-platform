"use client";

import { useState } from "react";
import { formatUnits, parseUnits } from "viem";
import { CardReceive, Flash, Profile2User, Refresh2, SecuritySafe, Share, TrendUp, Wallet3 } from "iconsax-react";
import { platformAbi } from "@/lib/abi";
import { date, dateTime, formatWorkingCapHeadroom, usd, money } from "@/lib/format";
import type { PlatformAddresses, PlatformMarket, PlatformUser } from "@/lib/platform";
import { BOOSTER_WINDOW_DAYS, DAY_SECONDS, MIN_WITHDRAWAL_USD, VESTING_OPTIONS } from "@/lib/roi";
import { useLiveIncomeStreams } from "./incomes-dashboard";
import { BottomSheet, InfoSheet, SheetBlock } from "./info-sheet";
import { Notice, Row, Spinner, useTx } from "./ui";
import { VestingStreams } from "./vesting-streams";
import { useWallet } from "./wallet";

type Mode = "claim" | "withdraw";

/** Payout incomes that can be sent to the reinvest balance instead of being paid out (no fee). */
const REINVEST_FN = {
  roi: "sendRoiToReinvest",
  booster: "sendBoosterToReinvest",
  rankpay: "sendRankIncomeToReinvest",
} as const;
const MIN_REINVEST_USD = 10;

type Item = {
  id: string;
  icon: typeof Wallet3;
  name: string;
  /** Shown on the pill and as the big figure; undefined when the amount can't be read ahead of time. */
  amount?: number;
  /** What the claim call would pay right now, when it differs from the live amount shown. */
  claimable?: number;
  /** One line under the amount: where the money goes. */
  note: string;
  min?: number;
  label: string;
  call: { fn: string; args?: readonly unknown[] };
};

const PERCENTS = [25, 50, 75, 100];
const pill = (active: boolean) =>
  active
    ? "border-[#22c55e] bg-[radial-gradient(120%_100%_at_50%_30%,rgba(34,197,94,0.3),rgba(8,38,16,0.7))] text-white"
    : "border-white/10 bg-[#14171d] text-[#b9c2bc] hover:text-white";

export function WithdrawDashboard({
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

  // Show the same live ROI / booster as the home cards; the claim button gates on what the contract would pay now
  const { t, liveRoi, liveLockedRoi, liveBooster, settledRoi, settledBooster, boosterFrozenUntil, liveRank, settledRank } = useLiveIncomeStreams(user, market?.lhrTier ?? 0);
  // Contract locks (PlatformPayoutEngine._requireUnlocked): the owner-set general waits (0 today) hold back everything;
  // the booster window (first 14 days) holds back the booster, and ROI for users with a booster tier (a ROI withdrawal
  // would reset their booster). Working, rank and collected income are never held back by the booster window.
  const payoutLockedUntil = user && t < user.withdrawOpensAt ? user.withdrawOpensAt : 0;
  const reinvestLockedUntil = user && t < user.reinvestOpensAt ? user.reinvestOpensAt : 0;
  const boosterWindowEnd = user && !user.isTopId ? user.registrationTime + BOOSTER_WINDOW_DAYS * DAY_SECONDS : 0;
  const boosterLockedUntil = t < boosterWindowEnd ? boosterWindowEnd : 0;
  const heldByBooster = (id: string) => id === "booster" || (id === "roi" && (user?.boosterTier ?? 0) > 0);
  const lockFor = (id: string) => Math.max(payoutLockedUntil, heldByBooster(id) ? boosterLockedUntil : 0);
  const reinvestLockFor = (id: string) => Math.max(reinvestLockedUntil, heldByBooster(id) ? boosterLockedUntil : 0);

  const [mode, setMode] = useState<Mode>("claim");
  // Payout income whose Claim button was pressed: the sheet asks Claim (paid out) or Reinvest
  const [choice, setChoice] = useState<Item>();
  const [amountStr, setAmountStr] = useState("");
  const [vestingOption, setVestingOption] = useState(0);

  const toUsd = (v: bigint) => Number(formatUnits(v, 18));
  const workingBalance = user ? toUsd(user.workingIncomePending) : 0;
  const poolWins = user?.rewardPoolWins ?? [];

  // Incomes that are claimed first: they land in your working balance (or rank balance), then get withdrawn
  const claimItems: Item[] = [
    { id: "direct", icon: Profile2User, name: "Direct Income", amount: user ? toUsd(user.pendingDirectBonusAvailable) : 0, note: "Goes to your working balance", label: "Claiming Direct Income...", call: { fn: "accrueUserROI", args: account ? [account] : [] } },
    { id: "referral", icon: Share, name: "Level Income", amount: user ? toUsd(user.levelIncomeHarvestable) : 0, note: market?.levelInRescue ? "Paused in Rescue tier (claimable after)" : user?.levelClaimInProgress ? "More periods available: claim again to continue" : "Goes to your working balance", label: "Claiming Level Income...", call: user?.isTopId ? { fn: "harvestTopIdDownlinesBatch", args: [[]] } : { fn: "harvestLevelIncome" } },
    { id: "pool", icon: SecuritySafe, name: "Reward Pool", amount: toUsd(poolWins.reduce((s, w) => s + w.amount, 0n)), note: "Goes to your working balance", label: "Claiming Reward Pool...", call: { fn: "claimRewardPool" } },
  ];

  // Incomes paid straight out in CARB when you claim them
  const payoutItems: Item[] = [
    { id: "roi", icon: TrendUp, name: "Daily ROI", amount: liveRoi + liveLockedRoi, claimable: settledRoi, note: "Paid in CARB, 5% fee", min: MIN_WITHDRAWAL_USD, label: "Claiming ROI Income...", call: { fn: "withdrawROI" } },
    { id: "booster", icon: Flash, name: "Booster Income", amount: liveBooster, claimable: settledBooster, note: boosterFrozenUntil ? `Builds up, claimable from ${date(boosterFrozenUntil)}` : "Paid in CARB, 5% fee", min: MIN_WITHDRAWAL_USD, label: "Claiming Booster Income...", call: { fn: "withdrawBooster" } },
    { id: "rankpay", icon: CardReceive, name: "Rank Income", amount: liveRank, claimable: settledRank, note: "Weekly salary, unlocked then paid in CARB, 5% fee", min: MIN_WITHDRAWAL_USD, label: "Claiming Rank Income...", call: { fn: "withdrawRankIncome" } },
  ];

  // Only the working balance is withdrawn; every other income is a card on the Claim tab
  const item: Item = { id: "working", icon: Wallet3, name: "Working Balance", amount: workingBalance, note: "Paid in CARB over the time you pick", min: MIN_WITHDRAWAL_USD, label: "Claiming Working Income...", call: { fn: "withdrawWorkingIncome" } };
  // "Claim" pays an income straight out; "Collect" moves it into the working balance, withdrawn below.
  const isPaidOut = (id: string) => payoutItems.some((i) => i.id === id);

  const total = item.amount ?? 0;
  const option = VESTING_OPTIONS.find((o) => o.id === vestingOption) ?? VESTING_OPTIONS[0];
  const typed = amountStr ? Number(amountStr) : total;
  const net = (typed * (100 - option.deductionPct)) / 100;

  const below = item.min !== undefined && typed < item.min;
  const above = typed > total + 1e-9;
  const nothing = item.amount !== undefined && total === 0;
  const reinvestBalance = user ? toUsd(user.reinvestBalance) : 0;
  // Reinvesting has no minimum, only a positive amount within the balance
  const reinvestHint = !user
    ? null
    : reinvestLockedUntil
    ? `Reinvest opens ${dateTime(reinvestLockedUntil)}`
    : above
    ? "More than your balance"
    : nothing || typed <= 0
    ? "Nothing to reinvest yet"
    : null;
  const hint = !user
    ? null
    : payoutLockedUntil
    ? `Withdrawals open ${dateTime(payoutLockedUntil)}`
    : below
    ? `Minimum is $${item.min}`
    : above
    ? "More than your balance"
    : nothing
    ? "Nothing to withdraw yet"
    : null;

  function cardHint(i: Item) {
    if (!user) return null;
    if (i.id === "referral" && market?.levelInRescue) return "Paused in Rescue tier";
    if (isPaidOut(i.id) && lockFor(i.id)) return `Opens ${dateTime(lockFor(i.id))}`;
    const claimable = i.claimable ?? i.amount;
    if (claimable !== undefined && claimable === 0) return "Nothing to claim yet";
    if (i.min !== undefined && (claimable ?? 0) < i.min) return `Minimum is $${i.min}`;
    return null;
  }

  async function send(label: string, fn: string, args: readonly unknown[] = [], done = "Claimed. Find it under Withdraw.") {
    if (!addresses || !account) return;
    await tx.run(
      label,
      async () => write({ address: addresses.platform, abi: platformAbi, functionName: fn, args }),
      () => <span>{done}</span>
    );
  }

  async function submit() {
    if (!user || !addresses || !account || !!hint) return;
    const amt = amountStr && Number(amountStr) > 0 ? parseUnits(amountStr, 18) : user.workingIncomePending;
    await send(item.label, "withdrawWorkingIncome", [amt, vestingOption], "Withdrawal confirmed on-chain.");
    setAmountStr("");
  }

  // Send a payout income to the reinvest balance instead of paying it out (no fee)
  async function reinvestIncome(i: Item) {
    if (!user || !addresses || !account) return;
    const fn = REINVEST_FN[i.id as keyof typeof REINVEST_FN];
    if (!fn) return;
    await tx.run(
      `Reinvesting ${i.name}...`,
      async () => {
        let hash: Awaited<ReturnType<typeof write>> | undefined;
        // Rank salary unlocks weekly: claim the unlocked weeks into the rank balance first, then send it
        if (i.id === "rankpay" && user.rankSalary.totalClaimable > 0n) {
          hash = await write({ address: addresses.platform, abi: platformAbi, functionName: "claimWeeklySalaryBonus", args: [] });
        }
        hash = await write({ address: addresses.platform, abi: platformAbi, functionName: fn, args: [] });
        return hash;
      },
      () => <span>{i.name} added to your reinvest balance.</span>
    );
  }

  // Working balance (typed amount, or all of it) to the reinvest balance
  async function reinvestWorking() {
    if (!user || !addresses || !account || reinvestHint) return;
    const amt = amountStr && Number(amountStr) > 0 ? parseUnits(amountStr, 18) : user.workingIncomePending;
    await tx.run(
      "Reinvesting working income...",
      async () => write({ address: addresses.platform, abi: platformAbi, functionName: "sendWorkingIncomeToReinvest", args: [amt] }),
      () => <span>Working income added to your reinvest balance.</span>
    );
    setAmountStr("");
  }

  // Invest the whole reinvest balance as one reinvest package
  async function reinvestNow() {
    if (!user || !addresses || !account || reinvestBalance < MIN_REINVEST_USD) return;
    await tx.run(
      "Reinvesting...",
      async () => write({ address: addresses.platform, abi: platformAbi, functionName: "reinvest", args: [] }),
      () => <span>Reinvested. Your new reinvest package is under Invest.</span>
    );
  }

  async function claimStream(id: bigint) {
    if (!addresses || !account) return;
    await tx.run(
      `Claiming Stream #${id}...`,
      async () => write({ address: addresses.platform, abi: platformAbi, functionName: "claimVesting", args: [id] }),
      () => <span>Stream claimed. CARB sent to your wallet.</span>
    );
  }

  async function claim(i: Item) {
    if (!user || !addresses || !account || cardHint(i)) return;
    if (i.id === "rankpay") {
      // Two signatures: unlock the weekly salary into the rank balance, then pay the rank balance out
      const unlock = user.rankSalary.totalClaimable > 0n;
      await tx.run(
        i.label,
        async () => {
          let hash: Awaited<ReturnType<typeof write>> | undefined;
          if (unlock) {
            hash = await write({ address: addresses.platform, abi: platformAbi, functionName: "claimWeeklySalaryBonus", args: [] });
          }
          hash = await write({ address: addresses.platform, abi: platformAbi, functionName: "withdrawRankIncome", args: [] });
          return hash;
        },
        () => <span>Paid out on-chain.</span>
      );
      return;
    }
    if (i.id === "pool") {
      // One claimRewardPool call per cycle won; they run back to back
      await tx.run(
        i.label,
        async () => {
          let hash: Awaited<ReturnType<typeof write>> | undefined;
          for (const win of poolWins) {
            hash = await write({ address: addresses.platform, abi: platformAbi, functionName: "claimRewardPool", args: [win.poolType, win.cycleId] });
          }
          return hash as Awaited<ReturnType<typeof write>>;
        },
        () => <span>Claimed. Find it under Withdraw.</span>
      );
      return;
    }
    await send(i.label, i.call.fn, i.call.args ?? [], isPaidOut(i.id) ? "Paid out on-chain." : "Claimed. Find it under Withdraw.");
  }

  const infoSheet = (
    <InfoSheet title="Claim and withdraw">
            <p>
              Some incomes are paid straight out when you withdraw them: Daily ROI, Booster and Rank Income. Others
              are claimed first and land in your working balance, and you withdraw them after that.
            </p>
            <SheetBlock title="Reinvest instead">
              <p>
                Claim on Daily ROI, Booster or Rank Income asks whether to pay it out or reinvest it, and the working
                balance has a Reinvest button next to Withdraw. Reinvesting has no fee: the amount goes to your reinvest
                balance at the top of this page, and Reinvest there turns the whole balance into one package (min $10).
              </p>
            </SheetBlock>
            <SheetBlock title="Claim first">
              <p>Direct Income, Level Income and Reward Pool. Rank Income on the Claim tab unlocks your weekly rank salary and pays it out in one go, so you sign two transactions.</p>
            </SheetBlock>
            <SheetBlock title="Withdraw">
              <dl>
                <Row label="Working balance" value={user ? usd(user.workingIncomePending) : "$0.00"} accent />
                <Row label="Headroom left" value={formatWorkingCapHeadroom(user)} />
                <Row label="Minimum" value={`$${MIN_WITHDRAWAL_USD}`} />
              </dl>
            </SheetBlock>
            <p>Every withdrawal is paid in CARB at the current price, with a 5% deduction (2.5% to the admin wallet, 2.5% to the Neon reward pool). Working-balance withdrawals use the deduction of the payout time you pick, which includes that 5%.</p>
    </InfoSheet>
  );

  const renderCard = (i: Item) => {
      const Icon = i.icon;
      const ready = i.amount === undefined || i.amount > 0;
      const blocked = !!cardHint(i);
      return (
        <div key={i.id} className="card torch flex flex-col gap-4 border border-white/[0.08] p-4">
          <div className="flex items-center justify-between">
            <span
              className={`flex size-10 items-center justify-center rounded-2xl ${
                ready ? "bg-neon/10 text-neon" : "bg-white/[0.06] text-muted"
              }`}
            >
              <Icon size={22} color="currentColor" variant="Bulk" />
            </span>
            {ready && <span className="size-2 rounded-full bg-neon shadow-[0_0_8px_#1fe03a]" aria-label="Ready" />}
          </div>
          <div className="flex flex-col gap-1">
            <span className="text-xs text-muted">{i.name}</span>
            <div className="flex items-center justify-between gap-2">
              <span className={`text-lg ${ready ? "text-white" : "text-muted"}`}>
                {i.amount === undefined ? "—" : money(i.amount)}
              </span>
              <button
                type="button"
                disabled={!user || !!tx.busy || (isPaidOut(i.id) ? !((i.claimable ?? i.amount ?? 0) > 0) : blocked)}
                onClick={() => (isPaidOut(i.id) ? setChoice(i) : claim(i))}
                className="btn btn-primary !rounded-lg !px-2.5 !py-1 text-2xs font-semibold"
              >
                {tx.busy === i.label || tx.busy === `Reinvesting ${i.name}...` ? <Spinner /> : isPaidOut(i.id) ? "Claim" : "Collect"}
              </button>
            </div>
          </div>
        </div>
      );
    };

  return (
    <div className="mx-auto flex w-full max-w-xl flex-col gap-5">
      {tx.result && <Notice tone={tx.result.tone}>{tx.result.text}</Notice>}
      {payoutLockedUntil > 0 ? (
        <Notice tone="info">
          Withdrawals open on {dateTime(payoutLockedUntil)}. Your income keeps building up until then, and collecting
          Level, Direct and Reward Pool income works already.
        </Notice>
      ) : (
        boosterLockedUntil > 0 &&
        (user?.boosterTier ?? 0) > 0 && (
          <Notice tone="info">
            Your Booster and Daily ROI can be claimed from {dateTime(boosterLockedUntil)}, the end of your first 14 days:
            claiming ROI earlier would reset the booster you are building up. Working, Direct, Level, Rank and Reward
            Pool income can be withdrawn now.
          </Notice>
        )
      )}

      {/* Reinvest balance: incomes sent to reinvest wait here until they become one reinvest package */}
      {!user?.isTopId && (
        <section className="card flex items-center justify-between gap-3 border border-white/[0.08] p-4" aria-label="Reinvest balance">
          <div className="flex items-center gap-3">
            <span className="flex size-10 items-center justify-center rounded-2xl bg-neon/10 text-neon">
              <Refresh2 size={22} color="currentColor" variant="Bulk" />
            </span>
            <div>
              <div className="text-xs text-muted">Reinvest balance</div>
              <div className="mt-0.5 text-lg text-white">{money(reinvestBalance)}</div>
            </div>
          </div>
          <button
            type="button"
            disabled={!user || !!tx.busy || reinvestBalance < MIN_REINVEST_USD}
            onClick={reinvestNow}
            className="btn btn-primary !rounded-lg px-3.5 py-2 text-xs font-semibold"
          >
            {tx.busy === "Reinvesting..." ? <Spinner /> : reinvestBalance < MIN_REINVEST_USD ? `Min $${MIN_REINVEST_USD}` : "Reinvest"}
          </button>
        </section>
      )}

      {/* Claim first, then withdraw */}
      <div className="grid grid-cols-2 gap-2">
        {(["claim", "withdraw"] as const).map((m) => (
          <button
            key={m}
            type="button"
            onClick={() => {
              setMode(m);
              setAmountStr("");
            }}
            className={`cursor-pointer rounded-2xl py-3 text-sm font-semibold transition ${
              mode === m ? "btn btn-primary !rounded-2xl !py-3" : "bg-[#1b1f26] text-[#b9c2bc] hover:text-white"
            }`}
          >
            {m === "claim" ? "Claim" : "Withdraw"}
          </button>
        ))}
      </div>

      {mode === "claim" && (
        <section className="flex flex-col gap-3" aria-label="Claim incomes">
          <div className="flex items-center justify-between gap-3 px-1">
            <h3 className="text-sm font-medium text-text">Claim your incomes</h3>
            {infoSheet}
          </div>
          <div className="grid grid-cols-2 gap-3">{payoutItems.map(renderCard)}</div>
        </section>
      )}

      {mode === "withdraw" && (
        <section className="flex flex-col gap-3" aria-label="Collect incomes">
          <h3 className="px-1 text-sm font-medium text-text">Collect into working balance</h3>
          <div className="grid grid-cols-2 gap-3">{claimItems.map(renderCard)}</div>
        </section>
      )}

      {mode === "withdraw" && (
      <section className="card flex flex-col gap-5 p-5 sm:p-6" aria-label="Withdraw">
        <div className="flex items-center justify-between gap-3">
          <h3 className="text-sm font-medium text-text">{item.name}</h3>
          {infoSheet}
        </div>

        {/* Most you can withdraw: everything collected so far */}
        <div className="well flex items-center justify-between gap-3 p-4">
          <div>
            <div className="text-xs text-muted">Working balance</div>
            <div className="mt-0.5 text-2xl font-medium text-white">{money(total)}</div>
          </div>
          <div className="text-right text-xs text-muted">
            Max you can withdraw
            <div className="mt-0.5 text-sm text-neon-soft">{money(total)}</div>
          </div>
        </div>

        {/* 2. The amount */}
        <div className="flex flex-col items-center gap-3">
            <div className="flex items-baseline justify-center gap-1">
              <span className="text-3xl font-medium text-muted">$</span>
              <input
                type="number"
                inputMode="decimal"
                min="0"
                value={amountStr}
                onChange={(e) => setAmountStr(e.target.value)}
                aria-label="Amount to withdraw"
                placeholder={total ? total.toFixed(2) : "0"}
                style={{ fontSize: 36, width: `${Math.max(3, (amountStr || total.toFixed(2)).length + 1)}ch` }}
                className="min-w-[2ch] max-w-full bg-transparent text-center font-medium text-white outline-none placeholder:text-muted/50"
              />
            </div>
            <div className={`text-xs ${hint ? "text-danger" : "text-muted"}`}>{hint ?? item.note}</div>
            <div className="grid w-full grid-cols-4 gap-2">
              {PERCENTS.map((p) => (
                <button
                  key={p}
                  type="button"
                  disabled={!user}
                  onClick={() => setAmountStr(p === 100 ? formatUnits(user!.workingIncomePending, 18) : ((total * p) / 100).toFixed(2))}
                  className="cursor-pointer rounded-xl border border-white/10 bg-[#14171d] py-2 text-xs font-medium text-[#b9c2bc] transition hover:text-white disabled:opacity-40"
                >
                  {p === 100 ? "Max" : `${p}%`}
                </button>
              ))}
            </div>

            <div className="grid w-full grid-cols-5 gap-2">
              {VESTING_OPTIONS.map((o) => (
                <button
                  key={o.id}
                  type="button"
                  onClick={() => setVestingOption(o.id)}
                  className={`flex cursor-pointer flex-col items-center gap-0.5 rounded-2xl border py-2.5 text-xs font-medium transition ${pill(vestingOption === o.id)}`}
                >
                  <span>{o.duration.replace(" hours", "h").replace(" days", "d").replace(" day", "d")}</span>
                  <span className="text-2xs opacity-80">−{o.deductionPct}%</span>
                </button>
              ))}
            </div>

            <div className="grid w-full grid-cols-2 gap-3">
              <div>
                <div className="text-xs text-muted">You get</div>
                <div className="mt-0.5 text-base text-white">{money(Math.max(0, net))}</div>
              </div>
              <div>
                <div className="text-xs text-muted">Paid over</div>
                <div className="mt-0.5 text-base text-white">{option.duration}</div>
              </div>
            </div>
          </div>

        {/* 3. Withdraw (paid in CARB over the time picked) or reinvest (no fee) */}
        <div className={`grid gap-3 ${user?.isTopId ? "grid-cols-1" : "grid-cols-2"}`}>
          <button
            type="button"
            disabled={!user || !!hint || !!tx.busy}
            onClick={submit}
            className="btn btn-primary w-full py-3 text-sm font-semibold"
          >
            {tx.busy === item.label ? <Spinner /> : `Withdraw ${money(Math.max(0, typed))}`}
          </button>
          {!user?.isTopId && (
            <button
              type="button"
              disabled={!user || !!reinvestHint || !!tx.busy}
              onClick={reinvestWorking}
              className="w-full cursor-pointer rounded-2xl border border-[#22c55e] bg-[#14171d] py-3 text-sm font-semibold text-white transition hover:bg-[#1b1f26] disabled:cursor-not-allowed disabled:opacity-40"
            >
              {tx.busy === "Reinvesting working income..." ? <Spinner /> : `Reinvest ${money(Math.max(0, typed))}`}
            </button>
          )}
        </div>
      </section>
      )}

      {mode === "withdraw" && (
        <VestingStreams account={account ?? undefined} refreshKey={user} busy={tx.busy} onClaim={claimStream} />
      )}

      {/* Claim choice: pay out in CARB, or send to the reinvest balance */}
      <BottomSheet open={!!choice} onClose={() => setChoice(undefined)} title={choice?.name ?? "Claim"}>
        {choice && (
          <div className="flex flex-col gap-3">
            <SheetBlock>
              <dl>
                <Row label="Available now" value={money(choice.claimable ?? choice.amount ?? 0)} accent />
              </dl>
            </SheetBlock>
            <button
              type="button"
              disabled={!!tx.busy || !!cardHint(choice)}
              onClick={() => {
                const i = choice;
                setChoice(undefined);
                claim(i);
              }}
              className="btn btn-primary w-full py-3 text-sm font-semibold"
            >
              {cardHint(choice) ?? "Claim to wallet · paid in CARB, 5% fee"}
            </button>
            {!user?.isTopId && (
              <button
                type="button"
                disabled={!!tx.busy || !!reinvestLockFor(choice.id)}
                onClick={() => {
                  const i = choice;
                  setChoice(undefined);
                  reinvestIncome(i);
                }}
                className="w-full cursor-pointer rounded-2xl border border-[#22c55e] bg-[#14171d] py-3 text-sm font-semibold text-white transition hover:bg-[#1b1f26] disabled:opacity-40"
              >
                {reinvestLockFor(choice.id) ? `Reinvest opens ${dateTime(reinvestLockFor(choice.id))}` : "Reinvest · no fee"}
              </button>
            )}
            {!user?.isTopId && choice.id === "roi" && (
              <p className="text-2xs text-muted">
                Either way your 30-day ROI cycle and the 90-day loyalty bonus clock restart.
              </p>
            )}
          </div>
        )}
      </BottomSheet>
    </div>
  );
}
