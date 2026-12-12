import test from 'node:test';
import assert from 'node:assert/strict';
import {
  ANDHIKA_PRESET_EMAIL,
  ANDHIKA_REFERENCE_DATE,
  buildAndhikaSeedData,
  isAndhikaPresetEmail,
} from './andhikaPresetSeed';
import {
  calculateAgeDays,
  formatChickenAge,
  isFlockHarvestReady,
  subtractMonthsISO,
} from '../utils/farmCalculations';
import {
  serializeCoopDoc,
  serializeEggLogDoc,
  serializeFeedingLogDoc,
  serializeFeedStockDoc,
  serializeFinanceDoc,
  serializeFlockDoc,
  serializeIncubatorBatchDoc,
  serializeIncubatorDoc,
  serializeMovementDoc,
  serializeSaleDoc,
} from '../utils/firestoreSerializers';
import { Coop, FeedingLog, SaleRecord } from '../types/farm';

const TS = { seconds: 1796803200, nanoseconds: 0 };

function assertExactKeys(obj: Record<string, unknown>, expectedKeys: string[]) {
  assert.equal('id' in obj, false, 'Serialized Firestore document must not contain "id"');
  const actual = Object.keys(obj).sort();
  const expected = [...expectedKeys].sort();
  assert.deepEqual(actual, expected);
}

test('isAndhikaPresetEmail matches target Gmail case-insensitively with trimming', () => {
  assert.equal(isAndhikaPresetEmail(ANDHIKA_PRESET_EMAIL), true);
  assert.equal(isAndhikaPresetEmail('  ANDHIKAWEPE30@GMAIL.COM '), true);
  assert.equal(isAndhikaPresetEmail('other@gmail.com'), false);
  assert.equal(isAndhikaPresetEmail(null), false);
});

