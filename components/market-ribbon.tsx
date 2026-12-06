"use client";

import { ExportSquare } from "iconsax-react";
import analysisImage from "@/public/analysis.png";
import { chain } from "@/lib/config";
import type { PlatformAddresses, PlatformMarket } from "@/lib/platform";
import { price, usd } from "@/lib/format";
import { CardHeader } from "./ui";

/** Subtracted from the on-chain total active deposits before it is shown (5,010 USDT). */
const DISPLAY_DEPOSIT_ADJUSTMENT = 5_010n * 10n ** 18n;

export function MarketRibbon({
  market,
  addresses,
}: {
  market: PlatformMarket;
  addresses?: PlatformAddresses;
}) {
  // "—" until the value is read from chain (or when the read fails)
  const show = (v: bigint | undefined, fmt: (x: bigint) => string) => (v === undefined ? "—" : fmt(v));
  // Display only: the on-chain total minus a fixed $5,010
  const activeDeposits =
    market.totalPlatformActiveDeposit === undefined
      ? undefined
      : market.totalPlatformActiveDeposit > DISPLAY_DEPOSIT_ADJUSTMENT
      ? market.totalPlatformActiveDeposit - DISPLAY_DEPOSIT_ADJUSTMENT
      : 0n;
  const cells = [
    { label: "CARB spot price", value: show(market.spotPrice, price), accent: true },
    { label: "Total active deposits", value: show(activeDeposits, usd) },
    { label: "Liquidity in pool", value: show(market.usdtReserve, (r) => usd(r * 2n)) },
    { label: "Buyback pool", value: usd(market.buybackPoolUSDT), note: "USDT" },
  ];

  return (
    <section className="card flex flex-col gap-4 p-5 sm:p-6" aria-label="Market statistics">
      <CardHeader
        image={analysisImage}
        title="Protocol & Market Overview"
        right={
          <div className="flex items-center gap-2">
            {addresses && (
              <a
                href={`https://pancakeswap.finance/info/v2/pairs/${addresses.pair}`}
                target="_blank"
                rel="noreferrer"
                className="hidden sm:flex items-center gap-1.5 text-2xs text-muted transition-colors hover:text-neon"
              >
                <span>PancakeSwap</span>
                <ExportSquare size={14} color="currentColor" />
              </a>
            )}
          </div>
        }
      />

      <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3">
        {cells.map((c) => (
          <div key={c.label} className="well min-w-0 px-4 py-3">
            <div className="label flex flex-wrap items-center gap-x-1.5">
              {c.label}
              {c.note && <span className="text-neon-soft">· {c.note}</span>}
            </div>
            <div className={`mt-1 truncate text-xl font-semibold ${c.accent ? "text-gradient text-neon-soft" : "text-text"}`}>
              {c.value}
            </div>
          </div>
        ))}
      </div>
    </section>
  );
}
