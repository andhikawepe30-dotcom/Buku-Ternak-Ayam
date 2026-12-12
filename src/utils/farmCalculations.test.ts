import test from 'node:test';
import assert from 'node:assert/strict';
import {
  analyzeAllGrowerCoopsFeedStandards,
  analyzeGrowerCoopFeedStandard,
  analyzeIndukanPerformance,
  appendOriginCoopToNotes,
  calculateAgeDays,
  calculateFeedForecasts,
  calculateFeedingLogsFlockDeltas,
  calculateFinanceSummary,
  calculateFlockEconomics,
  estimateDailyFeedByCoops,
  extractFailedHatchCount,
  formatCompletedBatchNotes,
  getCoopDefaultCapacity,
  getCoopMaxCapacity,
  getDailyFeedGramsPerBirdByAge,
  getEggAvailableCount,
  getHatchDateFromAgeDays,
  getIncubatorBatchConditionBreakdown,
  getIncubatorBatchRemaining,
  getIncubatorCountdown,
  getIndukanFeedingRecommendation,
  getRecommendedCoopType,
  groupIncubatorBatchesByPeriod,
  isHarvestReady,
  reconcileFeedStockDeltasKg,
  reconcileFeedingLogFlockDeltas,
  resolveFlockOriginCoopName,
  sanitizeReportFilename,
  summarizeGrowerFeedStandards,
  validateCoopCapacityValue,
  validateCoopPlacement,
} from './farmCalculations';
import {
  Coop,
  DEFAULT_PRICE_REFERENCES,
  EggLog,
  FEED_DEFAULTS,
  FeedingLog,
  FeedStock,
  FinanceTransaction,
  FlockBatch,
  FlockMovement,
  IncubatorBatch,
} from '../types/farm';
import { buildAndhikaSeedData } from '../data/andhikaPresetSeed';

test('calculateAgeDays and harvest readiness at 100 days', () => {
  assert.equal(calculateAgeDays('2026-09-01', '2026-12-09'), 99);
  assert.equal(isHarvestReady(99), false);

  assert.equal(calculateAgeDays('2026-08-31', '2026-12-09'), 100);
  assert.equal(isHarvestReady(100), true);
  assert.equal(getRecommendedCoopType(10), 'DOC');
  assert.equal(getRecommendedCoopType(25), 'PEMBESARAN');
  assert.equal(getRecommendedCoopType(45), 'UMBARAN');
  assert.equal(getRecommendedCoopType(85), 'PANEN');
  assert.equal(getRecommendedCoopType(120), 'INDUKAN');
});

test('calculateFlockEconomics computes HPP, BEP, and projected margin accurately', () => {
  const flock: FlockBatch = {
    id: 'f1',
    ownerId: 'u1',
    coopId: 'c1',
    breed: 'Gatotkaca',
    sex: 'Campuran',
    hatchDate: '2026-09-05', // 95 days on 2026-12-09
    quantity: 50,
    initialQuantity: 50,
    source: 'beli_peternak',
    acquisitionCostPerBird: 8500,
    allocatedFeedCost: 650000,
    allocatedOpsCost: 75000,
    notes: '',
  };

  const econ = calculateFlockEconomics(flock, DEFAULT_PRICE_REFERENCES, '2026-12-09');
  assert.equal(econ.ageDays, 95);
  assert.equal(econ.harvestReady, false);
  // Total cost = 50 * 8500 (425000) + 650000 + 75000 = 1150000
  assert.equal(econ.totalBatchCost, 1150000);
  // HPP per bird = 1150000 / 50 = 23000
  assert.equal(econ.hppPerBird, 23000);
  assert.equal(econ.bepPricePerBird, 23000);
  // 81-100 days market min = 31000 -> margin = 8000
  assert.equal(econ.referenceMinPrice, 31000);
  assert.equal(econ.projectedMarginPerBird, 8000);
});

