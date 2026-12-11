import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import {
  FeedStock,
  SaleRecord,
} from '../types/farm';
import {
  INDONESIAN_MONTHS,
  MonthlyReportBundle,
  formatRupiah,
  sanitizeReportFilename,
} from './farmCalculations';

const DRIVE_FOLDER_NAME = 'Peternakan Ayam Kampung';

function ensurePdfPageSpace(doc: jsPDF, nextY: number, minSpaceMm = 32): number {
  const pageHeight = doc.internal.pageSize.getHeight();
  if (nextY + minSpaceMm > pageHeight) {
    doc.addPage();
    return 18;
  }
  return nextY;
}

export function buildMonthlyReportPdfDoc(
  farmName: string,
  ownerEmail: string,
  bundle: MonthlyReportBundle,
  currentFeedStocks: FeedStock[]
): jsPDF {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const monthName = INDONESIAN_MONTHS[bundle.month - 1] ?? String(bundle.month);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(16);
  doc.setTextColor(21, 128, 61);
  doc.text(`LAPORAN BULANAN PETERNAKAN AYAM KAMPUNG`, 14, 18);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(10);
  doc.setTextColor(40, 40, 40);
  doc.text(`Nama Peternakan : ${farmName}`, 14, 26);
  doc.text(`Akun Pemilik    : ${ownerEmail}`, 14, 31);
  doc.text(`Periode Laporan : ${monthName} ${bundle.year}`, 14, 36);
  doc.text(`Dicetak Pada    : ${new Date().toLocaleDateString('id-ID')}`, 14, 41);

  doc.setDrawColor(210, 210, 210);
  doc.line(14, 45, 196, 45);

  // 1. Ringkasan Keuangan Bulanan
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(12);
  doc.setTextColor(20, 20, 20);
  doc.text('1. Laporan Keuangan Bulanan', 14, 53);

  autoTable(doc, {
    startY: 56,
    head: [['Ringkasan Kas Bulan Ini', 'Nominal']],
    body: [
      ['Setoran Modal Pribadi', formatRupiah(bundle.financeSummary.modalPribadi)],
      ['Pemasukan Hasil Penjualan', formatRupiah(bundle.financeSummary.pemasukanPenjualan)],
      ['Total Pemasukan', formatRupiah(bundle.financeSummary.totalPemasukan)],
      ['Total Pengeluaran Operasional & Pakan', formatRupiah(bundle.financeSummary.totalPengeluaran)],
      ['Selisih Kas Bulan Ini', formatRupiah(bundle.financeSummary.saldoModal)],
    ],
    theme: 'grid',
    headStyles: { fillColor: [21, 128, 61] },
    styles: { fontSize: 9 },
  });

  const afterSummaryY = (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 6;

  if (bundle.finances.length > 0) {
    autoTable(doc, {
      startY: afterSummaryY,
      head: [['Tanggal', 'Jenis', 'Kategori', 'Keterangan', 'Nominal']],
      body: bundle.finances.map((tx) => [
        tx.date,
        tx.kind === 'pemasukan' ? 'Masuk' : 'Keluar',
        tx.category,
        tx.description,
        formatRupiah(tx.amount),
      ]),
      theme: 'striped',
      headStyles: { fillColor: [68, 64, 60] },
      styles: { fontSize: 8 },
    });
  }

  // 2. Laporan Penjualan
  const afterFinanceY = ensurePdfPageSpace(
    doc,
    (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 10
  );
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(12);
  doc.text('2. Laporan Penjualan', 14, afterFinanceY);

  autoTable(doc, {
    startY: afterFinanceY + 3,
    head: [['Tanggal', 'Kategori', 'Kelompok Usia', 'Qty', 'Berat (Kg)', 'Total', 'Pembeli']],
    body:
      bundle.sales.length > 0
        ? bundle.sales.map((s: SaleRecord) => [
            s.date,
            s.category,
            s.ageBracket || '-',
            String(s.quantity),
            s.weightKg > 0 ? String(s.weightKg) : '-',
            formatRupiah(s.totalAmount),
            s.buyer || '-',
          ])
        : [['-', 'Belum ada transaksi penjualan pada periode ini', '-', '-', '-', 'Rp 0', '-']],
    theme: 'grid',
    headStyles: { fillColor: [180, 83, 9] },
    styles: { fontSize: 8 },
  });

  // 3. Laporan Pemakaian Pakan Bulanan
  const afterSalesY = ensurePdfPageSpace(
    doc,
    (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 10
  );
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(12);
  doc.text('3. Laporan Pemakaian Pakan Bulanan & Sisa Gudang', 14, afterSalesY);

  autoTable(doc, {
    startY: afterSalesY + 3,
    head: [['Jenis Pakan', 'Sesi Pemberian', 'Total Terpakai (Kg)', 'Estimasi Biaya', 'Sisa Stok Saat Ini (Kg)']],
    body: bundle.feedUsageByType.map((item) => {
      const stock = currentFeedStocks.find((s) => s.feedType === item.feedType);
      return [
        item.feedType,
        String(item.sessionsCount),
        `${item.totalKg.toFixed(2)} kg`,
        formatRupiah(item.totalCost),
        `${(stock?.stockKg ?? 0).toFixed(2)} kg`,
      ];
    }),
    foot: [[
      'TOTAL PEMAKAIAN BULAN INI',
      '-',
      `${bundle.totalFeedKg.toFixed(2)} kg`,
      formatRupiah(bundle.totalFeedCost),
      '-',
    ]],
    theme: 'grid',
    headStyles: { fillColor: [21, 128, 61] },
    footStyles: { fillColor: [245, 245, 244], textColor: [20, 20, 20], fontStyle: 'bold' },
    styles: { fontSize: 9 },
  });

  return doc;
}

export function downloadMonthlyReportPdf(
  farmName: string,
  ownerEmail: string,
  bundle: MonthlyReportBundle,
  currentFeedStocks: FeedStock[]
): string {
  const filename = sanitizeReportFilename(farmName, bundle.month, bundle.year);
  const doc = buildMonthlyReportPdfDoc(farmName, ownerEmail, bundle, currentFeedStocks);
  doc.save(filename);
  return filename;
}

export async function ensureDriveFolder(accessToken: string): Promise<string> {
  const query = encodeURIComponent(
    `name='${DRIVE_FOLDER_NAME}' and mimeType='application/vnd.google-apps.folder' and trashed=false`
  );
  const searchRes = await fetch(
    `https://www.googleapis.com/drive/v3/files?q=${query}&fields=files(id,name)`,
    {
      headers: { Authorization: `Bearer ${accessToken}` },
    }
  );
  if (!searchRes.ok) {
    throw new Error(`Gagal memeriksa folder Google Drive (${searchRes.status}).`);
  }
  const searchData = (await searchRes.json()) as { files?: { id: string; name: string }[] };
  if (searchData.files && searchData.files.length > 0) {
    return searchData.files[0].id;
  }

  const createRes = await fetch('https://www.googleapis.com/drive/v3/files', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      name: DRIVE_FOLDER_NAME,
      mimeType: 'application/vnd.google-apps.folder',
    }),
  });
  if (!createRes.ok) {
    throw new Error(`Gagal membuat folder "${DRIVE_FOLDER_NAME}" di Google Drive.`);
  }
  const created = (await createRes.json()) as { id: string };
  return created.id;
}

