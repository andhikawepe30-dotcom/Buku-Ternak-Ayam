import * as XLSX from 'xlsx';
import {
  BreedType,
  CoopType,
  FEED_DEFAULTS,
  FeedType,
  SexType,
} from '../types/farm';
import { getCoopMaxCapacity } from './farmCalculations';

export interface ImportedCoopRow {
  name: string;
  type: CoopType;
  capacity: number;
  notes: string;
}

export interface ImportedFlockRow {
  coopName: string;
  breed: BreedType;
  sex: SexType;
  hatchDate: string;
  quantity: number;
  acquisitionCostPerBird: number;
  notes: string;
}

export interface ImportedFeedStockRow {
  feedType: FeedType;
  stockKg: number;
  unitPricePerKg: number;
}

export interface ImportedModalRow {
  date: string;
  description: string;
  amount: number;
}

export interface ParsedExcelImport {
  coops: ImportedCoopRow[];
  flocks: ImportedFlockRow[];
  feedStocks: ImportedFeedStockRow[];
  modals: ImportedModalRow[];
  warnings: string[];
}

function normalizeCoopType(raw: unknown): CoopType | null {
  const s = String(raw ?? '').trim().toUpperCase();
  if (s.includes('DOC')) return 'DOC';
  if (s.includes('PEMBESARAN') || s.includes('BESAR')) return 'PEMBESARAN';
  if (s.includes('UMBARAN')) return 'UMBARAN';
  if (s.includes('PANEN')) return 'PANEN';
  if (s.includes('INDUK')) return 'INDUKAN';
  return null;
}

function normalizeBreed(raw: unknown): BreedType | null {
  const s = String(raw ?? '').trim().toLowerCase().replace(/\s+/g, '');
  if (s.includes('sengkuni')) return 'Sengkuni 1';
  if (s.includes('gatot')) return 'Gatotkaca';
  if (s.includes('kuntara')) return 'Kuntara';
  if (s.includes('golden') || s.includes('permud')) return 'Golden Permud';
  return null;
}

function normalizeSex(raw: unknown): SexType {
  const s = String(raw ?? '').trim().toLowerCase();
  if (s.includes('jantan')) return 'Jantan';
  if (s.includes('betina')) return 'Betina';
  return 'Campuran';
}

function normalizeFeedType(raw: unknown): FeedType | null {
  const s = String(raw ?? '').trim().toLowerCase();
  if (s.includes('811')) return 'New Hope 811';
  if (s.includes('623')) return 'New Hope 623';
  if (s.includes('dedak')) return 'Dedak Padi';
  if (s.includes('jagung')) return 'Jagung Giling';
  return null;
}

function isValidCalendarDate(year: number, month: number, day: number): boolean {
  if (year < 1900 || year > 2100 || month < 1 || month > 12 || day < 1 || day > 31) {
    return false;
  }
  const dt = new Date(Date.UTC(year, month - 1, day));
  return (
    dt.getUTCFullYear() === year &&
    dt.getUTCMonth() === month - 1 &&
    dt.getUTCDate() === day
  );
}

function normalizeDate(raw: unknown): string | null {
  if (typeof raw === 'number' && raw > 20000) {
    const parsed = XLSX.SSF.parse_date_code(raw);
    if (parsed && parsed.y && parsed.m && parsed.d && isValidCalendarDate(parsed.y, parsed.m, parsed.d)) {
      return `${parsed.y}-${String(parsed.m).padStart(2, '0')}-${String(parsed.d).padStart(2, '0')}`;
    }
  }
  const s = String(raw ?? '').trim();
  const ymd = s.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (ymd) {
    const y = Number(ymd[1]);
    const m = Number(ymd[2]);
    const d = Number(ymd[3]);
    return isValidCalendarDate(y, m, d) ? s : null;
  }
  const dmy = s.match(/^(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{4})$/);
  if (dmy) {
    const day = Number(dmy[1]);
    const month = Number(dmy[2]);
    const year = Number(dmy[3]);
    if (!isValidCalendarDate(year, month, day)) return null;
    return `${dmy[3]}-${dmy[2].padStart(2, '0')}-${dmy[1].padStart(2, '0')}`;
  }
  return null;
}