test('calculateFlockEconomics uses cumulative feeding standards when coops and stocks are provided', () => {
  const seed = buildAndhikaSeedData('u1', '2026-12-11');
  const doc01Gatot = seed.flocks.find((f) => f.id === 'fl_doc01_8d_gk')!;
  const pemb01Gatot = seed.flocks.find((f) => f.id === 'fl_pmb01_gk')!;
  const umb01Gatot = seed.flocks.find((f) => f.id === 'fl_umb01_gk')!;
  const indukan1Betina = seed.flocks.find((f) => f.id === 'fl_ind1_b_gk')!;

  const econOpts = {
    coops: seed.coops,
    allFlocks: seed.flocks,
    feedStocks: seed.feedStocks,
    indukanSessionsPerDay: 1 as const,
  };

  // DOC 01 (usia 8 hr, total 13 ekor): 8 hari * 300g * Rp 9.7/g = 23280 / 13 = 1791 per ekor
  const docEcon = calculateFlockEconomics(doc01Gatot, DEFAULT_PRICE_REFERENCES, '2026-12-11', econOpts);
  assert.equal(docEcon.colonySize, 13);
  assert.equal(docEcon.standardFeedCostPerBird, 1791);
  assert.equal(docEcon.hppPerBird, 1791);

  // Pembesaran 01 (usia 25 hr, total 17 ekor): (21*300 + 4*440)*9.7 / 17 = 78182 / 17 = 4599 per ekor
  const pembEcon = calculateFlockEconomics(pemb01Gatot, DEFAULT_PRICE_REFERENCES, '2026-12-11', econOpts);
  assert.equal(pembEcon.colonySize, 17);
  assert.equal(pembEcon.standardFeedCostPerBird, 4599);

  // Umbaran 01 (usia 40 hr, total 17 ekor): (21*300 + 19*440)*9.7 / 17 = 142202 / 17 = 8365 per ekor
  const umbEcon = calculateFlockEconomics(umb01Gatot, DEFAULT_PRICE_REFERENCES, '2026-12-11', econOpts);
  assert.equal(umbEcon.colonySize, 17);
  assert.equal(umbEcon.standardFeedCostPerBird, 8365);

  // Indukan 1 (32 total indukan across all Indukan coops): should be > 0 and reflect sessionsPerDay
  const ind1Session = calculateFlockEconomics(indukan1Betina, DEFAULT_PRICE_REFERENCES, '2026-12-11', econOpts);
  const ind2Sessions = calculateFlockEconomics(indukan1Betina, DEFAULT_PRICE_REFERENCES, '2026-12-11', {
    ...econOpts,
    indukanSessionsPerDay: 2,
  });
  assert.equal(ind1Session.colonySize, 32);
  assert.ok(ind2Sessions.hppPerBird > ind1Session.hppPerBird);
});

test('origin coop helpers tag notes and resolve moved flocks from notes or movements', () => {
  const tagged = appendOriginCoopToNotes('Batch unggulan', 'Kandang DOC 01');
  assert.equal(tagged, '[Asal: Kandang DOC 01] Batch unggulan');

  const retagged = appendOriginCoopToNotes(tagged, 'Kandang Pembesaran 01');
  assert.equal(retagged, '[Asal: Kandang Pembesaran 01] Batch unggulan');

  const coops: Coop[] = [
    { id: 'c_doc', ownerId: 'u1', name: 'Kandang DOC 01', type: 'DOC', capacity: 50, notes: '' },
    { id: 'c_pmb', ownerId: 'u1', name: 'Kandang Pembesaran 01', type: 'PEMBESARAN', capacity: 50, notes: '' },
  ];
  const movedFlock: FlockBatch = {
    id: 'f_mov',
    ownerId: 'u1',
    coopId: 'c_pmb',
    breed: 'Gatotkaca',
    sex: 'Campuran',
    hatchDate: '2026-11-20',
    quantity: 8,
    initialQuantity: 8,
    source: 'pindah_kandang',
    acquisitionCostPerBird: 0,
    allocatedFeedCost: 0,
    allocatedOpsCost: 0,
    notes: tagged,
  };
  assert.equal(resolveFlockOriginCoopName(movedFlock, [], coops), 'Kandang DOC 01');

  const fallbackMovements: FlockMovement[] = [
    {
      id: 'm1',
      ownerId: 'u1',
      date: '2026-12-09',
      type: 'pindah',
      flockId: 'f_legacy',
      fromCoopId: 'c_doc',
      toCoopId: 'c_pmb',
      quantity: 5,
      unitPrice: 0,
      reason: 'Pindah',
    },
  ];
  assert.equal(
    resolveFlockOriginCoopName({ ...movedFlock, id: 'f_legacy', notes: '' }, fallbackMovements, coops),
    'Kandang DOC 01'
  );
  // Original flock remaining in fromCoopId must NOT show "Pindahan dari: Kandang DOC 01"
  assert.equal(
    resolveFlockOriginCoopName(
      { ...movedFlock, id: 'f_legacy', coopId: 'c_doc', source: 'tetas_sendiri', notes: '' },
      fallbackMovements,
      coops
    ),
    null
  );
});

