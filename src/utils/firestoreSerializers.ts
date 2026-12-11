import {
  Coop,
  EggLog,
  FeedingLog,
  FeedStock,
  FinanceTransaction,
  FlockBatch,
  FlockMovement,
  IncubatorBatch,
  IncubatorUnit,
  SaleRecord,
} from '../types/farm';

/**
 * Pure document payload builders matching firestore.rules `hasOnly([...])`
 * strictly WITHOUT `id` inside the Firestore document body.
 */

export function serializeCoopDoc<T>(coop: Coop, ownerId: string, createdAt: T, updatedAt: T) {
  return {
    ownerId,
    name: coop.name.trim().slice(0, 80),
    type: coop.type,
    capacity: Math.max(1, Math.min(100000, Math.round(coop.capacity))),
    notes: coop.notes.trim().slice(0, 300),
    createdAt,
    updatedAt,
  };
}

export function serializeFlockDoc<T>(flock: FlockBatch, ownerId: string, createdAt: T, updatedAt: T) {
  return {
    ownerId,
    coopId: flock.coopId,
    breed: flock.breed,
    sex: flock.sex,
    hatchDate: flock.hatchDate,
    quantity: Math.max(0, Math.min(100000, Math.round(flock.quantity))),
    initialQuantity: Math.max(1, Math.min(100000, Math.round(flock.initialQuantity))),
    source: flock.source,
    acquisitionCostPerBird: Math.max(0, flock.acquisitionCostPerBird),
    allocatedFeedCost: Math.max(0, flock.allocatedFeedCost),
    allocatedOpsCost: Math.max(0, flock.allocatedOpsCost),
    notes: flock.notes.trim().slice(0, 300),
    createdAt,
    updatedAt,
  };
}

export function serializeMovementDoc<T>(mov: FlockMovement, ownerId: string, createdAt: T) {
  return {
    ownerId,
    date: mov.date,
    type: mov.type,
    flockId: mov.flockId.slice(0, 128),
    fromCoopId: mov.fromCoopId.slice(0, 128),
    toCoopId: mov.toCoopId.slice(0, 128),
    quantity: Math.max(1, Math.min(100000, Math.round(mov.quantity))),
    unitPrice: Math.max(0, mov.unitPrice),
    reason: mov.reason.trim().slice(0, 300),
    createdAt,
  };
}

export function serializeEggLogDoc<T>(log: EggLog, ownerId: string, createdAt: T, updatedAt: T) {
  return {
    ownerId,
    harvestDate: log.harvestDate,
    coopId: log.coopId,
    breed: log.breed,
    totalCollected: Math.max(0, Math.min(100000, Math.round(log.totalCollected))),
    damagedBroken: Math.max(0, Math.min(100000, Math.round(log.damagedBroken))),
    eatenByRat: Math.max(0, Math.min(100000, Math.round(log.eatenByRat))),
    badQuality: Math.max(0, Math.min(100000, Math.round(log.badQuality))),
    transferredToIncubator: Math.max(0, Math.min(100000, Math.round(log.transferredToIncubator))),
    soldQuantity: Math.max(0, Math.min(100000, Math.round(log.soldQuantity))),
    notes: log.notes.trim().slice(0, 300),
    createdAt,
    updatedAt,
  };
}

export function serializeIncubatorDoc<T>(unit: IncubatorUnit, ownerId: string, createdAt: T, updatedAt: T) {
  return {
    ownerId,
    name: unit.name.trim().slice(0, 80),
    capacity: Math.max(1, Math.min(10000, Math.round(unit.capacity))),
    notes: unit.notes.trim().slice(0, 300),
    createdAt,
    updatedAt,
  };
}

export function serializeIncubatorBatchDoc<T>(
  batch: IncubatorBatch,
  ownerId: string,
  createdAt: T,
  updatedAt: T
) {
  return {
    ownerId,
    incubatorId: batch.incubatorId,
    eggLogId: batch.eggLogId.slice(0, 128),
    sourceCoopId: batch.sourceCoopId.slice(0, 128),
    breed: batch.breed,
    entryDate: batch.entryDate,
    totalEggs: Math.max(1, Math.min(1000, Math.round(batch.totalEggs))),
    infertileCount: Math.max(0, Math.min(1000, Math.round(batch.infertileCount))),
    crackedCount: Math.max(0, Math.min(1000, Math.round(batch.crackedCount))),
    hatchedTotal: Math.max(0, Math.min(1000, Math.round(batch.hatchedTotal))),
    transitLossCount: Math.max(0, Math.min(1000, Math.round(batch.transitLossCount))),
    status: batch.status,
    notes: batch.notes.trim().slice(0, 300),
    createdAt,
    updatedAt,
  };
}

export function serializeFeedingLogDoc<T>(log: FeedingLog, ownerId: string, createdAt: T) {
  return {
    ownerId,
    date: log.date,
    session: log.session,
    coopId: log.coopId,
    ageGroup: log.ageGroup,
    feedType: log.feedType,
    gramsUsed: Math.max(0.01, Math.min(1000000, log.gramsUsed)),
    cost: Math.max(0, log.cost),
    containerNote: log.containerNote.trim().slice(0, 120),
    notes: log.notes.trim().slice(0, 300),
    createdAt,
  };
}

export function serializeFeedStockDoc<T>(stock: FeedStock, ownerId: string, updatedAt: T) {
  return {
    ownerId,
    feedType: stock.feedType,
    stockKg: Math.max(0, Math.min(1000000, Number(stock.stockKg.toFixed(2)))),
    unitPricePerKg: Math.max(0, stock.unitPricePerKg),
    bagWeightKg: Math.max(1, stock.bagWeightKg),
    bagPrice: Math.max(0, stock.bagPrice),
    updatedAt,
  };
}

export function serializeFinanceDoc<T>(tx: FinanceTransaction, ownerId: string, createdAt: T) {
  return {
    ownerId,
    date: tx.date,
    kind: tx.kind,
    category: tx.category.trim().slice(0, 80) || 'Lainnya',
    subCategory: tx.subCategory.trim().slice(0, 80),
    description: tx.description.trim().slice(0, 300) || tx.category.trim().slice(0, 80) || 'Transaksi',
    amount: Math.max(0, tx.amount),
    createdAt,
  };
}

export function serializeSaleDoc<T>(sale: SaleRecord, ownerId: string, createdAt: T) {
  return {
    ownerId,
    date: sale.date,
    category: sale.category,
    ageBracket: sale.ageBracket.trim().slice(0, 60),
    quantity: Math.max(0, Math.min(100000, Math.round(sale.quantity))),
    weightKg: Math.max(0, sale.weightKg),
    unitPrice: Math.max(0, sale.unitPrice),
    totalAmount: Math.max(0, sale.totalAmount),
    buyer: sale.buyer.trim().slice(0, 120),
    addedToModal: Boolean(sale.addedToModal),
    notes: sale.notes.trim().slice(0, 300),
    createdAt,
  };
}
