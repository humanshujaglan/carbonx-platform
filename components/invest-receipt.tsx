"use client";

import { useState } from "react";
import { BottomSheet } from "./info-sheet";
import { Row, Spinner } from "./ui";
import { explorerUrl } from "@/lib/config";

export type InvestReceiptData = {
  hash: string;
  amountUsd: number;
  plan: string;
  account?: string;
  date: Date;
};

const shorten = (s: string, head = 10, tail = 8) => (s.length > head + tail + 3 ? `${s.slice(0, head)}…${s.slice(-tail)}` : s);
const fmtAmount = (n: number) => `$${n.toLocaleString(undefined, { maximumFractionDigits: 2 })}`;
const fmtDate = (d: Date) =>
  d.toLocaleString(undefined, { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" });

/** Draws the receipt straight onto a canvas so the shared image needs no DOM-capture library. */
function drawReceipt(r: InvestReceiptData): Promise<Blob> {
  const W = 800;
  const H = 1100;
  const scale = 2;
  const canvas = document.createElement("canvas");
  canvas.width = W * scale;
  canvas.height = H * scale;
  const ctx = canvas.getContext("2d");
  if (!ctx) return Promise.reject(new Error("Canvas not supported"));
  ctx.scale(scale, scale);

  const font = (size: number, weight = 400) => `${weight} ${size}px ui-sans-serif, system-ui, -apple-system, sans-serif`;
  const bg = ctx.createLinearGradient(0, 0, 0, H);
  bg.addColorStop(0, "#0b110d");
  bg.addColorStop(1, "#040705");
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, W, H);

  const glow = ctx.createRadialGradient(W / 2, 230, 10, W / 2, 230, 360);
  glow.addColorStop(0, "rgba(31,224,58,0.28)");
  glow.addColorStop(1, "rgba(31,224,58,0)");
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, W, 560);

  ctx.textAlign = "center";
  ctx.fillStyle = "#6df585";
  ctx.font = font(30, 700);
  ctx.fillText("CarbonX", W / 2, 90);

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

  ctx.fillStyle = "#b9c2bc";
  ctx.font = font(24);
  ctx.fillText("Investment successful", W / 2, 305);
  ctx.fillStyle = "#ffffff";
  ctx.font = font(76, 700);
  ctx.fillText(fmtAmount(r.amountUsd), W / 2, 395);
  ctx.fillStyle = "#8f9a93";
  ctx.font = font(22);
  ctx.fillText("USDT", W / 2, 432);

  // Details card
  const x = 60;
  const w = W - 120;
  ctx.fillStyle = "#101813";
  ctx.beginPath();
  ctx.roundRect(x, 480, w, 460, 28);
  ctx.fill();
  ctx.strokeStyle = "rgba(255,255,255,0.07)";
  ctx.lineWidth = 2;
  ctx.stroke();

  const rows: [string, string][] = [
    ["Plan", r.plan],
    ["Date", fmtDate(r.date)],
    ["Network", "BNB Smart Chain"],
    ...(r.account ? ([["Wallet", shorten(r.account, 8, 6)]] as [string, string][]) : []),
    ["Status", "Confirmed"],
  ];
  let y = 540;
  for (const [label, value] of rows) {
    ctx.textAlign = "left";
    ctx.fillStyle = "#8f9a93";
    ctx.font = font(22);
    ctx.fillText(label, x + 36, y);
    ctx.textAlign = "right";
    ctx.fillStyle = label === "Status" ? "#1fe03a" : "#ffffff";
    ctx.font = font(22, 500);
    ctx.fillText(value, x + w - 36, y);
    y += 62;
  }

  // Transaction hash, split over two lines so the full value fits
  ctx.strokeStyle = "rgba(255,255,255,0.07)";
  ctx.beginPath();
  ctx.moveTo(x + 36, y - 30);
  ctx.lineTo(x + w - 36, y - 30);
  ctx.stroke();
  ctx.textAlign = "left";
  ctx.fillStyle = "#8f9a93";
  ctx.font = font(22);
  ctx.fillText("Transaction hash", x + 36, y + 8);
  ctx.fillStyle = "#ffffff";
  ctx.font = "500 21px ui-monospace, SFMono-Regular, Menlo, monospace";
  const mid = Math.ceil(r.hash.length / 2);
  ctx.fillText(r.hash.slice(0, mid), x + 36, y + 50);
  ctx.fillText(r.hash.slice(mid), x + 36, y + 82);

  ctx.textAlign = "center";
  ctx.fillStyle = "#8f9a93";
  ctx.font = font(20);
  ctx.fillText("Verify on the blockchain explorer using this hash", W / 2, 1010);
  ctx.fillStyle = "#6df585";
  ctx.font = font(22, 600);
  ctx.fillText("carbonx · powered by BNB Smart Chain", W / 2, 1050);

  return new Promise((resolve, reject) =>
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("Could not create image"))), "image/png")
  );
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
      const file = new File([blob], `carbonx-investment-${shown.hash.slice(2, 10)}.png`, { type: "image/png" });
      if (navigator.canShare?.({ files: [file] })) {
        await navigator.share({ files: [file], title: "CarbonX investment receipt" });
      } else {
        const url = URL.createObjectURL(blob);
        const a = document.createElement("a");
        a.href = url;
        a.download = file.name;
        a.click();
        URL.revokeObjectURL(url);
      }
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
