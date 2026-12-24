import { parseAbi } from "viem";

export const platformAbi = parseAbi([
  // Core user functions
  "function register(address _sponsor, uint256 amountUSDT, uint8 lockType)",
  "function invest(uint256 amountUSDT, uint8 lockType)",
  "function convertToFiftyFifty(uint256 positionId)",
  "function withdrawROI()",
  "function teamEngine() view returns (address)",
  "function twapOracle() view returns (address)",
  "function rankIncomePending(address user) view returns (uint256)",
  "function rankIncomeWithdrawn(address user) view returns (uint256)",
  "function earnEngine() view returns (address)",
  "function claimRewardPool(uint8 poolType, uint256 cycleId)",
  "function withdrawBooster()",
  "function withdrawWorkingIncome(uint256 amountUSDT, uint8 vestingOption)",
  "function harvestLevelIncome()",
  "function harvestTopIdDownlinesBatch(address[] downlines) returns (uint256)",
  "function withdrawRankIncome()",
  "function claimWeeklySalaryBonus()",
  "function claimVesting(uint256 scheduleId)",
  "function accrueUserROI(address user) returns (uint256)",
  // Reinvest: send income to the reinvest balance (no fee), then invest the whole balance as one reinvest package
  "function sendRoiToReinvest()",
  "function sendBoosterToReinvest()",
  "function sendWorkingIncomeToReinvest(uint256 amountUSDT)",
  "function sendRankIncomeToReinvest()",
  "function reinvest() returns (uint256 posId, uint256 amountUSDT)",
  "function reinvestBalance(address user) view returns (uint256)",
  // 90-day ROI loyalty bonus: start of the current no-withdrawal period
  "function getRoiBonusAnchorTime(address user) view returns (uint256)",
  "function MIN_DEPOSIT() view returns (uint256)",

  // View methods from PlatformContract and PlatformView delegate
  "struct Position { uint256 id; address user; uint256 initialPrincipal; uint256 createdAt; uint256 lastUpdateTime; uint8 lockType; uint256 lockedAt; uint256 roiAccrued; uint256 roiWithdrawn; uint256 flexRoiAccrued; uint256 lockRoiAccrued; bool active; bool cappedOut; uint256 lockLevelLastUpdate; }",
  "struct User { address sponsor; uint256 registrationTime; uint256 firstDepositTime; uint256 totalPersonalDeposit; uint256 totalActiveDeposit; uint256 totalDirectBusiness; uint256 totalTeamBusiness; uint256 activeDirectCount; uint256 boosterTier; uint256 boosterFirstPackageAmount; uint256 boosterAccrued; bool boosterCapReached; uint256 currentRank; uint256 roiCycleStartTime; uint256 workingIncomePending; uint256 workingIncomeWithdrawn; uint256 roiIncomePending; uint256 roiIncomeWithdrawn; uint256 boosterIncomePending; uint256 boosterIncomeWithdrawn; uint256 workingCapConsumed; uint256 lastWithdrawalTime; uint256 hourlyWithdrawnAmount; uint256 hourlyWithdrawalResetTime; uint256[] positionIds; }",
  "struct VestingSchedule { uint256 id; address user; uint256 grossAmount; uint256 netAmount; uint256 claimedAmount; uint256 startTime; uint256 duration; bool completed; }",

  "function getUser(address user) view returns (User)",
  "function getPosition(uint256 positionId) view returns (Position)",
  "function getUserPositions(address user) view returns (uint256[])",
  "function getPositionLiveAccruedRoi(uint256 posId) view returns (uint256 liveAccruedRoi, uint256 maxCap, bool isCapped)",
  "function getDirectDownlines(address sponsor) view returns (address[])",
  "function getLegBusiness(address user) view returns (uint256 powerLeg, uint256 weakerLeg)",
  "function getActiveLegBusiness(address user) view returns (uint256 powerLeg, uint256 weakerLeg)",
  "function getUserVestingIds(address user) view returns (uint256[])",
  "function getVestingSchedule(uint256 vId) view returns (VestingSchedule)",
  "function getPendingDirectBonus(address user) view returns (uint256 availableToUnlock, uint256 pendingLocked)",
  "function getPendingDirectBonusCount(address user) view returns (uint256)",
  "function getPendingDirectBonusItem(address user, uint256 index) view returns (uint256 amount, uint256 unlockTime, bool claimed)",
  "function getUserWorkingCapHeadroom(address user) view returns (uint256)",
  "function getUserPersonalDeposit(address user) view returns (uint256)",
  "function getUserActiveDeposit(address user) view returns (uint256)",
  "function getUserActiveDirectBusiness(address user) view returns (uint256)",
  "function getUserCurrentRank(address user) view returns (uint256)",
  "function getActiveLhrTier() view returns (uint8)",
  "function topId() view returns (address)",
  "function totalPlatformActiveDeposit() view returns (uint256)",
  "function usdtToken() view returns (address)",
  "function carbonToken() view returns (address)",
  "function lhrEngine() view returns (address)",
  "function treasuryFeeBps() view returns (uint256)",
  "function getDynamicTreasuryFeeBps() view returns (uint256)",
  "function treasuryWallet() view returns (address)",
  "function payoutEngine() view returns (address)",
  "function getCurrentMonth() view returns (uint256)",
  "function deploymentStartTime() view returns (uint256)",
  "function getTotalActuarialLiabilities() view returns (uint256)",
  "function positionLastAccruedCycleBps(uint256 posId) view returns (uint256)",
  "function positionCompletedCycles(uint256 posId) view returns (uint256)",
  "function userBoosterLastAccruedCycleBps(address user) view returns (uint256)",
  "function userBoosterCompletedCycles(address user) view returns (uint256)",
  // Booster curve start: when the highest tier activated (hub). 0 = no tier yet / Top ID
  "function boosterStartTime(address user) view returns (uint256)",
  "function topIdCurrentPrincipal() view returns (uint256)",
  "function topIdLastCompoundedTime() view returns (uint256)",

  // Events
  "event Registered(address indexed user, address indexed sponsor)",
  "event InvestmentCreated(uint256 indexed positionId, address indexed user, uint256 amountUSDT, uint8 lockType)",
  "event ROIWithdrawn(address indexed user, uint256 grossUSDT, uint256 adminFeeUSDT, uint256 poolFeeUSDT, uint256 netTokensMinted, uint256 surplusRetained)",
  "event BoosterIncomeAccrued(address indexed user, uint256 amount)",
  "event RankUpgraded(address indexed user, uint256 previousRank, uint256 newRank)",
]);