test('buildAndhikaSeedData populates exact coops, indukan, anakan, feed, finance, eggs, and incubator batches', () => {
  const seed = buildAndhikaSeedData('uid_andhika', ANDHIKA_REFERENCE_DATE);

  // Coops: 10 total (5 Indukan, 3 DOC, 1 Pembesaran, 1 Umbaran)
  assert.equal(seed.coops.length, 10);
  assert.equal(seed.coops.filter((c) => c.type === 'INDUKAN').length, 5);
  assert.equal(seed.coops.filter((c) => c.type === 'DOC').length, 3);
  assert.equal(seed.coops.filter((c) => c.type === 'PEMBESARAN').length, 1);
  assert.equal(seed.coops.filter((c) => c.type === 'UMBARAN').length, 1);

  assert.equal(seed.coops.find((c) => c.id === 'coop_doc_01')?.capacity, 30);
  assert.equal(seed.coops.find((c) => c.id === 'coop_doc_02')?.capacity, 30);
  assert.equal(seed.coops.find((c) => c.id === 'coop_doc_03')?.capacity, 30);
  assert.equal(seed.coops.find((c) => c.id === 'coop_pembesaran_01')?.capacity, 50);
  assert.equal(seed.coops.find((c) => c.id === 'coop_umbaran_01')?.capacity, 50);

  assert.deepEqual(
    seed.coops.map((c) => c.name),
    [
      'Kandang Indukan 1 Gatotkaca Pure',
      'Kandang Indukan 2 Sengkuni Kuntara4',
      'Kandang Indukan 3 Gatotkaca Sengkuni1',
      'Kandang Indukan 4 Gatotkaca GoldenPermud Kuntara4',
      'Kandang Indukan 5 GoldenPermud Sengkuni1',
      'Kandang DOC 01',
      'Kandang DOC 02',
      'Kandang DOC 03',
      'Kandang Pembesaran 01',
      'Kandang Umbaran 01',
    ]
  );

  // Population totals
  const indukanCoopIds = new Set(seed.coops.filter((c) => c.type === 'INDUKAN').map((c) => c.id));
  const indukanFlocks = seed.flocks.filter((f) => indukanCoopIds.has(f.coopId));
  const anakanFlocks = seed.flocks.filter((f) => !indukanCoopIds.has(f.coopId));

  const totalIndukan = indukanFlocks.reduce((sum, f) => sum + f.quantity, 0);
  const totalAnakan = anakanFlocks.reduce((sum, f) => sum + f.quantity, 0);
  const totalBirds = seed.flocks.reduce((sum, f) => sum + f.quantity, 0);

  assert.equal(seed.flocks.length, 24);
  assert.equal(totalIndukan, 32);
  assert.equal(totalAnakan, 70);
  assert.equal(totalBirds, 102);

  // Per-coop Indukan verification (hatch dates & counts relative to 2026-12-11)
  assert.equal(subtractMonthsISO('2026-12-11', 16), '2025-08-11');
  assert.equal(subtractMonthsISO('2026-12-11', 14), '2025-10-11');
  assert.equal(subtractMonthsISO('2026-12-11', 7), '2026-05-11');
  assert.equal(subtractMonthsISO('2026-12-11', 5), '2026-07-11');
  assert.equal(subtractMonthsISO('2026-12-11', 3), '2026-09-11');
  assert.equal(subtractMonthsISO('2026-12-11', 2), '2026-10-11');

  const qtyByCoop = (coopId: string) =>
    seed.flocks.filter((f) => f.coopId === coopId).reduce((sum, f) => sum + f.quantity, 0);

  assert.equal(qtyByCoop('coop_indukan_1'), 5);  // 1 Jantan + 4 Betina Gatotkaca
  assert.equal(qtyByCoop('coop_indukan_2'), 7);  // 1 Jantan + 1 Betina Sengkuni 1 + 5 Betina Kuntara
  assert.equal(qtyByCoop('coop_indukan_3'), 6);  // 2 Jantan Gatotkaca + 4 Betina Sengkuni 1
  assert.equal(qtyByCoop('coop_indukan_4'), 7);  // 1 Jantan Gatotkaca + 5 Betina Golden Permud + 1 Betina Kuntara
  assert.equal(qtyByCoop('coop_indukan_5'), 7);  // 1 Jantan Golden Permud + 6 Betina Sengkuni 1

  // Per-coop Anakan verification (counts, dual DOC 01 age cohorts, & ages on 2026-12-11)
  assert.equal(qtyByCoop('coop_doc_01'), 13); // 4+4 (8 hari) + 2+3 (1 hari)
  assert.equal(qtyByCoop('coop_doc_02'), 17); // 8 + 9
  assert.equal(qtyByCoop('coop_doc_03'), 6);  // 4 + 2
  assert.equal(qtyByCoop('coop_pembesaran_01'), 17); // 9 + 8
  assert.equal(qtyByCoop('coop_umbaran_01'), 17); // 12 + 5

  const doc01Flocks = seed.flocks.filter((f) => f.coopId === 'coop_doc_01');
  const doc01Ages = Array.from(
    new Set(doc01Flocks.map((f) => calculateAgeDays(f.hatchDate, ANDHIKA_REFERENCE_DATE)))
  ).sort((a, b) => b - a);
  assert.deepEqual(doc01Ages, [8, 1]);
  assert.equal(calculateAgeDays(seed.flocks.find((f) => f.coopId === 'coop_doc_02')!.hatchDate, ANDHIKA_REFERENCE_DATE), 12);
  assert.equal(calculateAgeDays(seed.flocks.find((f) => f.coopId === 'coop_doc_03')!.hatchDate, ANDHIKA_REFERENCE_DATE), 18);
  assert.equal(calculateAgeDays(seed.flocks.find((f) => f.coopId === 'coop_pembesaran_01')!.hatchDate, ANDHIKA_REFERENCE_DATE), 25);
  assert.equal(calculateAgeDays(seed.flocks.find((f) => f.coopId === 'coop_umbaran_01')!.hatchDate, ANDHIKA_REFERENCE_DATE), 40);

  // Movements match initial flocks
  assert.equal(seed.movements.length, 24);
  assert.equal(seed.movements.every((m) => m.type === 'tambah'), true);

  // Feed stocks: Dedak 30, NH 811 30, NH 623 20, Jagung 0
  const stockMap = new Map(seed.feedStocks.map((s) => [s.feedType, s.stockKg]));
  assert.equal(stockMap.get('New Hope 811'), 30);
  assert.equal(stockMap.get('New Hope 623'), 20);
  assert.equal(stockMap.get('Dedak Padi'), 30);
  assert.equal(stockMap.get('Jagung Giling'), 0);

  // Finance modal: Rp 100.000
  assert.equal(seed.finances.length, 1);
  assert.equal(seed.finances[0].kind, 'pemasukan');
  assert.equal(seed.finances[0].category, 'Modal Pribadi');
  assert.equal(seed.finances[0].amount, 100000);

  // Eggs: 8 Des 2026 = 5 eggs (2 + 3), 9 Des 2026 = 5 eggs (2 + 3)
  assert.equal(seed.eggLogs.length, 4);
  const dec8Eggs = seed.eggLogs.filter((e) => e.harvestDate === '2026-12-08').reduce((s, e) => s + e.totalCollected, 0);
  const dec9Eggs = seed.eggLogs.filter((e) => e.harvestDate === '2026-12-09').reduce((s, e) => s + e.totalCollected, 0);
  assert.equal(dec8Eggs, 5);
  assert.equal(dec9Eggs, 5);

  // Incubator unit & 8 batches (Periode 1 has 5 hatched -> 16 remaining; total 65 active eggs remaining)
  assert.equal(seed.incubators.length, 1);
  assert.equal(seed.incubators[0].name, 'Mesin Tetas 1');
  assert.equal(seed.incubators[0].capacity, 100);
  assert.equal(seed.incubatorBatches.length, 8);
  const totalIncubating = seed.incubatorBatches.reduce((s, b) => s + b.totalEggs, 0);
  const totalHatched = seed.incubatorBatches.reduce((s, b) => s + b.hatchedTotal, 0);
  assert.equal(totalIncubating, 70);
  assert.equal(totalHatched, 5);

  const byDate = (d: string) =>
    seed.incubatorBatches.filter((b) => b.entryDate === d).reduce((s, b) => s + b.totalEggs, 0);
  assert.equal(byDate('2026-11-22'), 21); // 12 + 9
  assert.equal(byDate('2026-11-25'), 10); // 5 + 5
  assert.equal(byDate('2026-12-02'), 19); // 9 + 10
  assert.equal(byDate('2026-12-06'), 20); // 9 + 11
});

