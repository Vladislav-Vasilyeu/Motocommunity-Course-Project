import assert from 'node:assert/strict';

// Every database entry point is replaced below; no local database data is used.
process.env.DATABASE_URL = 'postgresql://qa:qa@127.0.0.1:1/unused';
const { prisma } = await import('../../src/db/client.ts');
const { Prisma } = await import('../../src/generated/prisma/client.ts');
const { createMaintenance, updateMaintenance, deleteMaintenance, listMaintenance } = await import('../../src/services/maintenance.service.ts');
let state;
let failMileage = false;
let writes = 0;
const missing = () => new Prisma.PrismaClientKnownRequestError('Missing', { code: 'P2025', clientVersion: 'qa' });
const input = mileage => ({ title: 'Oil', date: new Date('2026-12-16T00:00:00Z'), mileage, cost: null, notes: null });
const reset = mileage => { state = { bike: { id: 'bike', ownerId: 'owner', mileage }, records: [] }; writes = 0; };
prisma.$transaction = async callback => {
  const draft = structuredClone(state);
  const tx = {
    maintenanceRecord: {
      create: async ({ data }) => {
        assert.deepEqual(data.motorcycle.connect, { id: 'bike', ownerId: data.motorcycle.connect.ownerId });
        if (data.motorcycle.connect.ownerId !== draft.bike.ownerId) throw missing();
        const { motorcycle, ...fields } = data;
        const record = { ...fields, id: `record-${draft.records.length}`, motorcycleId: 'bike' };
        draft.records.push(record);
        return record;
      },
      update: async ({ where, data }) => {
        const record = draft.records.find(row => row.id === where.id && row.motorcycleId === where.motorcycleId);
        if (!record || where.motorcycle.ownerId !== draft.bike.ownerId) throw missing();
        Object.assign(record, Object.fromEntries(Object.entries(data).filter(([, value]) => value !== undefined)));
        return record;
      },
    },
    motorcycle: {
      updateMany: async ({ where, data }) => {
        writes++;
        assert.deepEqual(where, { id: 'bike', ownerId: 'owner', OR: [{ mileage: null }, { mileage: { lt: data.mileage } }] });
        if (failMileage) throw new Error('odometer write failed');
        if (draft.bike.mileage === null || draft.bike.mileage < data.mileage) {
          draft.bike.mileage = data.mileage;
          return { count: 1 };
        }
        return { count: 0 };
      },
    },
  };
  const result = await callback(tx);
  state = draft;
  return result;
};
prisma.maintenanceRecord.deleteMany = async ({ where }) => {
  const previous = state.records.length;
  state.records = state.records.filter(row => !(row.id === where.id && row.motorcycleId === where.motorcycleId && where.motorcycle.ownerId === state.bike.ownerId));
  return { count: previous - state.records.length };
};
prisma.motorcycle.findUnique = async ({ where, select }) => {
  assert.equal(select.mileage, true);
  return where.ownerId === state.bike.ownerId ? { ...state.bike, maintenanceRecords: state.records } : null;
};

try {
  reset(3000);
  const record = await createMaintenance('owner', 'bike', input(6587));
  assert.equal(state.bike.mileage, 6587);
  assert.equal(record.date, '2026-12-16');
  assert.equal((await listMaintenance('owner', 'bike')).motorcycle.mileage, 6587);
  for (const mileage of [3000, 6587, 0, null]) {
    await createMaintenance('owner', 'bike', input(mileage));
    assert.equal(state.bike.mileage, 6587);
  }
  await updateMaintenance('owner', 'bike', record.id, { mileage: 8000 });
  assert.equal(state.bike.mileage, 8000);
  for (const data of [{ mileage: 100 }, { mileage: null }, { title: 'Historical oil' }]) {
    await updateMaintenance('owner', 'bike', record.id, data);
    assert.equal(state.bike.mileage, 8000);
  }
  const before = structuredClone(state);
  const writesBefore = writes;
  assert.equal(await createMaintenance('foreign', 'bike', input(99999)), null);
  assert.equal(await updateMaintenance('foreign', 'bike', record.id, { mileage: 99999 }), null);
  assert.equal(await updateMaintenance('owner', 'bike', 'missing', { mileage: 99999 }), null);
  assert.equal(await listMaintenance('foreign', 'bike'), null);
  assert.deepEqual(state, before);
  assert.equal(writes, writesBefore);
  failMileage = true;
  await assert.rejects(createMaintenance('owner', 'bike', input(9000)), /odometer write failed/);
  await assert.rejects(updateMaintenance('owner', 'bike', record.id, { title: 'Should roll back', mileage: 9000 }), /odometer write failed/);
  assert.deepEqual(state, before);
  failMileage = false;
  assert.equal(await deleteMaintenance('foreign', 'bike', record.id), false);
  assert.equal(await deleteMaintenance('owner', 'bike', record.id), true);
  assert.equal(state.bike.mileage, 8000);
  for (const mileage of [null, 0, 42]) {
    reset(null);
    const saved = await createMaintenance('owner', 'bike', input(mileage));
    assert.equal(state.bike.mileage, mileage);
    if (mileage === null) {
      assert.equal(writes, 0);
      await updateMaintenance('owner', 'bike', saved.id, { mileage: 0 });
      assert.equal(state.bike.mileage, 0);
    }
  }
  console.log('PASS: create/edit raise-only mileage, zero/null/history, owner guards, list mileage, delete retention, transaction rollback (stubbed DB)');
} finally {
  await prisma.$disconnect();
}
