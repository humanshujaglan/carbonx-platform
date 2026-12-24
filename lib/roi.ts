/**
 * Client-side port of the ROI / booster math in the CarbonX v2 contracts
 * (`DaddyFormulae.sol`, `PlatformEarnEngine.sol`, `PlatformView.getPositionLiveAccruedRoi`).
 *
 * Flexible ROI is NOT a flat rate. Each 30-day cycle is split into six 5-day slots whose daily bps
 * depend on the active LHR tier and are backloaded (15% per cycle at Tier 1 by default). The slots are
 * owner-editable on-chain, so they are read live from the earn engine (`setFlexSlots`). The cycle restarts
 * from slot 1 whenever ROI is withdrawn (`roiCycleStartTime` reset).
 * Locked ROI compounds at 0.467%/day on the growing balance until the 2.5x cap (day 269).
 * Booster keeps the old 10% curve (its own slot table) and pays 1/3, 2/3 or 3/3 of it on every package bought in the
 * first 14 days, from the highest tier's activation; nothing is paid out before day 14.
 */
import { LockType } from "./config";

export const DAY_SECONDS = 86_400;
export const CYCLE_SECONDS = 30 * DAY_SECONDS;
export const SLOT_DAYS = 5;
export const LOCKED_DAILY_RATE = 0.00467;
export const LOCKED_CAP_DAY = 269;
export const CAP_MULTIPLIER = 2.5;
/** Contract minimum for ROI / booster / rank withdrawals (MIN_WITHDRAWAL). */
export const MIN_WITHDRAWAL_USD = 10;
/** Top ID ROI (`accrueTopId`): linear 0.7%/day on topIdCurrentPrincipal, all kept by the Top ID. */
export const TOP_ID_DAILY_RATE = 0.007;
export const TOP_ID_KEEP_SHARE = 1;

/** Working income withdrawal options (`DaddyFormulae.getVestingParams`); deduction includes the 5% fee. */
export const VESTING_OPTIONS = [
  { id: 0, deductionPct: 25, duration: "12 hours" },
  { id: 1, deductionPct: 20, duration: "1 day" },
  { id: 2, deductionPct: 15, duration: "2 days" },
  { id: 3, deductionPct: 10, duration: "3 days" },
  { id: 4, deductionPct: 5, duration: "5 days" },
] as const;

/**
 * Flexible ROI: daily bps for each 5-day slot, per LHR tier index (0 = Healthy … 4 = Rescue).
 * Starts as the v2 contract defaults (1,500 bps per cycle, 750 in Rescue) and is replaced with the live
 * on-chain schedule (`earnEngine.getRoiSlots`) on every data load.
 */
export let FLEX_SLOT_BPS: readonly (readonly number[])[] = [
  [22, 23, 45, 45, 75, 90],
  [15, 15, 37, 38, 90, 105],
  [7, 8, 30, 30, 105, 120],
  [3, 6, 15, 21, 112, 143],
  [0, 1, 5, 9, 60, 75],
];

/** Replace the flexible schedule with the live on-chain one (5 tiers x 6 slots). Ignored if malformed. */
export function setFlexSlots(slots: readonly (readonly number[])[]) {
  if (slots.length === 5 && slots.every((t) => t.length === 6)) FLEX_SLOT_BPS = slots;
}

/** Booster keeps the old 10% curve (`DaddyFormulae.boosterBaseSlots`); it is not part of the editable slots. */
export const BOOSTER_SLOT_BPS: readonly (readonly number[])[] = [
  [15, 15, 30, 30, 50, 60],
  [10, 10, 25, 25, 60, 70],
  [5, 5, 20, 20, 70, 80],
  [2, 4, 10, 14, 75, 95],
  [0, 1, 3, 6, 40, 50],
];

export const LHR_TIER_NAMES = ["Healthy", "Moderate", "Guard", "High Strain", "Rescue"] as const;

