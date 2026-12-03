import { Router } from 'express';
import { prisma } from '../db/client.js';
import { optionalAuth, requireAuth } from '../middleware/auth.js';
import type { Prisma } from '../generated/prisma/client.js';
import { listingFilters, sellerSummary } from '../services/listing-favorites.service.js';
import { mediaSelect, lockMedia, isReservedMedia } from '../services/media.service.js';

export const listingsCompleteRouter = Router();
const include = { seller: { select: sellerSummary }, media: { select: mediaSelect, orderBy: [{ createdAt: 'asc' as const }, { id: 'asc' as const }] } };
const text = (value: unknown) => typeof value === 'string' ? value.trim() : '';
class ListingError extends Error {}
function input(body: Record<string, unknown>, existing?: { title: string; description: string; category: string; city: string; price: unknown; condition: string }) {
  const field = (name: 'title' | 'description' | 'category' | 'city' | 'condition') => body[name] === undefined && existing ? existing[name] : text(body[name]);
  const title = field('title'), description = field('description'), category = field('category'), city = field('city');
  const condition = existing ? field('condition') : field('condition') || 'used';
  const rawPrice = body.price === undefined && existing ? String(existing.price) : body.price;
  const validPriceType = typeof rawPrice === 'number' || typeof rawPrice === 'string' && /^\d+(?:\.\d{1,2})?$/.test(rawPrice.trim());
  const price = validPriceType ? Number(rawPrice) : Number.NaN;
  if (['title','description','category','city','condition'].some(key => body[key] !== undefined && typeof body[key] !== 'string') || body.status !== undefined && (typeof body.status !== 'string' || !['ACTIVE','CLOSED'].includes(body.status)) || title.length < 4 || title.length > 120 || description.length > 3000 || !category || category.length > 40 || !Number.isFinite(price) || price < 0 || price > 999999999 || Math.abs(price * 100 - Math.round(price * 100)) > 0.00001 || /[\u0000-\u001f\u007f]/.test(title + category + city) || city.length > 100 || !['new', 'used', 'for-parts'].includes(condition)) {
    throw new ListingError(existing ? 'Проверьте поля объявления' : 'Проверьте название, категорию, состояние и цену');
  }
  return { title, description, category, city, price, condition };
}
async function attach(tx: Prisma.TransactionClient, ownerId: string, listingId: string, value: unknown) {
  if (value === undefined) return;
  if (!Array.isArray(value) || value.length > 8 || value.some(id => typeof id !== 'string')) throw new ListingError('Допустимо до восьми фотографий');
  const ids = [...new Set(value as string[])];
  const attached = await tx.mediaAsset.findMany({ where: { listingId, ownerId }, select: { id: true } });
  await lockMedia(tx, [...ids, ...attached.map(asset => asset.id)]);
  if ((await Promise.all(ids.map(mediaId => isReservedMedia(tx, mediaId)))).some(Boolean)) throw new ListingError('Фото профиля нельзя прикрепить к другому объекту');
  const guard = { id: { in: ids }, ownerId, postId: null, motorcycleId: null, OR: [{ listingId: null }, { listingId }] };
  const assets = await tx.mediaAsset.findMany({ where: guard });
  if (assets.length !== ids.length || assets.some(asset => !asset.mimeType.startsWith('image/'))) throw new ListingError('Выберите свои загруженные фотографии');
  const changed = await tx.mediaAsset.updateMany({ where: guard, data: { listingId } });
  if (changed.count !== ids.length) throw new ListingError('Фотографии уже используются');
  await tx.mediaAsset.updateMany({ where: { listingId, ownerId, id: { notIn: ids } }, data: { listingId: null } });
}

listingsCompleteRouter.get('/api/listings', optionalAuth, async (request, response) => {
  response.vary('Cookie');
  if (request.userId) response.setHeader('Cache-Control', 'private');
  const mine = request.query.mine === '1';
  if (mine && !request.userId) { response.status(401).json({ error: { code: 'UNAUTHORIZED', message: 'Войдите в аккаунт' } }); return; }
  const listings = await prisma.listing.findMany({
    where: { ...listingFilters(request.query), ...(mine ? { sellerId: request.userId! } : { status: 'ACTIVE' }) }, orderBy: { createdAt: 'desc' }, take: 50,
    include: { ...include, favorites: request.userId ? { where: { userId: request.userId }, select: { userId: true } } : false },
  });
  response.json({ listings: listings.map(({ favorites, ...listing }) => ({ ...listing, isFavorite: Boolean(favorites?.length) })) });
});
listingsCompleteRouter.get('/api/listings/favorites', requireAuth, async (request, response) => {
  response.setHeader('Cache-Control', 'private');
  const favorites = await prisma.listingFavorite.findMany({
    where: { userId: request.userId!, listing: listingFilters(request.query) },
    orderBy: [{ createdAt: 'desc' }, { listingId: 'desc' }], select: { listing: { include } },
  });
  response.json({ listings: favorites.map(({ listing }) => ({ ...listing, isFavorite: true })) });
});
listingsCompleteRouter.post('/api/listings', requireAuth, async (request, response, next) => {
  try {
    const values = input(request.body ?? {});
    const listing = await prisma.$transaction(async tx => {
      const created = await tx.listing.create({ data: { ...values, sellerId: request.userId! } });
      await attach(tx, request.userId!, created.id, request.body?.mediaIds);
      return tx.listing.findUniqueOrThrow({ where: { id: created.id }, include });
    });
    response.status(201).json({ listing });
  } catch (error) {
    if (error instanceof ListingError) { response.status(400).json({ error: { code: 'INVALID_LISTING', message: error.message } }); return; }
    next(error);
  }
});
listingsCompleteRouter.patch('/api/listings/:id', requireAuth, async (request, response, next) => {
  try {
    const id = String(request.params.id);
    const existing = await prisma.listing.findFirst({ where: { id, sellerId: request.userId } });
    if (!existing) { response.status(404).json({ error: { code: 'NOT_FOUND', message: 'Объявление не найдено' } }); return; }
    const values = input(request.body ?? {}, existing);
    const listing = await prisma.$transaction(async tx => {
      // Updating the listing first also serializes concurrent attachment changes to it.
      await tx.listing.update({ where: { id, sellerId: request.userId }, data: { ...values, status: request.body?.status === 'CLOSED' ? 'CLOSED' : existing.status } });
      await attach(tx, request.userId!, id, request.body?.mediaIds);
      return tx.listing.findUniqueOrThrow({ where: { id }, include });
    });
    response.json({ listing });
  } catch (error) {
    if (error instanceof ListingError) { response.status(400).json({ error: { code: 'INVALID_LISTING', message: error.message } }); return; }
    next(error);
  }
});
