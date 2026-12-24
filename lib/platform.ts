"use client";

import { useEffect, useState } from "react";
import { type Address, createPublicClient, getAddress, http } from "viem";
import {
  platformAbi,
  tokenContractAbi,
  oracleAbi,
  pairAbi,
  erc20Abi,
  payoutPoolsAbi,
  teamEngineAbi,
  levelLedgerAbi,
  harvestPreviewAbi,
  earnEngineAbi,
  lhrEngineAbi,
} from "./abi";
import {
  chain,
  LockType,
  platformAddress,
  tokenAddress,
  usdtAddress,
  pairAddress,
  oracleAddress,
  dexRouterAddress,
  viewAddress,
  levelLedgerAddress,
  lhrAddress,
  refreshInterval,
  rpcUrl,
} from "./config";
import { MAX_RANK, targetRank } from "./rank";
import { setFlexSlots } from "./roi";

export const publicClient = createPublicClient({
  chain,
  transport: http(rpcUrl),
  // Batches the many parallel reads into a few multicall3 requests (when the chain has multicall3)
  batch: { multicall: true },
});

export type PlatformAddresses = {
  platform: Address;
  usdt: Address;
  carb: Address;
  pair: Address;
  oracle: Address;
  topId: Address;
  view: Address;
  lhr: Address;
  dexRouter: Address;
  /** Streaming level-income ledger (`teamEngine.levelLedger()`). */
  levelLedger: Address;
  /** Payout engine holding the reward pool ledger. */
  rewardPool: Address;
};

export type EnhancedPosition = {
  id: bigint;
  user: Address;
  initialPrincipal: bigint;
  createdAt: number;
  lastUpdateTime: number;
  lockType: LockType;
  lockedAt: number;
  roiAccrued: bigint;
  roiWithdrawn: bigint;
  flexRoiAccrued: bigint;
  lockRoiAccrued: bigint;
  liveAccruedRoi: bigint;
  /** Contract checkpoint for the flexible schedule (completed 30-day cycles / bps already credited this cycle). */
  completedCycles: number;
  lastAccruedCycleBps: number;
  maxCap: bigint;
  isCapped: boolean;
  active: boolean;
  cappedOut: boolean;
};

export type PlatformUser = {
  isRegistered: boolean;
  /** Top ID: no working cap, linear ROI via accrueTopId instead of per-package ROI. */
  isTopId: boolean;
  topIdPrincipal: bigint;
  topIdLastCompoundedTime: number;
  sponsor: Address;
  registrationTime: number;
  firstDepositTime: number;
  totalPersonalDeposit: bigint;
  totalActiveDeposit: bigint;
  totalDirectBusiness: bigint;
  totalTeamBusiness: bigint;
  activeDirectCount: number;
  boosterTier: number;
  /** Booster base: every package bought in the first 14 days after registration (the contract keeps the old field name). */
  boosterFirstPackageAmount: bigint;
  /** When the highest booster tier activated: the booster curve runs from here (0 = no tier / Top ID). */
  boosterStartTime: number;
  /** Unix seconds from which any income can be withdrawn: the payout engine's general waits (launch / registration, 0 today). 0 = no wait.
   *  The booster window (first 14 days) holds back the booster, and ROI for booster-tier users, on top: see the withdraw page. */
  withdrawOpensAt: number;
  /** Unix seconds from which income can be sent to reinvest (general registration wait, 0 today). 0 = no wait. */
  reinvestOpensAt: number;
  boosterAccrued: bigint;
  boosterCapReached: boolean;
  boosterCompletedCycles: number;
  boosterLastAccruedCycleBps: number;
  currentRank: number;
  roiCycleStartTime: number;
  workingIncomePending: bigint;
  workingIncomeWithdrawn: bigint;
  roiIncomePending: bigint;
  roiIncomeWithdrawn: bigint;
  boosterIncomePending: bigint;
  boosterIncomeWithdrawn: bigint;
  workingCapConsumed: bigint;
  workingCapHeadroom: bigint;
  pendingDirectBonusAvailable: bigint;
  pendingDirectBonusLocked: bigint;
  /** Lifetime direct income (5% of each direct's first package), including slips already released. */
  directIncomeEarned: bigint;
  /** Rank salary already claimed and waiting to be withdrawn. */
  rankIncomePending: bigint;
  /** Gross rank income paid out so far. */
  rankIncomeWithdrawn: bigint;
  /** Income already sent to the reinvest balance, waiting for `reinvest()` (one reinvest package for all of it). */
  reinvestBalance: bigint;
  /** Start of the current 90-day loyalty period (unix seconds); reset by ROI withdrawals and ROI sent to reinvest. */
  roiBonusAnchorTime: number;
  /** What `harvestLevelIncome` would credit to the working balance right now (previewed with eth_call). */
  levelIncomeHarvestable: bigint;
  /** Lifetime level income: what is already settled into the working balance plus what a harvest would add now. */
  levelIncomeEarned: bigint;
  /** Pending level income per level (index 0 = L1) and how many levels this user has unlocked. */
  levelBreakdown: { perLevel: bigint[]; unlockedLevels: number };
  /** True when the last claim stopped early (large team): claim again to continue. */
  levelClaimInProgress: boolean;
  /** Maximum simultaneous vesting schedules allowed by PayoutEngine (`withdrawalConfig.maxVestingSchedules`). */
  maxVestingSchedules: number;
  /** Neon reward pool cycles this user won and has not claimed yet (poolType 1 is the only pool). */
  rewardPoolWins: { poolType: 1; cycleId: bigint; amount: bigint }[];
  /** Every reward pool win in the cycles looked at, claimed or not. */
  rewardPoolEarned: bigint;
  /** Weekly rank salary streams (one per rank reached) and what can be claimed now. */
  rankSalary: {
    totalClaimable: bigint;
    streams: {
      rank: number;
      weeklyPayout: bigint;
      startTime: number;
      durationWeeks: number;
      weeksClaimed: number;
      claimableWeeks: number;
      remainingWeeks: number;
    }[];
  };
  /**
   * Conditions for the rank the user is working towards (`targetRank`), read from the team engine's
   * `rankSalaryConfigs` and `rankDirectBusinessRequired`. `undefined` when the read fails.
   */
  rankRequirement?: {
    rank: number;
    teamBusiness: bigint;
    selfStake: bigint;
    directBusiness: bigint;
  };
  powerLegBusiness: bigint;
  weakerLegBusiness: bigint;
  /** Own active deposit and active direct business: rank requirements for everyone except the Top ID. */
  activeDeposit: bigint;
  activeDirectBusiness: bigint;
  positions: EnhancedPosition[];
  directDownlines: Address[];
  usdtBalance: bigint;
  carbBalance: bigint;
  usdtAllowance: bigint;
};

