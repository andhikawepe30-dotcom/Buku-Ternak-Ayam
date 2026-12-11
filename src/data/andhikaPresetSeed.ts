import {
  Coop,
  EggLog,
  FEED_DEFAULTS,
  FeedStock,
  FeedType,
  FinanceTransaction,
  FlockBatch,
  FlockMovement,
  IncubatorBatch,
  IncubatorUnit,
} from '../types/farm';
import { addDaysISO, subtractMonthsISO } from '../utils/farmCalculations';

export const ANDHIKA_PRESET_EMAIL = 'andhikawepe30@gmail.com';
export const ANDHIKA_PRESET_KEY = 'andhikawepe30_v1';
export const ANDHIKA_DEFAULT_FARM_NAME = 'Peternakan Ayam Kampung Andhika';
export const ANDHIKA_REFERENCE_DATE = '2026-12-09';

export interface FarmSeedPayload {
  presetKey: string;
  referenceDate: string;
  coops: Coop[];
  flocks: FlockBatch[];
  movements: FlockMovement[];
  feedStocks: FeedStock[];
  finances: FinanceTransaction[];
  eggLogs: EggLog[];
  incubators: IncubatorUnit[];
  incubatorBatches: IncubatorBatch[];
}

export function isAndhikaPresetEmail(email?: string | null): boolean {
  return (email ?? '').trim().toLowerCase() === ANDHIKA_PRESET_EMAIL;
}

