import { prisma } from '../db/client.js';
import { parseCoordinate } from '../lib/coordinates.js';
import { sellerSummary } from './listing-favorites.service.js';
import { mediaSelect } from './media.service.js';

export class TravelEditError extends Error {
  constructor(public status: number, public code: string, message: string) { super(message); }
}
const text = (value: unknown) => typeof value === 'string' ? value.trim() : '';
function bodyObject(value: unknown) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new TravelEditError(400, 'INVALID_BODY', 'Проверьте поля формы');
  return value as Record<string, unknown>;
}
const missing = (message: string) => new TravelEditError(404, 'NOT_FOUND', message);
function points(value: unknown, kind: 'route' | 'trip') {
  const error = () => new TravelEditError(400, kind === 'route' ? 'INVALID_ROUTE' : 'INVALID_TRIP', kind === 'route' ? 'Проверьте название, описание и точки маршрута' : 'Укажите название, дату и минимум две точки маршрута');
  if (!Array.isArray(value) || value.length < 2 || value.length > 30) throw error();
  return value.map(point => {
    if (!point || typeof point !== 'object' || Array.isArray(point)) throw error();
    const latitude = parseCoordinate(point.latitude, 90), longitude = parseCoordinate(point.longitude, 180);
    const title = text(kind === 'route' ? point.title : point.label);
    if (latitude === null || longitude === null || title.length > 100) throw error();
    return { latitude, longitude, title };
  });
}

export async function editRoute(id: string, authorId: string, value: unknown) {
  const body = bodyObject(value);
  return prisma.$transaction(async tx => {
    // Lock the parent before replacing points, serializing simultaneous edits.
    const locked = await tx.route.updateMany({ where: { id, authorId }, data: { authorId } });
    if (!locked.count) throw missing('Маршрут не найден');
    const existing = await tx.route.findUniqueOrThrow({ where: { id } });
    const title = body.title === undefined ? existing.title : text(body.title);
    const description = body.description === undefined ? existing.description : text(body.description);
    if (title.length < 4 || title.length > 120 || description.length > 2000) throw new TravelEditError(400, 'INVALID_ROUTE', 'Проверьте название, описание и точки маршрута');
    const waypoints = body.waypoints === undefined ? undefined : points(body.waypoints, 'route');
    const { favorites, ...route } = await tx.route.update({
      where: { id, authorId }, data: { title, description, ...(waypoints ? { waypoints: { deleteMany: {}, create: waypoints.map((point, index) => ({ ...point, position: index + 1 })) } } : {}) },
      include: { author: { select: { id: true, displayName: true } }, waypoints: { orderBy: { position: 'asc' } }, favorites: { where: { userId: authorId }, select: { userId: true } } },
    });
    return { ...route, isFavorite: favorites.length > 0 };
  });
}

export async function editTrip(id: string, organizerId: string, value: unknown) {
  const body = bodyObject(value);
  return prisma.$transaction(async tx => {
    const locked = await tx.trip.updateMany({ where: { id, organizerId }, data: { organizerId } });
    if (!locked.count) throw missing('Поездка не найдена');
    const existing = await tx.trip.findUniqueOrThrow({ where: { id } });
    const title = body.title === undefined ? existing.title : text(body.title);
    const description = body.description === undefined ? existing.description : text(body.description);
    const startsAt = body.startsAt === undefined ? existing.startsAt : new Date(text(body.startsAt));
    if (title.length < 4 || title.length > 120 || description.length > 2000 || Number.isNaN(startsAt.valueOf())) throw new TravelEditError(400, 'INVALID_TRIP', 'Укажите название, дату и минимум две точки маршрута');
    const waypoints = body.waypoints === undefined ? undefined : points(body.waypoints, 'trip');
    const { participants, ...trip } = await tx.trip.update({
      where: { id, organizerId }, data: { title, description, startsAt, ...(waypoints ? { waypoints: { deleteMany: {}, create: waypoints.map(({ title: label, ...point }, index) => ({ ...point, label, sequence: index + 1 })) } } : {}) },
      include: { organizer: { select: { id: true, displayName: true } }, waypoints: { orderBy: { sequence: 'asc' } }, participants: { where: { userId: organizerId }, select: { userId: true } }, _count: { select: { participants: true } } },
    });
    return { ...trip, isJoined: participants.length > 0 };
  });
}

export async function getPlace(id: string, userId?: string, role?: string) {
  const place = await prisma.place.findUnique({ where: { id } });
  if (!place) throw missing('Место не найдено');
  return { place, canEdit: Boolean(userId && (place.creatorId === userId || role === 'ADMIN')) };
}

export async function editPlace(id: string, userId: string, role: string | undefined, value: unknown) {
  const body = bodyObject(value);
  return prisma.$transaction(async tx => {
    const existing = await tx.place.findUnique({ where: { id } });
    if (!existing) throw missing('Место не найдено');
    if (existing.creatorId !== userId && role !== 'ADMIN') throw new TravelEditError(403, 'FORBIDDEN', 'Недостаточно прав');
    const name = body.name === undefined ? existing.name : text(body.name);
    const category = body.category === undefined ? existing.category : text(body.category);
    const description = body.description === undefined ? existing.description : text(body.description);
    const city = body.city === undefined ? existing.city : text(body.city);
    const latitude = parseCoordinate(body.latitude === undefined ? String(existing.latitude) : body.latitude, 90);
    const longitude = parseCoordinate(body.longitude === undefined ? String(existing.longitude) : body.longitude, 180);
    if (name.length < 2 || name.length > 100 || category.length < 2 || category.length > 40 || city.length > 100 || description.length > 1000 || latitude === null || longitude === null) throw new TravelEditError(400, 'INVALID_PLACE', 'Проверьте название, категорию и координаты');
    const place = await tx.place.update({ where: { id, ...(role === 'ADMIN' ? {} : { creatorId: userId }) }, data: { name, category, description, city, latitude, longitude } });
    return { place, canEdit: true };
  });
}

export async function getListing(id: string, userId?: string) {
  const listing = await prisma.listing.findFirst({
    where: { id, seller: { role: { not: 'ADMIN' } }, OR: [{ status: 'ACTIVE', seller: { isBlocked: false } }, ...(userId ? [{ sellerId: userId }] : [])] },
    include: { seller: { select: sellerSummary }, media: { select: mediaSelect, orderBy: [{ createdAt: 'asc' }, { id: 'asc' }] }, favorites: { where: { userId: userId ?? '' }, select: { userId: true } } },
  });
  if (!listing) throw missing('Объявление не найдено');
  const { favorites, ...detail } = listing;
  return { listing: { ...detail, isFavorite: favorites.length > 0 } };
}
