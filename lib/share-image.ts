export const shortenHex = (s: string, head = 10, tail = 8) =>
  s.length > head + tail + 3 ? `${s.slice(0, head)}…${s.slice(-tail)}` : s;

export const cardFont = (size: number, weight = 400) =>
  `${weight} ${size}px ui-sans-serif, system-ui, -apple-system, sans-serif`;

/** Sets up a 2x-scaled CarbonX dark canvas with the top green glow and bottom footer. */
export function createCarbonXCardCanvas(W = 800, H = 1100) {
  const scale = 2;
  const canvas = document.createElement("canvas");
  canvas.width = W * scale;
  canvas.height = H * scale;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Canvas not supported");
  ctx.scale(scale, scale);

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
  ctx.font = cardFont(30, 700);
  ctx.fillText("CarbonX", W / 2, 90);

  return { canvas, ctx, W, H };
}

/** Rounded dark panel + label/value rows used on shared CarbonX receipt and package images. */
export function drawDetailsCard(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  rows: readonly { label: string; value: string; color?: string }[],
  rowStep = 62
) {
  ctx.fillStyle = "#101813";
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, 28);
  ctx.fill();
  ctx.strokeStyle = "rgba(255,255,255,0.07)";
  ctx.lineWidth = 2;
  ctx.stroke();

  let rowY = y + 60;
  for (const row of rows) {
    ctx.textAlign = "left";
    ctx.fillStyle = "#8f9a93";
    ctx.font = cardFont(22);
    ctx.fillText(row.label, x + 36, rowY);
    ctx.textAlign = "right";
    ctx.fillStyle = row.color ?? "#ffffff";
    ctx.font = cardFont(22, 500);
    ctx.fillText(row.value, x + w - 36, rowY);
    rowY += rowStep;
  }
  return rowY;
}

export function drawCardFooter(ctx: CanvasRenderingContext2D, W: number, H: number, note?: string) {
  ctx.textAlign = "center";
  if (note) {
    ctx.fillStyle = "#8f9a93";
    ctx.font = cardFont(20);
    ctx.fillText(note, W / 2, H - 70);
  }
  ctx.fillStyle = "#6df585";
  ctx.font = cardFont(22, 600);
  ctx.fillText("carbonx · powered by BNB Smart Chain", W / 2, H - 32);
}

export function canvasToPngBlob(canvas: HTMLCanvasElement): Promise<Blob> {
  return new Promise((resolve, reject) =>
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("Could not create image"))), "image/png")
  );
}

/** Shares a PNG blob via Web Share API when supported, otherwise triggers a PNG file download. */
export async function sharePngBlob(blob: Blob, filename: string, title: string) {
  const file = new File([blob], filename, { type: "image/png" });
  if (navigator.canShare?.({ files: [file] })) {
    await navigator.share({ files: [file], title });
    return;
  }
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = file.name;
  a.click();
  URL.revokeObjectURL(url);
}