export function buildAndhikaSeedData(
  ownerId: string,
  referenceDate: string = ANDHIKA_REFERENCE_DATE
): FarmSeedPayload {
  const coops: Coop[] = [
    {
      id: 'coop_indukan_1',
      ownerId,
      name: 'Kandang Indukan 1 Gatotkaca Pure',
      type: 'INDUKAN',
      capacity: 20,
      notes: '1 Jantan Gatotkaca + 4 Betina Gatotkaca (1 thn 4 bln)',
    },
    {
      id: 'coop_indukan_2',
      ownerId,
      name: 'Kandang Indukan 2 Sengkuni Kuntara4',
      type: 'INDUKAN',
      capacity: 20,
      notes: '1 Jantan & 1 Betina Sengkuni 1 (1 thn 2 bln) + 5 Betina Kuntara 4 (7 bln)',
    },
    {
      id: 'coop_indukan_3',
      ownerId,
      name: 'Kandang Indukan 3 Gatotkaca Sengkuni1',
      type: 'INDUKAN',
      capacity: 20,
      notes: '2 Jantan Gatotkaca + 4 Betina Sengkuni 1 (5 bln)',
    },
    {
      id: 'coop_indukan_4',
      ownerId,
      name: 'Kandang Indukan 4 Gatotkaca GoldenPermud Kuntara4',
      type: 'INDUKAN',
      capacity: 20,
      notes: '1 Jantan Gatotkaca (5 bln) + 5 Betina Golden Permud & 1 Betina Kuntara 4 (3 bln)',
    },
    {
      id: 'coop_indukan_5',
      ownerId,
      name: 'Kandang Indukan 5 GoldenPermud Sengkuni1',
      type: 'INDUKAN',
      capacity: 20,
      notes: '1 Jantan Golden Permud (3 bln) + 6 Betina Sengkuni 1 (2 bln)',
    },
    {
      id: 'coop_doc_01',
      ownerId,
      name: 'Kandang DOC 01',
      type: 'DOC',
      capacity: 50,
      notes: 'Anakan usia 5 hari (Gatotkaca 8, Kuntara 4 = 6)',
    },
    {
      id: 'coop_doc_02',
      ownerId,
      name: 'Kandang DOC 02',
      type: 'DOC',
      capacity: 50,
      notes: 'Anakan usia 9 hari (Gatotkaca 8, Kuntara 4 = 9)',
    },
    {
      id: 'coop_doc_03',
      ownerId,
      name: 'Kandang DOC 03',
      type: 'DOC',
      capacity: 50,
      notes: 'Anakan usia 15 hari (Gatotkaca 4, Kuntara 4 = 3)',
    },
    {
      id: 'coop_pembesaran_01',
      ownerId,
      name: 'Kandang Pembesaran 01',
      type: 'PEMBESARAN',
      capacity: 60,
      notes: 'Anakan usia 22 hari (Gatotkaca 17, Kuntara 4 = 9)',
    },
    {
      id: 'coop_umbaran_01',
      ownerId,
      name: 'Kandang Umbaran 01',
      type: 'UMBARAN',
      capacity: 60,
      notes: 'Anakan usia 40 hari (Sengkuni 1 = 1, Gatotkaca 10, Kuntara 4 = 6)',
    },
  ];

  // Ages relative to referenceDate (2026-12-09)
  const hatch16m = subtractMonthsISO(referenceDate, 16); // 2025-08-09 (1 tahun 4 bulan)
  const hatch14m = subtractMonthsISO(referenceDate, 14); // 2025-10-09 (1 tahun 2 bulan)
  const hatch7m = subtractMonthsISO(referenceDate, 7);   // 2026-05-09 (7 bulan)
  const hatch5m = subtractMonthsISO(referenceDate, 5);   // 2026-07-09 (5 bulan)
  const hatch3m = subtractMonthsISO(referenceDate, 3);   // 2026-09-09 (3 bulan)
  const hatch2m = subtractMonthsISO(referenceDate, 2);   // 2026-10-09 (2 bulan)

  const hatch5d = addDaysISO(referenceDate, -5);   // 2026-12-04
  const hatch9d = addDaysISO(referenceDate, -9);   // 2026-11-30
  const hatch15d = addDaysISO(referenceDate, -15); // 2026-11-24
  const hatch22d = addDaysISO(referenceDate, -22); // 2026-11-17
  const hatch40d = addDaysISO(referenceDate, -40); // 2026-10-30

  const makeFlock = (
    id: string,
    coopId: string,
    breed: FlockBatch['breed'],
    sex: FlockBatch['sex'],
    hatchDate: string,
    quantity: number,
    notes: string
  ): FlockBatch => ({
    id,
    ownerId,
    coopId,
    breed,
    sex,
    hatchDate,
    quantity,
    initialQuantity: quantity,
    source: 'tetas_sendiri',
    acquisitionCostPerBird: 0,
    allocatedFeedCost: 0,
    allocatedOpsCost: 0,
    notes,
  });

  const flocks: FlockBatch[] = [
    // Kandang Indukan 1 Gatotkaca Pure
    makeFlock('fl_ind1_j_gk', 'coop_indukan_1', 'Gatotkaca', 'Jantan', hatch16m, 1, 'Indukan 1 · Jantan usia 1 thn 4 bln'),
    makeFlock('fl_ind1_b_gk', 'coop_indukan_1', 'Gatotkaca', 'Betina', hatch16m, 4, 'Indukan 1 · Betina usia 1 thn 4 bln'),

    // Kandang Indukan 2 Sengkuni Kuntara4
    makeFlock('fl_ind2_j_s1', 'coop_indukan_2', 'Sengkuni 1', 'Jantan', hatch14m, 1, 'Indukan 2 · Jantan Sengkuni1 usia 1 thn 2 bln'),
    makeFlock('fl_ind2_b_s1', 'coop_indukan_2', 'Sengkuni 1', 'Betina', hatch14m, 1, 'Indukan 2 · Betina Sengkuni1 usia 1 thn 2 bln'),
    makeFlock('fl_ind2_b_k4', 'coop_indukan_2', 'Kuntara', 'Betina', hatch7m, 5, 'Indukan 2 · Betina Kuntara4 usia 7 bln'),

    // Kandang Indukan 3 Gatotkaca Sengkuni1
    makeFlock('fl_ind3_j_gk', 'coop_indukan_3', 'Gatotkaca', 'Jantan', hatch5m, 2, 'Indukan 3 · Jantan Gatotkaca usia 5 bln'),
    makeFlock('fl_ind3_b_s1', 'coop_indukan_3', 'Sengkuni 1', 'Betina', hatch5m, 4, 'Indukan 3 · Betina Sengkuni1 usia 5 bln'),

    // Kandang Indukan 4 Gatotkaca GoldenPermud Kuntara4
    makeFlock('fl_ind4_j_gk', 'coop_indukan_4', 'Gatotkaca', 'Jantan', hatch5m, 1, 'Indukan 4 · Jantan Gatotkaca usia 5 bln'),
    makeFlock('fl_ind4_b_gp', 'coop_indukan_4', 'Golden Permud', 'Betina', hatch3m, 5, 'Indukan 4 · Betina GoldenPermud usia 3 bln'),
    makeFlock('fl_ind4_b_k4', 'coop_indukan_4', 'Kuntara', 'Betina', hatch3m, 1, 'Indukan 4 · Betina Kuntara4 usia 3 bln'),

    // Kandang Indukan 5 GoldenPermud Sengkuni1
    makeFlock('fl_ind5_j_gp', 'coop_indukan_5', 'Golden Permud', 'Jantan', hatch3m, 1, 'Indukan 5 · Jantan GoldenPermud usia 3 bln'),
    makeFlock('fl_ind5_b_s1', 'coop_indukan_5', 'Sengkuni 1', 'Betina', hatch2m, 6, 'Indukan 5 · Betina Sengkuni1 usia 2 bln'),

    // Kandang DOC 01 (usia 5 hari)
    makeFlock('fl_doc01_gk', 'coop_doc_01', 'Gatotkaca', 'Campuran', hatch5d, 8, 'DOC 01 · Gatotkaca usia 5 hari'),
    makeFlock('fl_doc01_k4', 'coop_doc_01', 'Kuntara', 'Campuran', hatch5d, 6, 'DOC 01 · Kuntara4 usia 5 hari'),

    // Kandang DOC 02 (usia 9 hari)
    makeFlock('fl_doc02_gk', 'coop_doc_02', 'Gatotkaca', 'Campuran', hatch9d, 8, 'DOC 02 · Gatotkaca usia 9 hari'),
    makeFlock('fl_doc02_k4', 'coop_doc_02', 'Kuntara', 'Campuran', hatch9d, 9, 'DOC 02 · Kuntara4 usia 9 hari'),

    // Kandang DOC 03 (usia 15 hari)
    makeFlock('fl_doc03_gk', 'coop_doc_03', 'Gatotkaca', 'Campuran', hatch15d, 4, 'DOC 03 · Gatotkaca usia 15 hari'),
    makeFlock('fl_doc03_k4', 'coop_doc_03', 'Kuntara', 'Campuran', hatch15d, 3, 'DOC 03 · Kuntara4 usia 15 hari'),

    // Kandang Pembesaran 01 (usia 22 hari)
    makeFlock('fl_pmb01_gk', 'coop_pembesaran_01', 'Gatotkaca', 'Campuran', hatch22d, 17, 'Pembesaran 01 · Gatotkaca usia 22 hari'),
    makeFlock('fl_pmb01_k4', 'coop_pembesaran_01', 'Kuntara', 'Campuran', hatch22d, 9, 'Pembesaran 01 · Kuntara4 usia 22 hari'),

    // Kandang Umbaran 01 (usia 40 hari)
    makeFlock('fl_umb01_s1', 'coop_umbaran_01', 'Sengkuni 1', 'Campuran', hatch40d, 1, 'Umbaran 01 · Sengkuni1 usia 40 hari'),
    makeFlock('fl_umb01_gk', 'coop_umbaran_01', 'Gatotkaca', 'Campuran', hatch40d, 10, 'Umbaran 01 · Gatotkaca usia 40 hari'),
    makeFlock('fl_umb01_k4', 'coop_umbaran_01', 'Kuntara', 'Campuran', hatch40d, 6, 'Umbaran 01 · Kuntara4 usia 40 hari'),
  ];

  const movements: FlockMovement[] = flocks.map((f) => ({
    id: `mov_seed_${f.id}`,
    ownerId,
    date: referenceDate,
    type: 'tambah',
    flockId: f.id,
    fromCoopId: '',
    toCoopId: f.coopId,
    quantity: f.quantity,
    unitPrice: 0,
    reason: `Data awal ${f.notes}`.slice(0, 300),
  }));

  const stockAmounts: Record<FeedType, number> = {
    'New Hope 811': 30,
    'New Hope 623': 20,
    'Dedak Padi': 30,
    'Jagung Giling': 0,
  };

  const feedTypes: FeedType[] = ['New Hope 811', 'New Hope 623', 'Dedak Padi', 'Jagung Giling'];
  const feedStocks: FeedStock[] = feedTypes.map((ft) => ({
    id: FEED_DEFAULTS[ft].key,
    ownerId,
    feedType: ft,
    stockKg: stockAmounts[ft],
    unitPricePerKg: FEED_DEFAULTS[ft].unitPricePerKg,
    bagWeightKg: FEED_DEFAULTS[ft].bagWeightKg,
    bagPrice: FEED_DEFAULTS[ft].bagPrice,
  }));

  const finances: FinanceTransaction[] = [
    {
      id: 'tx_modal_awal_andhika',
      ownerId,
      date: referenceDate,
      kind: 'pemasukan',
      category: 'Modal Pribadi',
      subCategory: 'Modal Awal',
      description: 'Modal Uang Awal Peternakan',
      amount: 100000,
    },
  ];

  const eggLogs: EggLog[] = [
    {
      id: 'egg_20261209_ind1',
      ownerId,
      harvestDate: '2026-12-09',
      coopId: 'coop_indukan_1',
      breed: 'Gatotkaca',
      totalCollected: 2,
      damagedBroken: 0,
      eatenByRat: 0,
      badQuality: 0,
      transferredToIncubator: 0,
      soldQuantity: 0,
      notes: 'Panen 9 Des 2026 · Indukan 1 (2 telur)',
    },
    {
      id: 'egg_20261209_ind2',
      ownerId,
      harvestDate: '2026-12-09',
      coopId: 'coop_indukan_2',
      breed: 'Campuran',
      totalCollected: 3,
      damagedBroken: 0,
      eatenByRat: 0,
      badQuality: 0,
      transferredToIncubator: 0,
      soldQuantity: 0,
      notes: 'Panen 9 Des 2026 · Indukan 2 Sengkuni 1 / Kuntara 4 (3 telur)',
    },
    {
      id: 'egg_20261208_ind1',
      ownerId,
      harvestDate: '2026-12-08',
      coopId: 'coop_indukan_1',
      breed: 'Gatotkaca',
      totalCollected: 2,
      damagedBroken: 0,
      eatenByRat: 0,
      badQuality: 0,
      transferredToIncubator: 0,
      soldQuantity: 0,
      notes: 'Panen 8 Des 2026 · Indukan 1 (2 telur)',
    },
    {
      id: 'egg_20261208_ind2',
      ownerId,
      harvestDate: '2026-12-08',
      coopId: 'coop_indukan_2',
      breed: 'Campuran',
      totalCollected: 3,
      damagedBroken: 0,
      eatenByRat: 0,
      badQuality: 0,
      transferredToIncubator: 0,
      soldQuantity: 0,
      notes: 'Panen 8 Des 2026 · Indukan 2 Sengkuni 1 / Kuntara 4 (3 telur)',
    },
  ];

  const incubators: IncubatorUnit[] = [
    {
      id: 'inc_mesin_1',
      ownerId,
      name: 'Mesin Tetas 1',
      capacity: 100,
      notes: 'Kapasitas 100 telur (Periode 1–4 aktif)',
    },
  ];

  const makeIncBatch = (
    id: string,
    entryDate: string,
    sourceCoopId: string,
    breed: IncubatorBatch['breed'],
    totalEggs: number,
    notes: string,
    eggLogId: string
  ): IncubatorBatch => ({
    id,
    ownerId,
    incubatorId: 'inc_mesin_1',
    eggLogId,
    sourceCoopId,
    breed,
    entryDate,
    totalEggs,
    infertileCount: 0,
    crackedCount: 0,
    hatchedTotal: 0,
    transitLossCount: 0,
    status: 'aktif',
    notes,
  });

  const incubatorBatches: IncubatorBatch[] = [
    makeIncBatch('ib_p1_gk', '2026-11-22', 'coop_indukan_1', 'Gatotkaca', 12, 'Periode 1 (22 Nov 2026) · 12 Gatotkaca', 'hist_p1_gk'),
    makeIncBatch('ib_p1_k4', '2026-11-22', 'coop_indukan_2', 'Kuntara', 9, 'Periode 1 (22 Nov 2026) · 9 Kuntara4', 'hist_p1_k4'),
    makeIncBatch('ib_p2_gk', '2026-11-25', 'coop_indukan_1', 'Gatotkaca', 5, 'Periode 2 (25 Nov 2026) · 5 Gatotkaca', 'hist_p2_gk'),
    makeIncBatch('ib_p2_k4', '2026-11-25', 'coop_indukan_2', 'Kuntara', 5, 'Periode 2 (25 Nov 2026) · 5 Kuntara4', 'hist_p2_k4'),
    makeIncBatch('ib_p3_gk', '2026-12-02', 'coop_indukan_1', 'Gatotkaca', 9, 'Periode 3 (2 Des 2026) · 9 Gatotkaca', 'hist_p3_gk'),
    makeIncBatch('ib_p3_k4', '2026-12-02', 'coop_indukan_2', 'Kuntara', 10, 'Periode 3 (2 Des 2026) · 10 Kuntara4', 'hist_p3_k4'),
    makeIncBatch('ib_p4_gk', '2026-12-06', 'coop_indukan_1', 'Gatotkaca', 9, 'Periode 4 (6 Des 2026) · 9 Gatotkaca', 'hist_p4_gk'),
    makeIncBatch('ib_p4_k4', '2026-12-06', 'coop_indukan_2', 'Kuntara', 11, 'Periode 4 (6 Des 2026) · 11 Kuntara4', 'hist_p4_k4'),
  ];

  return {
    presetKey: ANDHIKA_PRESET_KEY,
    referenceDate,
    coops,
    flocks,
    movements,
    feedStocks,
    finances,
    eggLogs,
    incubators,
    incubatorBatches,
  };
}
