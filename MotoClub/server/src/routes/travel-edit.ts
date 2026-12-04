import { Router, type RequestHandler } from 'express';
import { optionalAuth, requireAuth } from '../middleware/auth.js';
import { editPlace, editRoute, editTrip, getListing, getPlace, TravelEditError } from '../services/travel-edit.service.js';

export const travelEditRouter = Router();
const handle = (handler: RequestHandler): RequestHandler => async (request, response, next) => {
  try { await handler(request, response, next); }
  catch (error) {
    if (error instanceof TravelEditError) { response.status(error.status).json({ error: { code: error.code, message: error.message } }); return; }
    next(error);
  }
};
travelEditRouter.patch('/api/routes/:id', requireAuth, handle(async (request, response) => {
  response.json({ route: await editRoute(String(request.params.id), request.userId!, request.body) });
}));
travelEditRouter.patch('/api/trips/:id', requireAuth, handle(async (request, response) => {
  response.json({ trip: await editTrip(String(request.params.id), request.userId!, request.body) });
}));
travelEditRouter.get('/api/places/:id', optionalAuth, handle(async (request, response) => {
  response.set('Cache-Control', 'private, no-store');
  response.json(await getPlace(String(request.params.id), request.userId, request.userRole));
}));
travelEditRouter.patch('/api/places/:id', requireAuth, handle(async (request, response) => {
  response.json(await editPlace(String(request.params.id), request.userId!, request.userRole, request.body));
}));
travelEditRouter.get('/api/listings/:id', optionalAuth, handle(async (request, response) => {
  response.set('Cache-Control', 'private, no-store');
  response.json(await getListing(String(request.params.id), request.userId));
}));
