"use client";

import { useState } from "react";
import { formatUnits } from "viem";
import { LockType } from "@/lib/config";
import { date, rankLabel, usd } from "@/lib/format";
import {
  DAY_SECONDS,
  FLEX_SLOT_BPS,
  SLOT_DAYS,
  TOP_ID_DAILY_RATE,
  TOP_ID_KEEP_SHARE,
  BOOSTER_SLOT_BPS,
  boosterShare,
  cycleMaxBps,
  packageLiveRoi,
} from "@/lib/roi";
import type { PlatformMarket, PlatformUser } from "@/lib/platform";
import { CardHeader, Row } from "./ui";
import { InfoSheet, SheetBlock } from "./info-sheet";
import { LiveStreamTicker, useLiveIncomeStreams } from "./incomes-dashboard";

/**
 * Every income on one grid: Package ROI, Booster, Level, Rank, Direct and the Neon reward pool,
 * each as the total earned to date, withdrawn or not.
 * Display only; claiming happens on the Withdraw page.
 */
export function ClaimIncomeCards({ user, market }: { user?: PlatformUser; market?: PlatformMarket }) {
  // Fixed when the card mounts; enough to tell which weekly payouts are still ahead
  const [nowSec] = useState(() => Math.floor(Date.now() / 1000));

  const isTopId = !!user?.isTopId;
  const lhrTier = market?.lhrTier ?? 0;
  const {
    t,
    liveRoi,
    liveLockedRoi,
    liveBooster,
    roiPerSecUsd,
    lockedPerSecUsd,
    boosterPerSecUsd,
    liveRank,
    rankPerSecUsd,
    levelPerSecUsd,
    roiSchedule,
    boosterFrozenUntil,
  } = useLiveIncomeStreams(user, lhrTier);
  const boosterTier = user?.boosterTier ?? 0;
  const boosterMonthlyPct = (cycleMaxBps(isTopId ? 0 : lhrTier, BOOSTER_SLOT_BPS) / 100) * boosterShare(boosterTier);
  const hasLockedPositions = !!user?.positions.some(
    (p) => p.active && !p.isCapped && (p.lockType === LockType.LOCKED_100 || p.lockType === LockType.LOCKED_50)
  );

  // Lifetime totals: the contract's *Withdrawn counters are gross, so withdrawn + pending + not yet settled.
  const toUsd = (v: bigint) => Number(formatUnits(v, 18));
  // Packages keep their own cumulative roiAccrued (withdrawn or not); the Top ID is paid on its whole principal
  const roiEarned = !user
    ? 0
    : isTopId
    ? toUsd(user.roiIncomeWithdrawn) + liveRoi
    : user.positions.reduce(
        (sum, p) => sum + packageLiveRoi(p, { roiCycleStartTime: user.roiCycleStartTime, isTopId }, lhrTier, t).accruedUsd,
        0
      );
  const boosterEarned = user ? toUsd(user.boosterIncomeWithdrawn) + liveBooster : 0;
  const rankEarned = user ? toUsd(user.rankIncomeWithdrawn) + liveRank : 0;
  // Level income lands in the working balance; lifetime = already credited + what a harvest would add now
  const levelEarned = user ? toUsd(user.levelIncomeEarned) : 0;

  return (
    <div className="flex flex-col gap-4">
      <div className="grid grid-cols-2 items-stretch gap-3 sm:gap-5">
        {/* 1. Daily Package ROI Yield (LIVE STREAMING) */}
          <section className="card torch flex flex-col justify-between gap-4 p-3.5 sm:gap-5 sm:p-6 border border-white/[0.08] relative overflow-hidden">
            <div className="flex flex-1 flex-col gap-6">
              <CardHeader
                stacked
                title="Daily ROI"
                right={
                  <InfoSheet title="Daily ROI">
                    <p>
                      Daily returns on your active packages. Flexible packages run on a 30-day cycle split into six
                      5-day slots; the daily rate rises each slot and depends on the current liquidity tier (in Rescue
                      tier, the flex clock advances at half speed on Tier 4 rates). Claiming or buying a package starts
                      its cycle; withdrawing ROI restarts all active cycles. Locked packages compound 0.467% per day
                      and are paid at 2.5x.
                    </p>
                    {isTopId && user && (
                      <SheetBlock title="Top ID ROI">
                        <Row
                          label="Rate"
                          value={`${(TOP_ID_DAILY_RATE * TOP_ID_KEEP_SHARE * 100).toFixed(2)}%/day on ${usd(user.topIdPrincipal)}`}
                        />
                      </SheetBlock>
                    )}
                    {!isTopId && (
                      <SheetBlock title="Slot schedule">
                        <dl>
                          {FLEX_SLOT_BPS[Math.min(Math.max(lhrTier, 0), FLEX_SLOT_BPS.length - 1)].map((bps, i) => (
                            <Row
                              key={i}
                              label={`Days ${i * SLOT_DAYS + 1}–${i * SLOT_DAYS + SLOT_DAYS}${roiSchedule.slot === i + 1 ? " (now)" : ""}`}
                              value={`${(bps / 100).toFixed(2)}%/day · ${((bps * SLOT_DAYS) / 100).toFixed(2)}% per slot`}
                              accent={roiSchedule.slot === i + 1}
                            />
                          ))}
                        </dl>
                      </SheetBlock>
                    )}
                    <SheetBlock title="Your cycle">
                      <dl>
                        {!isTopId && roiSchedule.cycleDay !== undefined && (
                          <Row label="Position" value={`Day ${roiSchedule.cycleDay}/30 · Slot ${roiSchedule.slot}/6`} />
                        )}
                        <Row
                          label={isTopId ? "Accrued" : "Flexible accrued"}
                          value={`$${liveRoi.toFixed(4)} · +$${(roiPerSecUsd * DAY_SECONDS).toFixed(4)}/day`}
                        />
                        {hasLockedPositions && (
                          <Row
                            label="Locked (0.467% compounding)"
                            value={`$${liveLockedRoi.toFixed(4)} · +$${(lockedPerSecUsd * DAY_SECONDS).toFixed(4)}/day`}
                          />
                        )}
                      </dl>
                    </SheetBlock>
                  </InfoSheet>
                }
              />

              {/* LIVE STREAMING TICKER */}
              <LiveStreamTicker
                value={roiEarned}
                ratePerSec={roiPerSecUsd + lockedPerSecUsd}
                label="Daily ROI"
                hideRate
              />
            </div>
          </section>

        {/* 2. Daily Booster Income (LIVE STREAMING) */}
          <section className="card torch flex flex-col justify-between gap-4 p-3.5 sm:gap-5 sm:p-6 border border-white/[0.08] relative overflow-hidden">
            <div className="flex flex-1 flex-col gap-6">
              <CardHeader
                stacked
                title="Booster Income"
                right={
                  <InfoSheet title="Booster Income">
                    <p>
                      Extra daily income on every package you buy in your first 14 days, unlocked by sponsoring direct
                      business in those 14 days. Tier 1, 2 and 3 pay one third, two thirds and the full booster slot rate
                      (10% per 30 days at Tier 1). It counts from the day you reach your highest tier, builds up during
                      the 14 days and becomes claimable on day 14. Withdrawing ROI or booster restarts its 30-day cycle.
                      It stops once it reaches 1.0x of those 14-day packages.
                    </p>
                    <SheetBlock title="Your booster">
                      <dl>
                        <Row
                          label="Tier"
                          value={`Tier ${boosterTier} · ${boosterTier > 0 ? `${boosterMonthlyPct.toFixed(2)}%/mo` : "Inactive"}`}
                        />
                        {boosterTier > 0 && user && (
                          <Row label="Booster base" value={usd(user.boosterFirstPackageAmount)} />
                        )}
                        {boosterTier > 0 && boosterFrozenUntil > 0 && (
                          <Row label="Claimable from" value={date(boosterFrozenUntil)} accent />
                        )}
                        {boosterTier > 0 && roiSchedule.boosterCycleDay !== undefined && (
                          <Row
                            label="Position"
                            value={`Day ${roiSchedule.boosterCycleDay}/30 · Slot ${roiSchedule.boosterSlot}/6 · ${roiSchedule.boosterDailyPct.toFixed(3)}%/day`}
                          />
                        )}
                        {boosterTier > 0 && (
                          <Row label="Today" value={`+$${(boosterPerSecUsd * DAY_SECONDS).toFixed(4)}/day`} />
                        )}
                        <Row label="Direct business" value={user ? usd(user.totalDirectBusiness) : "$0"} />
                      </dl>
                    </SheetBlock>
                  </InfoSheet>
                }
              />

              {/* LIVE STREAMING TICKER */}
              <LiveStreamTicker value={boosterEarned} ratePerSec={boosterPerSecUsd} label="Booster" hideRate />
            </div>
          </section>

        {/* 3. Level Income */}
          <section className="card torch flex flex-col justify-between gap-4 p-3.5 sm:gap-5 sm:p-6 border border-white/[0.08]">
            <div className="flex flex-col gap-6">
              <CardHeader
                stacked
                title="Level Income"
                right={
                  <InfoSheet title="Level Income">
                    <p>
                      Income from your team on a fixed 15% per 30 days basis of each downline package: Level 1 10%,
                      Level 2 5%, Level 3 4%, Levels 4-5 3%, Levels 6-10 2%. Level N opens with your Nth direct who
                      holds $100 or more (Level 1 too) and stays open for good; it pays from the day it opened. It is
                      worked out live from time, so your downline does not need to do anything: claim it from the
                      Withdraw page and every open level is paid to your working balance. Days while your working cap
                      is full are not paid, it stops when a package caps out, and claims are paused while in the Rescue
                      liquidity tier (staying claimable after).
                    </p>
                    <SheetBlock title="Your team">
                      <dl>
                        <Row label="Active direct sponsors" value={`${user?.activeDirectCount ?? 0}`} />
                        <Row label="Total team volume" value={user ? usd(user.totalTeamBusiness) : "$0"} accent />
                        <Row label="Open levels" value={`${user?.levelBreakdown.unlockedLevels ?? 0} of ${user?.levelBreakdown.perLevel.length || 10}`} />
                        <Row label="Ready to collect" value={market?.levelInRescue ? "Paused (Rescue)" : user ? usd(user.levelIncomeHarvestable) : "$0"} />
                        {user && user.levelBreakdown.perLevel.length > 0 && (
                          <Row label="Pending, open levels" value={usd(user.levelBreakdown.perLevel.reduce((s, v) => s + v, 0n))} />
                        )}
                        {market?.levelInRescue && <Row label="Rescue tier" value="Claims paused (stays claimable after)" accent />}
                        {user?.levelClaimInProgress && <Row label="Claim status" value="More periods available: claim again" accent />}
                      </dl>
                    </SheetBlock>
                    {(user?.levelBreakdown.perLevel.length ?? 0) > 0 && (
                      <SheetBlock title={user?.isTopId ? "By class" : "By level"}>
                        <dl>
                          {user!.levelBreakdown.perLevel.map((v, i) => (
                            <Row
                              key={i}
                              label={
                                user?.isTopId
                                  ? i === 0
                                    ? "Class 1 (Direct)"
                                    : i === 1
                                    ? "Class 2 (Depth 2-30)"
                                    : "Class 3 (Depth 31-50)"
                                  : `Level ${i + 1}${i + 1 > user!.levelBreakdown.unlockedLevels ? " (locked)" : ""}`
                              }
                              value={usd(v)}
                            />
                          ))}
                        </dl>
                      </SheetBlock>
                    )}
                  </InfoSheet>
                }
              />
              <LiveStreamTicker value={levelEarned} ratePerSec={levelPerSecUsd} label="Level" hideRate />
            </div>
          </section>

        {/* 4. Rank Career Salary */}
          <section className="card torch flex flex-col justify-between gap-4 p-3.5 sm:gap-5 sm:p-6 border border-white/[0.08]">
            <div className="flex flex-col gap-6">
              <CardHeader
                stacked
                title="Rank Income"
                right={
                  <InfoSheet title="Rank Income">
                    <p>
                      Weekly salary for qualifying career ranks, based on your team leg business.
                    </p>
                    <SheetBlock title="Your legs">
                      <dl>
                        <Row label="Current rank" value={rankLabel(user?.currentRank)} accent />
                        <Row label="Power leg" value={user ? usd(user.powerLegBusiness) : "$0"} />
                        <Row label="Weaker legs" value={user ? usd(user.weakerLegBusiness) : "$0"} />
                      </dl>
                    </SheetBlock>
                    <p>Your rank salary is paid weekly. Each rank has its own stream, and a week unlocks every 7 days.</p>
                    {[...(user?.rankSalary.streams ?? [])].reverse().map((st) => {
                    const WEEK = 7 * DAY_SECONDS;
                    const finished = st.weeksClaimed + st.claimableWeeks >= st.durationWeeks && st.claimableWeeks === 0;
                    const nextUnlock =
                      st.startTime > 0
                        ? st.startTime + (Math.floor(Math.max(0, nowSec - st.startTime) / WEEK) + 1) * WEEK
                        : 0;
                    const daysToNext = Math.max(0, Math.ceil((nextUnlock - nowSec) / DAY_SECONDS));
                    return (
                      <SheetBlock key={st.rank} title={`Rank ${st.rank}`}>
                        <div className="flex items-center justify-between gap-3 text-sm text-white">
                          <span>{usd(st.weeklyPayout)} per week</span>
                          <span className="text-muted">
                            {st.weeksClaimed} of {st.durationWeeks} weeks claimed
                          </span>
                        </div>
                        {/* One dot per week: claimed, claimable now, still locked */}
                        <div className="mt-3 flex flex-wrap gap-1.5">
                          {Array.from({ length: st.durationWeeks }, (_, w) => {
                            const claimed = w < st.weeksClaimed;
                            const ready = !claimed && w < st.weeksClaimed + st.claimableWeeks;
                            return (
                              <span
                                key={w}
                                className="size-3.5 rounded-full"
                                style={{
                                  background: claimed ? "#3ddc84" : ready ? "#f5b83d" : "rgb(255 255 255 / 0.1)",
                                }}
                              />
                            );
                          })}
                        </div>
                        <div className="mt-3 text-xs text-white">
                          {st.claimableWeeks > 0
                            ? `${st.claimableWeeks} ${st.claimableWeeks === 1 ? "week" : "weeks"} ready to claim`
                            : finished
                            ? "All weeks claimed"
                            : st.startTime === 0
                            ? "First week unlocks 7 days after your first claim"
                            : `Next week unlocks in ${daysToNext} ${daysToNext === 1 ? "day" : "days"}`}
                        </div>
                      </SheetBlock>
                    );
                  })}
                  </InfoSheet>
                }
              />
              <LiveStreamTicker value={rankEarned} ratePerSec={rankPerSecUsd} label="Rank" hideRate />
            </div>
          </section>

        {/* 5. Direct Income */}
          <section className="card torch flex flex-col justify-between gap-4 p-3.5 sm:gap-5 sm:p-6 border border-white/[0.08]">
            <div className="flex flex-col gap-6">
              <CardHeader
                stacked
                title="Direct Income"
                right={
                  <InfoSheet title="Direct Income">
                    <p>
                      5% of the first package of each member you sponsor directly. Each bonus waits 24 hours, then
                      moves into your working balance. The figure is your total to date.
                    </p>
                    <SheetBlock title="Your directs">
                      <dl>
                        <Row label="Direct sponsors" value={`${user?.activeDirectCount ?? 0}`} />
                        <Row label="Direct business" value={user ? usd(user.totalDirectBusiness) : "$0.00"} accent />
                        <Row label="Ready to collect" value={user ? usd(user.pendingDirectBonusAvailable) : "$0.00"} />
                      </dl>
                    </SheetBlock>
                  </InfoSheet>
                }
              />
              <div className="text-base font-normal text-white">{user ? usd(user.directIncomeEarned) : "$0.00"}</div>
            </div>
          </section>

        {/* 6. Neon Reward Pool */}
          <section className="card torch flex flex-col justify-between gap-4 p-3.5 sm:gap-5 sm:p-6 border border-white/[0.08]">
            <div className="flex flex-col gap-6">
              <CardHeader
                stacked
                title="Reward Pool"
                right={
                  <InfoSheet title="Reward Pool">
                    <p>
                      2.5% of every withdrawal goes to the Neon pool. Each time it reaches $5,000 it pays the top 50
                      members by direct business (what their directs invested since their last win), split in
                      proportion to that business.
                    </p>
                    <SheetBlock title="Neon pool">
                      <dl>
                        <Row label="Pool now" value={`${usd(market?.rewardPools.neon ?? 0n)} / $5,000.00`} accent />
                        <Row label="Your wins to collect" value={usd((user?.rewardPoolWins ?? []).reduce((s, w) => s + w.amount, 0n))} />
                      </dl>
                    </SheetBlock>
                  </InfoSheet>
                }
              />
              <div className="text-base font-normal text-white">{user ? usd(user.rewardPoolEarned) : "$0.00"}</div>
            </div>
          </section>

      </div>
    </div>
  );
}
