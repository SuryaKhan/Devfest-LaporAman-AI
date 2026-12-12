import { createPortal } from 'react-dom';
import { Download, Printer, X } from 'lucide-react';
import { resolveReportImageUrl } from '../data/seedReports';
import type { InfrastructureReport } from '../types/report';

interface WorkOrderModalProps {
  report: InfrastructureReport;
  operatorLabel: string;
  onClose: () => void;
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export function WorkOrderModal({
  report,
  operatorLabel,
  onClose,
}: WorkOrderModalProps) {
  const issuedDate = new Intl.DateTimeFormat('id-ID', {
    day: '2-digit',
    month: 'long',
    year: 'numeric',
  }).format(new Date());

  const statusText =
    report.status === 'resolved'
      ? 'Selesai'
      : report.status === 'in_progress'
        ? 'Diproses'
        : 'Diterima';

  const handleDownloadHtml = () => {
    const html = `<!doctype html>
<html lang="id">
<head>
<meta charset="utf-8" />
<title>Surat Tugas Lapangan - ${escapeHtml(report.ticketCode)}</title>
<style>
  body { font-family: system-ui, -apple-system, sans-serif; color: #0f172a; margin: 36px; line-height: 1.5; }
  .header { border-bottom: 2px solid #0f172a; padding-bottom: 12px; margin-bottom: 20px; display: flex; justify-content: space-between; align-items: flex-end; }
  .title { font-size: 20px; font-weight: 700; margin: 0; }
  .meta { font-size: 13px; color: #475569; }
  table { width: 100%; border-collapse: collapse; margin-bottom: 18px; font-size: 13px; }
  th, td { border: 1px solid #cbd5e1; padding: 8px 10px; text-align: left; vertical-align: top; }
  th { background: #f8fafc; width: 190px; font-weight: 600; }
  .section { margin-bottom: 16px; font-size: 13px; }
  .section h3 { font-size: 13px; margin: 0 0 6px; text-transform: uppercase; letter-spacing: 0.04em; color: #334155; }
  .sign-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 36px; margin-top: 40px; font-size: 13px; }
  .sign-box { border-top: 1px solid #64748b; padding-top: 8px; margin-top: 56px; }
</style>
</head>
<body>
  <div class="header">
    <div>
      <p class="meta">COMMAND CENTER INFRASTRUKTUR KOTA · LAPORAMAN AI</p>
      <h1 class="title">SURAT TUGAS PENANGANAN LAPANGAN</h1>
    </div>
    <div class="meta">
      <div>Nomor: <strong>ST/${escapeHtml(report.ticketCode)}</strong></div>
      <div>Tanggal Terbit: ${escapeHtml(issuedDate)}</div>
    </div>
  </div>
  <table>
    <tr><th>Nomor Tiket</th><td>${escapeHtml(report.ticketCode)}</td></tr>
    <tr><th>Dinas Tujuan</th><td><strong>${escapeHtml(report.assignedDepartment)}</strong></td></tr>
    <tr><th>Judul Kerusakan</th><td>${escapeHtml(report.title)}</td></tr>
    <tr><th>Kategori &amp; Prioritas</th><td>${escapeHtml(report.category)} — Prioritas ${escapeHtml(report.priority.toUpperCase())}</td></tr>
    <tr><th>Status Saat Ini</th><td>${escapeHtml(statusText)} (${report.supportCount} dukungan warga)</td></tr>
    <tr><th>Lokasi &amp; Kecamatan</th><td>${escapeHtml(report.locationName)}, ${escapeHtml(report.district)}</td></tr>
    <tr><th>Koordinat GPS</th><td>${report.latitude.toFixed(5)}, ${report.longitude.toFixed(5)}</td></tr>
  </table>
  <div class="section">
    <h3>Temuan Teknis Awal (Gemini Vision AI)</h3>
    <p>${escapeHtml(report.aiAnalysis)}</p>
    <p><em>Dasar Urgensi: ${escapeHtml(report.aiReason)}</em></p>
  </div>
  <div class="section">
    <h3>Instruksi Lapangan Command Center</h3>
    <p>${escapeHtml(report.adminNote || 'Lakukan survei teknis lokasi, amankan area sekitar, lakukan perbaikan sesuai SOP dinas, dan unggah foto bukti sesudah perbaikan.')}</p>
  </div>
  <div class="sign-grid">
    <div>
      <div>Operator Command Center,</div>
      <div class="sign-box">${escapeHtml(operatorLabel)}</div>
    </div>
    <div>
      <div>Ketua Tim Lapangan (${escapeHtml(report.assignedDepartment)}),</div>
      <div class="sign-box">Nama &amp; NIP Petugas</div>
    </div>
  </div>
</body>
</html>`;

    const blob = new Blob([html], { type: 'text/html;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `surat-tugas-${report.ticketCode.toLowerCase()}.html`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  return createPortal(
    <div className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-4 overflow-y-auto print-portal">
      <div className="w-full max-w-2xl rounded-xl bg-white text-slate-900 shadow-2xl overflow-hidden print-sheet">
        <div className="no-print px-5 py-3.5 bg-slate-900 text-slate-100 flex items-center justify-between gap-3">
          <span className="text-xs font-semibold">
            Pratinjau Surat Tugas Lapangan · {report.ticketCode}
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleDownloadHtml}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-700 bg-slate-800 text-xs font-medium text-slate-100 hover:bg-slate-700 whitespace-nowrap shrink-0"
            >
              <Download className="w-3.5 h-3.5" />
              Unduh Dokumen
            </button>
            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-500 text-slate-950 text-xs font-semibold hover:bg-emerald-400 whitespace-nowrap shrink-0"
            >
              <Printer className="w-3.5 h-3.5" />
              Cetak
            </button>
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 text-slate-400 hover:text-white"
              aria-label="Tutup surat tugas"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        <div className="p-6 sm:p-8 space-y-5 text-xs text-slate-800">
          <div className="border-b-2 border-slate-900 pb-3 flex flex-col sm:flex-row sm:items-end justify-between gap-2">
            <div>
              <p className="text-[11px] font-semibold tracking-wider text-slate-500 uppercase">
                Command Center Infrastruktur Kota · LaporAman AI
              </p>
              <h2 className="text-lg font-bold text-slate-950 mt-0.5">
                SURAT TUGAS PENANGANAN LAPANGAN
              </h2>
            </div>
            <div className="font-mono text-[11px] text-slate-700 sm:text-right">
              <div>No: ST/{report.ticketCode}</div>
              <div>Tanggal: {issuedDate}</div>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-12 gap-4 items-start">
            <div className="sm:col-span-8">
              <table className="w-full border-collapse text-xs">
                <tbody>
                  <tr className="border border-slate-300">
                    <th className="bg-slate-100 p-2 text-left font-semibold w-36 border-r border-slate-300">
                      Dinas Tujuan
                    </th>
                    <td className="p-2 font-semibold text-slate-950">
                      {report.assignedDepartment}
                    </td>
                  </tr>
                  <tr className="border border-slate-300">
                    <th className="bg-slate-100 p-2 text-left font-semibold border-r border-slate-300">
                      Judul Laporan
                    </th>
                    <td className="p-2">{report.title}</td>
                  </tr>
                  <tr className="border border-slate-300">
                    <th className="bg-slate-100 p-2 text-left font-semibold border-r border-slate-300">
                      Kategori / Urgensi
                    </th>
                    <td className="p-2">
                      {report.category} · Prioritas {report.priority.toUpperCase()} ({statusText})
                    </td>
                  </tr>
                  <tr className="border border-slate-300">
                    <th className="bg-slate-100 p-2 text-left font-semibold border-r border-slate-300">
                      Lokasi
                    </th>
                    <td className="p-2">
                      {report.locationName}, {report.district}
                    </td>
                  </tr>
                  <tr className="border border-slate-300">
                    <th className="bg-slate-100 p-2 text-left font-semibold border-r border-slate-300">
                      Koordinat GPS
                    </th>
                    <td className="p-2 font-mono tabular-nums">
                      {report.latitude.toFixed(5)}, {report.longitude.toFixed(5)}
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>

            <div className="sm:col-span-4">
              <div className="aspect-[4/3] rounded border border-slate-300 overflow-hidden bg-slate-100">
                <img
                  src={resolveReportImageUrl(report.imageUrl)}
                  alt={report.title}
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover"
                />
              </div>
              <p className="text-[10px] text-slate-500 mt-1 text-center">
                Dokumentasi Kondisi Awal ({report.ticketCode})
              </p>
            </div>
          </div>

          <div className="space-y-2 border border-slate-300 rounded p-3 bg-slate-50">
            <p className="font-semibold text-slate-900">Ringkasan Inspeksi Teknis AI</p>
            <p className="text-slate-700 leading-relaxed">{report.aiAnalysis}</p>
            <p className="text-[11px] text-slate-600">
              Alasan Urgensi: {report.aiReason}
            </p>
          </div>

          <div className="space-y-1.5 border border-slate-300 rounded p-3">
            <p className="font-semibold text-slate-900">
              Instruksi Lapangan Command Center
            </p>
            <p className="text-slate-700 leading-relaxed">
              {report.adminNote ||
                'Lakukan peninjauan lokasi segera, pasang rambu pengaman bila diperlukan, laksanakan perbaikan standar dinas, dan unggah foto bukti penyelesaian.'}
            </p>
          </div>

          <div className="grid grid-cols-2 gap-8 pt-4 text-xs">
            <div>
              <p className="text-slate-600">Operator Command Center,</p>
              <div className="mt-12 pt-1.5 border-t border-slate-400 font-semibold text-slate-900">
                {operatorLabel}
              </div>
            </div>
            <div>
              <p className="text-slate-600">
                Petugas Lapangan ({report.assignedDepartment}),
              </p>
              <div className="mt-12 pt-1.5 border-t border-slate-400 text-slate-500">
                Nama / NIP &amp; Tanda Tangan
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>,
    document.body
  );
}
