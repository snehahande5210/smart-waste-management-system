import { Check, Copy, Download, ExternalLink, Printer, X } from 'lucide-react';
import { QRCodeSVG } from 'qrcode.react';
import { useRef, useState } from 'react';
import { buildHouseholdQrUrl } from '../lib/collectionsApi.ts';
import type { HouseholdRecord } from '../types/waste.ts';

interface QrStickerModalProps {
  household: HouseholdRecord;
  baseUrl: string;
  onClose: () => void;
  onOpenCitizen: (household: HouseholdRecord) => void;
}

export function QrStickerModal({
  household,
  baseUrl,
  onClose,
  onOpenCitizen,
}: QrStickerModalProps) {
  const svgContainerRef = useRef<HTMLDivElement>(null);
  const [copied, setCopied] = useState(false);

  const qrUrl = buildHouseholdQrUrl(baseUrl, household);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(qrUrl);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      // Fallback ignored if clipboard blocked
    }
  };

  const handleDownloadSvg = () => {
    const svgEl = svgContainerRef.current?.querySelector('svg');
    if (!svgEl) return;
    const serialized = new XMLSerializer().serializeToString(svgEl);
    const blob = new Blob([serialized], { type: 'image/svg+xml;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `${household.householdCode}_${household.binCode}_QR.svg`;
    link.click();
    URL.revokeObjectURL(url);
  };

  const handleDownloadPng = () => {
    const svgEl = svgContainerRef.current?.querySelector('svg');
    if (!svgEl) return;
    const serialized = new XMLSerializer().serializeToString(svgEl);
    const img = new Image();
    const svgBlob = new Blob([serialized], { type: 'image/svg+xml;charset=utf-8' });
    const svgUrl = URL.createObjectURL(svgBlob);

    img.onload = () => {
      const canvas = document.createElement('canvas');
      canvas.width = 640;
      canvas.height = 760;
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        URL.revokeObjectURL(svgUrl);
        return;
      }

      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.strokeStyle = '#d5ded8';
      ctx.lineWidth = 4;
      ctx.strokeRect(20, 20, canvas.width - 40, canvas.height - 40);

      ctx.fillStyle = '#0f6b4f';
      ctx.font = 'bold 26px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('SANGAMNER WARD 4 — WASTE PICKUP', canvas.width / 2, 74);

      ctx.drawImage(img, 100, 108, 440, 440);

      ctx.fillStyle = '#14201a';
      ctx.font = 'bold 30px monospace';
      ctx.fillText(household.householdCode, canvas.width / 2, 600);

      ctx.fillStyle = '#0f6b4f';
      ctx.font = '600 22px monospace';
      ctx.fillText(`BIN: ${household.binCode}  ·  ${household.zone}`, canvas.width / 2, 642);

      ctx.fillStyle = '#52625a';
      ctx.font = '18px sans-serif';
      ctx.fillText(household.residentName, canvas.width / 2, 682);
      ctx.fillText('Scan to request pickup & share live GPS with consent', canvas.width / 2, 714);

      URL.revokeObjectURL(svgUrl);

      const pngLink = document.createElement('a');
      pngLink.href = canvas.toDataURL('image/png');
      pngLink.download = `${household.householdCode}_${household.binCode}_QR.png`;
      pngLink.click();
    };
    img.src = svgUrl;
  };

  const handlePrint = () => {
    const svgEl = svgContainerRef.current?.querySelector('svg');
    if (!svgEl) return;
    const svgMarkup = new XMLSerializer().serializeToString(svgEl);
    const win = window.open('', '_blank', 'width=520,height=680');
    if (!win) return;

    const escape = (val: string) =>
      val.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

    win.document.write(`<!doctype html>
<html>
<head>
  <title>${escape(household.householdCode)} QR Sticker</title>
  <style>
    body { font-family: system-ui, -apple-system, sans-serif; display: flex; justify-content: center; padding: 32px; background: #fff; color: #14201a; }
    .card { border: 2px solid #0f6b4f; border-radius: 16px; padding: 28px; width: 340px; text-align: center; }
    .brand { font-size: 13px; font-weight: 700; color: #0f6b4f; letter-spacing: 0.06em; text-transform: uppercase; margin: 0 0 18px; }
    .qr svg { width: 220px; height: 220px; }
    .code { font-family: ui-monospace, monospace; font-size: 22px; font-weight: 700; margin: 16px 0 4px; }
    .meta { font-family: ui-monospace, monospace; font-size: 13px; color: #0f6b4f; margin: 0 0 12px; }
    .addr { font-size: 13px; color: #52625a; margin: 4px 0; }
    .foot { margin-top: 16px; padding-top: 12px; border-top: 1px dashed #d5ded8; font-size: 12px; color: #52625a; }
  </style>
</head>
<body>
  <div class="card">
    <p class="brand">Sangamner Ward 4 · Smart Waste</p>
    <div class="qr">${svgMarkup}</div>
    <p class="code">${escape(household.householdCode)}</p>
    <p class="meta">BIN: ${escape(household.binCode)} · ${escape(household.zone)}</p>
    <p class="addr"><strong>${escape(household.residentName)}</strong></p>
    <p class="addr">${escape(household.address)}</p>
    <p class="addr">Stream: ${escape(household.wasteStream)}</p>
    <p class="foot">Scan with phone camera to open the Citizen Pickup Portal and share live GPS (with your consent).</p>
  </div>
  <script>window.onload = function() { window.print(); };</script>
</body>
</html>`);
    win.document.close();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="qr-modal-title"
      onClick={onClose}
    >
      <div
        className="w-full max-w-md rounded-2xl border border-border bg-surface p-6 shadow-xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 id="qr-modal-title" className="text-base font-semibold text-on-surface">
              Household QR Sticker
            </h2>
            <p className="mt-0.5 text-xs text-muted">
              {household.residentName} · {household.zone}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-muted hover:bg-surface-muted hover:text-on-surface"
            aria-label="Close modal"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="mt-5 flex flex-col items-center rounded-xl border border-border bg-white p-5">
          <div ref={svgContainerRef}>
            <QRCodeSVG value={qrUrl} size={200} level="M" fgColor="#14201a" bgColor="#ffffff" />
          </div>
          <p className="mt-3 font-mono text-lg font-bold text-on-surface">
            {household.householdCode}
          </p>
          <p className="font-mono text-xs font-semibold text-primary">
            BIN: {household.binCode} · {household.wasteStream}
          </p>
          <p className="mt-1 text-center text-xs text-muted">{household.address}</p>
        </div>

        <div className="mt-4 flex items-center gap-2 rounded-lg border border-border bg-surface-muted/50 px-3 py-2">
          <p className="min-w-0 flex-1 truncate font-mono text-[11px] text-muted" title={qrUrl}>
            {qrUrl}
          </p>
          <button
            type="button"
            onClick={() => void handleCopy()}
            className="inline-flex shrink-0 items-center gap-1 rounded-md border border-border bg-surface px-2.5 py-1 text-[11px] font-medium text-on-surface hover:bg-surface-muted"
          >
            {copied ? <Check className="h-3 w-3 text-primary" /> : <Copy className="h-3 w-3" />}
            <span>{copied ? 'Copied' : 'Copy'}</span>
          </button>
        </div>

        <div className="mt-4 grid grid-cols-2 gap-2.5 sm:grid-cols-4">
          <button
            type="button"
            onClick={handleDownloadPng}
            className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-primary px-3 py-2 text-xs font-semibold text-on-primary hover:bg-primary-hover"
          >
            <Download className="h-3.5 w-3.5" />
            <span>PNG</span>
          </button>
          <button
            type="button"
            onClick={handleDownloadSvg}
            className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-border bg-surface px-3 py-2 text-xs font-semibold text-on-surface hover:bg-surface-muted"
          >
            <Download className="h-3.5 w-3.5" />
            <span>SVG</span>
          </button>
          <button
            type="button"
            onClick={handlePrint}
            className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-border bg-surface px-3 py-2 text-xs font-semibold text-on-surface hover:bg-surface-muted"
          >
            <Printer className="h-3.5 w-3.5" />
            <span>Print</span>
          </button>
          <button
            type="button"
            onClick={() => onOpenCitizen(household)}
            className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-primary/30 bg-primary-soft px-3 py-2 text-xs font-semibold text-primary hover:bg-primary hover:text-on-primary"
          >
            <ExternalLink className="h-3.5 w-3.5" />
            <span>Scan Test</span>
          </button>
        </div>
      </div>
    </div>
  );
}