export function lhrTierLabel(tier: number): string {
  const idx = clampTier(tier);
  return `Tier ${idx + 1} · ${LHR_TIER_NAMES[idx]}`;
}

function clampTier(tier: number): number {
  return Math.min(Math.max(Math.trunc(tier) || 0, 0), FLEX_SLOT_BPS.length - 1);
}

/** Full-cycle bps = 5 days x the sum of the six slots (1,500 = 15% for tiers 1-4 and 750 for Rescue by default). */
export function cycleMaxBps(tier: number, table: readonly (readonly number[])[] = FLEX_SLOT_BPS): number {
  return table[clampTier(tier)].reduce((sum, bps) => sum + bps, 0) * SLOT_DAYS;
}

/** Day index inside the current cycle (0-29) and the slot it belongs to (0-5). */
export function cyclePosition(elapsedSec: number) {
  const partial = Math.max(0, elapsedSec) % CYCLE_SECONDS;
  const day = Math.floor(partial / DAY_SECONDS);
  return { day, slot: Math.floor(day / SLOT_DAYS), dayFraction: (partial % DAY_SECONDS) / DAY_SECONDS };
}

/** bps being earned per day right now for a flexible principal. */
export function flexDailyBps(tier: number, elapsedSec: number, table: readonly (readonly number[])[] = FLEX_SLOT_BPS): number {
  return table[clampTier(tier)][cyclePosition(elapsedSec).slot];
}

function partialCycleBps(tier: number, day: number, table: readonly (readonly number[])[]): number {
  const rates = table[clampTier(tier)];
  let bps = 0;
  for (let d = 0; d < day; d++) bps += rates[Math.floor(d / SLOT_DAYS)];
  return bps;
}

/**
 * Cumulative flexible bps after `elapsedSec`. `smooth=false` matches the contract
 * (credited per completed day); `smooth=true` also adds the in-progress fraction of today.
 */
export function flexCumulativeBps(
  tier: number,
  elapsedSec: number,
  smooth = false,
  table: readonly (readonly number[])[] = FLEX_SLOT_BPS
): number {
  if (elapsedSec <= 0) return 0;
  const fullCycles = Math.floor(elapsedSec / CYCLE_SECONDS);
  const { day, slot, dayFraction } = cyclePosition(elapsedSec);
  let bps = fullCycles * cycleMaxBps(tier, table) + partialCycleBps(tier, day, table);
  if (smooth) bps += dayFraction * table[clampTier(tier)][slot];
  return bps;
}

/**
 * Booster tiers (`PlatformContract._checkBoosterEligibility`): direct business needed to qualify, within
 * `BOOSTER_WINDOW_DAYS` of registration. Each tier pays that share of the booster (10%) schedule on every package
 * bought in that window (the contract's `boosterFirstPackageAmount`).
 */
export const BOOSTER_WINDOW_DAYS = 14;
export const BOOSTER_TIERS = [
  { tier: 1, thresholdUsd: 1_000, share: 1 / 3, shareLabel: "1/3" },
  { tier: 2, thresholdUsd: 5_000, share: 2 / 3, shareLabel: "2/3" },
  { tier: 3, thresholdUsd: 10_000, share: 1, shareLabel: "Full" },
] as const;

/** Booster share of the flexible schedule per booster tier. */
export function boosterShare(boosterTier: number): number {
  if (boosterTier >= 3) return 1;
  if (boosterTier === 2) return 2 / 3;
  if (boosterTier === 1) return 1 / 3;
  return 0;
}

/**
 * Not-yet-accrued bps since the contract checkpoint (`completedCycles`, `lastBps`),
 * mirroring `_flexBasisUpTo` / `_boosterDeltaBpsUpTo`. `share` scales the schedule (booster);
 * pass `BOOSTER_SLOT_BPS` as `table` for booster math.
 */