function toNumber(raw: unknown, fallback = 0): number {
  if (typeof raw === 'number') return Number.isFinite(raw) ? raw : fallback;
  const cleaned = String(raw ?? '').replace(/[^0-9.\-]/g, '');
  const n = Number(cleaned);
  return Number.isFinite(n) ? n : fallback;
}

function getField(row: Record<string, unknown>, candidates: string[]): unknown {
  const keys = Object.keys(row);
  for (const cand of candidates) {
    const found = keys.find((k) => k.trim().toLowerCase() === cand.toLowerCase());
    if (found !== undefined) return row[found];
  }
  for (const cand of candidates) {
    const found = keys.find((k) => k.trim().toLowerCase().includes(cand.toLowerCase()));
    if (found !== undefined) return row[found];
  }
  return undefined;
}

export function buildExcelTemplateWorkbook(): XLSX.WorkBook {
  const wb = XLSX.utils.book_new();

  const panduanData = [
    ['PANDUAN PENGISIAN TEMPLATE EXCEL (.XLS) PETERNAKAN AYAM KAMPUNG'],
    [''],
    ['1. File ini berformat .xls agar mudah dibuka di Excel versi lama maupun HP di desa.'],
    ['2. Jangan mengubah nama sheet: Kandang, Data_Ayam, Stok_Pakan, Modal_Awal.'],
    ['3. Hapus atau ubah baris contoh pada setiap sheet sesuai kondisi peternakan Anda.'],
    ['4. Pilihan Jenis Kandang: DOC, Pembesaran, Umbaran, Panen, Indukan.'],
    ['5. Pilihan Jenis Ayam: Sengkuni 1, Gatotkaca, Kuntara, Golden Permud.'],
    ['6. Pilihan Kelamin: Jantan, Betina, Campuran.'],
    ['7. Format Tanggal: YYYY-MM-DD (contoh: 2026-12-01) atau DD/MM/YYYY (contoh: 01/12/2026).'],
    ['8. Pilihan Nama Pakan: New Hope 811, New Hope 623, Dedak Padi, Jagung Giling.'],
  ];
  const wsPanduan = XLSX.utils.aoa_to_sheet(panduanData);
  wsPanduan['!cols'] = [{ wch: 80 }];
  XLSX.utils.book_append_sheet(wb, wsPanduan, 'Panduan');

  const kandangData = [
    ['Nama Kandang', 'Jenis Kandang', 'Kapasitas', 'Catatan'],
    ['Kandang DOC 1', 'DOC', 30, 'Contoh - maksimal 30 ekor'],
    ['Kandang Pembesaran 1', 'Pembesaran', 50, 'Contoh - maksimal 50 ekor'],
    ['Kandang Umbaran 1', 'Umbaran', 50, 'Contoh - maksimal 50 ekor'],
    ['Kandang Panen 1', 'Panen', 50, 'Contoh'],
    ['Kandang Indukan 1', 'Indukan', 20, 'Contoh koloni indukan'],
  ];
  const wsKandang = XLSX.utils.aoa_to_sheet(kandangData);
  wsKandang['!cols'] = [{ wch: 24 }, { wch: 18 }, { wch: 12 }, { wch: 32 }];
  XLSX.utils.book_append_sheet(wb, wsKandang, 'Kandang');

  const ayamData = [
    ['Nama Kandang', 'Jenis Ayam', 'Jenis Kelamin', 'Tanggal Menetas', 'Jumlah Ekor', 'Harga Beli Per Ekor', 'Catatan'],
    ['Kandang DOC 1', 'Gatotkaca', 'Campuran', '2026-12-01', 25, 8500, 'Contoh batch DOC'],
    ['Kandang Indukan 1', 'Sengkuni 1', 'Betina', '2026-04-10', 15, 75000, 'Contoh indukan betina'],
    ['Kandang Indukan 1', 'Sengkuni 1', 'Jantan', '2026-03-15', 4, 95000, 'Contoh pejantan'],
  ];
  const wsAyam = XLSX.utils.aoa_to_sheet(ayamData);
  wsAyam['!cols'] = [{ wch: 22 }, { wch: 18 }, { wch: 15 }, { wch: 16 }, { wch: 14 }, { wch: 20 }, { wch: 28 }];
  XLSX.utils.book_append_sheet(wb, wsAyam, 'Data_Ayam');

  const pakanData = [
    ['Nama Pakan', 'Stok Awal (Kg)', 'Harga Per Kg (Rp)'],
    ['New Hope 811', 50, FEED_DEFAULTS['New Hope 811'].unitPricePerKg],
    ['New Hope 623', 50, FEED_DEFAULTS['New Hope 623'].unitPricePerKg],
    ['Dedak Padi', 100, FEED_DEFAULTS['Dedak Padi'].unitPricePerKg],
    ['Jagung Giling', 25, FEED_DEFAULTS['Jagung Giling'].unitPricePerKg],
  ];
  const wsPakan = XLSX.utils.aoa_to_sheet(pakanData);
  wsPakan['!cols'] = [{ wch: 20 }, { wch: 18 }, { wch: 20 }];
  XLSX.utils.book_append_sheet(wb, wsPakan, 'Stok_Pakan');

  const modalData = [
    ['Tanggal', 'Keterangan', 'Nominal (Rp)'],
    ['2026-12-01', 'Modal Awal Peternakan', 5000000],
  ];
  const wsModal = XLSX.utils.aoa_to_sheet(modalData);
  wsModal['!cols'] = [{ wch: 16 }, { wch: 36 }, { wch: 18 }];
  XLSX.utils.book_append_sheet(wb, wsModal, 'Modal_Awal');

  return wb;
}