test('groupIncubatorBatchesByPeriod unites same entryDate batches and computes 21-day progress bar', () => {
  const seed = buildAndhikaSeedData('u1', '2026-12-11');
  assert.equal(seed.incubatorBatches.length, 8);

  const groups = groupIncubatorBatchesByPeriod(seed.incubatorBatches, seed.incubators, '2026-12-11');
  assert.equal(groups.length, 4);

  // Periode 1: 2026-11-22 -> on 2026-12-11 it is day 19 of 21 (2 days remaining, 90% progress, 5 hatched -> 16 remaining)
  assert.equal(groups[0].entryDate, '2026-11-22');
  assert.equal(groups[0].totalEggs, 21);
  assert.equal(groups[0].hatchedTotal, 5);
  assert.equal(groups[0].remainingEggs, 16);
  assert.equal(groups[0].breedBreakdown.length, 2);
  assert.equal(groups[0].countdown.daysRemaining, 2);
  assert.equal(groups[0].countdown.incubationDay, 19);
  assert.equal(groups[0].countdown.progressPercent, 90);
  assert.equal(groups[0].countdown.statusLevel, 'segera_siapkan_doc');

  // Periode 2: 2026-11-25 -> 5 days remaining (day 16 of 21 = 76%)
  assert.equal(groups[1].totalEggs, 10);
  assert.equal(groups[1].countdown.daysRemaining, 5);
  assert.equal(groups[1].countdown.progressPercent, 76);
  assert.equal(groups[1].countdown.statusLevel, 'segera_siapkan_doc');

  // Day-of hatch check (21 days = 100% full, >21 days stays 100% full)
  const day0Info = getIncubatorCountdown('2026-12-11', '2026-12-11');
  assert.equal(day0Info.progressPercent, 0);

  const day21Info = getIncubatorCountdown('2026-11-20', '2026-12-11');
  assert.equal(day21Info.statusLevel, 'menetas_hari_ini');
  assert.equal(day21Info.progressDays, 21);
  assert.equal(day21Info.progressPercent, 100);

  const overdueInfo = getIncubatorCountdown('2026-11-16', '2026-12-11');
  assert.equal(overdueInfo.statusLevel, 'lewat_jadwal');
  assert.equal(overdueInfo.progressDays, 21);
  assert.equal(overdueInfo.progressPercent, 100);
});

test('Indukan feeding recommendation toggles 1x/day on tight stock vs 2x/day on ample stock', () => {
  const seed = buildAndhikaSeedData('u1', '2026-12-09');
  const tightRec = getIndukanFeedingRecommendation(seed.feedStocks);
  assert.equal(tightRec.isStockTight, true);
  assert.equal(tightRec.recommendedSessionsPerDay, 1);

  const ampleStocks: FeedStock[] = [
    { ...FEED_DEFAULTS['New Hope 623'], id: 'new_hope_623', ownerId: 'u1', feedType: 'New Hope 623', stockKg: 50 },
    { ...FEED_DEFAULTS['Dedak Padi'], id: 'dedak_padi', ownerId: 'u1', feedType: 'Dedak Padi', stockKg: 45 },
  ];
  const ampleRec = getIndukanFeedingRecommendation(ampleStocks);
  assert.equal(ampleRec.isStockTight, false);
  assert.equal(ampleRec.recommendedSessionsPerDay, 2);

  // Indukan shares 1 colony dose (1.29 kg NH623 + 1.2 kg Dedak per session) across all Indukan coops
  const usage1x = estimateDailyFeedByCoops(seed.coops, seed.flocks, '2026-12-09', 1);
  // 5 Indukan coops count once (1.29 kg NH623, 1.20 kg Dedak); DOC 01-03 = 3*0.30=0.90; Pemb01 = 0.44; Umb01(40h) = 0.44 -> total NH811 = 1.78
  assert.equal(Number(usage1x['New Hope 811'].toFixed(2)), 1.78);
  assert.equal(Number(usage1x['New Hope 623'].toFixed(2)), 1.29);
  assert.equal(Number(usage1x['Dedak Padi'].toFixed(2)), 1.2);
});

test('egg availability and incubator batch remaining math', () => {
  const egg: EggLog = {
    id: 'e1',
    ownerId: 'u1',
    harvestDate: '2026-12-01',
    coopId: 'c_induk',
    breed: 'Kuntara',
    totalCollected: 40,
    damagedBroken: 2,
    eatenByRat: 1,
    badQuality: 3,
    transferredToIncubator: 20,
    soldQuantity: 5,
    notes: '',
  };
  assert.equal(getEggAvailableCount(egg), 9);

  const batch: IncubatorBatch = {
    id: 'b1',
    ownerId: 'u1',
    incubatorId: 'inc1',
    eggLogId: 'e1',
    sourceCoopId: 'c_induk',
    breed: 'Kuntara',
    entryDate: '2026-11-18',
    totalEggs: 20,
    infertileCount: 2,
    crackedCount: 1,
    hatchedTotal: 10,
    transitLossCount: 0,
    status: 'aktif',
    notes: '',
  };
  assert.equal(getIncubatorBatchRemaining(batch), 7);
});

