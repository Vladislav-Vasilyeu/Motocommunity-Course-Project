export type SupportAppeal = { id: string; message: string; blockReason: string; status: string; reply: string; createdAt: string; updatedAt: string }
export type SupportOverview = { displayName: string; isBlocked: boolean; blockReason: string; appeals: SupportAppeal[] }
export type AdminAppeal = SupportAppeal & { user: { id: string; displayName: string; email: string; isBlocked: boolean; blockReason: string } }
export type AdminAppealsPage = { appeals: AdminAppeal[]; pagination: { page: number; pageSize: number; total: number; pages: number } }
