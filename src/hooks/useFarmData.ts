import { useCallback, useEffect, useRef, useState } from 'react';
import {
  DocumentReference,
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  waitForPendingWrites,
  where,
  writeBatch,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../firebase';
import {
  BreedType,
  Coop,
  CoopType,
  DEFAULT_PRICE_REFERENCES,
  EggBreedType,
  EggLog,
  FEED_DEFAULTS,
  FeedAgeGroup,
  FeedingLog,
  FeedSession,
  FeedStock,
  FeedType,
  FarmProfile,
  FinanceKind,
  FinanceTransaction,
  FlockBatch,
  FlockMovement,
  FlockSource,
  IncubatorBatch,
  IncubatorUnit,
  PriceReference,
  SaleCategory,
  SaleRecord,
  SexType,
} from '../types/farm';
import { ParsedExcelImport } from '../utils/excelService';
import {
  appendOriginCoopToNotes,
  calculateFeedingLogsFlockDeltas,
  extractOriginCoopName,
  extractReadableError,
  formatCompletedBatchNotes,
  getCoopLiveOccupancy,
  getIncubatorBatchRemaining,
  getTodayISO,
  reconcileFeedStockDeltasKg,
  reconcileFeedingLogFlockDeltas,
  validateCoopCapacityValue,
  validateCoopPlacement,
} from '../utils/farmCalculations';
import {
  serializeCoopDoc,
  serializeEggLogDoc,
  serializeFeedStockDoc,
  serializeFeedingLogDoc,
  serializeFinanceDoc,
  serializeFlockDoc,
  serializeIncubatorBatchDoc,
  serializeIncubatorDoc,
  serializeMovementDoc,
  serializeSaleDoc,
} from '../utils/firestoreSerializers';
import {
  ANDHIKA_PRESET_KEY,
  FarmSeedPayload,
  buildAndhikaSeedData,
  isAndhikaPresetEmail,
} from '../data/andhikaPresetSeed';

function makeId(prefix: string): string {
  const rand = Math.random().toString(36).slice(2, 8);
  return `${prefix}_${Date.now()}_${rand}`;
}

function emptyFeedStocks(ownerId: string): FeedStock[] {
  const types: FeedType[] = ['New Hope 811', 'New Hope 623', 'Dedak Padi', 'Jagung Giling'];
  return types.map((t) => ({
    id: FEED_DEFAULTS[t].key,
    ownerId,
    feedType: t,
    stockKg: 0,
    unitPricePerKg: FEED_DEFAULTS[t].unitPricePerKg,
    bagWeightKg: FEED_DEFAULTS[t].bagWeightKg,
    bagPrice: FEED_DEFAULTS[t].bagPrice,
  }));
}

type BatchWriteOp =
  | {
      type: 'set' | 'update';
      ref: DocumentReference;
      data: Record<string, unknown>;
    }
  | {
      type: 'delete';
      ref: DocumentReference;
    };

async function commitOpsInChunks(ops: BatchWriteOp[], chunkSize = 400): Promise<void> {
  for (let i = 0; i < ops.length; i += chunkSize) {
    const slice = ops.slice(i, i + chunkSize);
    const wb = writeBatch(db);
    for (const op of slice) {
      if (op.type === 'set') {
        wb.set(op.ref, op.data);
      } else if (op.type === 'update') {
        wb.update(op.ref, op.data);
      } else {
        wb.delete(op.ref);
      }
    }
    await wb.commit();
  }
}

export interface FarmDataState {
  loading: boolean;
  seeding: boolean;
  syncError: string | null;
  lastSavedAt: string | null;
  coops: Coop[];
  flocks: FlockBatch[];
  movements: FlockMovement[];
  eggLogs: EggLog[];
  incubators: IncubatorUnit[];
  incubatorBatches: IncubatorBatch[];
  feedingLogs: FeedingLog[];
  feedStocks: FeedStock[];
  finances: FinanceTransaction[];
  sales: SaleRecord[];
  priceReferences: PriceReference[];
}

function initialState(
  ownerId: string,
  isSandbox: boolean,
  sandboxSeed: FarmSeedPayload | null
): FarmDataState {
  if (isSandbox && sandboxSeed) {
    return {
      loading: false,
      seeding: false,
      syncError: null,
      lastSavedAt: null,
      coops: sandboxSeed.coops,
      flocks: sandboxSeed.flocks,
      movements: sandboxSeed.movements,
      eggLogs: sandboxSeed.eggLogs,
      incubators: sandboxSeed.incubators,
      incubatorBatches: sandboxSeed.incubatorBatches,
      feedingLogs: [],
      feedStocks: sandboxSeed.feedStocks,
      finances: sandboxSeed.finances,
      sales: [],
      priceReferences: DEFAULT_PRICE_REFERENCES,
    };
  }
  return {
    loading: !isSandbox,
    seeding: false,
    syncError: null,
    lastSavedAt: null,
    coops: [],
    flocks: [],
    movements: [],
    eggLogs: [],
    incubators: [],
    incubatorBatches: [],
    feedingLogs: [],
    feedStocks: emptyFeedStocks(ownerId),
    finances: [],
    sales: [],
    priceReferences: DEFAULT_PRICE_REFERENCES,
  };
}

export function useFarmData(
  userId: string | null,
  userEmail: string | null,
  isSandbox: boolean,
  sandboxSeed: FarmSeedPayload | null = null
) {
  const effectiveOwner = userId ?? (isSandbox ? 'sandbox_user' : '');
  const [state, setState] = useState<FarmDataState>(() =>
    initialState(effectiveOwner, isSandbox, sandboxSeed)
  );

  // Track which UID has already been checked for auto-seeding in this session
  const checkedSeedUidRef = useRef<string | null>(null);

  useEffect(() => {
    if (isSandbox) {
      setState(initialState('sandbox_user', true, sandboxSeed));
      return;
    }
    if (!userId) {
      checkedSeedUidRef.current = null;
      setState(initialState('', false, null));
      return;
    }

    setState((prev) => ({ ...prev, loading: true, syncError: null }));
    const settled = new Set<string>();
    const colErrors = new Map<string, string>();
    const totalCollections = 11;
    const markSettled = (colName: string) => {
      settled.add(colName);
      return settled.size < totalCollections;
    };
    const nextSyncError = () => {
      const first = colErrors.values().next();
      return first.done ? null : first.value;
    };

    const subscribeCol = <T extends { id: string }>(
      colName: string,
      onData: (items: T[], stillLoading: boolean, syncError: string | null) => void
    ) => {
      const path = `farms/${userId}/${colName}`;
      const q = query(
        collection(db, path),
        where('ownerId', '==', userId),
        limit(500)
      );
      return onSnapshot(
        q,
        (snap) => {
          colErrors.delete(colName);
          const items = snap.docs.map((d) => ({ ...(d.data() as Omit<T, 'id'>), id: d.id } as T));
          const stillLoading = markSettled(colName);
          onData(items, stillLoading, nextSyncError());
        },
        (error) => {
          console.error(`Firestore sync error (${path}):`, error);
          const stillLoading = markSettled(colName);
          colErrors.set(
            colName,
            extractReadableError(
              error,
              'Gagal menyinkronkan data dari database. Periksa koneksi internet atau akses akun Anda.'
            )
          );
          setState((s) => ({
            ...s,
            loading: stillLoading,
            syncError: nextSyncError(),
          }));
        }
      );
    };

    const unsubs = [
      subscribeCol<Coop>('coops', (coops, loading, syncError) =>
        setState((s) => ({ ...s, coops, loading, syncError }))
      ),
      subscribeCol<FlockBatch>('flocks', (flocks, loading, syncError) =>
        setState((s) => ({ ...s, flocks, loading, syncError }))
      ),
      subscribeCol<FlockMovement>('movements', (movements, loading, syncError) =>
        setState((s) => ({ ...s, movements, loading, syncError }))
      ),
      subscribeCol<EggLog>('eggLogs', (eggLogs, loading, syncError) =>
        setState((s) => ({ ...s, eggLogs, loading, syncError }))
      ),
      subscribeCol<IncubatorUnit>('incubators', (incubators, loading, syncError) =>
        setState((s) => ({ ...s, incubators, loading, syncError }))
      ),
      subscribeCol<IncubatorBatch>('incubatorBatches', (incubatorBatches, loading, syncError) =>
        setState((s) => ({ ...s, incubatorBatches, loading, syncError }))
      ),
      subscribeCol<FeedingLog>('feedingLogs', (feedingLogs, loading, syncError) =>
        setState((s) => ({ ...s, feedingLogs, loading, syncError }))
      ),
      subscribeCol<FeedStock>('feedStocks', (docs, loading, syncError) =>
        setState((s) => {
          const merged = emptyFeedStocks(userId).map((def) => {
            const found = docs.find((d) => d.id === def.id || d.feedType === def.feedType);
            return found ?? def;
          });
          return { ...s, feedStocks: merged, loading, syncError };
        })
      ),
      subscribeCol<FinanceTransaction>('finances', (finances, loading, syncError) =>
        setState((s) => ({ ...s, finances, loading, syncError }))
      ),
      subscribeCol<SaleRecord>('sales', (sales, loading, syncError) =>
        setState((s) => ({ ...s, sales, loading, syncError }))
      ),
      subscribeCol<{ id: string; references?: PriceReference[] }>('settings', (docs, loading, syncError) => {
        const refDoc = docs.find((d) => d.id === 'priceReferences');
        setState((s) => ({
          ...s,
          loading,
          syncError,
          priceReferences:
            refDoc && Array.isArray(refDoc.references) && refDoc.references.length > 0
              ? refDoc.references
              : s.priceReferences,
        }));
      }),
    ];

    return () => {
      unsubs.forEach((u) => u());
    };
  }, [userId, isSandbox, sandboxSeed]);

  // Idempotent one-time seeding for preset user (andhikawepe30@gmail.com)
  useEffect(() => {
    if (isSandbox || !userId || !isAndhikaPresetEmail(userEmail)) return;
    if (checkedSeedUidRef.current === userId) return;
    checkedSeedUidRef.current = userId;

    let cancelled = false;
    let finished = false;
    const runSeed = async () => {
      const seedMetaPath = `farms/${userId}/settings/seedMeta`;
      try {
        const metaSnap = await getDoc(doc(db, seedMetaPath));
        if (cancelled) return;
        const currentPresetKey = metaSnap.exists() ? metaSnap.data()?.presetKey : null;
        if (currentPresetKey === ANDHIKA_PRESET_KEY) {
          finished = true;
          return;
        }

        setState((s) => ({ ...s, seeding: true }));

        if (metaSnap.exists()) {
          const collectionsToReplace = [
            'coops',
            'flocks',
            'movements',
            'eggLogs',
            'incubators',
            'incubatorBatches',
            'feedingLogs',
            'feedStocks',
            'finances',
            'sales',
          ];
          const deleteOps: BatchWriteOp[] = [];
          for (const colName of collectionsToReplace) {
            const snap = await getDocs(
              query(
                collection(db, `farms/${userId}/${colName}`),
                where('ownerId', '==', userId),
                limit(500)
              )
            );
            for (const d of snap.docs) {
              deleteOps.push({ type: 'delete', ref: d.ref });
            }
          }
          deleteOps.push({ type: 'delete', ref: doc(db, seedMetaPath) });
          if (cancelled) return;
          if (deleteOps.length > 0) {
            await commitOpsInChunks(deleteOps);
          }
        }
        if (cancelled) return;
        const seed = buildAndhikaSeedData(userId);
        const nowTs = serverTimestamp();

        const ops: BatchWriteOp[] = [];
        for (const c of seed.coops) {
          ops.push({
            type: 'set',
            ref: doc(db, `farms/${userId}/coops/${c.id}`),
            data: serializeCoopDoc(c, userId, nowTs, nowTs),
          });
        }
        for (const f of seed.flocks) {
          ops.push({
            type: 'set',
            ref: doc(db, `farms/${userId}/flocks/${f.id}`),
            data: serializeFlockDoc(f, userId, nowTs, nowTs),
          });
        }
        for (const m of seed.movements) {
          ops.push({
            type: 'set',
            ref: doc(db, `farms/${userId}/movements/${m.id}`),
            data: serializeMovementDoc(m, userId, nowTs),
          });
        }
        for (const st of seed.feedStocks) {
          ops.push({
            type: 'set',
            ref: doc(db, `farms/${userId}/feedStocks/${st.id}`),
            data: serializeFeedStockDoc(st, userId, nowTs),
          });
        }
        for (const tx of seed.finances) {
          ops.push({
            type: 'set',
            ref: doc(db, `farms/${userId}/finances/${tx.id}`),
            data: serializeFinanceDoc(tx, userId, nowTs),
          });
        }
        for (const eg of seed.eggLogs) {
          ops.push({
            type: 'set',
            ref: doc(db, `farms/${userId}/eggLogs/${eg.id}`),
            data: serializeEggLogDoc(eg, userId, nowTs, nowTs),
          });
        }
        for (const inc of seed.incubators) {
          ops.push({
            type: 'set',
            ref: doc(db, `farms/${userId}/incubators/${inc.id}`),
            data: serializeIncubatorDoc(inc, userId, nowTs, nowTs),
          });
        }
        for (const ib of seed.incubatorBatches) {
          ops.push({
            type: 'set',
            ref: doc(db, `farms/${userId}/incubatorBatches/${ib.id}`),
            data: serializeIncubatorBatchDoc(ib, userId, nowTs, nowTs),
          });
        }
        ops.push({
          type: 'set',
          ref: doc(db, seedMetaPath),
          data: {
            ownerId: userId,
            presetKey: seed.presetKey,
            updatedAt: nowTs,
          },
        });

        await commitOpsInChunks(ops);
        finished = true;
      } catch (e) {
        console.error('Seed error:', e);
        if (!cancelled) {
          checkedSeedUidRef.current = null;
          setState((s) => ({
            ...s,
            syncError: extractReadableError(
              e,
              'Gagal menyiapkan data awal peternakan di database.'
            ),
          }));
        }
      } finally {
        if (!cancelled) {
          setState((s) => ({ ...s, seeding: false }));
        }
      }
    };

    void runSeed();
    return () => {
      cancelled = true;
      if (!finished && checkedSeedUidRef.current === userId) {
        checkedSeedUidRef.current = null;
      }
    };
  }, [userId, userEmail, isSandbox]);

  const addCoop = useCallback(
    async (input: { name: string; type: CoopType; capacity: number; notes: string }) => {
      const nextName = input.name.trim().slice(0, 80);
      if (!nextName) throw new Error('Nama kandang wajib diisi.');
      const validatedCap = validateCoopCapacityValue(input.type, input.capacity);
      const id = makeId('coop');
      const coop: Coop = {
        id,
        ownerId: effectiveOwner,
        name: nextName,
        type: input.type,
        capacity: validatedCap,
        notes: input.notes.trim().slice(0, 300),
      };
      if (isSandbox) {
        setState((s) => ({ ...s, coops: [...s.coops, coop] }));
        return coop;
      }
      if (!userId) throw new Error('Sesi pengguna tidak aktif.');
      const path = `farms/${userId}/coops/${id}`;
      try {
        const nowTs = serverTimestamp();
        await setDoc(doc(db, path), serializeCoopDoc(coop, userId, nowTs, nowTs));
      } catch (e) {
        handleFirestoreError(e, OperationType.CREATE, path);
      }
      return coop;
    },
    [effectiveOwner, isSandbox, userId]
  );

  const deleteCoop = useCallback(
    async (coopId: string) => {
      if (isSandbox) {
        setState((s) => ({ ...s, coops: s.coops.filter((c) => c.id !== coopId) }));
        return;
      }
      if (!userId) throw new Error('Sesi pengguna tidak aktif.');
      const path = `farms/${userId}/coops/${coopId}`;
      try {
        await deleteDoc(doc(db, path));
      } catch (e) {
        handleFirestoreError(e, OperationType.DELETE, path);
      }
    },
    [isSandbox, userId]
  );

  const updateCoop = useCallback(
    async (input: {
      coopId: string;
      name: string;
      type: CoopType;
      capacity: number;
      notes: string;
    }) => {
      const nextName = input.name.trim().slice(0, 80);
      if (!nextName) throw new Error('Nama kandang wajib diisi.');
      const currentOccupancy = getCoopLiveOccupancy(input.coopId, state.flocks);
      const nextCap = validateCoopCapacityValue(input.type, input.capacity, currentOccupancy);
      const nextNotes = input.notes.trim().slice(0, 300);

      if (isSandbox) {
        setState((s) => ({
          ...s,
          coops: s.coops.map((c) =>
            c.id === input.coopId
              ? { ...c, name: nextName, type: input.type, capacity: nextCap, notes: nextNotes }
              : c
          ),
        }));
        return;
      }
      if (!userId) throw new Error('Sesi pengguna tidak aktif.');
      const path = `farms/${userId}/coops/${input.coopId}`;
      try {
        await updateDoc(doc(db, path), {
          name: nextName,
          type: input.type,
          capacity: nextCap,
          notes: nextNotes,
          updatedAt: serverTimestamp(),
        });
      } catch (e) {
        handleFirestoreError(e, OperationType.UPDATE, path);
      }
    },
    [isSandbox, state.flocks, userId]
  );

  const addFlockBatch = useCallback(
    async (input: {
      coopId: string;
      breed: BreedType;
      sex: SexType;
      hatchDate: string;
      quantity: number;
      source: FlockSource;
      acquisitionCostPerBird: number;
      notes: string;
      recordFinanceExpense?: boolean;
    }) => {
      const id = makeId('flock');
      const qty = Math.max(1, Math.round(input.quantity));
      const targetCoop = state.coops.find((c) => c.id === input.coopId);
      if (!targetCoop) throw new Error('Kandang tujuan tidak ditemukan.');
      validateCoopPlacement(targetCoop, getCoopLiveOccupancy(targetCoop.id, state.flocks), qty);
      const costPerBird = Math.max(0, input.acquisitionCostPerBird);
      const batch: FlockBatch = {
        id,
        ownerId: effectiveOwner,
        coopId: input.coopId,
        breed: input.breed,
        sex: input.sex,
        hatchDate: input.hatchDate,
        quantity: qty,
        initialQuantity: qty,
        source: input.source,
        acquisitionCostPerBird: costPerBird,
        allocatedFeedCost: 0,
        allocatedOpsCost: 0,
        notes: input.notes.trim().slice(0, 300),
      };

      const moveId = makeId('mov');
      const movement: FlockMovement = {
        id: moveId,
        ownerId: effectiveOwner,
        date: getTodayISO(),
        type: 'tambah',
        flockId: id,
        fromCoopId: '',
        toCoopId: input.coopId,
        quantity: qty,
        unitPrice: costPerBird,
        reason:
          input.source === 'beli_peternak'
            ? `Beli dari peternak lain (${input.breed})`
            : `Tambah kelompok (${input.breed})`,
      };

      const totalBuy = Math.round(qty * costPerBird);
      const shouldFinance = Boolean(input.recordFinanceExpense && totalBuy > 0);
      const txId = makeId('tx');
      const tx: FinanceTransaction | null = shouldFinance
        ? {
            id: txId,
            ownerId: effectiveOwner,
            date: getTodayISO(),
            kind: 'pengeluaran',
            category: 'Pembelian Ayam / DOC',
            subCategory: input.breed,
            description: `Beli ${qty} ekor ${input.breed} (${input.sex})`,
            amount: totalBuy,
          }
        : null;

      if (isSandbox) {
        setState((s) => ({
          ...s,
          flocks: [...s.flocks, batch],
          movements: [movement, ...s.movements],
          finances: tx ? [tx, ...s.finances] : s.finances,
        }));
        return batch;
      }

      if (!userId) throw new Error('Sesi pengguna tidak aktif.');
      try {
        const nowTs = serverTimestamp();
        const ops: BatchWriteOp[] = [
          {
            type: 'set',
            ref: doc(db, `farms/${userId}/flocks/${id}`),
            data: serializeFlockDoc(batch, userId, nowTs, nowTs),
          },
          {
            type: 'set',
            ref: doc(db, `farms/${userId}/movements/${moveId}`),
            data: serializeMovementDoc(movement, userId, nowTs),
          },
        ];
        if (tx) {
          ops.push({
            type: 'set',
            ref: doc(db, `farms/${userId}/finances/${txId}`),
            data: serializeFinanceDoc(tx, userId, nowTs),
          });
        }
        await commitOpsInChunks(ops);
      } catch (e) {
        handleFirestoreError(e, OperationType.WRITE, `farms/${userId}/flocks`);
      }
      return batch;
    },
    [effectiveOwner, isSandbox, state.coops, state.flocks, userId]
  );

  const moveFlockBirds = useCallback(
    async (input: {
      flock: FlockBatch;
      targetCoopId: string;
      quantity: number;
      date: string;
      reason: string;
    }) => {
      if (input.targetCoopId === input.flock.coopId) {
        throw new Error('Kandang tujuan harus berbeda dari kandang asal.');
      }
      const moveQty = Math.min(input.flock.quantity, Math.max(1, Math.round(input.quantity)));
      const targetCoop = state.coops.find((c) => c.id === input.targetCoopId);
      if (!targetCoop) throw new Error('Kandang tujuan tidak ditemukan.');
      validateCoopPlacement(targetCoop, getCoopLiveOccupancy(targetCoop.id, state.flocks), moveQty);
      const remainingQty = input.flock.quantity - moveQty;
      const ratio = input.flock.quantity > 0 ? moveQty / input.flock.quantity : 1;
      const movedFeedCost = Math.round(input.flock.allocatedFeedCost * ratio);
      const movedOpsCost = Math.round(input.flock.allocatedOpsCost * ratio);
      const remainFeedCost = Math.max(0, input.flock.allocatedFeedCost - movedFeedCost);
      const remainOpsCost = Math.max(0, input.flock.allocatedOpsCost - movedOpsCost);

      const fromCoop = state.coops.find((c) => c.id === input.flock.coopId);
      const originCoopName =
        fromCoop?.name || extractOriginCoopName(input.flock.notes) || '';
      const updatedNotes = originCoopName
        ? appendOriginCoopToNotes(input.flock.notes, originCoopName)
        : input.flock.notes;

      const moveId = makeId('mov');
      const movement: FlockMovement = {
        id: moveId,
        ownerId: effectiveOwner,
        date: input.date,
        type: 'pindah',
        flockId: input.flock.id,
        fromCoopId: input.flock.coopId,
        toCoopId: input.targetCoopId,
        quantity: moveQty,
        unitPrice: 0,
        reason: input.reason.trim().slice(0, 300) || 'Pindah kandang',
      };

      if (remainingQty === 0) {
        if (isSandbox) {
          setState((s) => ({
            ...s,
            flocks: s.flocks.map((f) =>
              f.id === input.flock.id
                ? { ...f, coopId: input.targetCoopId, notes: updatedNotes }
                : f
            ),
            movements: [movement, ...s.movements],
          }));
          return;
        }
        if (!userId) throw new Error('Sesi pengguna tidak aktif.');
        try {
          const nowTs = serverTimestamp();
          await commitOpsInChunks([
            {
              type: 'update',
              ref: doc(db, `farms/${userId}/flocks/${input.flock.id}`),
              data: {
                coopId: input.targetCoopId,
                notes: updatedNotes,
                updatedAt: nowTs,
              },
            },
            {
              type: 'set',
              ref: doc(db, `farms/${userId}/movements/${moveId}`),
              data: serializeMovementDoc(movement, userId, nowTs),
            },
          ]);
        } catch (e) {
          handleFirestoreError(e, OperationType.UPDATE, `farms/${userId}/flocks/${input.flock.id}`);
        }
        return;
      }

      // Split batch preserving original hatchDate & origin coop note
      const newFlockId = makeId('flock');
      const newBatch: FlockBatch = {
        id: newFlockId,
        ownerId: effectiveOwner,
        coopId: input.targetCoopId,
        breed: input.flock.breed,
        sex: input.flock.sex,
        hatchDate: input.flock.hatchDate,
        quantity: moveQty,
        initialQuantity: moveQty,
        source: 'pindah_kandang',
        acquisitionCostPerBird: input.flock.acquisitionCostPerBird,
        allocatedFeedCost: movedFeedCost,
        allocatedOpsCost: movedOpsCost,
        notes: updatedNotes,
      };

      if (isSandbox) {
        setState((s) => ({
          ...s,
          flocks: [
            ...s.flocks.map((f) =>
              f.id === input.flock.id
                ? {
                    ...f,
                    quantity: remainingQty,
                    allocatedFeedCost: remainFeedCost,
                    allocatedOpsCost: remainOpsCost,
                  }
                : f
            ),
            newBatch,
          ],
          movements: [movement, ...s.movements],
        }));
        return;
      }

      if (!userId) throw new Error('Sesi pengguna tidak aktif.');
      try {
        const nowTs = serverTimestamp();
        await commitOpsInChunks([
          {
            type: 'update',
            ref: doc(db, `farms/${userId}/flocks/${input.flock.id}`),
            data: {
              quantity: remainingQty,
              allocatedFeedCost: remainFeedCost,
              allocatedOpsCost: remainOpsCost,
              updatedAt: nowTs,
            },
          },
          {
            type: 'set',
            ref: doc(db, `farms/${userId}/flocks/${newFlockId}`),
            data: serializeFlockDoc(newBatch, userId, nowTs, nowTs),
          },
          {
            type: 'set',
            ref: doc(db, `farms/${userId}/movements/${moveId}`),
            data: serializeMovementDoc(movement, userId, nowTs),
          },
        ]);
      } catch (e) {
        handleFirestoreError(e, OperationType.WRITE, `farms/${userId}/flocks`);
      }
    },
    [effectiveOwner, isSandbox, state.coops, state.flocks, userId]
  );

  const recordFlockMortality = useCallback(
    async (input: { flock: FlockBatch; quantity: number; date: string; reason: string }) => {
      const deadQty = Math.min(input.flock.quantity, Math.max(1, Math.round(input.quantity)));
      const newQty = input.flock.quantity - deadQty;
      const moveId = makeId('mov');
      const movement: FlockMovement = {
        id: moveId,
        ownerId: effectiveOwner,
        date: input.date,
        type: 'mati',
        flockId: input.flock.id,
        fromCoopId: input.flock.coopId,
        toCoopId: '',
        quantity: deadQty,
        unitPrice: 0,
        reason: input.reason.trim().slice(0, 300) || 'Mati',
      };

      if (isSandbox) {
        setState((s) => ({
          ...s,
          flocks: s.flocks.map((f) => (f.id === input.flock.id ? { ...f, quantity: newQty } : f)),
          movements: [movement, ...s.movements],
        }));
        return;
      }

      if (!userId) throw new Error('Sesi pengguna tidak aktif.');
      try {
        const nowTs = serverTimestamp();
        await commitOpsInChunks([
          {
            type: 'update',
            ref: doc(db, `farms/${userId}/flocks/${input.flock.id}`),
            data: {
              quantity: newQty,
              updatedAt: nowTs,
            },
          },
          {
            type: 'set',
            ref: doc(db, `farms/${userId}/movements/${moveId}`),
            data: serializeMovementDoc(movement, userId, nowTs),
          },
        ]);
      } catch (e) {
        handleFirestoreError(e, OperationType.UPDATE, `farms/${userId}/flocks/${input.flock.id}`);
      }
    },
    [effectiveOwner, isSandbox, userId]
  );

  const updateFlockBatch = useCallback(
    async (input: {
      flock: FlockBatch;
      breed: BreedType;
      sex: SexType;
      hatchDate: string;
      quantity: number;
      acquisitionCostPerBird: number;
      notes: string;
    }) => {
      const nextQty = Math.max(0, Math.min(100000, Math.round(input.quantity)));
      if (nextQty > input.flock.quantity) {
        const coop = state.coops.find((c) => c.id === input.flock.coopId);
        if (coop) {
          const otherOccupancy = Math.max(
            0,
            getCoopLiveOccupancy(coop.id, state.flocks) - input.flock.quantity
          );
          validateCoopPlacement(coop, otherOccupancy, nextQty);
        }
      }
      const nextInitialQty = Math.max(1, Math.min(100000, Math.max(input.flock.initialQuantity, nextQty)));
      const nextCost = Math.max(0, input.acquisitionCostPerBird);
      const nextNotes = input.notes.trim().slice(0, 300);

      if (isSandbox) {
        setState((s) => ({
          ...s,
          flocks: s.flocks.map((f) =>
            f.id === input.flock.id
              ? {
                  ...f,
                  breed: input.breed,
                  sex: input.sex,
                  hatchDate: input.hatchDate,
                  quantity: nextQty,
                  initialQuantity: nextInitialQty,
                  acquisitionCostPerBird: nextCost,
                  notes: nextNotes,
                }
              : f
          ),
        }));
        return;
      }

      if (!userId) throw new Error('Sesi pengguna tidak aktif.');
      const path = `farms/${userId}/flocks/${input.flock.id}`;
      try {
        await updateDoc(doc(db, path), {
          breed: input.breed,
          sex: input.sex,
          hatchDate: input.hatchDate,
          quantity: nextQty,
          initialQuantity: nextInitialQty,
          acquisitionCostPerBird: nextCost,
          notes: nextNotes,
          updatedAt: serverTimestamp(),
        });
      } catch (e) {
        handleFirestoreError(e, OperationType.UPDATE, path);
      }
    },
    [isSandbox, state.coops, state.flocks, userId]
  );

  const addEggLog = useCallback(
    async (input: {
      harvestDate: string;
      coopId: string;
      breed: EggBreedType;
      totalCollected: number;
      damagedBroken: number;
      eatenByRat: number;
      badQuality: number;
      notes: string;
    }) => {
      const id = makeId('egg');
      const log: EggLog = {
        id,
        ownerId: effectiveOwner,
        harvestDate: input.harvestDate,
        coopId: input.coopId,
        breed: input.breed,
        totalCollected: Math.max(0, Math.round(input.totalCollected)),
        damagedBroken: Math.max(0, Math.round(input.damagedBroken)),
        eatenByRat: Math.max(0, Math.round(input.eatenByRat)),
        badQuality: Math.max(0, Math.round(input.badQuality)),
        transferredToIncubator: 0,
        soldQuantity: 0,
        notes: input.notes.trim().slice(0, 300),
      };

      if (isSandbox) {
        setState((s) => ({ ...s, eggLogs: [log, ...s.eggLogs] }));
        return log;
      }

      if (!userId) throw new Error('Sesi pengguna tidak aktif.');
      const path = `farms/${userId}/eggLogs/${id}`;
      try {
        const nowTs = serverTimestamp();
        await setDoc(doc(db, path), serializeEggLogDoc(log, userId, nowTs, nowTs));
      } catch (e) {
        handleFirestoreError(e, OperationType.CREATE, path);
      }
      return log;
    },
    [effectiveOwner, isSandbox, userId]
  );

  const addIncubatorUnit = useCallback(
    async (input: { name: string; capacity?: number; notes?: string }) => {
      const id = makeId('inc');
      const unit: IncubatorUnit = {
        id,
        ownerId: effectiveOwner,
        name: input.name.trim().slice(0, 80),
        capacity: Math.max(1, Math.round(input.capacity ?? 100)),
        notes: (input.notes ?? '').trim().slice(0, 300),
      };
      if (isSandbox) {
        setState((s) => ({ ...s, incubators: [...s.incubators, unit] }));
        return unit;
      }
      if (!userId) throw new Error('Sesi pengguna tidak aktif.');
      const path = `farms/${userId}/incubators/${id}`;
      try {
        const nowTs = serverTimestamp();
        await setDoc(doc(db, path), serializeIncubatorDoc(unit, userId, nowTs, nowTs));
      } catch (e) {
        handleFirestoreError(e, OperationType.CREATE, path);
      }
      return unit;
    },
    [effectiveOwner, isSandbox, userId]
  );

  const transferEggsToIncubator = useCallback(
    async (input: {
      eggLog: EggLog;
      incubatorId: string;
      entryDate: string;
      goodEggsCount: number;
      transitBroken: number;
      transitRat: number;
      transitBad: number;
      notes: string;
    }) => {
      const batchId = makeId('ibatch');
      const good = Math.max(1, Math.round(input.goodEggsCount));
      const tBroken = Math.max(0, Math.round(input.transitBroken));
      const tRat = Math.max(0, Math.round(input.transitRat));
      const tBad = Math.max(0, Math.round(input.transitBad));
      const transitLoss = tBroken + tRat + tBad;
      const newBroken = input.eggLog.damagedBroken + tBroken;
      const newRat = input.eggLog.eatenByRat + tRat;
      const newBad = input.eggLog.badQuality + tBad;
      const newTransferred = input.eggLog.transferredToIncubator + good;

      const batch: IncubatorBatch = {
        id: batchId,
        ownerId: effectiveOwner,
        incubatorId: input.incubatorId,
        eggLogId: input.eggLog.id,
        sourceCoopId: input.eggLog.coopId,
        breed: input.eggLog.breed,
        entryDate: input.entryDate,
        totalEggs: good,
        infertileCount: 0,
        crackedCount: 0,
        hatchedTotal: 0,
        transitLossCount: transitLoss,
        status: 'aktif',
        notes: input.notes.trim().slice(0, 300),
      };

      if (isSandbox) {
        setState((s) => ({
          ...s,
          eggLogs: s.eggLogs.map((e) =>
            e.id === input.eggLog.id
              ? {
                  ...e,
                  damagedBroken: newBroken,
                  eatenByRat: newRat,
                  badQuality: newBad,
                  transferredToIncubator: newTransferred,
                }
              : e
          ),
          incubatorBatches: [batch, ...s.incubatorBatches],
        }));
        return batch;
      }

      if (!userId) throw new Error('Sesi pengguna tidak aktif.');
      try {
        const nowTs = serverTimestamp();
        await commitOpsInChunks([
          {
            type: 'update',
            ref: doc(db, `farms/${userId}/eggLogs/${input.eggLog.id}`),
            data: {
              damagedBroken: newBroken,
              eatenByRat: newRat,
              badQuality: newBad,
              transferredToIncubator: newTransferred,
              updatedAt: nowTs,
            },
          },
          {
            type: 'set',
            ref: doc(db, `farms/${userId}/incubatorBatches/${batchId}`),
            data: serializeIncubatorBatchDoc(batch, userId, nowTs, nowTs),
          },
        ]);
      } catch (e) {
        handleFirestoreError(e, OperationType.WRITE, `farms/${userId}/incubatorBatches`);
      }
      return batch;
    },
    [effectiveOwner, isSandbox, userId]
  );

  const updateIncubatorCondition = useCallback(
    async (input: {
      batch: IncubatorBatch;
      addInfertile: number;
      addCracked: number;
      markDone?: boolean;
    }) => {
      const infertileCount = input.batch.infertileCount + Math.max(0, Math.round(input.addInfertile));
      const crackedCount = input.batch.crackedCount + Math.max(0, Math.round(input.addCracked));
      const remaining =
        input.batch.totalEggs - infertileCount - crackedCount - input.batch.hatchedTotal;
      const status: 'aktif' | 'selesai' =
        input.markDone || remaining <= 0 ? 'selesai' : 'aktif';

      if (isSandbox) {
        setState((s) => ({
          ...s,
          incubatorBatches: s.incubatorBatches.map((b) =>
            b.id === input.batch.id ? { ...b, infertileCount, crackedCount, status } : b
          ),
        }));
        return;
      }

      if (!userId) throw new Error('Sesi pengguna tidak aktif.');
      const path = `farms/${userId}/incubatorBatches/${input.batch.id}`;
      try {
        await updateDoc(doc(db, path), {
          infertileCount,
          crackedCount,
          status,
          updatedAt: serverTimestamp(),
        });
      } catch (e) {
        handleFirestoreError(e, OperationType.UPDATE, path);
      }
    },
    [isSandbox, userId]
  );

  const completeIncubatorPeriod = useCallback(
    async (input: { batches: IncubatorBatch[]; note: string }) => {
      const activeBatches = input.batches.filter((b) => b.status !== 'selesai');
      if (activeBatches.length === 0) {
        throw new Error('Semua batch pada periode ini sudah berstatus selesai.');
      }

      const updates = activeBatches.map((b) => {
        const remaining = getIncubatorBatchRemaining(b);
        const infertileCount = b.infertileCount + remaining;
        const notes = formatCompletedBatchNotes(b.notes, remaining, input.note);
        return {
          id: b.id,
          remaining,
          infertileCount,
          notes,
        };
      });

      const totalFailedHatch = updates.reduce((sum, u) => sum + u.remaining, 0);
      const updateMap = new Map(updates.map((u) => [u.id, u]));

      if (isSandbox) {
        setState((s) => ({
          ...s,
          incubatorBatches: s.incubatorBatches.map((b) => {
            const u = updateMap.get(b.id);
            return u
              ? {
                  ...b,
                  infertileCount: u.infertileCount,
                  status: 'selesai' as const,
                  notes: u.notes,
                }
              : b;
          }),
        }));
        return { totalFailedHatch };
      }

      if (!userId) throw new Error('Sesi pengguna tidak aktif.');
      try {
        const nowTs = serverTimestamp();
        const ops: BatchWriteOp[] = updates.map((u) => ({
          type: 'update',
          ref: doc(db, `farms/${userId}/incubatorBatches/${u.id}`),
          data: {
            infertileCount: u.infertileCount,
            status: 'selesai',
            notes: u.notes,
            updatedAt: nowTs,
          },
        }));
        await commitOpsInChunks(ops);
      } catch (e) {
        handleFirestoreError(e, OperationType.UPDATE, `farms/${userId}/incubatorBatches`);
      }

      return { totalFailedHatch };
    },
    [isSandbox, userId]
  );

  const hatchToDocCoop = useCallback(
    async (input: {
      batch: IncubatorBatch;
      hatchedCount: number;
      hatchDate: string;
      targetCoopId: string;
      breed: BreedType;
      sex: SexType;
      docUnitCost: number;
      notes: string;
    }) => {
      const targetCoop = state.coops.find((c) => c.id === input.targetCoopId);
      if (!targetCoop) {
        throw new Error('Kandang DOC tujuan tidak ditemukan.');
      }
      const availableForHatch = Math.max(
        0,
        input.batch.totalEggs -
          input.batch.infertileCount -
          input.batch.crackedCount -
          input.batch.hatchedTotal
      );
      const qty = Math.max(1, Math.round(input.hatchedCount));
      if (qty > availableForHatch) {
        throw new Error(
          `Jumlah menetas (${qty}) melebihi sisa telur di mesin (${availableForHatch} butir).`
        );
      }
      validateCoopPlacement(
        targetCoop,
        getCoopLiveOccupancy(targetCoop.id, state.flocks),
        qty
      );

      const newHatchedTotal = input.batch.hatchedTotal + qty;
      const remaining = availableForHatch - qty;
      const newStatus: 'aktif' | 'selesai' = remaining <= 0 ? 'selesai' : 'aktif';
      const unitCost = Math.max(0, input.docUnitCost);

      // Jika sudah ada kelompok DOC dengan jenis, kelamin, dan tanggal menetas persis sama di kandang tersebut,
      // tambahkan jumlahnya; jika tanggal menetas/usia berbeda, buat batch baru agar tiap usia terpantau terpisah.
      const existingSameCohort = state.flocks.find(
        (f) =>
          f.coopId === input.targetCoopId &&
          f.breed === input.breed &&
          f.sex === input.sex &&
          f.hatchDate === input.hatchDate &&
          f.source === 'tetas_sendiri' &&
          f.quantity > 0
      );

      const moveId = makeId('mov');

      if (existingSameCohort) {
        const mergedQty = existingSameCohort.quantity + qty;
        const mergedInitialQty = Math.min(
          100000,
          existingSameCohort.initialQuantity + qty
        );
        const weightedCost = Math.round(
          (existingSameCohort.acquisitionCostPerBird * existingSameCohort.quantity +
            unitCost * qty) /
            Math.max(1, mergedQty)
        );
        const updatedNotes = existingSameCohort.notes
          .trim()
          .slice(0, 300);

        const movement: FlockMovement = {
          id: moveId,
          ownerId: effectiveOwner,
          date: input.hatchDate,
          type: 'tambah',
          flockId: existingSameCohort.id,
          fromCoopId: '',
          toCoopId: input.targetCoopId,
          quantity: qty,
          unitPrice: unitCost,
          reason: `Menetas bertahap (${input.batch.entryDate}) masuk ${targetCoop.name}`,
        };

        if (isSandbox) {
          setState((s) => ({
            ...s,
            incubatorBatches: s.incubatorBatches.map((b) =>
              b.id === input.batch.id
                ? { ...b, hatchedTotal: newHatchedTotal, status: newStatus }
                : b
            ),
            flocks: s.flocks.map((f) =>
              f.id === existingSameCohort.id
                ? {
                    ...f,
                    quantity: mergedQty,
                    initialQuantity: mergedInitialQty,
                    acquisitionCostPerBird: weightedCost,
                    notes: updatedNotes,
                  }
                : f
            ),
            movements: [movement, ...s.movements],
          }));
          return existingSameCohort;
        }

        if (!userId) throw new Error('Sesi pengguna tidak aktif.');
        try {
          const nowTs = serverTimestamp();
          await commitOpsInChunks([
            {
              type: 'update',
              ref: doc(db, `farms/${userId}/incubatorBatches/${input.batch.id}`),
              data: {
                hatchedTotal: newHatchedTotal,
                status: newStatus,
                updatedAt: nowTs,
              },
            },
            {
              type: 'update',
              ref: doc(db, `farms/${userId}/flocks/${existingSameCohort.id}`),
              data: {
                quantity: mergedQty,
                initialQuantity: mergedInitialQty,
                acquisitionCostPerBird: weightedCost,
                notes: updatedNotes,
                updatedAt: nowTs,
              },
            },
            {
              type: 'set',
              ref: doc(db, `farms/${userId}/movements/${moveId}`),
              data: serializeMovementDoc(movement, userId, nowTs),
            },
          ]);
        } catch (e) {
          handleFirestoreError(e, OperationType.WRITE, `farms/${userId}/flocks`);
        }
        return {
          ...existingSameCohort,
          quantity: mergedQty,
          initialQuantity: mergedInitialQty,
          acquisitionCostPerBird: weightedCost,
        };
      }

      const flockId = makeId('flock');
      const newFlock: FlockBatch = {
        id: flockId,
        ownerId: effectiveOwner,
        coopId: input.targetCoopId,
        breed: input.breed,
        sex: input.sex,
        hatchDate: input.hatchDate,
        quantity: qty,
        initialQuantity: qty,
        source: 'tetas_sendiri',
        acquisitionCostPerBird: unitCost,
        allocatedFeedCost: 0,
        allocatedOpsCost: 0,
        notes:
          input.notes.trim().slice(0, 300) ||
          `Menetas dari mesin tetas (${input.batch.entryDate})`,
      };

      const movement: FlockMovement = {
        id: moveId,
        ownerId: effectiveOwner,
        date: input.hatchDate,
        type: 'tambah',
        flockId,
        fromCoopId: '',
        toCoopId: input.targetCoopId,
        quantity: qty,
        unitPrice: unitCost,
        reason: `Menetas bertahap dari mesin tetas masuk ${targetCoop.name}`,
      };

      if (isSandbox) {
        setState((s) => ({
          ...s,
          incubatorBatches: s.incubatorBatches.map((b) =>
            b.id === input.batch.id
              ? { ...b, hatchedTotal: newHatchedTotal, status: newStatus }
              : b
          ),
          flocks: [...s.flocks, newFlock],
          movements: [movement, ...s.movements],
        }));
        return newFlock;
      }

      if (!userId) throw new Error('Sesi pengguna tidak aktif.');
      try {
        const nowTs = serverTimestamp();
        await commitOpsInChunks([
          {
            type: 'update',
            ref: doc(db, `farms/${userId}/incubatorBatches/${input.batch.id}`),
            data: {
              hatchedTotal: newHatchedTotal,
              status: newStatus,
              updatedAt: nowTs,
            },
          },
          {
            type: 'set',
            ref: doc(db, `farms/${userId}/flocks/${flockId}`),
            data: serializeFlockDoc(newFlock, userId, nowTs, nowTs),
          },
          {
            type: 'set',
            ref: doc(db, `farms/${userId}/movements/${moveId}`),
            data: serializeMovementDoc(movement, userId, nowTs),
          },
        ]);
      } catch (e) {
        handleFirestoreError(e, OperationType.WRITE, `farms/${userId}/flocks`);
      }
      return newFlock;
    },
    [effectiveOwner, isSandbox, state.coops, state.flocks, userId]
  );

  const restockFeed = useCallback(
    async (input: {
      feedType: FeedType;
      addKg: number;
      unitPricePerKg: number;
      bagWeightKg: number;
      bagPrice: number;
      date: string;
      recordExpense: boolean;
      notes?: string;
    }) => {
      const def = FEED_DEFAULTS[input.feedType];
      const existing = state.feedStocks.find((s) => s.feedType === input.feedType);
      const currentKg = existing?.stockKg ?? 0;
      const newKg = Number((currentKg + Math.max(0, input.addKg)).toFixed(2));
      const totalSpend = Math.round(Math.max(0, input.addKg) * Math.max(0, input.unitPricePerKg));

      const updatedStock: FeedStock = {
        id: def.key,
        ownerId: effectiveOwner,
        feedType: input.feedType,
        stockKg: newKg,
        unitPricePerKg: Math.max(0, input.unitPricePerKg),
        bagWeightKg: Math.max(1, input.bagWeightKg),
        bagPrice: Math.max(0, input.bagPrice),
      };

      const txId = makeId('tx');
      const tx: FinanceTransaction | null =
        input.recordExpense && totalSpend > 0
          ? {
              id: txId,
              ownerId: effectiveOwner,
              date: input.date,
              kind: 'pengeluaran',
              category: 'Pakan',
              subCategory: input.feedType,
              description:
                input.notes?.trim() ||
                `Beli pakan ${input.feedType} ${input.addKg} kg`,
              amount: totalSpend,
            }
          : null;

      if (isSandbox) {
        setState((s) => ({
          ...s,
          feedStocks: s.feedStocks.map((f) =>
            f.feedType === input.feedType ? updatedStock : f
          ),
          finances: tx ? [tx, ...s.finances] : s.finances,
        }));
        return;
      }

      if (!userId) throw new Error('Sesi pengguna tidak aktif.');
      try {
        const nowTs = serverTimestamp();
        const ops: BatchWriteOp[] = [
          {
            type: 'set',
            ref: doc(db, `farms/${userId}/feedStocks/${def.key}`),
            data: serializeFeedStockDoc(updatedStock, userId, nowTs),
          },
        ];
        if (tx) {
          ops.push({
            type: 'set',
            ref: doc(db, `farms/${userId}/finances/${txId}`),
            data: serializeFinanceDoc(tx, userId, nowTs),
          });
        }
        await commitOpsInChunks(ops);
      } catch (e) {
        handleFirestoreError(e, OperationType.WRITE, `farms/${userId}/feedStocks`);
      }
    },
    [effectiveOwner, isSandbox, state.feedStocks, userId]
  );

  const correctFeedStock = useCallback(
    async (input: {
      feedType: FeedType;
      actualStockKg: number;
      unitPricePerKg?: number;
    }) => {
      const def = FEED_DEFAULTS[input.feedType];
      const existing = state.feedStocks.find((s) => s.feedType === input.feedType);
      const nextStockKg = Math.max(0, Math.min(1000000, Number(input.actualStockKg.toFixed(2))));
      const nextUnitPrice =
        input.unitPricePerKg !== undefined && Number.isFinite(input.unitPricePerKg)
          ? Math.max(0, Math.round(input.unitPricePerKg))
          : existing?.unitPricePerKg ?? def.unitPricePerKg;
      const bagWeightKg = existing?.bagWeightKg ?? def.bagWeightKg;
      const bagPrice =
        bagWeightKg === 50 ? Math.round(nextUnitPrice * 50) : nextUnitPrice;

      const updatedStock: FeedStock = {
        id: def.key,
        ownerId: effectiveOwner,
        feedType: input.feedType,
        stockKg: nextStockKg,
        unitPricePerKg: nextUnitPrice,
        bagWeightKg,
        bagPrice,
      };

      if (isSandbox) {
        setState((s) => {
          const exists = s.feedStocks.some((f) => f.feedType === input.feedType);
          return {
            ...s,
            feedStocks: exists
              ? s.feedStocks.map((f) =>
                  f.feedType === input.feedType ? updatedStock : f
                )
              : [...s.feedStocks, updatedStock],
          };
        });
        return;
      }

      if (!userId) throw new Error('Sesi pengguna tidak aktif.');
      const path = `farms/${userId}/feedStocks/${def.key}`;
      try {
        await setDoc(doc(db, path), serializeFeedStockDoc(updatedStock, userId, serverTimestamp()));
      } catch (e) {
        handleFirestoreError(e, OperationType.WRITE, path);
      }
    },
    [effectiveOwner, isSandbox, state.feedStocks, userId]
  );

  const logFeedings = useCallback(
    async (
      entries: {
        date: string;
        session: FeedSession;
        coopId: string;
        ageGroup: FeedAgeGroup;
        feedType: FeedType;
        gramsUsed: number;
        containerNote: string;
        notes: string;
      }[]
    ) => {
      if (entries.length === 0) return;

      const newLogs: FeedingLog[] = entries.map((e) => {
        const stock = state.feedStocks.find((s) => s.feedType === e.feedType);
        const unitPrice = stock?.unitPricePerKg ?? FEED_DEFAULTS[e.feedType].unitPricePerKg;
        const cost = Math.round((e.gramsUsed / 1000) * unitPrice);
        return {
          id: makeId('feed'),
          ownerId: effectiveOwner,
          date: e.date,
          session: e.session,
          coopId: e.coopId,
          ageGroup: e.ageGroup,
          feedType: e.feedType,
          gramsUsed: e.gramsUsed,
          cost,
          containerNote: e.containerNote.trim().slice(0, 120),
          notes: e.notes.trim().slice(0, 300),
        };
      });

      const stockDeltasKg = reconcileFeedStockDeltasKg([], newLogs);
      const flockCostDelta = calculateFeedingLogsFlockDeltas(newLogs, state.coops, state.flocks);

      if (isSandbox) {
        setState((s) => ({
          ...s,
          feedingLogs: [...newLogs, ...s.feedingLogs],
          feedStocks: s.feedStocks.map((st) => {
            const deltaKg = stockDeltasKg.get(st.feedType);
            return deltaKg
              ? { ...st, stockKg: Math.max(0, Number((st.stockKg + deltaKg).toFixed(2))) }
              : st;
          }),
          flocks:
            flockCostDelta.size > 0
              ? s.flocks.map((f) => {
                  const delta = flockCostDelta.get(f.id);
                  return delta
                    ? { ...f, allocatedFeedCost: Math.max(0, f.allocatedFeedCost + delta) }
                    : f;
                })
              : s.flocks,
        }));
        return;
      }

      if (!userId) throw new Error('Sesi pengguna tidak aktif.');
      try {
        const nowTs = serverTimestamp();
        const ops: BatchWriteOp[] = [];
        for (const l of newLogs) {
          ops.push({
            type: 'set',
            ref: doc(db, `farms/${userId}/feedingLogs/${l.id}`),
            data: serializeFeedingLogDoc(l, userId, nowTs),
          });
        }
        for (const [feedType, deltaKg] of stockDeltasKg.entries()) {
          const st = state.feedStocks.find((s) => s.feedType === feedType);
          const def = FEED_DEFAULTS[feedType];
          const remaining = Math.max(0, Number(((st?.stockKg ?? 0) + deltaKg).toFixed(2)));
          const updated: FeedStock = {
            id: def.key,
            ownerId: userId,
            feedType,
            stockKg: remaining,
            unitPricePerKg: st?.unitPricePerKg ?? def.unitPricePerKg,
            bagWeightKg: st?.bagWeightKg ?? def.bagWeightKg,
            bagPrice: st?.bagPrice ?? def.bagPrice,
          };
          ops.push({
            type: 'set',
            ref: doc(db, `farms/${userId}/feedStocks/${def.key}`),
            data: serializeFeedStockDoc(updated, userId, nowTs),
          });
        }
        for (const [flockId, delta] of flockCostDelta.entries()) {
          const f = state.flocks.find((item) => item.id === flockId);
          if (!f) continue;
          ops.push({
            type: 'update',
            ref: doc(db, `farms/${userId}/flocks/${f.id}`),
            data: {
              allocatedFeedCost: Math.max(0, f.allocatedFeedCost + delta),
              updatedAt: nowTs,
            },
          });
        }
        await commitOpsInChunks(ops);
      } catch (e) {
        handleFirestoreError(e, OperationType.WRITE, `farms/${userId}/feedingLogs`);
      }
    },
    [effectiveOwner, isSandbox, state.coops, state.feedStocks, state.flocks, userId]
  );

  const updateFeedingLog = useCallback(
    async (input: {
      oldLog: FeedingLog;
      date: string;
      session: FeedSession;
      coopId: string;
      ageGroup: FeedAgeGroup;
      feedType: FeedType;
      gramsUsed: number;
      containerNote: string;
      notes: string;
    }) => {
      const safeGrams = Math.max(0.01, Math.min(1000000, input.gramsUsed));
      const stock = state.feedStocks.find((s) => s.feedType === input.feedType);
      const unitPrice = stock?.unitPricePerKg ?? FEED_DEFAULTS[input.feedType].unitPricePerKg;
      const newCost = Math.round((safeGrams / 1000) * unitPrice);

      const updatedLog: FeedingLog = {
        ...input.oldLog,
        date: input.date,
        session: input.session,
        coopId: input.coopId,
        ageGroup: input.ageGroup,
        feedType: input.feedType,
        gramsUsed: safeGrams,
        cost: newCost,
        containerNote: input.containerNote.trim().slice(0, 120),
        notes: input.notes.trim().slice(0, 300),
      };

      const stockDeltasKg = reconcileFeedStockDeltasKg([input.oldLog], [updatedLog]);
      const flockCostDeltas = reconcileFeedingLogFlockDeltas(
        [input.oldLog],
        [updatedLog],
        state.coops,
        state.flocks
      );

      if (isSandbox) {
        setState((s) => ({
          ...s,
          feedingLogs: s.feedingLogs.map((l) =>
            l.id === input.oldLog.id ? updatedLog : l
          ),
          feedStocks:
            stockDeltasKg.size > 0
              ? s.feedStocks.map((st) => {
                  const deltaKg = stockDeltasKg.get(st.feedType);
                  return deltaKg
                    ? { ...st, stockKg: Math.max(0, Number((st.stockKg + deltaKg).toFixed(2))) }
                    : st;
                })
              : s.feedStocks,
          flocks:
            flockCostDeltas.size > 0
              ? s.flocks.map((f) => {
                  const delta = flockCostDeltas.get(f.id);
                  return delta
                    ? { ...f, allocatedFeedCost: Math.max(0, f.allocatedFeedCost + delta) }
                    : f;
                })
              : s.flocks,
        }));
        return;
      }

      if (!userId) throw new Error('Sesi pengguna tidak aktif.');
      try {
        const nowTs = serverTimestamp();
        const ops: BatchWriteOp[] = [
          {
            type: 'update',
            ref: doc(db, `farms/${userId}/feedingLogs/${input.oldLog.id}`),
            data: {
              date: updatedLog.date,
              session: updatedLog.session,
              coopId: updatedLog.coopId,
              ageGroup: updatedLog.ageGroup,
              feedType: updatedLog.feedType,
              gramsUsed: updatedLog.gramsUsed,
              cost: updatedLog.cost,
              containerNote: updatedLog.containerNote,
              notes: updatedLog.notes,
            },
          },
        ];

        for (const [feedType, deltaKg] of stockDeltasKg.entries()) {
          const st = state.feedStocks.find((s) => s.feedType === feedType);
          const def = FEED_DEFAULTS[feedType];
          const remaining = Math.max(0, Number(((st?.stockKg ?? 0) + deltaKg).toFixed(2)));
          const updatedStock: FeedStock = {
            id: def.key,
            ownerId: userId,
            feedType,
            stockKg: remaining,
            unitPricePerKg: st?.unitPricePerKg ?? def.unitPricePerKg,
            bagWeightKg: st?.bagWeightKg ?? def.bagWeightKg,
            bagPrice: st?.bagPrice ?? def.bagPrice,
          };
          ops.push({
            type: 'set',
            ref: doc(db, `farms/${userId}/feedStocks/${def.key}`),
            data: serializeFeedStockDoc(updatedStock, userId, nowTs),
          });
        }

        for (const [flockId, delta] of flockCostDeltas.entries()) {
          const f = state.flocks.find((item) => item.id === flockId);
          if (!f) continue;
          ops.push({
            type: 'update',
            ref: doc(db, `farms/${userId}/flocks/${f.id}`),
            data: {
              allocatedFeedCost: Math.max(0, f.allocatedFeedCost + delta),
              updatedAt: nowTs,
            },
          });
        }

        await commitOpsInChunks(ops);
      } catch (e) {
        handleFirestoreError(e, OperationType.UPDATE, `farms/${userId}/feedingLogs/${input.oldLog.id}`);
      }
    },
    [isSandbox, state.coops, state.feedStocks, state.flocks, userId]
  );

  const deleteFeedingLog = useCallback(
    async (log: FeedingLog) => {
      const stockDeltasKg = reconcileFeedStockDeltasKg([log], []);
      const flockCostDeltas = reconcileFeedingLogFlockDeltas(
        [log],
        [],
        state.coops,
        state.flocks
      );

      if (isSandbox) {
        setState((s) => ({
          ...s,
          feedingLogs: s.feedingLogs.filter((l) => l.id !== log.id),
          feedStocks:
            stockDeltasKg.size > 0
              ? s.feedStocks.map((st) => {
                  const deltaKg = stockDeltasKg.get(st.feedType);
                  return deltaKg
                    ? { ...st, stockKg: Math.max(0, Number((st.stockKg + deltaKg).toFixed(2))) }
                    : st;
                })
              : s.feedStocks,
          flocks:
            flockCostDeltas.size > 0
              ? s.flocks.map((f) => {
                  const delta = flockCostDeltas.get(f.id);
                  return delta
                    ? { ...f, allocatedFeedCost: Math.max(0, f.allocatedFeedCost + delta) }
                    : f;
                })
              : s.flocks,
        }));
        return;
      }

      if (!userId) throw new Error('Sesi pengguna tidak aktif.');
      try {
        const nowTs = serverTimestamp();
        const ops: BatchWriteOp[] = [
          {
            type: 'delete',
            ref: doc(db, `farms/${userId}/feedingLogs/${log.id}`),
          },
        ];

        for (const [feedType, deltaKg] of stockDeltasKg.entries()) {
          const st = state.feedStocks.find((s) => s.feedType === feedType);
          const def = FEED_DEFAULTS[feedType];
          const remaining = Math.max(0, Number(((st?.stockKg ?? 0) + deltaKg).toFixed(2)));
          const updatedStock: FeedStock = {
            id: def.key,
            ownerId: userId,
            feedType,
            stockKg: remaining,
            unitPricePerKg: st?.unitPricePerKg ?? def.unitPricePerKg,
            bagWeightKg: st?.bagWeightKg ?? def.bagWeightKg,
            bagPrice: st?.bagPrice ?? def.bagPrice,
          };
          ops.push({
            type: 'set',
            ref: doc(db, `farms/${userId}/feedStocks/${def.key}`),
            data: serializeFeedStockDoc(updatedStock, userId, nowTs),
          });
        }

        for (const [flockId, delta] of flockCostDeltas.entries()) {
          const f = state.flocks.find((item) => item.id === flockId);
          if (!f) continue;
          ops.push({
            type: 'update',
            ref: doc(db, `farms/${userId}/flocks/${f.id}`),
            data: {
              allocatedFeedCost: Math.max(0, f.allocatedFeedCost + delta),
              updatedAt: nowTs,
            },
          });
        }

        await commitOpsInChunks(ops);
      } catch (e) {
        handleFirestoreError(e, OperationType.DELETE, `farms/${userId}/feedingLogs/${log.id}`);
      }
    },
    [isSandbox, state.coops, state.feedStocks, state.flocks, userId]
  );

  const addFinanceTransaction = useCallback(
    async (input: {
      date: string;
      kind: FinanceKind;
      category: string;
      subCategory?: string;
      description: string;
      amount: number;
    }) => {
      const id = makeId('tx');
      const tx: FinanceTransaction = {
        id,
        ownerId: effectiveOwner,
        date: input.date,
        kind: input.kind,
        category: input.category,
        subCategory: (input.subCategory ?? '').slice(0, 80),
        description: input.description.trim().slice(0, 300),
        amount: Math.max(0, Math.round(input.amount)),
      };
      if (isSandbox) {
        setState((s) => ({ ...s, finances: [tx, ...s.finances] }));
        return tx;
      }
      if (!userId) throw new Error('Sesi pengguna tidak aktif.');
      const path = `farms/${userId}/finances/${id}`;
      try {
        await setDoc(doc(db, path), serializeFinanceDoc(tx, userId, serverTimestamp()));
      } catch (e) {
        handleFirestoreError(e, OperationType.CREATE, path);
      }
      return tx;
    },
    [effectiveOwner, isSandbox, userId]
  );

  const recordSale = useCallback(
    async (input: {
      date: string;
      category: SaleCategory;
      ageBracket: string;
      quantity: number;
      weightKg: number;
      unitPrice: number;
      totalAmount: number;
      buyer: string;
      addedToModal: boolean;
      notes: string;
      sourceFlock?: FlockBatch;
      sourceEggLog?: EggLog;
    }) => {
      const saleId = makeId('sale');
      const qty = Math.max(0, Math.round(input.quantity));
      if (input.sourceFlock) {
        if (qty < 1 || qty > input.sourceFlock.quantity) {
          throw new Error(
            `Jumlah ekor terjual (${qty}) harus antara 1 dan ${input.sourceFlock.quantity} ekor.`
          );
        }
      }
      if (input.sourceEggLog) {
        const availableEggs = Math.max(
          0,
          input.sourceEggLog.totalCollected -
            input.sourceEggLog.damagedBroken -
            input.sourceEggLog.eatenByRat -
            input.sourceEggLog.badQuality -
            input.sourceEggLog.transferredToIncubator -
            input.sourceEggLog.soldQuantity
        );
        if (qty < 1 || qty > availableEggs) {
          throw new Error(
            `Jumlah telur terjual (${qty}) harus antara 1 dan ${availableEggs} butir.`
          );
        }
      }
      const sale: SaleRecord = {
        id: saleId,
        ownerId: effectiveOwner,
        date: input.date,
        category: input.category,
        ageBracket: input.ageBracket,
        quantity: qty,
        weightKg: Math.max(0, input.weightKg),
        unitPrice: Math.max(0, input.unitPrice),
        totalAmount: Math.max(0, Math.round(input.totalAmount)),
        buyer: input.buyer.trim().slice(0, 120),
        addedToModal: input.addedToModal,
        notes: input.notes.trim().slice(0, 300),
      };

      const txId = makeId('tx');
      const tx: FinanceTransaction | null = input.addedToModal
        ? {
            id: txId,
            ownerId: effectiveOwner,
            date: input.date,
            kind: 'pemasukan',
            category: 'Hasil Penjualan',
            subCategory: input.category,
            description: `Penjualan ${input.category} (${qty} unit)${input.buyer ? ` ke ${input.buyer}` : ''}`,
            amount: sale.totalAmount,
          }
        : null;

      const movId = makeId('mov');
      const movement: FlockMovement | null = input.sourceFlock
        ? {
            id: movId,
            ownerId: effectiveOwner,
            date: input.date,
            type: 'jual',
            flockId: input.sourceFlock.id,
            fromCoopId: input.sourceFlock.coopId,
            toCoopId: '',
            quantity: Math.min(input.sourceFlock.quantity, Math.max(1, qty)),
            unitPrice: sale.unitPrice,
            reason: `Dijual ke ${sale.buyer || 'Pembeli'}`,
          }
        : null;

      if (isSandbox) {
        setState((s) => ({
          ...s,
          sales: [sale, ...s.sales],
          finances: tx ? [tx, ...s.finances] : s.finances,
          flocks: input.sourceFlock
            ? s.flocks.map((f) =>
                f.id === input.sourceFlock!.id
                  ? { ...f, quantity: Math.max(0, f.quantity - sale.quantity) }
                  : f
              )
            : s.flocks,
          eggLogs: input.sourceEggLog
            ? s.eggLogs.map((e) =>
                e.id === input.sourceEggLog!.id
                  ? { ...e, soldQuantity: e.soldQuantity + sale.quantity }
                  : e
              )
            : s.eggLogs,
          movements: movement ? [movement, ...s.movements] : s.movements,
        }));
        return sale;
      }

      if (!userId) throw new Error('Sesi pengguna tidak aktif.');
      try {
        const nowTs = serverTimestamp();
        const ops: BatchWriteOp[] = [
          {
            type: 'set',
            ref: doc(db, `farms/${userId}/sales/${saleId}`),
            data: serializeSaleDoc(sale, userId, nowTs),
          },
        ];
        if (tx) {
          ops.push({
            type: 'set',
            ref: doc(db, `farms/${userId}/finances/${txId}`),
            data: serializeFinanceDoc(tx, userId, nowTs),
          });
        }
        if (input.sourceFlock && movement) {
          ops.push({
            type: 'update',
            ref: doc(db, `farms/${userId}/flocks/${input.sourceFlock.id}`),
            data: {
              quantity: Math.max(0, input.sourceFlock.quantity - sale.quantity),
              updatedAt: nowTs,
            },
          });
          ops.push({
            type: 'set',
            ref: doc(db, `farms/${userId}/movements/${movId}`),
            data: serializeMovementDoc(movement, userId, nowTs),
          });
        }
        if (input.sourceEggLog) {
          ops.push({
            type: 'update',
            ref: doc(db, `farms/${userId}/eggLogs/${input.sourceEggLog.id}`),
            data: {
              soldQuantity: input.sourceEggLog.soldQuantity + sale.quantity,
              updatedAt: nowTs,
            },
          });
        }
        await commitOpsInChunks(ops);
      } catch (e) {
        handleFirestoreError(e, OperationType.WRITE, `farms/${userId}/sales`);
      }
      return sale;
    },
    [effectiveOwner, isSandbox, userId]
  );

  const savePriceReferences = useCallback(
    async (references: PriceReference[]) => {
      if (isSandbox) {
        setState((s) => ({ ...s, priceReferences: references }));
        return;
      }
      if (!userId) throw new Error('Sesi pengguna tidak aktif.');
      const path = `farms/${userId}/settings/priceReferences`;
      try {
        await setDoc(doc(db, path), {
          ownerId: userId,
          references: references.slice(0, 10),
          updatedAt: serverTimestamp(),
        });
      } catch (e) {
        handleFirestoreError(e, OperationType.WRITE, path);
      }
    },
    [isSandbox, userId]
  );

  const importParsedExcel = useCallback(
    async (parsed: ParsedExcelImport) => {
      const coopNameMap = new Map<string, string>();
      state.coops.forEach((c) => coopNameMap.set(c.name.toLowerCase(), c.id));

      const createdCoops: Coop[] = [];
      for (const row of parsed.coops) {
        if (!coopNameMap.has(row.name.toLowerCase())) {
          const newId = makeId('coop');
          const validatedCap = validateCoopCapacityValue(row.type, row.capacity);
          const coop: Coop = {
            id: newId,
            ownerId: effectiveOwner,
            name: row.name,
            type: row.type,
            capacity: validatedCap,
            notes: row.notes,
          };
          coopNameMap.set(row.name.toLowerCase(), newId);
          createdCoops.push(coop);
        }
      }

      for (const fRow of parsed.flocks) {
        if (!coopNameMap.has(fRow.coopName.toLowerCase())) {
          const newId = makeId('coop');
          const needsLargerType = fRow.quantity > 50;
          const coop: Coop = {
            id: newId,
            ownerId: effectiveOwner,
            name: fRow.coopName,
            type: needsLargerType ? 'PANEN' : 'UMBARAN',
            capacity: needsLargerType ? Math.max(50, fRow.quantity) : 50,
            notes: 'Dibuat otomatis dari impor Excel',
          };
          coopNameMap.set(fRow.coopName.toLowerCase(), newId);
          createdCoops.push(coop);
        }
      }

      const createdFlocks: FlockBatch[] = parsed.flocks.map((fRow) => ({
        id: makeId('flock'),
        ownerId: effectiveOwner,
        coopId: coopNameMap.get(fRow.coopName.toLowerCase())!,
        breed: fRow.breed,
        sex: fRow.sex,
        hatchDate: fRow.hatchDate,
        quantity: fRow.quantity,
        initialQuantity: fRow.quantity,
        source: 'impor_excel',
        acquisitionCostPerBird: fRow.acquisitionCostPerBird,
        allocatedFeedCost: 0,
        allocatedOpsCost: 0,
        notes: fRow.notes || 'Impor Excel',
      }));

      const updatedStocks = [...state.feedStocks];
      for (const pRow of parsed.feedStocks) {
        const def = FEED_DEFAULTS[pRow.feedType];
        const idx = updatedStocks.findIndex((s) => s.feedType === pRow.feedType);
        const nextStock: FeedStock = {
          id: def.key,
          ownerId: effectiveOwner,
          feedType: pRow.feedType,
          stockKg: Number(((idx >= 0 ? updatedStocks[idx].stockKg : 0) + pRow.stockKg).toFixed(2)),
          unitPricePerKg: pRow.unitPricePerKg,
          bagWeightKg: def.bagWeightKg,
          bagPrice: def.bagWeightKg === 50 ? Math.round(pRow.unitPricePerKg * 50) : pRow.unitPricePerKg,
        };
        if (idx >= 0) updatedStocks[idx] = nextStock;
        else updatedStocks.push(nextStock);
      }

      const createdModals: FinanceTransaction[] = parsed.modals.map((m) => ({
        id: makeId('tx'),
        ownerId: effectiveOwner,
        date: m.date,
        kind: 'pemasukan',
        category: 'Modal Pribadi',
        subCategory: 'Impor Excel',
        description: m.description,
        amount: m.amount,
      }));

      if (isSandbox) {
        setState((s) => ({
          ...s,
          coops: [...s.coops, ...createdCoops],
          flocks: [...s.flocks, ...createdFlocks],
          feedStocks: updatedStocks,
          finances: [...createdModals, ...s.finances],
        }));
        return;
      }

      if (!userId) throw new Error('Sesi pengguna tidak aktif.');
      try {
        const nowTs = serverTimestamp();
        const ops: BatchWriteOp[] = [];
        for (const c of createdCoops) {
          ops.push({
            type: 'set',
            ref: doc(db, `farms/${userId}/coops/${c.id}`),
            data: serializeCoopDoc(c, userId, nowTs, nowTs),
          });
        }
        for (const f of createdFlocks) {
          ops.push({
            type: 'set',
            ref: doc(db, `farms/${userId}/flocks/${f.id}`),
            data: serializeFlockDoc(f, userId, nowTs, nowTs),
          });
        }
        const importedFeedTypes = Array.from(new Set(parsed.feedStocks.map((r) => r.feedType)));
        for (const feedType of importedFeedTypes) {
          const st = updatedStocks.find((s) => s.feedType === feedType)!;
          ops.push({
            type: 'set',
            ref: doc(db, `farms/${userId}/feedStocks/${st.id}`),
            data: serializeFeedStockDoc(st, userId, nowTs),
          });
        }
        for (const m of createdModals) {
          ops.push({
            type: 'set',
            ref: doc(db, `farms/${userId}/finances/${m.id}`),
            data: serializeFinanceDoc(m, userId, nowTs),
          });
        }
        await commitOpsInChunks(ops);
      } catch (e) {
        handleFirestoreError(e, OperationType.WRITE, `farms/${userId}/import`);
      }
    },
    [effectiveOwner, isSandbox, state.coops, state.feedStocks, userId]
  );

  /**
   * Persist any dirty client settings, touch farm profile timestamp, and wait for
   * all Firestore pending writes to reach the server BEFORE signOut.
   */
  const flushBeforeLogout = useCallback(
    async (
      profile: FarmProfile | null,
      draftPriceReferences?: PriceReference[] | null
    ) => {
      if (isSandbox || !userId) return;

      if (
        draftPriceReferences &&
        draftPriceReferences.length > 0 &&
        JSON.stringify(draftPriceReferences) !== JSON.stringify(state.priceReferences)
      ) {
        const settingsPath = `farms/${userId}/settings/priceReferences`;
        try {
          await setDoc(doc(db, settingsPath), {
            ownerId: userId,
            references: draftPriceReferences.slice(0, 10),
            updatedAt: serverTimestamp(),
          });
        } catch (e) {
          handleFirestoreError(e, OperationType.WRITE, settingsPath);
        }
      }

      if (profile) {
        const profilePath = `farms/${userId}`;
        const normalizedEmail = (profile.email || userEmail || 'user@farm.local').trim().slice(0, 200);
        const normalizedName = profile.farmName.trim().slice(0, 120) || 'Peternakan Ayam Kampung';
        try {
          await updateDoc(doc(db, profilePath), {
            farmName: normalizedName.length >= 2 ? normalizedName : 'Peternakan Ayam Kampung',
            email: normalizedEmail.length >= 3 ? normalizedEmail : 'user@farm.local',
            updatedAt: serverTimestamp(),
          });
        } catch (e) {
          handleFirestoreError(e, OperationType.UPDATE, profilePath);
        }
      }

      await waitForPendingWrites(db);
      setState((s) => ({ ...s, lastSavedAt: new Date().toISOString(), syncError: null }));
    },
    [isSandbox, state.priceReferences, userEmail, userId]
  );

  const clearSyncError = useCallback(() => {
    setState((s) => ({ ...s, syncError: null }));
  }, []);

  return {
    ...state,
    clearSyncError,
    addCoop,
    updateCoop,
    deleteCoop,
    addFlockBatch,
    updateFlockBatch,
    moveFlockBirds,
    recordFlockMortality,
    addEggLog,
    addIncubatorUnit,
    transferEggsToIncubator,
    updateIncubatorCondition,
    completeIncubatorPeriod,
    hatchToDocCoop,
    restockFeed,
    correctFeedStock,
    logFeedings,
    updateFeedingLog,
    deleteFeedingLog,
    addFinanceTransaction,
    recordSale,
    savePriceReferences,
    importParsedExcel,
    flushBeforeLogout,
  };
}