test('calculateFeedForecasts predicts days remaining and restock warning', () => {
  const stocks: FeedStock[] = [
    {
      id: 'new_hope_811',
      ownerId: 'u1',
      feedType: 'New Hope 811',
      stockKg: 3,
      unitPricePerKg: 9700,
      bagWeightKg: 50,
      bagPrice: 485000,
    },
  ];
  const logs: FeedingLog[] = [
    {
      id: 'l1',
      ownerId: 'u1',
      date: '2026-12-08',
      session: 'Pagi',
      coopId: 'c1',
      ageGroup: '0-21',
      feedType: 'New Hope 811',
      gramsUsed: 500,
      cost: 4850,
      containerNote: '1 cepuk',
      notes: '',
    },
    {
      id: 'l2',
      ownerId: 'u1',
      date: '2026-12-08',
      session: 'Sore',
      coopId: 'c1',
      ageGroup: '0-21',
      feedType: 'New Hope 811',
      gramsUsed: 500,
      cost: 4850,
      containerNote: '1 cepuk',
      notes: '',
    },
  ];
  const coops: Coop[] = [];
  const flocks: FlockBatch[] = [];

  const forecasts = calculateFeedForecasts(stocks, logs, coops, flocks, '2026-12-09');
  const nh811 = forecasts.find((f) => f.feedType === 'New Hope 811')!;
  assert.equal(nh811.dailyUsageKg, 1);
  assert.equal(nh811.daysRemaining, 3);
  assert.equal(nh811.status, 'Perlu Restok');
});

test('calculateFinanceSummary tracks modal pribadi, sales, and expenses', () => {
  const txs: FinanceTransaction[] = [
    {
      id: 't1',
      ownerId: 'u1',
      date: '2026-12-01',
      kind: 'pemasukan',
      category: 'Modal Pribadi',
      subCategory: '',
      description: 'Modal awal peternakan',
      amount: 5000000,
    },
    {
      id: 't2',
      ownerId: 'u1',
      date: '2026-12-02',
      kind: 'pengeluaran',
      category: 'Lainnya',
      subCategory: '',
      description: 'Beli terpal penutup kandang',
      amount: 250000,
    },
    {
      id: 't3',
      ownerId: 'u1',
      date: '2026-12-05',
      kind: 'pemasukan',
      category: 'Hasil Penjualan',
      subCategory: 'DOC',
      description: 'Penjualan 30 DOC',
      amount: 270000,
    },
  ];
  const summary = calculateFinanceSummary(txs);
  assert.equal(summary.modalPribadi, 5000000);
  assert.equal(summary.pemasukanPenjualan, 270000);
  assert.equal(summary.totalPengeluaran, 250000);
  assert.equal(summary.saldoModal, 5020000);
});

test('sanitizeReportFilename follows Laporan_NamaPeternakan_Bulan_Tahun.pdf', () => {
  assert.equal(
    sanitizeReportFilename('Berkah Jaya Farm', 12, 2026),
    'Laporan_Berkah_Jaya_Farm_Desember_2026.pdf'
  );
});

test('getHatchDateFromAgeDays converts age days back to exact hatchDate', () => {
  const hatch = getHatchDateFromAgeDays(25, '2026-12-09');
  assert.equal(hatch, '2026-11-14');
  assert.equal(calculateAgeDays(hatch, '2026-12-09'), 25);
});