/** Reward pool ledger kept by the payout engine (USDT itself stays in the platform contract). */
export const payoutPoolsAbi = parseAbi([
  "function accumulatedPoolBalance() view returns (uint256)",
  "function neonPoolBalance() view returns (uint256)",
  "function totalRewardPoolLiabilities() view returns (uint256)",
  "function neonCycleId() view returns (uint256)",
  "function getPoolWinners(uint8 poolType, uint256 cycleId) view returns (address[])",
  "function poolClaimed(uint8 poolType, uint256 cycleId, address user) view returns (bool)",
  "function poolRewardPerWinner(uint8 poolType, uint256 cycleId) view returns (uint256)",
  "function poolWinnerReward(uint8 poolType, uint256 cycleId, address user) view returns (uint256)",
  // Payout engine's own config: no withdrawal before deploymentStartTime + deploymentWait and registrationTime + registrationWait
  "function withdrawalConfig() view returns (uint256 minWithdrawal, uint256 hourlyLimit, uint256 cooldown, uint256 limitWindow, uint256 registrationWait, uint256 deploymentWait, uint256 maxVestingSchedules)",
]);

/** `harvestLevelIncome` with its return values, used with eth_call to preview the amount a harvest would credit. */
export const harvestPreviewAbi = parseAbi([
  "function harvestLevelIncome() returns (uint256 grossAmount, uint256 approvedAmount, uint256 burnedAmount)",
]);

