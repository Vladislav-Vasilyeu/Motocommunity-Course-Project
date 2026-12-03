import type { Post } from '../../shared/types'
import type { MediaItem } from '../media/MediaUploader'
export type RichPost = Post & { updatedAt: string; moderationStatus: 'APPROVED'|'PENDING'|'REJECTED'; moderationNote: string; canReview?: boolean; authorId: string; communityId: string | null; visibility: 'PUBLIC'|'FRIENDS'|'PRIVATE'; media: MediaItem[]; myReaction: 'LIKE'|'DISLIKE'|null; reactionCounts: {likes:number;dislikes:number}; isSaved: boolean; _count: {comments:number;reactions:number}; canModerate?: boolean }
export type Comment = { id: string; content: string; authorId: string; parentId:string|null; deletedAt:string|null; author: {id:string;displayName:string;profile?:{avatarUrl?:string|null}|null}; createdAt:string }