test('feeding log edit and deletion recalculate feed stock and flock HPP cost deltas accurately', () => {
  const coops: Coop[] = [
    { id: 'c_doc', ownerId: 'u1', name: 'Kandang DOC 01', type: 'DOC', capacity: 50, notes: '' },
    { id: 'c_ind1', ownerId: 'u1', name: 'Indukan 1', type: 'INDUKAN', capacity: 20, notes: '' },
    { id: 'c_ind2', ownerId: 'u1', name: 'Indukan 2', type: 'INDUKAN', capacity: 20, notes: '' },
  ];
  const flocks: FlockBatch[] = [
    {
      id: 'f1',
      ownerId: 'u1',
      coopId: 'c_doc',
      breed: 'Gatotkaca',
      sex: 'Campuran',
      hatchDate: '2026-12-01',
      quantity: 10,
      initialQuantity: 10,
      source: 'tetas_sendiri',
      acquisitionCostPerBird: 0,
      allocatedFeedCost: 0,
      allocatedOpsCost: 0,
      notes: '',
    },
    {
      id: 'f2',
      ownerId: 'u1',
      coopId: 'c_doc',
      breed: 'Kuntara',
      sex: 'Campuran',
      hatchDate: '2026-12-01',
      quantity: 30,
      initialQuantity: 30,
      source: 'tetas_sendiri',
      acquisitionCostPerBird: 0,
      allocatedFeedCost: 0,
      allocatedOpsCost: 0,
      notes: '',
    },
    {
      id: 'f_ind',
      ownerId: 'u1',
      coopId: 'c_ind2',
      breed: 'Sengkuni 1',
      sex: 'Betina',
      hatchDate: '2026-01-01',
      quantity: 10,
      initialQuantity: 10,
      source: 'beli_peternak',
      acquisitionCostPerBird: 50000,
      allocatedFeedCost: 0,
      allocatedOpsCost: 0,
      notes: '',
    },
  ];

  // Add feeding log: 1000g NH811 -> Rp 10.000 split 25% (f1) / 75% (f2)
  const log1 = {
    coopId: 'c_doc',
    ageGroup: '0-21' as const,
    feedType: 'New Hope 811' as const,
    gramsUsed: 1000,
    cost: 10000,
    notes: '',
  };
  const addDeltas = calculateFeedingLogsFlockDeltas([log1], coops, flocks);
  assert.equal(addDeltas.get('f1'), 2500);
  assert.equal(addDeltas.get('f2'), 7500);

  // Edit feeding log: 1000g NH811 (Rp 10.000) -> 2000g Dedak Padi (Rp 9.000)
  const editedLog = {
    coopId: 'c_doc',
    ageGroup: '0-21' as const,
    feedType: 'Dedak Padi' as const,
    gramsUsed: 2000,
    cost: 9000,
    notes: '',
  };
  const stockEditDeltas = reconcileFeedStockDeltasKg([log1], [editedLog]);
  assert.equal(stockEditDeltas.get('New Hope 811'), 1);
  assert.equal(stockEditDeltas.get('Dedak Padi'), -2);

  const costEditDeltas = reconcileFeedingLogFlockDeltas([log1], [editedLog], coops, flocks);
  // Old: f1=2500, f2=7500; New: f1=2250, f2=6750 -> net: f1=-250, f2=-750
  assert.equal(costEditDeltas.get('f1'), -250);
  assert.equal(costEditDeltas.get('f2'), -750);

  // Delete Indukan whole-colony log distributes refund across all INDUKAN coops
  const indukanLog = {
    coopId: 'c_ind1',
    ageGroup: 'Indukan' as const,
    feedType: 'New Hope 623' as const,
    gramsUsed: 1290,
    cost: 12000,
    notes: 'Seluruh koloni indukan (2x/hari)',
  };
  const stockDeleteDeltas = reconcileFeedStockDeltasKg([indukanLog], []);
  assert.equal(stockDeleteDeltas.get('New Hope 623'), 1.29);

  const costDeleteDeltas = reconcileFeedingLogFlockDeltas([indukanLog], [], coops, flocks);
  assert.equal(costDeleteDeltas.get('f_ind'), -12000);
});

test('estimateDailyFeedByCoops includes Jagung Giling for 46-90 day chickens', () => {
  const coops: Coop[] = [
    { id: 'c_umb', ownerId: 'u1', name: 'Kandang Umbaran 46-90', type: 'UMBARAN', capacity: 50, notes: '' },
  ];
  const flocks: FlockBatch[] = [
    {
      id: 'f_60d',
      ownerId: 'u1',
      coopId: 'c_umb',
      breed: 'Gatotkaca',
      sex: 'Campuran',
      hatchDate: '2026-10-10', // 60 days on 2026-12-09
      quantity: 20,
      initialQuantity: 20,
      source: 'tetas_sendiri',
      acquisitionCostPerBird: 0,
      allocatedFeedCost: 0,
      allocatedOpsCost: 0,
      notes: '',
    },
  ];
  const usage = estimateDailyFeedByCoops(coops, flocks, '2026-12-09');
  assert.equal(Number(usage['New Hope 623'].toFixed(2)), 1.29);
  assert.equal(Number(usage['Dedak Padi'].toFixed(2)), 1.2);
  assert.equal(Number(usage['Jagung Giling'].toFixed(2)), 0.6);
});

test('coop capacity limits enforce 30 (DOC), 50 (Pembesaran), and 50 (Umbaran)', () => {
  assert.equal(getCoopDefaultCapacity('DOC'), 30);
  assert.equal(getCoopMaxCapacity('DOC'), 30);
  assert.equal(getCoopDefaultCapacity('PEMBESARAN'), 50);
  assert.equal(getCoopMaxCapacity('PEMBESARAN'), 50);
  assert.equal(getCoopDefaultCapacity('UMBARAN'), 50);
  assert.equal(getCoopMaxCapacity('UMBARAN'), 50);

  assert.equal(validateCoopCapacityValue('DOC', 30), 30);
  assert.throws(() => validateCoopCapacityValue('DOC', 31), /maksimal 30 ekor/i);
  assert.throws(() => validateCoopCapacityValue('PEMBESARAN', 60), /maksimal 50 ekor/i);
  assert.throws(() => validateCoopCapacityValue('UMBARAN', 55), /maksimal 50 ekor/i);
  assert.throws(() => validateCoopCapacityValue('DOC', 10, 15), /kurang dari isi kandang/i);

  const docCoop: Coop = {
    id: 'c_doc1',
    ownerId: 'u1',
    name: 'Kandang DOC 01',
    type: 'DOC',
    capacity: 30,
    notes: '',
  };
  validateCoopPlacement(docCoop, 13, 17); // exact 30 allowed
  assert.throws(() => validateCoopPlacement(docCoop, 13, 18), /maksimal 30 ekor/i);
});