export function downloadExcelTemplateXls(): void {
  const wb = buildExcelTemplateWorkbook();
  XLSX.writeFile(wb, 'Template_Data_Peternakan_Ayam_Kampung.xls', {
    bookType: 'biff8',
  });
}

export function parseWorkbookBuffer(data: ArrayBuffer | Uint8Array): ParsedExcelImport {
  const wb = XLSX.read(data, { type: 'array' });
  const warnings: string[] = [];
  const coops: ImportedCoopRow[] = [];
  const flocks: ImportedFlockRow[] = [];
  const feedStocks: ImportedFeedStockRow[] = [];
  const modals: ImportedModalRow[] = [];

  const coopSheetName = wb.SheetNames.find((n) => n.toLowerCase().includes('kandang'));
  if (coopSheetName) {
    const rows = XLSX.utils.sheet_to_json<Record<string, unknown>>(wb.Sheets[coopSheetName]);
    rows.forEach((row, idx) => {
      const name = String(getField(row, ['Nama Kandang', 'Nama']) ?? '').trim();
      const type = normalizeCoopType(getField(row, ['Jenis Kandang', 'Jenis', 'Tipe']));
      const rawCapacity = Math.max(1, Math.round(toNumber(getField(row, ['Kapasitas']), 30)));
      const notes = String(getField(row, ['Catatan', 'Keterangan']) ?? '').trim();
      if (!name) return;
      if (!type) {
        warnings.push(`Sheet Kandang baris ${idx + 2}: Jenis kandang tidak dikenali untuk "${name}".`);
        return;
      }
      const maxCap = getCoopMaxCapacity(type);
      const capacity = maxCap !== null && rawCapacity > maxCap ? maxCap : rawCapacity;
      if (maxCap !== null && rawCapacity > maxCap) {
        warnings.push(
          `Sheet Kandang baris ${idx + 2}: Kapasitas "${name}" disesuaikan ke batas maksimal ${maxCap} ekor.`
        );
      }
      coops.push({ name, type, capacity, notes });
    });
  }

  const ayamSheetName = wb.SheetNames.find(
    (n) => n.toLowerCase().includes('ayam') || n.toLowerCase().includes('flock')
  );
  if (ayamSheetName) {
    const rows = XLSX.utils.sheet_to_json<Record<string, unknown>>(wb.Sheets[ayamSheetName]);
    rows.forEach((row, idx) => {
      const coopName = String(getField(row, ['Nama Kandang', 'Kandang']) ?? '').trim();
      const breed = normalizeBreed(getField(row, ['Jenis Ayam', 'Jenis', 'Ras']));
      const sex = normalizeSex(getField(row, ['Jenis Kelamin', 'Kelamin']));
      const hatchDate = normalizeDate(getField(row, ['Tanggal Menetas', 'Tanggal Tetasan', 'Tgl Menetas']));
      const quantity = Math.round(toNumber(getField(row, ['Jumlah Ekor', 'Jumlah']), 0));
      const cost = Math.max(0, toNumber(getField(row, ['Harga Beli Per Ekor', 'Harga Beli', 'HPP']), 0));
      const notes = String(getField(row, ['Catatan', 'Keterangan']) ?? '').trim();

      if (!coopName && !quantity) return;
      if (!breed) {
        warnings.push(`Sheet Data_Ayam baris ${idx + 2}: Jenis ayam tidak dikenali (gunakan Sengkuni 1, Gatotkaca, Kuntara, atau Golden Permud).`);
        return;
      }
      if (!hatchDate) {
        warnings.push(`Sheet Data_Ayam baris ${idx + 2}: Format tanggal menetas tidak valid.`);
        return;
      }
      if (quantity <= 0) {
        warnings.push(`Sheet Data_Ayam baris ${idx + 2}: Jumlah ekor harus lebih dari 0.`);
        return;
      }
      flocks.push({
        coopName: coopName || 'Kandang Utama',
        breed,
        sex,
        hatchDate,
        quantity,
        acquisitionCostPerBird: cost,
        notes,
      });
    });
  }

  const pakanSheetName = wb.SheetNames.find((n) => n.toLowerCase().includes('pakan'));
  if (pakanSheetName) {
    const rows = XLSX.utils.sheet_to_json<Record<string, unknown>>(wb.Sheets[pakanSheetName]);
    rows.forEach((row, idx) => {
      const feedType = normalizeFeedType(getField(row, ['Nama Pakan', 'Jenis Pakan', 'Pakan']));
      const stockKg = Math.max(0, toNumber(getField(row, ['Stok Awal (Kg)', 'Stok Awal', 'Stok']), 0));
      const unitPrice = Math.max(0, toNumber(getField(row, ['Harga Per Kg (Rp)', 'Harga Per Kg', 'Harga']), 0));
      if (!feedType) {
        if (Object.keys(row).length > 0) {
          warnings.push(`Sheet Stok_Pakan baris ${idx + 2}: Nama pakan tidak dikenali.`);
        }
        return;
      }
      feedStocks.push({
        feedType,
        stockKg,
        unitPricePerKg: unitPrice > 0 ? unitPrice : FEED_DEFAULTS[feedType].unitPricePerKg,
      });
    });
  }

  const modalSheetName = wb.SheetNames.find((n) => n.toLowerCase().includes('modal'));
  if (modalSheetName) {
    const rows = XLSX.utils.sheet_to_json<Record<string, unknown>>(wb.Sheets[modalSheetName]);
    rows.forEach((row, idx) => {
      const date = normalizeDate(getField(row, ['Tanggal', 'Tgl']));
      const description = String(getField(row, ['Keterangan', 'Catatan']) ?? 'Modal Awal Impor Excel').trim();
      const amount = Math.max(0, toNumber(getField(row, ['Nominal (Rp)', 'Nominal', 'Jumlah']), 0));
      if (amount <= 0) return;
      if (!date) {
        warnings.push(`Sheet Modal_Awal baris ${idx + 2}: Tanggal tidak valid.`);
        return;
      }
      modals.push({ date, description, amount });
    });
  }

  return { coops, flocks, feedStocks, modals, warnings };
}

export async function parseFarmExcelFile(file: File): Promise<ParsedExcelImport> {
  const buffer = await file.arrayBuffer();
  return parseWorkbookBuffer(buffer);
}
