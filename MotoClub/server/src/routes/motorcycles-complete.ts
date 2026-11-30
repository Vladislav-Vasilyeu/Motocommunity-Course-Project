import { Router } from 'express';
import { prisma } from '../db/client.js';
import { requireAuth } from '../middleware/auth.js';
import { lockMedia, isReservedMedia } from '../services/media.service.js';
import type { Prisma } from '../generated/prisma/client.js';

export const motorcyclesCompleteRouter = Router();
const mediaSelect = { id: true, mimeType: true, originalName: true, size: true } as const;
const include = { media: { select: mediaSelect } } as const;
class BikeError extends Error {}
function input(body: any) {
  const make = typeof body?.make === 'string' ? body.make.trim() : '';
  const model = typeof body?.model === 'string' ? body.model.trim() : '';
  const number = (v: unknown) => v === '' || v == null ? null : typeof v === 'boolean' ? NaN : Number(v);
  const year = number(body?.year), mileage = number(body?.mileage);
  if (!make || make.length > 60 || !model || model.length > 80 || year !== null && (!Number.isInteger(year) || year < 1885 || year > new Date().getFullYear() + 1) || mileage !== null && (!Number.isInteger(mileage) || mileage < 0 || mileage > 2147483647)) throw new BikeError('Проверьте марку, модель, год и пробег');
  return { make, model, year, mileage };
}
async function attach(tx: Prisma.TransactionClient, ownerId: string, motorcycleId: string, value: unknown) {
  if (value === undefined) return;
  if (!Array.isArray(value) || value.length > 8 || value.some(v => typeof v !== 'string')) throw new BikeError('Допустимо до восьми фотографий');
  const ids = [...new Set(value as string[])];
  const attached = await tx.mediaAsset.findMany({ where: { motorcycleId, ownerId }, select: { id: true } });
  await lockMedia(tx, [...ids, ...attached.map(asset => asset.id)]);
  if ((await Promise.all(ids.map(mediaId => isReservedMedia(tx, mediaId)))).some(Boolean)) throw new BikeError('Фото профиля нельзя прикрепить к другому объекту');
  const guard = { id: { in: ids }, ownerId, postId: null, listingId: null, OR: [{ motorcycleId: null }, { motorcycleId }] };
  const assets = await tx.mediaAsset.findMany({ where: guard });
  if (assets.length !== ids.length || assets.some(asset => !asset.mimeType.startsWith('image/'))) throw new BikeError('Выберите свои загруженные фотографии');
  const changed = await tx.mediaAsset.updateMany({ where: guard, data: { motorcycleId } });
  if (changed.count !== ids.length) throw new BikeError('Фотографии уже используются');
  await tx.mediaAsset.updateMany({ where: { motorcycleId, ownerId, id: { notIn: ids } }, data: { motorcycleId: null } });
}
const dto = (bike: any) => ({ ...bike, media: bike.media.map((item: any) => ({ ...item, url: `/api/media/${item.id}` })) });
motorcyclesCompleteRouter.get('/api/motorcycles', requireAuth, async (q, s) => { s.json({ motorcycles: (await prisma.motorcycle.findMany({ where: { ownerId: q.userId }, include, orderBy: { createdAt: 'desc' } })).map(dto) }); });
motorcyclesCompleteRouter.post('/api/motorcycles', requireAuth, async (q, s, next) => {
  try {
    const values = input(q.body);
    const motorcycle = await prisma.$transaction(async tx => {
      const bike = await tx.motorcycle.create({ data: { ...values, ownerId: q.userId! } });
      await attach(tx, q.userId!, bike.id, q.body?.mediaIds);
      return tx.motorcycle.findUniqueOrThrow({ where: { id: bike.id }, include });
    });
    s.status(201).json({ motorcycle: dto(motorcycle) });
  } catch (error) { if (error instanceof BikeError) { s.status(400).json({ error: { code: 'INVALID_MOTORCYCLE', message: error.message } }); return; } next(error); }
});
motorcyclesCompleteRouter.patch('/api/motorcycles/:id', requireAuth, async (q, s, next) => {
  try {
    const id = String(q.params.id);
    if (!await prisma.motorcycle.findFirst({ where: { id, ownerId: q.userId } })) { s.status(404).json({ error: { code: 'NOT_FOUND', message: 'Мотоцикл не найден' } }); return; }
    const values = input(q.body);
    const motorcycle = await prisma.$transaction(async tx => {
      await tx.motorcycle.update({ where: { id }, data: values });
      await attach(tx, q.userId!, id, q.body?.mediaIds);
      return tx.motorcycle.findUniqueOrThrow({ where: { id }, include });
    });
    s.json({ motorcycle: dto(motorcycle) });
  } catch (error) { if (error instanceof BikeError) { s.status(400).json({ error: { code: 'INVALID_MOTORCYCLE', message: error.message } }); return; } next(error); }
});