test('completing incubator period records remaining eggs as gagal menetas in notes and fertility metrics', () => {
  const seed = buildAndhikaSeedData('u1', '2026-12-11');
  // Complete Period 1 (2026-11-22): ib_p1_gk (12 eggs, 2 hatched -> 10 remaining) & ib_p1_k4 (9 eggs, 3 hatched -> 6 remaining)
  const completedBatches = seed.incubatorBatches.map((b) => {
    if (b.entryDate !== '2026-11-22') return b;
    const rem = getIncubatorBatchRemaining(b);
    return {
      ...b,
      infertileCount: b.infertileCount + rem,
      status: 'selesai' as const,
      notes: formatCompletedBatchNotes(b.notes, rem, 'Suhu mesin stabil, banyak telur bening'),
    };
  });

  const p1Gk = completedBatches.find((b) => b.id === 'ib_p1_gk')!;
  assert.equal(p1Gk.infertileCount, 10);
  assert.equal(getIncubatorBatchRemaining(p1Gk), 0);
  assert.equal(extractFailedHatchCount(p1Gk), 10);
  assert.ok(p1Gk.notes.startsWith('[Gagal menetas: 10 btr]'));
  assert.ok(p1Gk.notes.length <= 300);

  const br = getIncubatorBatchConditionBreakdown(p1Gk);
  assert.equal(br.failedHatch, 10);
  assert.equal(br.candlingInfertile, 0);
  assert.equal(br.decidedEggs, 12);

  const groups = groupIncubatorBatchesByPeriod(completedBatches, seed.incubators, '2026-12-11');
  const finishedGroup = groups.find((g) => g.entryDate === '2026-11-22')!;
  assert.equal(finishedGroup.status, 'selesai');
  assert.equal(finishedGroup.remainingEggs, 0);
  assert.equal(finishedGroup.failedHatchCount, 16);
  assert.equal(finishedGroup.hatchedTotal, 5);
  assert.equal(finishedGroup.fertilityRatePercent, 24); // 5 / 21
  assert.equal(finishedGroup.hatchRatePercent, 24);
  assert.ok(finishedGroup.completionNotes.some((n) => n.includes('Suhu mesin stabil')));
});

test('analyzeIndukanPerformance scores egg production max/belum maksimal and fertility keep/replace decisions', () => {
  const seed = buildAndhikaSeedData('u1', '2026-12-11');

  // Before completing Period 1: Indukan 1 is Sudah Maksimal, Indukan 2 is Belum Maksimal, Indukan 4 & 5 are Calon Indukan
  const initialPerf = analyzeIndukanPerformance(
    seed.coops,
    seed.flocks,
    seed.eggLogs,
    seed.incubatorBatches,
    '2026-12-11'
  );
  assert.equal(initialPerf.length, 5);

  const ind1Initial = initialPerf.find((r) => r.coop.id === 'coop_indukan_1')!;
  // 4 eggLogs + 35 unlogged incubator eggs = 39 eggs over 20 days / 4 hens = 49% HDP (>= 45%)
  assert.equal(ind1Initial.totalEggsRecorded, 39);
  assert.equal(ind1Initial.hdpPercent, 49);
  assert.equal(ind1Initial.productionStatus, 'maksimal');
  assert.equal(ind1Initial.productionLabel, 'Sudah Maksimal');
  assert.equal(ind1Initial.decisionCode, 'pertahankan');

  const ind2Initial = initialPerf.find((r) => r.coop.id === 'coop_indukan_2')!;
  // 6 eggLogs + 35 unlogged incubator eggs = 41 eggs over 20 days / 6 hens = 34% HDP (25-44%)
  assert.equal(ind2Initial.totalEggsRecorded, 41);
  assert.equal(ind2Initial.hdpPercent, 34);
  assert.equal(ind2Initial.productionStatus, 'belum_maksimal');
  assert.equal(ind2Initial.productionLabel, 'Belum Maksimal');
  assert.equal(ind2Initial.decisionCode, 'optimalkan_pakan');

  const ind3 = initialPerf.find((r) => r.coop.id === 'coop_indukan_3')!;
  assert.equal(ind3.productionStatus, 'mulai_bertelur');
  assert.equal(ind3.isRatioOverMale, true); // 2 males : 4 females = 1:2

  const ind4 = initialPerf.find((r) => r.coop.id === 'coop_indukan_4')!;
  assert.equal(ind4.productionStatus, 'calon_indukan');
  assert.equal(ind4.decisionCode, 'rawat_calon');

  // After completing Period 1 with remaining eggs marked failed to hatch:
  const completedBatches = seed.incubatorBatches.map((b) => {
    if (b.entryDate !== '2026-11-22') return b;
    const rem = getIncubatorBatchRemaining(b);
    return {
      ...b,
      infertileCount: b.infertileCount + rem,
      status: 'selesai' as const,
      notes: formatCompletedBatchNotes(b.notes, rem, 'Evaluasi fertilitas periode 1'),
    };
  });

  const postPerf = analyzeIndukanPerformance(
    seed.coops,
    seed.flocks,
    seed.eggLogs,
    completedBatches,
    '2026-12-11'
  );
  const ind1Post = postPerf.find((r) => r.coop.id === 'coop_indukan_1')!;
  // 2 hatched / 12 decided -> 17% fertility -> produksi maksimal tapi fertilitas rendah => evaluasi_pejantan
  assert.equal(ind1Post.failedHatchCount, 10);
  assert.equal(ind1Post.fertilityRatePercent, 17);
  assert.equal(ind1Post.fertilityStatus, 'rendah');
  assert.equal(ind1Post.decisionCode, 'evaluasi_pejantan');
  assert.equal(ind1Post.fertilityNotes.length, 1);

  const ind2Post = postPerf.find((r) => r.coop.id === 'coop_indukan_2')!;
  // 3 hatched / 9 decided -> 33% fertility -> belum_maksimal + fertilitas rendah => pertimbangkan_ganti
  assert.equal(ind2Post.failedHatchCount, 6);
  assert.equal(ind2Post.fertilityRatePercent, 33);
  assert.equal(ind2Post.decisionCode, 'pertimbangkan_ganti');
});