export function deltaBpsSinceCheckpoint(
  tier: number,
  elapsedSec: number,
  completedCycles: number,
  lastBps: number,
  share = 1,
  smooth = true,
  table: readonly (readonly number[])[] = FLEX_SLOT_BPS
): number {
  if (elapsedSec <= 0) return 0;
  const full = Math.floor(elapsedSec / CYCLE_SECONDS);
  const cur = flexCumulativeBps(tier, elapsedSec % CYCLE_SECONDS, smooth, table) * share;
  const cycleMax = cycleMaxBps(tier, table) * share;
  if (full > completedCycles) {
    return Math.max(0, cycleMax - lastBps) + (full - completedCycles - 1) * cycleMax + cur;
  }
  if (full === completedCycles && cur > lastBps) return cur - lastBps;
  return 0;
}

/** Compounded locked gain on `principal` after `elapsedSec` (capped at day 269). */
export function lockedGain(principal: number, elapsedSec: number, smooth = true): number {
  if (principal <= 0 || elapsedSec <= 0) return 0;
  const exactDays = elapsedSec / DAY_SECONDS;
  const days = Math.min(Math.floor(exactDays), LOCKED_CAP_DAY);
  let value = principal * Math.pow(1 + LOCKED_DAILY_RATE, days);
  if (smooth && days < LOCKED_CAP_DAY) value *= 1 + LOCKED_DAILY_RATE * (exactDays - days);
  return Math.min(value - principal, principal * CAP_MULTIPLIER);
}

/** Today's locked earning in USD (0.467% of the compounded balance, 0 once capped). */
export function lockedDailyUsd(principal: number, elapsedSec: number): number {
  const days = Math.floor(Math.max(0, elapsedSec) / DAY_SECONDS);
  if (principal <= 0 || days >= LOCKED_CAP_DAY) return 0;
  return principal * Math.pow(1 + LOCKED_DAILY_RATE, days) * LOCKED_DAILY_RATE;
}

/**
 * Package rate summary for deposit previews at the current LHR tier.
 * Flexible numbers describe a fresh cycle (slot 1 → slot 6); locked compounds from day 1.
 */
export function packageRates(lockType: LockType, lhrTier: number) {
  const rates = FLEX_SLOT_BPS[clampTier(lhrTier)];
  const flexMonthlyPct = cycleMaxBps(lhrTier) / 100;
  const lockedMonthlyPct = (Math.pow(1 + LOCKED_DAILY_RATE, 30) - 1) * 100;
  const flexFirst = rates[0] / 100;
  const flexLast = rates[rates.length - 1] / 100;
  const locked = LOCKED_DAILY_RATE * 100;

  if (lockType === LockType.LOCKED_100) {
    return { monthlyPct: lockedMonthlyPct, firstDailyPct: locked, lastDailyPct: locked, avgDailyPct: lockedMonthlyPct / 30 };
  }
  if (lockType === LockType.LOCKED_50) {
    const monthlyPct = (flexMonthlyPct + lockedMonthlyPct) / 2;
    return {
      monthlyPct,
      firstDailyPct: (flexFirst + locked) / 2,
      lastDailyPct: (flexLast + locked) / 2,
      avgDailyPct: monthlyPct / 30,
    };
  }
  return { monthlyPct: flexMonthlyPct, firstDailyPct: flexFirst, lastDailyPct: flexLast, avgDailyPct: flexMonthlyPct / 30 };
}

export function pct(value: number, digits = 2): string {
  return `${value.toFixed(digits)}%`;
}

/** Fields of a package / user needed to value one package (subset of EnhancedPosition / PlatformUser). */
type PackageInput = {
  initialPrincipal: bigint;
  createdAt: number;
  lockType: LockType;
  lockedAt: number;
  roiAccrued: bigint;
  flexRoiAccrued: bigint;
  lockRoiAccrued: bigint;
  liveAccruedRoi?: bigint;
  maxCap?: bigint;
  completedCycles: number;
  lastAccruedCycleBps: number;
  active: boolean;
  isCapped: boolean;
};
type PackageOwner = { roiCycleStartTime: number; isTopId: boolean };

