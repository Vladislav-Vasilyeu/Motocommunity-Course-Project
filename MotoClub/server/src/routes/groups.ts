import { Router } from "express";
import { requireAuth } from "../middleware/auth.js";
import { changeGroupAvatar, changeGroup, createGroup, GroupError, groupHistory, listGroups, sendGroupMessage } from "../services/groups.service.js";

export const groupsRouter = Router();
groupsRouter.use("/api/groups", requireAuth);
function text(value: unknown, max: number) { return typeof value === "string" && value.trim().length <= max ? value.trim() : ""; }
function invalid(message: string): never { throw new GroupError("INVALID_INPUT", 400, message); }
groupsRouter.get("/api/groups", async (req, res) => { res.json({ groups: await listGroups(req.userId!) }); });
groupsRouter.post("/api/groups", async (req, res) => {
  const name = text(req.body?.name, 100);
  const ids: unknown = req.body?.userIds ?? [];
  if (!name || !Array.isArray(ids) || ids.length > 99 || ids.some(id => typeof id !== "string" || !id || id.length > 64)) invalid("Введите название до 100 символов и выберите участников");
  res.status(201).json({ group: await createGroup(req.userId!, name, ids as string[]) });
});
groupsRouter.get<{ groupId: string }>("/api/groups/:groupId/messages", async (req, res) => {
  const cursor = req.query.cursor;
  if (cursor !== undefined && (typeof cursor !== "string" || !cursor || cursor.length > 64)) invalid("Некорректная позиция истории");
  res.json(await groupHistory(req.userId!, req.params.groupId, cursor as string | undefined));
});
groupsRouter.post<{ groupId: string }>("/api/groups/:groupId/messages", async (req, res) => {
  const content = text(req.body?.content, 2000);
  if (!content) invalid("Введите от 1 до 2000 символов");
  res.status(201).json({ message: await sendGroupMessage(req.userId!, req.params.groupId, content) });
});
groupsRouter.patch<{ groupId: string }>("/api/groups/:groupId", async (req, res) => {
  if(Object.prototype.hasOwnProperty.call(req.body??{},'avatarMediaId')){res.json({group:await changeGroupAvatar(req.userId!,req.params.groupId,req.body.avatarMediaId)});return;}
  const name = text(req.body?.name, 100);
  if (!name) invalid("Введите название до 100 символов");
  res.json({ group: await changeGroup(req.userId!, req.params.groupId, "rename", name) });
});
groupsRouter.post<{ groupId: string }>("/api/groups/:groupId/members", async (req, res) => {
  const userId = text(req.body?.userId, 64);
  if (!userId) invalid("Выберите участника");
  res.json({ group: await changeGroup(req.userId!, req.params.groupId, "add", userId) });
});
groupsRouter.delete<{ groupId: string; userId: string }>("/api/groups/:groupId/members/:userId", async (req, res) => {
  res.json({ group: await changeGroup(req.userId!, req.params.groupId, "remove", req.params.userId) });
});
groupsRouter.post<{ groupId: string }>("/api/groups/:groupId/leave", async (req, res) => {
  await changeGroup(req.userId!, req.params.groupId, "leave"); res.status(204).end();
});
groupsRouter.post<{ groupId: string }>("/api/groups/:groupId/owner", async (req, res) => {
  const userId = text(req.body?.userId, 64);
  if (!userId) invalid("Выберите участника");
  res.json({ group: await changeGroup(req.userId!, req.params.groupId, "transfer", userId) });
});
groupsRouter.use((error: unknown, _req: import("express").Request, res: import("express").Response, next: import("express").NextFunction) => {
  if (!(error instanceof GroupError)) return next(error);
  res.status(error.status).json({ error: { code: error.code, message: error.message } });
});