test('getDailyFeedGramsPerBirdByAge maps chicken age brackets accurately', () => {
  assert.deepEqual(getDailyFeedGramsPerBirdByAge(1), {
    gramsPerDay: 10,
    bracketLabel: '1–7 hr',
    feedPlan: 'nh811',
  });
  assert.deepEqual(getDailyFeedGramsPerBirdByAge(8), {
    gramsPerDay: 18,
    bracketLabel: '8–14 hr',
    feedPlan: 'nh811',
  });
  assert.deepEqual(getDailyFeedGramsPerBirdByAge(18), {
    gramsPerDay: 26,
    bracketLabel: '15–21 hr',
    feedPlan: 'nh811',
  });
  assert.deepEqual(getDailyFeedGramsPerBirdByAge(25), {
    gramsPerDay: 35,
    bracketLabel: '22–28 hr',
    feedPlan: 'nh811',
  });
  assert.deepEqual(getDailyFeedGramsPerBirdByAge(32), {
    gramsPerDay: 45,
    bracketLabel: '29–35 hr',
    feedPlan: 'nh811',
  });
  assert.deepEqual(getDailyFeedGramsPerBirdByAge(40), {
    gramsPerDay: 55,
    bracketLabel: '36–45 hr',
    feedPlan: 'nh811',
  });
  assert.deepEqual(getDailyFeedGramsPerBirdByAge(55), {
    gramsPerDay: 68,
    bracketLabel: '46–60 hr',
    feedPlan: 'finisher_mix',
  });
  assert.deepEqual(getDailyFeedGramsPerBirdByAge(75), {
    gramsPerDay: 82,
    bracketLabel: '61–90 hr',
    feedPlan: 'finisher_mix',
  });
  assert.deepEqual(getDailyFeedGramsPerBirdByAge(100), {
    gramsPerDay: 95,
    bracketLabel: '> 90 hr',
    feedPlan: 'finisher_mix',
  });
});

test('analyzeAllGrowerCoopsFeedStandards calculates per-coop standards by age and headcount', () => {
  const seed = buildAndhikaSeedData('u1', '2026-12-11');
  const analyses = analyzeAllGrowerCoopsFeedStandards(
    seed.coops,
    seed.flocks,
    [],
    '2026-12-11',
    '2026-12-11'
  );

  // Should exclude INDUKAN coops and list 5 grower coops DOC -> Pembesaran -> Umbaran
  assert.deepEqual(
    analyses.map((a) => a.coop.name),
    [
      'Kandang DOC 01',
      'Kandang DOC 02',
      'Kandang DOC 03',
      'Kandang Pembesaran 01',
      'Kandang Umbaran 01',
    ]
  );

  // Kandang DOC 01 has mixed ages: 8 birds at 8d (18g) + 5 birds at 1d (10g) = 194 g/day -> 97 g/session
  const doc01 = analyses[0];
  assert.equal(doc01.totalBirds, 13);
  assert.equal(doc01.minAgeDays, 1);
  assert.equal(doc01.maxAgeDays, 8);
  assert.equal(doc01.ageCohorts.length, 2);
  assert.equal(doc01.dailyStandardGrams, 194);
  assert.equal(doc01.sessionStandardGrams, 97);
  assert.deepEqual(doc01.sessionFeedBreakdown, [{ feedType: 'New Hope 811', grams: 97 }]);
  assert.equal(doc01.complianceStatus, 'belum_dicatat');

  // DOC 02: 17 birds at 12d (18g) = 306 g/day -> 153 g/session
  assert.equal(analyses[1].dailyStandardGrams, 306);
  assert.equal(analyses[1].sessionStandardGrams, 153);

  // DOC 03: 6 birds at 18d (26g) = 156 g/day -> 78 g/session
  assert.equal(analyses[2].dailyStandardGrams, 156);
  assert.equal(analyses[2].sessionStandardGrams, 78);

  // Pembesaran 01: 17 birds at 25d (35g) = 595 g/day -> 298 g/session
  assert.equal(analyses[3].dailyStandardGrams, 595);
  assert.equal(analyses[3].sessionStandardGrams, 298);

  // Umbaran 01: 17 birds at 40d (55g) = 935 g/day -> 468 g/session
  assert.equal(analyses[4].dailyStandardGrams, 935);
  assert.equal(analyses[4].sessionStandardGrams, 468);

  const summary = summarizeGrowerFeedStandards(analyses);
  assert.equal(summary.activeCoopsCount, 5);
  assert.equal(summary.totalGrowerBirds, 70);
  assert.equal(summary.totalDailyGrams, 194 + 306 + 156 + 595 + 935);
  assert.equal(summary.totalSessionGrams, 97 + 153 + 78 + 298 + 468);
  assert.equal(summary.loggedTodayCoopsCount, 0);
});

