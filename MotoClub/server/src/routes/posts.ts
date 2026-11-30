import { Router, type RequestHandler } from 'express';
import { optionalAuth, requireAuth } from '../middleware/auth.js';
import * as posts from '../services/posts.service.js';
import { ContentError } from '../services/media.service.js';

export const postsRouter = Router();
const handle = (fn: RequestHandler): RequestHandler => async (req, res, next) => { try { await fn(req, res, next); } catch(error) { if (error instanceof ContentError) res.status(error.status).json({ error: { code: error.code, message: error.message } }); else next(error); } };
postsRouter.get('/api/posts', optionalAuth, handle(async (req, res) => { res.json(await posts.listPosts(req.userId, req.query)); }));
postsRouter.post('/api/posts', requireAuth, handle(async (req, res) => { res.status(201).json({ post: await posts.savePost(req.userId!, req.body ?? {}) }); }));
postsRouter.get('/api/posts/:id', optionalAuth, handle(async (req, res) => { res.json({ post: await posts.getPost(String(req.params.id), req.userId) }); }));
postsRouter.patch('/api/posts/:id', requireAuth, handle(async (req, res) => { res.json({ post: await posts.savePost(req.userId!, req.body ?? {}, String(req.params.id)) }); }));
postsRouter.delete('/api/posts/:id', requireAuth, handle(async (req, res) => { await posts.deletePost(req.userId!, String(req.params.id)); res.sendStatus(204); }));
postsRouter.put('/api/posts/:id/reaction', requireAuth, handle(async (req, res) => { res.json({ post: await posts.reactPost(req.userId!, String(req.params.id), req.body?.kind) }); }));
postsRouter.put('/api/posts/:id/saved', requireAuth, handle(async (req, res) => { await posts.saveBookmark(req.userId!, String(req.params.id), true); res.sendStatus(204); }));
postsRouter.delete('/api/posts/:id/saved', requireAuth, handle(async (req, res) => { await posts.saveBookmark(req.userId!, String(req.params.id), false); res.sendStatus(204); }));
postsRouter.get('/api/posts/:id/comments', optionalAuth, handle(async (req, res) => { res.json(await posts.listComments(String(req.params.id), req.userId, Math.max(1, Math.floor(Number(req.query.page) || 1)))); }));
postsRouter.post('/api/posts/:id/comments', requireAuth, handle(async (req, res) => { res.status(201).json({ comment: await posts.changeComment(req.userId!, String(req.params.id), req.body?.content, undefined, false, req.body?.parentId) }); }));
postsRouter.patch('/api/posts/:id/comments/:commentId', requireAuth, handle(async (req, res) => { res.json({ comment: await posts.changeComment(req.userId!, String(req.params.id), req.body?.content, String(req.params.commentId)) }); }));
postsRouter.delete('/api/posts/:id/comments/:commentId', requireAuth, handle(async (req, res) => { await posts.changeComment(req.userId!, String(req.params.id), undefined, String(req.params.commentId), true); res.sendStatus(204); }));