export async function findExistingDriveReport(
  accessToken: string,
  folderId: string,
  filename: string
): Promise<{ id: string; name: string; webViewLink?: string } | null> {
  const escaped = filename.replace(/'/g, "\\'");
  const query = encodeURIComponent(
    `name='${escaped}' and '${folderId}' in parents and trashed=false`
  );
  const res = await fetch(
    `https://www.googleapis.com/drive/v3/files?q=${query}&fields=files(id,name,webViewLink)`,
    {
      headers: { Authorization: `Bearer ${accessToken}` },
    }
  );
  if (!res.ok) return null;
  const data = (await res.json()) as {
    files?: { id: string; name: string; webViewLink?: string }[];
  };
  return data.files?.[0] ?? null;
}

export async function uploadPdfToDriveFolder(
  accessToken: string,
  folderId: string,
  filename: string,
  pdfBlob: Blob,
  existingFileId?: string
): Promise<{ id: string; name: string; webViewLink: string }> {
  const boundary = '-------TernakKampungPdfBoundary';
  const metadata = existingFileId
    ? { name: filename, mimeType: 'application/pdf' }
    : { name: filename, mimeType: 'application/pdf', parents: [folderId] };

  const metadataPart =
    `--${boundary}\r\n` +
    `Content-Type: application/json; charset=UTF-8\r\n\r\n` +
    `${JSON.stringify(metadata)}\r\n` +
    `--${boundary}\r\n` +
    `Content-Type: application/pdf\r\n\r\n`;
  const closing = `\r\n--${boundary}--`;

  const body = new Blob([metadataPart, pdfBlob, closing], {
    type: `multipart/related; boundary=${boundary}`,
  });

  const url = existingFileId
    ? `https://www.googleapis.com/upload/drive/v3/files/${existingFileId}?uploadType=multipart&fields=id,name,webViewLink`
    : `https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id,name,webViewLink`;

  const res = await fetch(url, {
    method: existingFileId ? 'PATCH' : 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
    },
    body,
  });

  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`Upload ke Google Drive gagal (${res.status}): ${errText}`);
  }

  const uploaded = (await res.json()) as { id: string; name: string; webViewLink?: string };
  return {
    id: uploaded.id,
    name: uploaded.name,
    webViewLink: uploaded.webViewLink || `https://drive.google.com/file/d/${uploaded.id}/view`,
  };
}