/** Market fields are `undefined` until loaded or when the on-chain read fails (shown as "—"). */
export type PlatformMarket = {
  spotPrice?: bigint;
  twapPrice?: bigint;
  /** TWAP averaging window in seconds (oracle `twapWindow`). */
  twapWindowSec?: number;
  totalPlatformActiveDeposit?: bigint;
  lhrTier: number;
  usdtReserve?: bigint;
  carbReserve?: bigint;
  blockTimestamp: number;
  /** Undistributed balance of the Neon reward pool (the only pool). */
  rewardPools: { neon: bigint };
  rewardPoolBalance: bigint;
  /** Lifetime USDT routed into reward pools. */
  rewardPoolAccumulated: bigint;
  /** Pool USDT still owed (undistributed + distributed but unclaimed). */
  rewardPoolLiabilities: bigint;
  rewardPoolEngine?: Address;
  /** USDT the LHR engine holds for CARB buybacks. */
  buybackPoolUSDT: bigint;
  /** True when LevelLedger claims are paused due to Rescue tier (`levelLedger.inRescue()`). */
  levelInRescue: boolean;
};

// Fallback preview data
function getEmptyMarket(): PlatformMarket {
  return {
    lhrTier: 0,
    blockTimestamp: 0,
    rewardPools: { neon: 0n },
    rewardPoolBalance: 0n,
    rewardPoolAccumulated: 0n,
    rewardPoolLiabilities: 0n,
    buybackPoolUSDT: 0n,
    levelInRescue: false,
  };
}

const ZERO = "0x0000000000000000000000000000000000000000" as Address;
/** Cheap membership check (one eth_call), used to decide between Login and Register before any heavy fetch. */
export async function fetchIsRegistered(account: Address): Promise<boolean> {
  const u = await publicClient.readContract({ address: platformAddress, abi: platformAbi, functionName: "getUser", args: [account] });
  return u.registrationTime > 0n;
}