export type PackageLiveRoi = {
  /** Total ROI earned by the package so far (credited + not yet settled). */
  accruedUsd: number;
  dailyUsd: number;
  dailyPct: number;
  /** null for the Top ID, whose packages are not capped. */
  capUsd: number | null;
  schedule: string;
};

const toUsd18 = (v: bigint) => Number(v) / 1e18;

/** Effective flex tier & elapsed speed: in LHR Tier 5 (Rescue), flex uses Tier 4's schedule at 0.5x clock speed. */
export function flexScheduleParams(lhrTier: number, wallElapsedSec: number) {
  const isRescue = lhrTier >= 4;
  return {
    tier: isRescue ? 3 : clampTier(lhrTier),
    elapsed: isRescue ? wallElapsedSec / 2 : wallElapsedSec,
    speed: isRescue ? 0.5 : 1,
    isRescue,
  };
}

/**
 * Live value of one package at unix time `t`, using the same rules as the contracts.
 * The Top ID is paid linearly on its whole principal (accrueTopId), so its packages are
 * valued pro-rata from their creation time instead of from the per-package checkpoints.
 */
export function packageLiveRoi(pos: PackageInput, owner: PackageOwner, lhrTier: number, t: number): PackageLiveRoi {
  const principal = toUsd18(pos.initialPrincipal);
  const done = !pos.active || pos.isCapped;

  if (owner.isTopId) {
    const dailyUsd = done ? 0 : principal * TOP_ID_DAILY_RATE * TOP_ID_KEEP_SHARE;
    const days = Math.max(0, t - pos.createdAt) / DAY_SECONDS;
    return {
      accruedUsd: dailyUsd * days,
      dailyUsd,
      dailyPct: TOP_ID_DAILY_RATE * TOP_ID_KEEP_SHARE * 100,
      capUsd: null,
      schedule: `Top ID · ${(TOP_ID_DAILY_RATE * 100).toFixed(2)}%/day linear`,
    };
  }

  const capUsd = pos.maxCap && pos.maxCap > 0n ? toUsd18(pos.maxCap) : principal * CAP_MULTIPLIER;
  if (done) {
    return { accruedUsd: toUsd18(pos.roiAccrued), dailyUsd: 0, dailyPct: 0, capUsd, schedule: "Capped out" };
  }

  const isHybrid = pos.lockType === LockType.LOCKED_50;
  let accruedUsd = 0;
  let dailyUsd = 0;
  const parts: string[] = [];

  if (pos.lockType === LockType.FLEXIBLE || pos.lockType === LockType.REINVEST || isHybrid) {
    const flexPrincipal = isHybrid ? principal / 2 : principal;
    const flexCapUsd = isHybrid ? capUsd / 2 : capUsd;
    const credited = toUsd18(isHybrid ? pos.flexRoiAccrued : pos.roiAccrued);
    const room = Math.max(0, flexCapUsd - credited);
    const cycleStart = Math.max(owner.roiCycleStartTime || 0, pos.createdAt);
    const { tier, elapsed, speed, isRescue } = flexScheduleParams(lhrTier, Math.max(0, t - cycleStart));
    const delta = (flexPrincipal * deltaBpsSinceCheckpoint(tier, elapsed, pos.completedCycles, pos.lastAccruedCycleBps)) / 10_000;
    accruedUsd += credited + Math.min(delta, room);
    const bps = delta < room ? flexDailyBps(tier, elapsed) * speed : 0;
    dailyUsd += (flexPrincipal * bps) / 10_000;
    const { day, slot } = cyclePosition(elapsed);
    parts.push(`${isHybrid ? "Flex half: " : ""}Day ${day + 1}/30 · Slot ${slot + 1}/6 · ${(bps / 100).toFixed(2)}%/day${isRescue ? " (Rescue 0.5x)" : ""}`);
  }

  if ((pos.lockType === LockType.LOCKED_100 || isHybrid) && pos.lockedAt > 0) {
    const lockPrincipal = isHybrid ? principal / 2 : principal;
    const elapsed = Math.max(0, t - pos.lockedAt);
    accruedUsd += lockedGain(lockPrincipal, elapsed);
    dailyUsd += lockedDailyUsd(lockPrincipal, elapsed);
    const day = Math.min(Math.floor(elapsed / DAY_SECONDS) + 1, LOCKED_CAP_DAY);
    parts.push(`${isHybrid ? "Locked half: " : ""}Day ${day}/${LOCKED_CAP_DAY} · ${(LOCKED_DAILY_RATE * 100).toFixed(3)}% compounding`);
  }

  if (pos.liveAccruedRoi !== undefined && pos.liveAccruedRoi > 0n) {
    accruedUsd = Math.max(accruedUsd, toUsd18(pos.liveAccruedRoi));
  }

  return {
    accruedUsd: Math.min(accruedUsd, capUsd),
    dailyUsd,
    dailyPct: principal > 0 ? (dailyUsd / principal) * 100 : 0,
    capUsd,
    schedule: parts.join(" · "),
  };
}