/** Live flexible ROI schedule & per-package rules (`platform.earnEngine()`). */
export const earnEngineAbi = parseAbi([
  "function getRoiSlots(uint8 tier) view returns (uint16[6] slots)",
  "function pendingFlexBps(uint256 posId) view returns (uint256 deltaBps)",
  "function getPendingRoiBonus(uint256 posId) view returns (uint256 bonus)",
  "function positionRoiBonusAccrued(uint256 posId) view returns (uint256)",
  "function getPositionRules(uint256 posId) view returns (uint256 roiCapBps, uint256 lockRateRay, uint256 lockCapDay)",
  "function getPackageConfig() view returns ((uint32 roiCapBps, uint32 reinvestCapBps, uint32 lockCapDay, uint32 maxLockMonths, uint128 lockRateRay) current, uint256 configCount)",
]);

/** Rank salary streams live on the team engine (`platform.teamEngine()`). */
export const teamEngineAbi = parseAbi([
  "function monthlyNewBusiness(uint256 monthId, address user) view returns (uint256)",
  "function getClaimableWeeklySalaryBonus(address user) view returns (uint256 totalClaimableUSDT, uint256[] claimableWeeksPerRank, uint256[] remainingWeeksPerRank)",
  "function rankCount() view returns (uint256)",
  "function getUserRankStream(address user, uint256 rank) view returns (uint128 weeklyPayout, uint256 startTime, uint256 durationWeeks, uint256 weeksClaimed, uint256 totalClaimedAmount, uint256 remainingWeeks)",
  // Rank activation conditions, set by the contract owner and read live (never hardcode them)
  "function rankSalaryConfigs(uint256 rank) view returns (uint128 teamBusinessRequired, uint128 selfStakeRequired, uint16 durationWeeks, uint16 rewardPercentageBps)",
  "function rankDirectBusinessRequired(uint256 rank) view returns (uint256)",
  // Level income settled per direct (pre-cutover L1 history)
  "function sponsorSettledYieldCheckpoint(address sponsor, address downline) view returns (uint256)",
  "function sponsorSettledForfeitCheckpoint(address sponsor, address downline) view returns (uint256)",
  "function levelLedger() view returns (address)",
  "function getLevelIncome() view returns (uint16[])",
]);

/** Streaming level-income ledger (`teamEngine.levelLedger()`). */
export const levelLedgerAbi = parseAbi([
  "function preview(address up) view returns (uint256 gross, uint256 to)",
  "function previewLevels(address up) view returns (uint256[] perLevel, uint256 to)",
  "function qualCount(address up) view returns (uint256)",
  "function qualified(address user) view returns (bool)",
  "function unlockAt(address up, uint256 level) view returns (uint256)",
  "function inRescue() view returns (bool)",
  "function lastClaim(address up) view returns (uint256)",
  "function startTime() view returns (uint256)",
  "function lateCredit(address up) view returns (uint256)",
  "function flexClock(uint256 t) view returns (uint256)",
  "function MAX_SPAN() view returns (uint256)",
  "event LevelClaimed(address indexed upline, uint256 from, uint256 to, uint256 gross)",
]);

export const lhrEngineAbi = parseAbi([
  "function buybackPoolUSDT() view returns (uint256)",
]);

export const tokenContractAbi = parseAbi([
  "function name() view returns (string)",
  "function symbol() view returns (string)",
  "function decimals() view returns (uint8)",
  "function totalSupply() view returns (uint256)",
  "function balanceOf(address account) view returns (uint256)",
  "function allowance(address owner, address spender) view returns (uint256)",
  "function approve(address spender, uint256 amount) returns (bool)",
  "function sellTaxBps() view returns (uint256)",
  "function getEffectiveSellTaxBps() view returns (uint256)",
  "function isTaxManualOverride() view returns (bool)",
  "function manualSellTaxBps() view returns (uint256)",
  "function publicPoolBuyEnabled() view returns (bool)",
  "function dexPair() view returns (address)",
  "function dexRouter() view returns (address)",
  "function platformContract() view returns (address)",
  "function lhrEngine() view returns (address)",
  "function platformDexRouter() view returns (address)",
  "function twapOracle() view returns (address)",
  "function farmingContractLocked() view returns (bool)",
  "function platformContractLocked() view returns (bool)",
]);