export async function fetchPlatformData(account?: Address): Promise<{
  addresses: PlatformAddresses;
  market: PlatformMarket;
  user?: PlatformUser;
}> {
  const pAddr: Address = platformAddress;
  let usdtAddr = usdtAddress;
  let carbAddr = tokenAddress;
  let pairAddr = pairAddress;
  let oracleAddr = oracleAddress;
  let topIdAddr = ZERO;
  let poolEngine: Address | undefined;
  let teamEngineAddr: Address | undefined;
  let ledgerAddr: Address = levelLedgerAddress;
  let totalActive: bigint | undefined;
  let lhrTier = 0;

  // Everything below depends on these platform reads, so they go first (one parallel round)
  try {
    const [uToken, cToken, tId, tActive, tier, pe, te] = await Promise.all([
      publicClient.readContract({ address: pAddr, abi: platformAbi, functionName: "usdtToken" }).catch(() => usdtAddr),
      publicClient.readContract({ address: pAddr, abi: platformAbi, functionName: "carbonToken" }).catch(() => carbAddr),
      publicClient.readContract({ address: pAddr, abi: platformAbi, functionName: "topId" }).catch(() => topIdAddr),
      publicClient.readContract({ address: pAddr, abi: platformAbi, functionName: "totalPlatformActiveDeposit" }).catch(() => undefined),
      publicClient.readContract({ address: pAddr, abi: platformAbi, functionName: "getActiveLhrTier" }).catch(() => 0),
      publicClient.readContract({ address: pAddr, abi: platformAbi, functionName: "payoutEngine" }).catch(() => undefined),
      publicClient.readContract({ address: pAddr, abi: platformAbi, functionName: "teamEngine" }).catch(() => undefined),
    ]);

    usdtAddr = uToken;
    carbAddr = cToken;
    topIdAddr = tId;
    totalActive = tActive;
    lhrTier = Number(tier);
    if (pe && pe !== ZERO) poolEngine = pe;
    if (te && te !== ZERO) {
      teamEngineAddr = te;
      const fromTeam = await publicClient
        .readContract({ address: te, abi: teamEngineAbi, functionName: "levelLedger" })
        .catch(() => ZERO);
      if (fromTeam && fromTeam !== ZERO) ledgerAddr = fromTeam;
    }
  } catch {}

  // User data and market data load side by side
  const userPromise = account ? loadUser(account) : Promise.resolve(undefined);

  async function loadUser(acct: Address): Promise<PlatformUser | undefined> {
    try {
      const isTopId = topIdAddr !== ZERO && acct.toLowerCase() === topIdAddr.toLowerCase();
      const [u, headroom, legBiz, pDirectBonus, rankIncome, usdtBal, carbBal, usdtAllow, boosterCycles, boosterLastBps, topIdPrincipal, topIdLastCompounded, activeDeposit, activeDirectBusiness, rankWithdrawn, reinvestBalance, roiBonusAnchor, boosterStart, launchedAt, withdrawalCfg] =
        await Promise.all([
          publicClient.readContract({ address: pAddr, abi: platformAbi, functionName: "getUser", args: [acct] }),
          publicClient.readContract({ address: pAddr, abi: platformAbi, functionName: "getUserWorkingCapHeadroom", args: [acct] }).catch(() => 0n),
          publicClient.readContract({ address: viewAddress, abi: platformAbi, functionName: "getLegBusiness", args: [acct] }).catch(() => [0n, 0n] as const),
          publicClient.readContract({ address: viewAddress, abi: platformAbi, functionName: "getPendingDirectBonus", args: [acct] }).catch(() => [0n, 0n] as const),
          publicClient.readContract({ address: pAddr, abi: platformAbi, functionName: "rankIncomePending", args: [acct] }).catch(() => 0n),
          publicClient.readContract({ address: usdtAddr, abi: erc20Abi, functionName: "balanceOf", args: [acct] }).catch(() => 0n),
          publicClient.readContract({ address: carbAddr, abi: erc20Abi, functionName: "balanceOf", args: [acct] }).catch(() => 0n),
          publicClient.readContract({ address: usdtAddr, abi: erc20Abi, functionName: "allowance", args: [acct, pAddr] }).catch(() => 0n),
          publicClient.readContract({ address: viewAddress, abi: platformAbi, functionName: "userBoosterCompletedCycles", args: [acct] }).catch(() => 0n),
          publicClient.readContract({ address: viewAddress, abi: platformAbi, functionName: "userBoosterLastAccruedCycleBps", args: [acct] }).catch(() => 0n),
          isTopId ? publicClient.readContract({ address: viewAddress, abi: platformAbi, functionName: "topIdCurrentPrincipal" }).catch(() => 0n) : 0n,
          isTopId ? publicClient.readContract({ address: viewAddress, abi: platformAbi, functionName: "topIdLastCompoundedTime" }).catch(() => 0n) : 0n,
          publicClient.readContract({ address: pAddr, abi: platformAbi, functionName: "getUserActiveDeposit", args: [acct] }).catch(() => 0n),
          publicClient.readContract({ address: viewAddress, abi: platformAbi, functionName: "getUserActiveDirectBusiness", args: [acct] }).catch(() => 0n),
          publicClient.readContract({ address: pAddr, abi: platformAbi, functionName: "rankIncomeWithdrawn", args: [acct] }).catch(() => 0n),
          publicClient.readContract({ address: pAddr, abi: platformAbi, functionName: "reinvestBalance", args: [acct] }).catch(() => 0n),
          publicClient.readContract({ address: pAddr, abi: platformAbi, functionName: "getRoiBonusAnchorTime", args: [acct] }).catch(() => 0n),
          publicClient.readContract({ address: pAddr, abi: platformAbi, functionName: "boosterStartTime", args: [acct] }).catch(() => 0n),
          publicClient.readContract({ address: pAddr, abi: platformAbi, functionName: "deploymentStartTime" }).catch(() => 0n),
          poolEngine
            ? publicClient.readContract({ address: poolEngine, abi: payoutPoolsAbi, functionName: "withdrawalConfig" }).catch(() => undefined)
            : undefined,
        ]);
      // Withdrawals wait for both the launch wait and the user's own registration wait (Top ID: launch only); reinvest sends only the latter
      const launchOpens = withdrawalCfg && launchedAt > 0n ? Number(launchedAt + withdrawalCfg[5]) : 0;
      const joinOpens = withdrawalCfg && !isTopId ? Number(u.registrationTime + withdrawalCfg[4]) : 0;

      const isRegistered = u.registrationTime > 0n;
      const currentRank = Number(u.currentRank);

      // Positions, downlines, pool wins, level income and rank salary only need `u`, so they run together
      const [positions, directs, poolWins, levelIncomeHarvestable, rankSalary, rankRequirement, directIncomeEarned, levelIncomeSettled, levelState] = await Promise.all([
        Promise.all(
          (u.positionIds ?? []).map(async (posId): Promise<EnhancedPosition> => {
            try {
              const [pos, live, cycles, lastBps] = await Promise.all([
                publicClient.readContract({ address: viewAddress, abi: platformAbi, functionName: "getPosition", args: [posId] }),
                publicClient.readContract({ address: viewAddress, abi: platformAbi, functionName: "getPositionLiveAccruedRoi", args: [posId] }),
                publicClient.readContract({ address: viewAddress, abi: platformAbi, functionName: "positionCompletedCycles", args: [posId] }).catch(() => 0n),
                publicClient.readContract({ address: viewAddress, abi: platformAbi, functionName: "positionLastAccruedCycleBps", args: [posId] }).catch(() => 0n),
              ]);
              return {
                id: pos.id,
                user: pos.user,
                initialPrincipal: pos.initialPrincipal,
                createdAt: Number(pos.createdAt),
                lastUpdateTime: Number(pos.lastUpdateTime),
                lockType: Number(pos.lockType) as LockType,
                lockedAt: Number(pos.lockedAt),
                roiAccrued: pos.roiAccrued,
                roiWithdrawn: pos.roiWithdrawn,
                flexRoiAccrued: pos.flexRoiAccrued,
                lockRoiAccrued: pos.lockRoiAccrued,
                liveAccruedRoi: live[0],
                completedCycles: Number(cycles),
                lastAccruedCycleBps: Number(lastBps),
                maxCap: live[1],
                isCapped: live[2],
                active: pos.active,
                cappedOut: pos.cappedOut,
              };
            } catch {
              return {
                id: posId,
                user: acct,
                initialPrincipal: 0n,
                createdAt: 0,
                lastUpdateTime: 0,
                lockType: LockType.FLEXIBLE,
                lockedAt: 0,
                roiAccrued: 0n,
                roiWithdrawn: 0n,
                flexRoiAccrued: 0n,
                lockRoiAccrued: 0n,
                liveAccruedRoi: 0n,
                completedCycles: 0,
                lastAccruedCycleBps: 0,
                maxCap: 0n,
                isCapped: false,
                active: false,
                cappedOut: false,
              };
            }
          })
        ),
        publicClient
          .readContract({ address: viewAddress, abi: platformAbi, functionName: "getDirectDownlines", args: [acct] })
          .then((d) => [...d])
          .catch(() => [] as Address[]),
        loadRewardPoolWins(acct),
        // Level income has no stored balance: preview what a harvest would credit
        isTopId
          ? publicClient
              .readContract({ address: ledgerAddr, abi: levelLedgerAbi, functionName: "preview", args: [acct] })
              .then(([gross]) => gross)
              .catch(() => 0n)
          : publicClient
              .simulateContract({ account: acct, address: pAddr, abi: harvestPreviewAbi, functionName: "harvestLevelIncome" })
              .then(({ result }) => result[1])
              .catch(() => 0n),
        loadRankSalary(acct, currentRank),
        loadRankRequirement(targetRank(currentRank)),
        loadDirectIncome(acct),
        loadLevelIncomeSettled(acct),
        loadLevelState(acct, isTopId),
      ]);

      return {
        isRegistered,
        isTopId,
        topIdPrincipal,
        topIdLastCompoundedTime: Number(topIdLastCompounded),
        sponsor: u.sponsor,
        registrationTime: Number(u.registrationTime),
        firstDepositTime: Number(u.firstDepositTime),
        totalPersonalDeposit: u.totalPersonalDeposit,
        totalActiveDeposit: u.totalActiveDeposit,
        totalDirectBusiness: u.totalDirectBusiness,
        totalTeamBusiness: u.totalTeamBusiness,
        activeDirectCount: Number(u.activeDirectCount),
        boosterTier: Number(u.boosterTier),
        boosterFirstPackageAmount: u.boosterFirstPackageAmount,
        boosterStartTime: Number(boosterStart),
        withdrawOpensAt: Math.max(launchOpens, joinOpens),
        reinvestOpensAt: joinOpens,
        boosterAccrued: u.boosterAccrued,
        boosterCapReached: u.boosterCapReached,
        boosterCompletedCycles: Number(boosterCycles),
        boosterLastAccruedCycleBps: Number(boosterLastBps),
        currentRank,
        roiCycleStartTime: Number(u.roiCycleStartTime),
        workingIncomePending: u.workingIncomePending,
        workingIncomeWithdrawn: u.workingIncomeWithdrawn,
        roiIncomePending: u.roiIncomePending,
        roiIncomeWithdrawn: u.roiIncomeWithdrawn,
        boosterIncomePending: u.boosterIncomePending,
        boosterIncomeWithdrawn: u.boosterIncomeWithdrawn,
        workingCapConsumed: u.workingCapConsumed,
        workingCapHeadroom: headroom,
        pendingDirectBonusAvailable: pDirectBonus[0],
        pendingDirectBonusLocked: pDirectBonus[1],
        directIncomeEarned,
        rankIncomePending: rankIncome,
        rankIncomeWithdrawn: rankWithdrawn,
        reinvestBalance,
        roiBonusAnchorTime: Number(roiBonusAnchor),
        levelIncomeHarvestable,
        levelIncomeEarned: levelIncomeSettled + levelIncomeHarvestable,
        levelBreakdown: levelState.breakdown,
        levelClaimInProgress: levelState.inProgress,
        maxVestingSchedules: withdrawalCfg ? Number(withdrawalCfg[6]) : 10,
        rewardPoolWins: poolWins.filter((w) => !w.claimed),
        rewardPoolEarned: poolWins.reduce((s, w) => s + w.amount, 0n),
        rankSalary,
        rankRequirement,
        powerLegBusiness: legBiz[0],
        weakerLegBusiness: legBiz[1],
        activeDeposit,
        activeDirectBusiness,
        positions,
        directDownlines: directs,
        usdtBalance: usdtBal,
        carbBalance: carbBal,
        usdtAllowance: usdtAllow,
      };
    } catch {
      return undefined;
    }
  }

  // Level income already paid: 10% of each direct's ROI basis up to the sponsor's checkpoint, minus forfeits
  // (PlatformTeamSettlement._settleDirectDownlineWithTier). It is credited to the working balance automatically
  // whenever the direct's ROI accrues, so the harvest preview alone is usually $0.
  // ponytail: assumes the full 10% was credited; a sponsor at the working cap gets less, so this can read high then
  // Per-level pending amounts and claim progress live on LevelLedger (`teamEngine.levelLedger()`).
  async function loadLevelState(acct: Address, isTop: boolean): Promise<{ breakdown: { perLevel: bigint[]; unlockedLevels: number }; inProgress: boolean }> {
    try {
      const rates = teamEngineAddr
        ? await publicClient.readContract({ address: teamEngineAddr, abi: teamEngineAbi, functionName: "getLevelIncome" }).catch(() => [] as readonly number[])
        : ([] as readonly number[]);
      const [[perLevelFull, to], qualCount, headroom, latestBlock] = await Promise.all([
        publicClient.readContract({ address: ledgerAddr, abi: levelLedgerAbi, functionName: "previewLevels", args: [acct] }),
        publicClient.readContract({ address: ledgerAddr, abi: levelLedgerAbi, functionName: "qualCount", args: [acct] }).catch(() => 0n),
        publicClient.readContract({ address: pAddr, abi: platformAbi, functionName: "getUserWorkingCapHeadroom", args: [acct] }).catch(() => 0n),
        publicClient.getBlock({ blockTag: "latest" }).catch(() => null),
      ]);
      const levelCount = isTop ? 3 : (rates.length > 0 ? rates.length : 10);
      const perLevel = perLevelFull.slice(0, levelCount).map((v) => v);
      const unlockedLevels = isTop ? 3 : Math.min(levelCount, Number(qualCount));
      const hasMoreSpan = latestBlock != null && to > 0n && to < latestBlock.timestamp && perLevel.some((v) => v > 0n);
      return { breakdown: { perLevel, unlockedLevels }, inProgress: hasMoreSpan && headroom > 0n };
    } catch {
      return { breakdown: { perLevel: [], unlockedLevels: 0 }, inProgress: false };
    }
  }

  async function loadLevelIncomeSettled(acct: Address): Promise<bigint> {
    try {
      const [teamEngine, directs] = await Promise.all([
        publicClient.readContract({ address: pAddr, abi: platformAbi, functionName: "teamEngine" }),
        publicClient.readContract({ address: viewAddress, abi: platformAbi, functionName: "getDirectDownlines", args: [acct] }),
      ]);
      const perDirect = await Promise.all(
        directs.map(async (d) => {
          const [settled, forfeited] = await Promise.all([
            publicClient.readContract({ address: teamEngine, abi: teamEngineAbi, functionName: "sponsorSettledYieldCheckpoint", args: [acct, d] }),
            publicClient.readContract({ address: teamEngine, abi: teamEngineAbi, functionName: "sponsorSettledForfeitCheckpoint", args: [acct, d] }),
          ]);
          return settled > forfeited ? ((settled - forfeited) * 1000n) / 10000n : 0n;
        })
      );
      return perDirect.reduce((s, v) => s + v, 0n);
    } catch {
      return 0n;
    }
  }

  // Lifetime direct income: every direct-bonus slip ever credited (released slips stay in the list).
  // ponytail: one read per slip (batched by multicall); fine for a few hundred slips
  async function loadDirectIncome(acct: Address): Promise<bigint> {
    try {
      const count = await publicClient.readContract({ address: viewAddress, abi: platformAbi, functionName: "getPendingDirectBonusCount", args: [acct] });
      const amounts = await Promise.all(
        Array.from({ length: Number(count) }, (_, i) =>
          publicClient
            .readContract({ address: viewAddress, abi: platformAbi, functionName: "getPendingDirectBonusItem", args: [acct, BigInt(i)] })
            .then(([amount]) => amount)
        )
      );
      return amounts.reduce((s, a) => s + a, 0n);
    } catch {
      return 0n;
    }
  }

  // Reward pool cycles won by this user, claimed or not (looks at the latest cycles of each pool)
  async function loadRewardPoolWins(acct: Address): Promise<(PlatformUser["rewardPoolWins"][number] & { claimed: boolean })[]> {
    if (!poolEngine) return [];
    const engine = poolEngine;
    const perPool = await Promise.all(
      ([1] as const).map(async (poolType) => {
        try {
          const latest = await publicClient.readContract({ address: engine, abi: payoutPoolsAbi, functionName: "neonCycleId" });
          const first = latest > 30n ? latest - 29n : 1n;
          const cycleIds: bigint[] = [];
          for (let id = first; id <= latest; id++) cycleIds.push(id);
          const wins = await Promise.all(
            cycleIds.map(async (cycleId) => {
              try {
                const winners = await publicClient.readContract({ address: engine, abi: payoutPoolsAbi, functionName: "getPoolWinners", args: [poolType, cycleId] });
                if (!winners.some((w) => w.toLowerCase() === acct.toLowerCase())) return undefined;
                const claimed = await publicClient.readContract({ address: engine, abi: payoutPoolsAbi, functionName: "poolClaimed", args: [poolType, cycleId, acct] });
                let amount = await publicClient.readContract({ address: engine, abi: payoutPoolsAbi, functionName: "poolWinnerReward", args: [poolType, cycleId, acct] });
                if (amount === 0n) {
                  amount = await publicClient.readContract({ address: engine, abi: payoutPoolsAbi, functionName: "poolRewardPerWinner", args: [poolType, cycleId] });
                }
                return { poolType, cycleId, amount, claimed };
              } catch {
                return undefined;
              }
            })
          );
          return wins.filter((w): w is NonNullable<typeof w> => !!w);
        } catch {
          return [];
        }
      })
    );
    return perPool.flat();
  }

  // Rank activation conditions for one rank, live from the team engine
  async function loadRankRequirement(rank: number): Promise<PlatformUser["rankRequirement"]> {
    try {
      const teamEngine = await publicClient.readContract({ address: pAddr, abi: platformAbi, functionName: "teamEngine" });
      const [[teamBusiness, selfStake], directBusiness] = await Promise.all([
        publicClient.readContract({ address: teamEngine, abi: teamEngineAbi, functionName: "rankSalaryConfigs", args: [BigInt(rank)] }),
        publicClient.readContract({ address: teamEngine, abi: teamEngineAbi, functionName: "rankDirectBusinessRequired", args: [BigInt(rank)] }),
      ]);
      return { rank, teamBusiness, selfStake, directBusiness };
    } catch {
      return undefined;
    }
  }

  // Rank salary: one weekly stream per rank reached
  async function loadRankSalary(acct: Address, currentRank: number): Promise<PlatformUser["rankSalary"]> {
    const rankSalary: PlatformUser["rankSalary"] = { totalClaimable: 0n, streams: [] };
    if (currentRank <= 0) return rankSalary;
    try {
      const teamEngine = await publicClient.readContract({ address: pAddr, abi: platformAbi, functionName: "teamEngine" });
      const [claimable, claimableWeeks] = await publicClient.readContract({
        address: teamEngine,
        abi: teamEngineAbi,
        functionName: "getClaimableWeeklySalaryBonus",
        args: [acct],
      });
      rankSalary.totalClaimable = claimable;
      // rankCount is 0 until a rank is added on-chain, which means the default 20 ranks
      const rankCount = Number(await publicClient.readContract({ address: teamEngine, abi: teamEngineAbi, functionName: "rankCount" }).catch(() => 0n)) || MAX_RANK;
      const ranks = Array.from({ length: Math.min(currentRank, rankCount) }, (_, i) => i + 1);
      rankSalary.streams = await Promise.all(
        ranks.map(async (rank) => {
          const [weeklyPayout, startTime, durationWeeks, weeksClaimed, , remainingWeeks] = await publicClient.readContract({
            address: teamEngine,
            abi: teamEngineAbi,
            functionName: "getUserRankStream",
            args: [acct, BigInt(rank)],
          });
          return {
            rank,
            weeklyPayout,
            startTime: Number(startTime),
            durationWeeks: Number(durationWeeks),
            weeksClaimed: Number(weeksClaimed),
            claimableWeeks: Number(claimableWeeks[rank - 1] ?? 0n),
            remainingWeeks: Number(remainingWeeks),
          };
        })
      );
    } catch {}
    return rankSalary;
  }

  // Market reads that do not depend on each other run together
  const [tokenLinks, pools, , blockTimestamp] = await Promise.all([
    Promise.all([
      publicClient.readContract({ address: carbAddr, abi: tokenContractAbi, functionName: "dexPair" }).catch(() => pairAddr),
      // token.twapOracle() is the sell-sync target (the DEX router), so the oracle comes from the hub
      publicClient.readContract({ address: pAddr, abi: platformAbi, functionName: "twapOracle" }).catch(() => oracleAddr),
    ]),
    // Reward pools are a ledger inside the payout engine; the USDT itself sits in the platform contract.
    // (rewardPoolWallet() returns the admin/Top ID wallet, so its USDT balance is NOT the pool.)
    (async () => {
      const rewardPools = { neon: 0n };
      let accumulated = 0n;
      let liabilities = 0n;
      if (poolEngine) {
        const pe = poolEngine;
        const read = (functionName: "neonPoolBalance" | "accumulatedPoolBalance" | "totalRewardPoolLiabilities") =>
          publicClient.readContract({ address: pe, abi: payoutPoolsAbi, functionName }).catch(() => 0n);
        [rewardPools.neon, accumulated, liabilities] = await Promise.all([
          read("neonPoolBalance"),
          read("accumulatedPoolBalance"),
          read("totalRewardPoolLiabilities"),
        ]);
      }
      return { rewardPools, accumulated, liabilities };
    })(),
    // Live flexible ROI schedule (owner-editable on-chain): feeds every ROI calculation and the ROI chart
    (async () => {
      try {
        const earn = await publicClient.readContract({ address: pAddr, abi: platformAbi, functionName: "earnEngine" });
        const slots = await Promise.all(
          [0, 1, 2, 3, 4].map((tier) => publicClient.readContract({ address: earn, abi: earnEngineAbi, functionName: "getRoiSlots", args: [tier] }))
        );
        setFlexSlots(slots.map((t) => t.map(Number)));
      } catch {}
    })(),
    publicClient.getBlock().then((b) => Number(b.timestamp)).catch(() => Math.floor(Date.now() / 1000)),
  ]);

  const [p, o] = tokenLinks;
  if (p && p !== ZERO) pairAddr = p;
  if (o && o !== ZERO) oracleAddr = o;
  const { rewardPools, accumulated: rewardPoolAccumulated, liabilities: rewardPoolLiabilities } = pools;

  const addresses: PlatformAddresses = {
    platform: pAddr,
    usdt: usdtAddr,
    carb: carbAddr,
    pair: pairAddr,
    oracle: oracleAddr,
    topId: topIdAddr,
    view: viewAddress,
    lhr: lhrAddress,
    dexRouter: dexRouterAddress,
    levelLedger: ledgerAddr,
    rewardPool: poolEngine ?? pAddr,
  };

  // Pair and oracle addresses are known now: DEX reserves and TWAP load together
  let reserves: [bigint, bigint, number] | undefined;
  let token0Addr: Address = carbAddr;
  let twapPrice: bigint | undefined;
  let twapWindowSec: number | undefined;
  await Promise.all([
    (async () => {
      try {
        const [res, t0] = await Promise.all([
          publicClient.readContract({ address: pairAddr, abi: pairAbi, functionName: "getReserves" }),
          publicClient.readContract({ address: pairAddr, abi: pairAbi, functionName: "token0" }),
        ]);
        reserves = [BigInt(res[0]), BigInt(res[1]), Number(res[2])];
        token0Addr = t0;
      } catch {}
    })(),
    (async () => {
      try {
        const [twapRes, window] = await Promise.all([
          publicClient.readContract({ address: oracleAddr, abi: oracleAbi, functionName: "getLatestTwap" }),
          publicClient.readContract({ address: oracleAddr, abi: oracleAbi, functionName: "twapWindow" }).catch(() => undefined),
        ]);
        if (twapRes[0] > 0n) twapPrice = twapRes[0];
        if (window !== undefined) twapWindowSec = Number(window);
      } catch {}
    })(),
  ]);

  const isToken0Carb = token0Addr.toLowerCase() === carbAddr.toLowerCase();
  const reservePair = reserves as [bigint, bigint, number] | undefined;
  const carbReserve = reservePair ? (isToken0Carb ? reservePair[0] : reservePair[1]) : undefined;
  const usdtReserve = reservePair ? (isToken0Carb ? reservePair[1] : reservePair[0]) : undefined;

  let spotPrice: bigint | undefined;
  if (carbReserve && usdtReserve) {
    spotPrice = (usdtReserve * 10n ** 18n) / carbReserve;
  }

  const [buybackPoolUSDT, ledgerInRescue] = await Promise.all([
    publicClient
      .readContract({ address: lhrAddress, abi: lhrEngineAbi, functionName: "buybackPoolUSDT" })
      .catch(() => 0n),
    publicClient
      .readContract({ address: ledgerAddr, abi: levelLedgerAbi, functionName: "inRescue" })
      .catch(() => false),
  ]);

  const market: PlatformMarket = {
    spotPrice,
    twapPrice,
    twapWindowSec,
    totalPlatformActiveDeposit: totalActive,
    lhrTier,
    usdtReserve,
    carbReserve,
    blockTimestamp,
    rewardPools,
    rewardPoolBalance: rewardPools.neon,
    rewardPoolAccumulated,
    rewardPoolLiabilities,
    rewardPoolEngine: poolEngine,
    buybackPoolUSDT,
    levelInRescue: lhrTier === 4 || Boolean(ledgerInRescue),
  };

  const user = await userPromise;
  return user ? { addresses, market, user } : { addresses, market };
}

