"use client";

import { useEffect, useState } from "react";
import { formatUnits } from "viem";
import { LockType } from "@/lib/config";
import { date, money } from "@/lib/format";
import { DAY_SECONDS } from "@/lib/roi";
import type { PlatformUser } from "@/lib/platform";
import { InfoSheet, SheetBlock } from "./info-sheet";
import { Row } from "./ui";

/** Contract rules (`DaddyFormulae.ROI_LOYALTY_*`, `PlatformEarnEngine._pendingRoiBonus`). */
const LOYALTY_WAIT_DAYS = 90;
const LOYALTY_BLOCK_PCT = 15; // per completed 90-day block (averages 5% per 30 days)
const LOYALTY_MONTHLY_PCT = 5;
/** Bonus only accrues while LHR is Tier 1 (Healthy) or Tier 2 (Moderate). */
const LOYALTY_MAX_TIER = 1;

/**
 * 90-day ROI loyalty bonus: +15% per completed 90-day block on flexible principal (flexible, reinvest, flexible half
 * of 50/50) without an ROI withdrawal or ROI sent to reinvest. Partial blocks keep counting toward the next 15%.
 */
export function LoyaltyBonusCard({ user, lhrTier }: { user?: PlatformUser; lhrTier: number }) {
  const [now, setNow] = useState(() => Math.floor(Date.now() / 1000));
  useEffect(() => {
    const id = setInterval(() => setNow(Math.floor(Date.now() / 1000)), 60_000);
    return () => clearInterval(id);
  }, []);

  if (!user || user.isTopId || user.roiBonusAnchorTime <= 0) return null;

  const toUsd = (v: bigint) => Number(formatUnits(v, 18));
  const anchor = user.roiBonusAnchorTime;
  const blockSeconds = LOYALTY_WAIT_DAYS * DAY_SECONDS;
  // Eligible principal and the completed 90-day block payout (+15% per completed block; partial blocks accrue on completion)
  let flexPrincipal = 0;
  let unlockedBonus = 0;
  let nextBlockBonus = 0;
  for (const p of user.positions) {
    if (!p.active || p.isCapped) continue;
    const full = p.lockType === LockType.FLEXIBLE || p.lockType === LockType.REINVEST;
    if (!full && p.lockType !== LockType.LOCKED_50) continue;
    const principal = toUsd(p.initialPrincipal) / (full ? 1 : 2);
    flexPrincipal += principal;
    const from = Math.max(p.createdAt, anchor);
    const blocks = Math.floor(Math.max(0, now - from) / blockSeconds);
    unlockedBonus += (principal * LOYALTY_BLOCK_PCT * blocks) / 100;
    nextBlockBonus += (principal * LOYALTY_BLOCK_PCT) / 100;
  }
  if (flexPrincipal <= 0) return null;

  const daysIn = Math.max(0, (now - anchor) / DAY_SECONDS);
  const completedBlocks = Math.floor(daysIn / LOYALTY_WAIT_DAYS);
  const currentBlockDays = daysIn - completedBlocks * LOYALTY_WAIT_DAYS;
  const unlockAt = anchor + (completedBlocks + 1) * blockSeconds;
  const unlocked = completedBlocks > 0;
  const tierOk = lhrTier <= LOYALTY_MAX_TIER;
  const progress = unlocked && currentBlockDays < 1 ? 100 : Math.min(100, (currentBlockDays / LOYALTY_WAIT_DAYS) * 100);
  const avgDailyUsd = (flexPrincipal * LOYALTY_MONTHLY_PCT) / 100 / 30;

  const status = !tierOk
    ? "Paused: liquidity tier is below Tier 2"
    : unlocked
    ? `Active: +${LOYALTY_BLOCK_PCT}% × ${completedBlocks} block${completedBlocks > 1 ? "s" : ""}`
    : `Unlocks on ${date(unlockAt)}`;

  return (
    <section className="card p-5 sm:p-6 flex flex-col gap-4 border border-white/[0.08]" aria-label="90-day loyalty bonus">
      <div className="flex items-center justify-between gap-3">
        <h3 className="text-sm font-medium text-text">90-Day Loyalty Bonus</h3>
        <InfoSheet title="90-Day Loyalty Bonus">
          <p>
            Keep your ROI in for 90 days and your flexible packages earn an extra {LOYALTY_BLOCK_PCT}% per completed
            90-day block (averaging {LOYALTY_MONTHLY_PCT}% per 30 days) on top of normal ROI. Partial blocks keep
            counting toward the next {LOYALTY_BLOCK_PCT}% block.
          </p>
          <SheetBlock title="Rules">
            <dl>
              <Row label="Counts" value="Flexible, reinvest and the flexible half of 50/50" />
              <Row label="Not counted" value="Locked packages and locked halves" />
              <Row label="Liquidity tier" value="Tier 1 or Tier 2 only (0.5x clock in Rescue)" />
              <Row label="Cap" value="Stays inside each package's 2.5x cap" />
            </dl>
          </SheetBlock>
          <p>Withdrawing ROI or sending ROI to reinvest restarts the 90-day clock.</p>
        </InfoSheet>
      </div>

      <div className="flex items-end justify-between gap-3">
        <div>
          <div className="text-xs text-muted">{unlocked ? "Next block day" : "Day"}</div>
          <div className="mt-0.5 text-2xl font-medium text-white">
            {Math.min(Math.floor(unlocked ? currentBlockDays : daysIn), LOYALTY_WAIT_DAYS)}
            <span className="text-sm text-muted"> / {LOYALTY_WAIT_DAYS}</span>
          </div>
        </div>
        <span className={`text-xs font-medium ${tierOk ? (unlocked ? "text-neon" : "text-white") : "text-danger"}`}>{status}</span>
      </div>

      <div className="h-2.5 overflow-hidden rounded-full bg-white/[0.06]">
        <div
          className="h-full rounded-full transition-all duration-500"
          style={{ width: `${progress}%`, background: "linear-gradient(90deg, #0a7a24, #34e65a)" }}
        />
      </div>

      <dl className="grid grid-cols-3 gap-3 border-t border-white/[0.06] pt-4">
        <div>
          <dt className="text-xs text-muted">Eligible principal</dt>
          <dd className="mt-1 text-xs font-semibold text-white">{money(flexPrincipal)}</dd>
        </div>
        <div>
          <dt className="text-xs text-muted">Avg per day</dt>
          <dd className="mt-1 text-xs font-semibold text-neon-soft">+${avgDailyUsd < 1 ? avgDailyUsd.toFixed(4) : money(avgDailyUsd).slice(1)}</dd>
        </div>
        <div>
          <dt className="text-xs text-muted">{unlocked ? "Unlocked bonus" : "At day 90"}</dt>
          <dd className="mt-1 text-xs font-semibold text-white">{unlocked ? money(unlockedBonus) : `+${money(nextBlockBonus)}`}</dd>
        </div>
      </dl>
      {!unlocked && (
        <p className="-mt-1 text-2xs text-muted">
          Paid once day {LOYALTY_WAIT_DAYS} is reached (+{LOYALTY_BLOCK_PCT}% per full 90-day block), as long as you don&apos;t withdraw ROI before then.
        </p>
      )}
    </section>
  );
}
