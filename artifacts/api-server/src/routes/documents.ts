import { randomUUID } from "node:crypto";
import { extname } from "node:path";
import { pipeline as streamPipeline } from "node:stream/promises";
import { Router, type IRouter } from "express";
import { and, eq, count } from "drizzle-orm";
import { db, applications, documents } from "@workspace/db";
import { RequestDocumentUploadBody } from "@workspace/api-zod";
import { context, requireRealAccount, audit } from "../lib/workspace";
import { idParam, fail } from "../lib/errors";
import { storage, allowedDocuments, queueObjectDeletion, processObjectDeletions } from "../lib/document-storage";
import { objectStorageClient, ObjectNotFoundError } from "../lib/objectStorage";
import { setObjectAclPolicy, getObjectAclPolicy } from "../lib/objectAcl";
import { documentView } from "../lib/application-views";

const router: IRouter = Router();
router.post("/applications/:id/documents/upload", async (req, res) => {
  const ctx = context(req); requireRealAccount(req);
  const id = idParam(req), input = RequestDocumentUploadBody.parse(req.body);
  if (!process.env.PRIVATE_OBJECT_DIR) fail(503, "Private document storage is not configured.");
  if (/[/\\\u0000-\u001f]/.test(input.name)) fail(400, "Choose a filename without paths or control characters.");
  if (!allowedDocuments[input.contentType]?.includes(extname(input.name).toLowerCase())) fail(400, "Allowed files: PDF, DOCX, XLSX, CSV, TXT, PNG or JPEG. Executable, macro-enabled and HTML files are not accepted.");
  const [app] = await db.select().from(applications).where(and(eq(applications.id, id), eq(applications.organizationId, ctx.organizationId)));
  if (!app) fail(404, "Application not found.");
  const result = await db.transaction(async (tx) => {
    await tx.select().from(applications).where(and(eq(applications.id, id), eq(applications.organizationId, ctx.organizationId))).for("update");
    const [total] = await tx.select({ count: count() }).from(documents).where(and(eq(documents.applicationId, id), eq(documents.organizationId, ctx.organizationId)));
    if (total.count >= 30) fail(409, "This application already has 30 document uploads. Remove unused files first.");
    const uploadURL = await storage.getObjectEntityUploadURL();
    const objectPath = storage.normalizeObjectEntityPath(uploadURL);
    if (!/^\/objects\/uploads\/[0-9a-f-]{36}$/.test(objectPath)) fail(503, "Private storage returned an unexpected upload path.");
    const [row] = await tx.insert(documents).values({ organizationId: ctx.organizationId, applicationId: id, name: input.name, size: input.size, contentType: input.contentType, objectPath, uploaderId: ctx.userId!, ready: false }).returning();
    // Abandoned temporary objects are cleaned after their signed URL expires.
    await queueObjectDeletion(tx, objectPath, 20 * 60000);
    return { id: row.id, uploadURL, objectPath };
  });
  res.status(201).json(result);
});
router.post("/documents/:id/complete", async (req, res) => {
  const ctx = context(req); requireRealAccount(req);
  const id = idParam(req);
  const completed = await db.transaction(async (tx) => {
    const [row] = await tx.select().from(documents).where(and(eq(documents.id, id), eq(documents.organizationId, ctx.organizationId))).for("update");
    if (!row) fail(404, "Document not found.");
    if (row.ready) return row;
    if (row.uploaderId !== ctx.userId) fail(403, "Only the person who requested this upload can finalize it.");
    if (Date.now() - row.createdAt.getTime() > 18 * 60000) fail(410, "This upload request expired. Remove it and request a new upload.");
    let file;
    try { file = await storage.getObjectEntityFile(row.objectPath); }
    catch (error) { if (error instanceof ObjectNotFoundError) fail(409, "The file has not finished uploading."); throw error; }
    const [metadata] = await file.getMetadata();
    if (Number(metadata.size) !== row.size || metadata.contentType !== row.contentType) fail(400, "Uploaded file size or type does not match the approved upload request.");
    const root = storage.getPrivateObjectDir().replace(/^\/|\/$/g, "").split("/");
    const finalId = randomUUID();
    const target = objectStorageClient.bucket(root[0]).file(`${root.slice(1).join("/")}/documents/${finalId}`);
    const finalPath = `/objects/documents/${finalId}`;
    // Pin the uploaded generation and copy to an unsignable immutable path:
    // reusing a still-valid PUT URL cannot alter a finalized document.
    const pinned = file.bucket.file(file.name, { generation: metadata.generation });
    await pinned.copy(target, { preconditionOpts: { ifGenerationMatch: 0 } });
    try {
      await setObjectAclPolicy(target, { owner: ctx.userId!, visibility: "private" });
      const [updated] = await tx.update(documents).set({ ready: true, objectPath: finalPath }).where(and(eq(documents.id, id), eq(documents.organizationId, ctx.organizationId))).returning();
      await audit(tx, ctx, `Added private application document: ${row.name}`, "application", row.applicationId);
      return updated;
    } catch (error) {
      await target.delete({ ignoreNotFound: true }).catch(() => {});
      throw error;
    }
  });
  res.json(documentView(completed));
});
router.get("/documents/:id/download", async (req, res) => {
  const ctx = context(req); requireRealAccount(req);
  const [row] = await db.select().from(documents).where(and(eq(documents.id, idParam(req)), eq(documents.organizationId, ctx.organizationId), eq(documents.ready, true)));
  if (!row) fail(404, "Document not found.");
  let file;
  try { file = await storage.getObjectEntityFile(row.objectPath); }
  catch (error) { if (error instanceof ObjectNotFoundError) fail(404, "The stored file is unavailable."); throw error; }
  const acl = await getObjectAclPolicy(file);
  if (acl?.visibility !== "private") fail(403, "The document's private storage policy could not be verified.");
  res.attachment(row.name).type("application/octet-stream");
  res.setHeader("Cache-Control", "no-store, private");
  res.setHeader("Content-Security-Policy", "sandbox");
  await streamPipeline(file.createReadStream(), res);
});
router.delete("/documents/:id", async (req, res) => {
  const ctx = context(req); requireRealAccount(req);
  const id = idParam(req);
  await db.transaction(async (tx) => {
    const [row] = await tx.delete(documents).where(and(eq(documents.id, id), eq(documents.organizationId, ctx.organizationId))).returning();
    if (!row) fail(404, "Document not found.");
    await queueObjectDeletion(tx, row.objectPath, row.ready ? 0 : 20 * 60000);
    await audit(tx, ctx, `Removed private document access: ${row.name}`, "application", row.applicationId);
  });
  void processObjectDeletions();
  res.json({ success: true });
});
export default router;
