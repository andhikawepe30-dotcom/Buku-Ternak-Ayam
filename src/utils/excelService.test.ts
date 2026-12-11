import test from 'node:test';
import assert from 'node:assert/strict';
import * as XLSX from 'xlsx';
import { buildExcelTemplateWorkbook, parseWorkbookBuffer } from './excelService';

test('Excel .xls template round-trip parses coops, flocks, feedStocks, and modal', () => {
  const wb = buildExcelTemplateWorkbook();
  const outBuffer = XLSX.write(wb, { type: 'array', bookType: 'biff8' }) as ArrayBuffer;
  const parsed = parseWorkbookBuffer(outBuffer);

  assert.equal(parsed.warnings.length, 0);
  assert.equal(parsed.coops.length, 5);
  assert.equal(parsed.coops[0].type, 'DOC');
  assert.equal(parsed.flocks.length, 3);
  assert.equal(parsed.flocks[0].breed, 'Gatotkaca');
  assert.equal(parsed.feedStocks.length, 4);
  assert.equal(parsed.modals.length, 1);
  assert.equal(parsed.modals[0].amount, 5000000);
});

test('Excel parser accepts valid DD/MM/YYYY dates and rejects invalid calendar dates', () => {
  const wb = XLSX.utils.book_new();
  const wsAyam = XLSX.utils.aoa_to_sheet([
    ['Nama Kandang', 'Jenis Ayam', 'Jenis Kelamin', 'Tanggal Menetas', 'Jumlah Ekor', 'Harga Beli Per Ekor'],
    ['Kandang DOC 1', 'Gatotkaca', 'Campuran', '05/12/2026', 25, 8500],
    ['Kandang DOC 1', 'Kuntara', 'Campuran', '30/02/2026', 10, 8500],
  ]);
  XLSX.utils.book_append_sheet(wb, wsAyam, 'Data_Ayam');
  const buf = XLSX.write(wb, { type: 'array', bookType: 'biff8' }) as ArrayBuffer;
  const parsed = parseWorkbookBuffer(buf);

  assert.equal(parsed.flocks.length, 1);
  assert.equal(parsed.flocks[0].hatchDate, '2026-12-05');
  assert.equal(parsed.warnings.length, 1);
});