test('firestoreSerializers emit exact firestore.rules keys and omit id across all entity types', () => {
  const seed = buildAndhikaSeedData('uid_andhika', ANDHIKA_REFERENCE_DATE);

  for (const coop of seed.coops) {
    assertExactKeys(serializeCoopDoc(coop, 'uid_andhika', TS, TS), [
      'ownerId', 'name', 'type', 'capacity', 'notes', 'createdAt', 'updatedAt',
    ]);
  }

  for (const flock of seed.flocks) {
    assertExactKeys(serializeFlockDoc(flock, 'uid_andhika', TS, TS), [
      'ownerId', 'coopId', 'breed', 'sex', 'hatchDate', 'quantity',
      'initialQuantity', 'source', 'acquisitionCostPerBird',
      'allocatedFeedCost', 'allocatedOpsCost', 'notes', 'createdAt', 'updatedAt',
    ]);
  }

  for (const mov of seed.movements) {
    assertExactKeys(serializeMovementDoc(mov, 'uid_andhika', TS), [
      'ownerId', 'date', 'type', 'flockId', 'fromCoopId', 'toCoopId',
      'quantity', 'unitPrice', 'reason', 'createdAt',
    ]);
  }

  for (const egg of seed.eggLogs) {
    assertExactKeys(serializeEggLogDoc(egg, 'uid_andhika', TS, TS), [
      'ownerId', 'harvestDate', 'coopId', 'breed', 'totalCollected',
      'damagedBroken', 'eatenByRat', 'badQuality', 'transferredToIncubator',
      'soldQuantity', 'notes', 'createdAt', 'updatedAt',
    ]);
  }

  for (const unit of seed.incubators) {
    assertExactKeys(serializeIncubatorDoc(unit, 'uid_andhika', TS, TS), [
      'ownerId', 'name', 'capacity', 'notes', 'createdAt', 'updatedAt',
    ]);
  }

  for (const batch of seed.incubatorBatches) {
    assertExactKeys(serializeIncubatorBatchDoc(batch, 'uid_andhika', TS, TS), [
      'ownerId', 'incubatorId', 'eggLogId', 'sourceCoopId', 'breed',
      'entryDate', 'totalEggs', 'infertileCount', 'crackedCount',
      'hatchedTotal', 'transitLossCount', 'status', 'notes', 'createdAt', 'updatedAt',
    ]);
  }

  for (const stock of seed.feedStocks) {
    assertExactKeys(serializeFeedStockDoc(stock, 'uid_andhika', TS), [
      'ownerId', 'feedType', 'stockKg', 'unitPricePerKg', 'bagWeightKg', 'bagPrice', 'updatedAt',
    ]);
  }

  for (const tx of seed.finances) {
    assertExactKeys(serializeFinanceDoc(tx, 'uid_andhika', TS), [
      'ownerId', 'date', 'kind', 'category', 'subCategory', 'description', 'amount', 'createdAt',
    ]);
  }

  const sampleFeeding: FeedingLog = {
    id: 'feed_1',
    ownerId: 'uid_andhika',
    date: '2026-12-09',
    session: 'Pagi',
    coopId: 'coop_doc_01',
    ageGroup: '0-21',
    feedType: 'New Hope 811',
    gramsUsed: 150,
    cost: 1455,
    containerNote: '1 cepuk kecil',
    notes: '',
  };
  assertExactKeys(serializeFeedingLogDoc(sampleFeeding, 'uid_andhika', TS), [
    'ownerId', 'date', 'session', 'coopId', 'ageGroup', 'feedType',
    'gramsUsed', 'cost', 'containerNote', 'notes', 'createdAt',
  ]);

  const sampleSale: SaleRecord = {
    id: 'sale_1',
    ownerId: 'uid_andhika',
    date: '2026-12-09',
    category: 'Telur',
    ageBracket: 'Telur Konsumsi',
    quantity: 5,
    weightKg: 0,
    unitPrice: 2500,
    totalAmount: 12500,
    buyer: 'Pelanggan',
    addedToModal: true,
    notes: '',
  };
  assertExactKeys(serializeSaleDoc(sampleSale, 'uid_andhika', TS), [
    'ownerId', 'date', 'category', 'ageBracket', 'quantity', 'weightKg',
    'unitPrice', 'totalAmount', 'buyer', 'addedToModal', 'notes', 'createdAt',
  ]);
});

test('isFlockHarvestReady excludes INDUKAN coops and formatChickenAge formats days, months, and years', () => {
  const seed = buildAndhikaSeedData('uid_andhika', ANDHIKA_REFERENCE_DATE);

  const readyBirds = seed.flocks
    .filter((f) => isFlockHarvestReady(f, seed.coops, ANDHIKA_REFERENCE_DATE))
    .reduce((sum, f) => sum + f.quantity, 0);
  assert.equal(readyBirds, 0);

  const panenCoop: Coop = {
    id: 'coop_panen_test',
    ownerId: 'uid_andhika',
    name: 'Kandang Panen 01',
    type: 'PANEN',
    capacity: 50,
    notes: '',
  };
  const panenFlock = {
    ...seed.flocks[0],
    coopId: panenCoop.id,
    hatchDate: '2026-08-31', // 100 days on 2026-12-09
  };
  assert.equal(isFlockHarvestReady(panenFlock, [panenCoop], ANDHIKA_REFERENCE_DATE), true);

  assert.equal(formatChickenAge(15), '15 hr');
  assert.equal(formatChickenAge(92), '3 bln');
  assert.equal(formatChickenAge(365), '1 thn');
  assert.equal(formatChickenAge(487), '1 thn 4 bln');
});