type PlatformData = {
  addresses?: PlatformAddresses;
  market: PlatformMarket;
  user?: PlatformUser;
};

// Last result per wallet, so moving from the login page to the dashboard shows data instantly
// while a fresh fetch runs in the background (ponytail: in-memory only, lost on full page reload)
const dataCache = new Map<string, PlatformData>();
const cacheKey = (account?: Address) => account?.toLowerCase() ?? "public";

const EMPTY_DATA: PlatformData = { market: getEmptyMarket() };

export function usePlatform(account?: Address) {
  const key = cacheKey(account);
  const [fetched, setFetched] = useState<{ key: string; data: PlatformData }>();
  const [doneKey, setDoneKey] = useState<string>();
  const [error, setError] = useState<string>();
  const [refreshCount, setRefreshCount] = useState(0);

  // Fresh result for this wallet, else the cached one, else empty
  const cached = dataCache.get(key);
  const data = fetched?.key === key ? fetched.data : cached ?? EMPTY_DATA;
  const loading = doneKey !== key && !cached;

  useEffect(() => {
    let unmounted = false;
    async function load() {
      try {
        const res = await fetchPlatformData(account);
        if (!unmounted) {
          if (!account || res.user) dataCache.set(key, res);
          setFetched({ key, data: res });
          setError(undefined);
        }
      } catch (err: unknown) {
        if (!unmounted) setError(err instanceof Error ? err.message : String(err));
      } finally {
        if (!unmounted) setDoneKey(key);
      }
    }
    load();
    const timer = setInterval(load, refreshInterval);
    return () => {
      unmounted = true;
      clearInterval(timer);
    };
  }, [account, key, refreshCount]);

  return {
    ...data,
    loading,
    error,
    refresh: () => setRefreshCount((c) => c + 1),
  };
}

/** Registered state of a wallet from one cheap call; both values stay undefined while checking. */
export function useIsRegistered(account?: Address) {
  const [state, setState] = useState<{ account?: Address; registered?: boolean; failed?: boolean }>({});
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    if (!account) return;
    let off = false;
    fetchIsRegistered(account)
      .then((registered) => !off && setState({ account, registered }))
      .catch(() => !off && setState({ account, failed: true }));
    return () => {
      off = true;
    };
  }, [account, attempt]);
  const current = state.account === account ? state : {};
  return { registered: current.registered, failed: current.failed, recheck: () => setAttempt((n) => n + 1) };
}

export function usePlatformNow(baseTimestamp?: number) {
  const [now, setNow] = useState(baseTimestamp ?? 1730000000);
  useEffect(() => {
    setNow(Math.floor(Date.now() / 1000));
    const timer = setInterval(() => setNow(Math.floor(Date.now() / 1000)), 1000);
    return () => clearInterval(timer);
  }, []);
  return now;
}