export const lhrRoutingEngineAbi = parseAbi([
  "struct LHRMetrics { uint256 snapshotReserveUSDT; uint256 realizableReserveUSDT; uint256 totalActuarialLiabilitiesUSDT; uint256 lhrRatioBps; uint8 activeTier; uint256 lastSnapshotTime; }",
  "struct Day15InterventionState { bool inProgress; uint8 tranchesRemaining; uint256 trancheAmountUSDT; uint256 lastTrancheTimestamp; }",
  "function getActiveTier() view returns (uint8 tierIndex, string tierName, uint256 ratioBps)",
  "function getMetrics() view returns (LHRMetrics)",
  "function getDynamicTreasuryFeeBps() view returns (uint256)",
  "function lhrResetThresholdBps() view returns (uint256)",
  "function buybackLhrThresholdBps() view returns (uint256)",
  "function buybackPoolUSDT() view returns (uint256)",
  "function getBuybackCap() view returns (uint256)",
  "function snapshotInterval() view returns (uint256)",
  "function liabilityHorizonMonths() view returns (uint256)",
  "function safetyDiscountBps() view returns (uint256)",
  "function routingSlippageFactorBps() view returns (uint256)",
  "function isNonAlgoMode() view returns (bool)",
  "function algoStartTime() view returns (uint256)",
  "function basePrice() view returns (uint256)",
  "function currentTargetPrice() view returns (uint256)",
  "function initialPrice() view returns (uint256)",
  "function nonAlgoStartTime() view returns (uint256)",
  "function nonAlgoCurrentTarget() view returns (uint256)",
  "function day15Intervention() view returns (Day15InterventionState)",
  "function calculateRequiredBuyback() view returns (uint256 deltaUSDT)",
  "function lpTokenBurn() view returns (bool)",
  "function buybackFixedCapUSDT() view returns (uint256)",
  "function peakPoolUSDT() view returns (uint256)",
]);

export const platformDexRouterAbi = parseAbi([
  "struct PanicState { bool isTriggered; uint32 triggerTimestamp; uint224 benchmarkPrice; uint224 triggerPrice; uint16 activeTaxBps; uint224 recoveryPrice; uint224 endPrice; uint32 endTime; }",
  "function panicState() view returns (PanicState)",
  "function getDynamicSellTaxBps() view returns (uint256)",
  "function isBenchmarkHealthy() view returns (bool)",
  "function getObservationStatus() view returns (uint16 cardinality, uint32 oldestTimestamp, uint32 newestTimestamp, uint32 maxGap, bool healthy)",
  "function getPanicReferencePrice() view returns (uint256 price, bool reliable)",
]);

export const erc20Abi = parseAbi([
  "function balanceOf(address owner) view returns (uint256)",
  "function allowance(address owner, address spender) view returns (uint256)",
  "function approve(address spender, uint256 amount) returns (bool)",
  "function decimals() view returns (uint8)",
  "function symbol() view returns (string)",
  "function totalSupply() view returns (uint256)",
  "function mint(address to, uint256 amount) external",
]);

export const oracleAbi = parseAbi([
  "function getLatestTwap() view returns (uint256 price, bool fresh)",
  "function getValidatedPrice() view returns (uint256)",
  "function getSpotPrice() view returns (uint256)",
  "function twapWindow() view returns (uint256)",
  "function maxTwapAveragingWindow() view returns (uint256)",
  "function isOracleHealthy() view returns (bool)",
  "function getDynamicPriceDeviationBps() view returns (uint256)",
  "function twapPriceTimestamp() view returns (uint32)",
]);

export const pairAbi = parseAbi([
  "function getReserves() view returns (uint112 reserve0, uint112 reserve1, uint32 blockTimestampLast)",
  "function token0() view returns (address)",
  "function token1() view returns (address)",
  "function totalSupply() view returns (uint256)",
]);

export const pancakeRouterAbi = parseAbi([
  "function swapExactTokensForTokensSupportingFeeOnTransferTokens(uint256 amountIn, uint256 amountOutMin, address[] calldata path, address to, uint256 deadline) external",
  "function swapExactTokensForTokens(uint256 amountIn, uint256 amountOutMin, address[] calldata path, address to, uint256 deadline) external returns (uint256[] memory amounts)",
  "function getAmountsOut(uint256 amountIn, address[] calldata path) external view returns (uint256[] memory amounts)",
]);
