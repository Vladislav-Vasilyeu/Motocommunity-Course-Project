export type GroupMessage = { id: string; groupId: string; senderId: string; content: string; createdAt: string; sender: { id: string; displayName: string; isServiceAccount?: boolean } }
export type ChatGroup = { avatarUrl?: string | null; _count?: { members: number }; id: string; name: string; ownerId: string; communityId?: string | null; members: { userId: string; role: string; user: { id: string; displayName: string } }[]; messages?: GroupMessage[] }
export type GroupHistory = { group: ChatGroup; messages: GroupMessage[]; nextCursor: string | null }