test('analyzeGrowerCoopFeedStandard handles finisher mix, compliance states, and empty coops', () => {
  const finisherCoop: Coop = {
    id: 'c_umb_fin',
    ownerId: 'u1',
    name: 'Kandang Umbaran 02',
    type: 'UMBARAN',
    capacity: 50,
    notes: '',
  };
  const emptyCoop: Coop = {
    id: 'c_doc_empty',
    ownerId: 'u1',
    name: 'Kandang DOC Kosong',
    type: 'DOC',
    capacity: 30,
    notes: '',
  };
  const flocks: FlockBatch[] = [
    {
      id: 'f_fin',
      ownerId: 'u1',
      coopId: 'c_umb_fin',
      breed: 'Gatotkaca',
      sex: 'Campuran',
      hatchDate: '2026-10-12', // 60 days on 2026-12-11 -> 68 g/bird/day
      quantity: 20,
      initialQuantity: 20,
      source: 'tetas_sendiri',
      acquisitionCostPerBird: 0,
      allocatedFeedCost: 0,
      allocatedOpsCost: 0,
      notes: '',
    },
  ];

  // Empty coop check
  const emptyAnalysis = analyzeGrowerCoopFeedStandard(
    emptyCoop,
    flocks,
    [],
    '2026-12-11',
    '2026-12-11'
  );
  assert.equal(emptyAnalysis.complianceStatus, 'kosong');
  assert.equal(emptyAnalysis.dailyStandardGrams, 0);

  // Finisher mix check (20 birds * 68g = 1360 g/day -> 680 g/session split into NH623, Dedak, Jagung)
  const finBelum = analyzeGrowerCoopFeedStandard(
    finisherCoop,
    flocks,
    [],
    '2026-12-11',
    '2026-12-11'
  );
  assert.equal(finBelum.recommendedAgeGroup, '46-90');
  assert.equal(finBelum.dailyStandardGrams, 1360);
  assert.equal(finBelum.sessionStandardGrams, 680);
  assert.equal(finBelum.sessionFeedBreakdown.length, 3);
  assert.equal(
    finBelum.sessionFeedBreakdown.reduce((s, p) => s + p.grams, 0),
    680
  );
  assert.equal(finBelum.complianceStatus, 'belum_dicatat');

  // Partial day logging -> 'kurang'
  const logsKurang: FeedingLog[] = [
    {
      id: 'fl1',
      ownerId: 'u1',
      date: '2026-12-11',
      session: 'Pagi',
      coopId: 'c_umb_fin',
      ageGroup: '46-90',
      feedType: 'New Hope 623',
      gramsUsed: 680,
      cost: 6000,
      containerNote: 'Pagi',
      notes: '',
    },
  ];
  const finKurang = analyzeGrowerCoopFeedStandard(
    finisherCoop,
    flocks,
    logsKurang,
    '2026-12-11',
    '2026-12-11'
  );
  assert.equal(finKurang.loggedMorningGrams, 680);
  assert.equal(finKurang.complianceStatus, 'kurang');

  // Full day logging -> 'sesuai'
  const logsSesuai: FeedingLog[] = [
    ...logsKurang,
    {
      id: 'fl2',
      ownerId: 'u1',
      date: '2026-12-11',
      session: 'Sore',
      coopId: 'c_umb_fin',
      ageGroup: '46-90',
      feedType: 'Dedak Padi',
      gramsUsed: 680,
      cost: 3000,
      containerNote: 'Sore',
      notes: '',
    },
  ];
  const finSesuai = analyzeGrowerCoopFeedStandard(
    finisherCoop,
    flocks,
    logsSesuai,
    '2026-12-11',
    '2026-12-11'
  );
  assert.equal(finSesuai.loggedDateGrams, 1360);
  assert.equal(finSesuai.complianceStatus, 'sesuai');
});


