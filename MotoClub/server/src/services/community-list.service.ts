import { prisma } from '../db/client.js';
import { Prisma } from '../generated/prisma/client.js';
import { CommunityError } from './communities-complete.service.js';

export type CommunityListScope = 'owned' | 'joined' | 'pending' | 'discover';

export async function listCommunities(scope: CommunityListScope, userId: string | undefined, search: string, limit: number, offset: number) {
  if (scope !== 'discover' && !userId) throw new CommunityError(401, 'UNAUTHORIZED', 'Войдите в аккаунт');
  const activeMembership: Prisma.CommunityWhereInput = { members: { some: { userId, status: 'ACTIVE' } } };
  const membershipFilter: Prisma.CommunityWhereInput = scope === 'owned' ? { ownerId: userId }
    : scope === 'pending' ? { ownerId: { not: userId }, members: { some: { userId, status: 'PENDING' } } }
    : scope === 'joined' ? { ownerId: { not: userId }, ...activeMembership }
    : userId ? { NOT: { OR: [{ ownerId: userId }, activeMembership] } } : {};
  const where: Prisma.CommunityWhereInput = { AND: [membershipFilter, search ? { OR: [
    { name: { contains: search, mode: 'insensitive' } },
    { city: { contains: search, mode: 'insensitive' } },
    { description: { contains: search, mode: 'insensitive' } },
  ] } : {}] };
  const [total, items] = await prisma.$transaction([
    prisma.community.count({ where }),
    prisma.community.findMany({ where, orderBy: [{ createdAt: 'desc' }, { id: 'asc' }], take: limit, skip: offset,
      include: {
        _count: { select: { members: { where: { status: 'ACTIVE', user: { role: { not: 'ADMIN' } } } }, posts: true } },
        members: { where: { userId: userId ?? '', }, select: { status: true } },
      },
    }),
  ]);
  return { communities: items.map(({ members, ...community }) => ({ ...community,
    isOwner: community.ownerId === userId, membershipStatus: members[0]?.status ?? null,
  })), total, limit, offset, hasMore: offset + items.length < total };
}