export type HybridHalves = {
  flexAccruedUsd: number;
  lockAccruedUsd: number;
  /** Each half pays up to 2.5x of its own half. */
  halfCapUsd: number;
  flexDailyUsd: number;
  lockDailyUsd: number;
};

/** A 50/50 package is two packages in one: a flexible half and a locked (compounding) half. Values per half. */
export function hybridHalves(pos: PackageInput, owner: PackageOwner, lhrTier: number, t: number): HybridHalves {
  const half = toUsd18(pos.initialPrincipal) / 2;
  const halfCapUsd = pos.maxCap && pos.maxCap > 0n ? toUsd18(pos.maxCap) / 2 : half * CAP_MULTIPLIER;
  const done = !pos.active || pos.isCapped;

  const flexCredited = toUsd18(pos.flexRoiAccrued);
  const lockCredited = toUsd18(pos.lockRoiAccrued);
  if (done) {
    return { flexAccruedUsd: flexCredited, lockAccruedUsd: lockCredited, halfCapUsd, flexDailyUsd: 0, lockDailyUsd: 0 };
  }

  const cycleStart = Math.max(owner.roiCycleStartTime || 0, pos.createdAt);
  const { tier, elapsed: elapsedFlex, speed } = flexScheduleParams(lhrTier, Math.max(0, t - cycleStart));
  const room = Math.max(0, halfCapUsd - flexCredited);
  const delta = (half * deltaBpsSinceCheckpoint(tier, elapsedFlex, pos.completedCycles, pos.lastAccruedCycleBps)) / 10_000;
  let flexAccruedUsd = flexCredited + Math.min(delta, room);
  const flexDailyUsd = delta < room ? (half * flexDailyBps(tier, elapsedFlex) * speed) / 10_000 : 0;

  const elapsedLock = pos.lockedAt > 0 ? Math.max(0, t - pos.lockedAt) : 0;
  const lockAccruedUsd = pos.lockedAt > 0 ? Math.min(lockedGain(half, elapsedLock), halfCapUsd) : lockCredited;
  const lockDaily = pos.lockedAt > 0 ? lockedDailyUsd(half, elapsedLock) : 0;

  // Include any un-accrued on-chain loyalty bonus returned by PlatformView.getPositionLiveAccruedRoi
  if (pos.liveAccruedRoi !== undefined && pos.liveAccruedRoi > 0n) {
    const viewTotal = toUsd18(pos.liveAccruedRoi);
    if (viewTotal > flexAccruedUsd + lockAccruedUsd) {
      flexAccruedUsd = Math.min(halfCapUsd, viewTotal - lockAccruedUsd);
    }
  }

  return { flexAccruedUsd, lockAccruedUsd, halfCapUsd, flexDailyUsd, lockDailyUsd: lockDaily };
}
