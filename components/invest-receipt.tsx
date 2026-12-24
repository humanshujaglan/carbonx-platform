"use client";

import { useState } from "react";
import { BottomSheet } from "./info-sheet";
import { Row, Spinner } from "./ui";
import { explorerUrl } from "@/lib/config";
import {
  canvasToPngBlob,
  cardFont,
  createCarbonXCardCanvas,
  drawCardFooter,
  drawDetailsCard,
  sharePngBlob,
  shortenHex,
} from "@/lib/share-image";

export type InvestReceiptData = {
  hash: string;
  amountUsd: number;
  plan: string;
  account?: string;
  date: Date;
};

const fmtAmount = (n: number) => `$${n.toLocaleString(undefined, { maximumFractionDigits: 2 })}`;
const fmtDate = (d: Date) =>
  d.toLocaleString(undefined, { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" });

/** Draws the receipt straight onto a canvas so the shared image needs no DOM-capture library. */
function drawReceipt(r: InvestReceiptData): Promise<Blob> {
  const { canvas, ctx, W, H } = createCarbonXCardCanvas(800, 1100);

  // Success tick
  ctx.beginPath();
  ctx.arc(W / 2, 200, 52, 0, Math.PI * 2);
  ctx.fillStyle = "#1fe03a";
  ctx.fill();
  ctx.strokeStyle = "#040705";
  ctx.lineWidth = 9;
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  ctx.beginPath();
  ctx.moveTo(W / 2 - 22, 202);
  ctx.lineTo(W / 2 - 6, 218);
  ctx.lineTo(W / 2 + 24, 184);
  ctx.stroke();

  ctx.textAlign = "center";
  ctx.fillStyle = "#b9c2bc";
  ctx.font = cardFont(24);
  ctx.fillText("Investment successful", W / 2, 305);
  ctx.fillStyle = "#ffffff";
  ctx.font = cardFont(76, 700);
  ctx.fillText(fmtAmount(r.amountUsd), W / 2, 395);
  ctx.fillStyle = "#8f9a93";
  ctx.font = cardFont(22);
  ctx.fillText("USDT", W / 2, 432);

  const x = 60;
  const w = W - 120;
  const rows = [
    { label: "Plan", value: r.plan },
    { label: "Date", value: fmtDate(r.date) },
    { label: "Network", value: "BNB Smart Chain" },
    ...(r.account ? [{ label: "Wallet", value: shortenHex(r.account, 8, 6) }] : []),
    { label: "Status", value: "Confirmed", color: "#1fe03a" },
  ];
  const y = drawDetailsCard(ctx, x, 480, w, 490, rows);

  // Transaction hash, split over two lines so the full value fits
  ctx.strokeStyle = "rgba(255,255,255,0.07)";
  ctx.beginPath();
  ctx.moveTo(x + 36, y - 30);
  ctx.lineTo(x + w - 36, y - 30);
  ctx.stroke();
  ctx.textAlign = "left";
  ctx.fillStyle = "#8f9a93";
  ctx.font = cardFont(22);
  ctx.fillText("Transaction hash", x + 36, y + 8);
  ctx.fillStyle = "#ffffff";
  ctx.font = "500 21px ui-monospace, SFMono-Regular, Menlo, monospace";
  const mid = Math.ceil(r.hash.length / 2);
  ctx.fillText(r.hash.slice(0, mid), x + 36, y + 50);
  ctx.fillText(r.hash.slice(mid), x + 36, y + 82);

  drawCardFooter(ctx, W, H, "Verify on the blockchain explorer using this hash");
  return canvasToPngBlob(canvas);
}

export function InvestReceiptModal({ receipt, onClose }: { receipt?: InvestReceiptData; onClose: () => void }) {
  const [sharing, setSharing] = useState(false);
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState<string>();

  // Keep the last receipt while the sheet animates out
  const [shown, setShown] = useState(receipt);
  if (receipt && receipt !== shown) {
    setShown(receipt);
    setError(undefined);
    setCopied(false);
  }

  async function handleShare() {
    if (!shown) return;
    setSharing(true);
    setError(undefined);
    try {
      const blob = await drawReceipt(shown);
      await sharePngBlob(blob, `carbonx-investment-${shown.hash.slice(2, 10)}.png`, "CarbonX investment receipt");
    } catch (err) {
      // User dismissing the share sheet is not an error
      if (!(err instanceof DOMException && err.name === "AbortError")) setError("Could not create the image. Try again.");
    } finally {
      setSharing(false);
    }
  }

  async function copyHash() {
    if (!shown) return;
    try {
      await navigator.clipboard.writeText(shown.hash);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {}
  }

  return (
    <BottomSheet open={Boolean(receipt)} onClose={onClose} title="Investment receipt">
      {shown && (
        <>
          <div className="flex flex-col items-center gap-1 py-2 text-center">
            <div className="flex size-12 items-center justify-center rounded-full bg-neon text-ink" aria-hidden>
              <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round">
                <path d="M5 12.5l4.5 4.5L19 7.5" />
              </svg>
            </div>
            <div className="mt-2 text-xs text-muted">You invested</div>
            <div className="text-3xl font-semibold text-white">{fmtAmount(shown.amountUsd)}</div>
          </div>

          <dl className="well !rounded-xl px-3.5 py-1.5">
            <Row label="Plan" value={shown.plan} />
            <Row label="Date" value={fmtDate(shown.date)} />
            <Row label="Network" value="BNB Smart Chain" />
            <Row label="Status" value="Confirmed" accent />
            <div className="flex flex-col gap-1.5 py-2">
              <dt className="text-xs font-normal text-muted">Transaction hash</dt>
              <dd className="break-all font-mono text-xs text-text">{shown.hash}</dd>
              <div className="flex gap-4 text-2xs">
                <button type="button" onClick={copyHash} className="cursor-pointer text-neon hover:underline">
                  {copied ? "Copied" : "Copy hash"}
                </button>
                {explorerUrl && (
                  <a
                    href={`${explorerUrl}/tx/${shown.hash}`}
                    target="_blank"
                    rel="noreferrer"
                    className="text-neon hover:underline"
                  >
                    View on explorer
                  </a>
                )}
              </div>
            </div>
          </dl>

          {error && <div className="text-xs text-danger">{error}</div>}

          <button
            type="button"
            onClick={handleShare}
            disabled={sharing}
            className="btn btn-primary flex w-full items-center justify-center gap-2 py-3 text-sm font-semibold"
          >
            {sharing ? <Spinner /> : "Share receipt as image"}
          </button>
        </>
      )}
    </BottomSheet>
  );
}
