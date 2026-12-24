import { type Address, type Chain, getAddress } from "viem";
import { bsc } from "viem/chains";

// CarbonX v3 runs on BSC mainnet only. Token, pair, oracle, dex router and LHR are the v2 contracts (reused);
// platform (hub) and satellites are the v3 contracts. Cutover-2 engines are read from the hub at runtime, with
// updated fallback addresses for PlatformView and LevelLedger below.
export const chain: Chain = bsc;
export const rpcUrl = "https://bsc-dataseed.bnbchain.org";
/** RPC used only for historical log queries (the main RPC rejects them). Must allow ~49k block ranges. */
export const logsRpcUrl = "https://bsc-rpc.publicnode.com";

export const platformAddress: Address = getAddress("0xe403Eb5e007FE1C2f85A5fCbbB58908792756006");
export const tokenAddress: Address = getAddress("0x3e00daf06bffddff7cea853bea939f7506ac3b71"); // CARBONX
export const usdtAddress: Address = getAddress("0x55d398326f99059fF775485246999027B3197955");
export const pairAddress: Address = getAddress("0x85fB13EB12200405CAAF92892da5503E3F8E1B73"); // CARBONX/USDT PancakeSwap
export const oracleAddress: Address = getAddress("0xb3158005a0E5fE8Ef7272563343a752DD9B0F7E3"); // TwapOracle proxy
export const dexRouterAddress: Address = getAddress("0x4b9e2024616b709bdc262ad3FC6A6BCF08897189"); // PlatformDexRouter proxy
export const viewAddress: Address = getAddress("0xD001b5b2A903658f2b77AAEFd3522B8Bf3788C5C"); // PlatformView (cutover-2)
export const levelLedgerAddress: Address = getAddress("0xC35cc364CF4C18A2380CC6a298fF534cB5CC2846"); // LevelLedger (cutover-2)
export const lhrAddress: Address = getAddress("0x5170add1138cae0c29eaDbBC47388d0F15cB2518"); // LHRRoutingEngine proxy
export const pancakeRouterAddress: Address = getAddress("0x10ED43C718714eb63d5aA57B78B54704E256024E");

export const explorerUrl = chain.blockExplorers?.default.url ?? "https://bscscan.com";
export const pollingInterval = 3_000;
export const refreshInterval = 5_000;

/** Lock Types according to IPlatformContract */
export enum LockType {
  FLEXIBLE = 0,
  LOCKED_100 = 1,
  LOCKED_50 = 2,
  REINVEST = 3,
}

export const LOCK_DETAILS = {
  [LockType.FLEXIBLE]: {
    name: "Flexible",
    tagline: "15% / 30 days · 6 backloaded slots · 250% Cap",
    capMultiplier: 2.5,
    lockDays: 0,
    description: "Flexible liquidity paid on six 5-day slots per 30-day cycle (15% per cycle at Tier 1, rates set by LHR health). Claim anytime up to 250% cap; claiming restarts the cycle.",
  },
  [LockType.LOCKED_100]: {
    name: "100% Locked",
    tagline: "0.467% daily compound · 250% Cap",
    capMultiplier: 2.5,
    lockDays: 269,
    description: "0.467% daily compounding (15% per 30 days; 1.00467^269 reaches the 2.5x cap on Day 269). Maximized compounding return.",
  },
  [LockType.LOCKED_50]: {
    name: "50/50 Hybrid",
    tagline: "50% Flexible + 50% Compound · 250% Cap",
    capMultiplier: 2.5,
    lockDays: 269,
    description: "Balanced package: 50% flexible liquidity (slot schedule) and 50% 0.467% daily compounding, up to 250% cap.",
  },
  [LockType.REINVEST]: {
    name: "Reinvest",
    tagline: "Flexible schedule · 250% Cap",
    capMultiplier: 2.5,
    lockDays: 0,
    description: "Package created from reinvested income. Earns on the flexible slot schedule up to its 250% cap.",
  },
} as const;

export const MIN_DEPOSIT_USDT = 10n * 10n ** 18n; // 10 USDT
export const MAX_DEPOSIT_USDT = 5000n * 10n ** 18n; // 5,000 USDT max
