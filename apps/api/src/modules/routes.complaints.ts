import {
  analyzeImageFields, analyzeTextSchema, assignSchema, chatSchema, classificationSchema, commentSchema, createComplaintSchema, detectDuplicatesSchema,
  feedbackSchema, listComplaintsQuery, mapQuery, mergeSchema, resolveSchema, statusSchema, updateDraftSchema,
} from '@civicsense/validation';
import type { AnalysisJobDto, MapPointDto } from '@civicsense/shared-types';
import { Router } from 'express';
import multer from 'multer';
import type { QueryFilter } from 'mongoose';
import { chat } from '../ai/agents/assistant';
import { findDuplicates } from '../ai/agents/duplicates';
import { suggestRouting } from '../ai/agents/routing';
import { analyzeIssue } from '../ai/agents/vision';
import { aiProvider } from '../ai/gateway';
import { env } from '../config/env';
import { AIAnalysis, Attachment, Complaint, type ComplaintDoc, Department, User, Ward } from '../db/models';
import { badRequest, notFound } from '../lib/errors';
import { blur, nearFilter } from '../lib/geo';
import { aiLimit, uploadLimit, writeLimit } from '../middleware/rate-limit';
import { idParams, Reply, route } from '../openapi/route';
import { queue } from '../queue';
import { verifyLocalSignature, storage } from '../storage';
import { storeImage, toPhotoDto } from '../storage/images';
import { PUBLIC_STATUS_FILTER } from './complaints.access';
import * as svc from './complaints.service';
import { requireFlag } from './settings';

const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: env.MAX_UPLOAD_MB * 1024 * 1024, files: 1, fields: 10, fieldSize: 10_000 } });
const ADMINS = ['ADMIN', 'SUPER_ADMIN'] as const;
const exampleComplaint = { title: 'Deep pothole near bus stop', description: 'Two-wheelers swerve to avoid it in the evening.', category: 'ROAD_DAMAGE', severity: 'HIGH', lat: 12.9716, lng: 77.5946 };

export const complaintRoutes = Router();
const C = '/api/v1/complaints';
route(complaintRoutes, C, { method: 'post', path: '/', summary: 'Submit a complaint (or save a draft)', tag: 'Complaints', auth: 'required', roles: ['CITIZEN'], body: createComplaintSchema, status: 201, middleware: [writeLimit], example: exampleComplaint },
  async ({ body, user }) => {
    const r = await svc.create(body, user);
    return new Reply(r.complaint, undefined, r.created ? 201 : 200);
  });
route(complaintRoutes, C, { method: 'get', path: '/', summary: 'List complaints; scope defaults to what your role works with', tag: 'Complaints', auth: 'optional', query: listComplaintsQuery },
  async ({ query, user }) => {
    const r = await svc.list(query, user);
    return new Reply(r.items, r.meta);
  });
route(complaintRoutes, C, { method: 'get', path: '/:id', summary: 'Complaint detail, trimmed to what you may see', tag: 'Complaints', auth: 'optional', params: idParams }, ({ params, user }) => svc.get(params.id, user));
route(complaintRoutes, C, { method: 'patch', path: '/:id', summary: 'Edit a draft', tag: 'Complaints', auth: 'required', params: idParams, body: updateDraftSchema }, ({ params, body, user }) => svc.updateDraft(params.id, body, user));
route(complaintRoutes, C, { method: 'patch', path: '/:id/status', summary: 'Move a complaint to its next status', tag: 'Complaints', auth: 'required', params: idParams, body: statusSchema, example: { status: 'UNDER_REVIEW' } },
  ({ params, body, user, requestId }) => svc.changeStatus(params.id, body.status, body.note, user, requestId));
route(complaintRoutes, C, { method: 'post', path: '/:id/comments', summary: 'Comment, or add an internal staff note', tag: 'Complaints', auth: 'required', params: idParams, body: commentSchema, status: 201, middleware: [writeLimit], example: { body: 'It got worse after the rain.' } },
  ({ params, body, user }) => svc.comment(params.id, body.body, body.internal, user));
route(complaintRoutes, C, { method: 'post', path: '/:id/support', summary: 'Toggle your support', tag: 'Complaints', auth: 'required', roles: ['CITIZEN'], params: idParams, middleware: [writeLimit] }, ({ params, user }) => svc.support(params.id, user));
route(complaintRoutes, C, { method: 'post', path: '/:id/assign', summary: 'Assign or reassign a field worker', tag: 'Complaints', auth: 'required', roles: [...ADMINS], params: idParams, body: assignSchema }, ({ params, body, user, requestId }) => svc.assign(params.id, body, user, requestId));
route(complaintRoutes, C, { method: 'post', path: '/:id/resolve', summary: 'Submit completed work with evidence', tag: 'Complaints', auth: 'required', roles: ['FIELD_WORKER'], params: idParams, body: resolveSchema }, ({ params, body, user }) => svc.resolve(params.id, body, user));
route(complaintRoutes, C, { method: 'post', path: '/:id/merge', summary: 'Link as a duplicate of another complaint', tag: 'Complaints', auth: 'required', roles: [...ADMINS], params: idParams, body: mergeSchema }, ({ params, body, user, requestId }) => svc.merge(params.id, body.targetId, body.note, user, requestId));
route(complaintRoutes, C, { method: 'patch', path: '/:id/classification', summary: 'Override category, severity or department, with a reason', tag: 'Complaints', auth: 'required', roles: [...ADMINS], params: idParams, body: classificationSchema }, ({ params, body, user, requestId }) => svc.overrideClassification(params.id, body, user, requestId));
route(complaintRoutes, C, { method: 'get', path: '/:id/duplicates', summary: 'Possible duplicates of this complaint', tag: 'Complaints', auth: 'required', roles: [...ADMINS], params: idParams }, async ({ params }) => {
  const c = await Complaint.findOne({ _id: params.id, deletedAt: null }).lean<ComplaintDoc>();
  if (!c) throw notFound('Complaint');
  return findDuplicates({ lat: c.location.coordinates[1], lng: c.location.coordinates[0], category: c.category, text: `${c.title} ${c.description}`, photoId: c.photos[0] ? String(c.photos[0]) : undefined, excludeId: params.id });
});
route(complaintRoutes, C, { method: 'post', path: '/:id/feedback', summary: 'Rate a resolution', tag: 'Complaints', auth: 'required', params: idParams, body: feedbackSchema, status: 201 }, ({ params, body, user }) => svc.giveFeedback(params.id, body.rating, body.comment, user));

export const uploadRoutes = Router();
route(uploadRoutes, '/api/v1/uploads', { method: 'post', path: '/', summary: 'Upload a photo; metadata is stripped', tag: 'Uploads', auth: 'required', file: 'image', status: 201, middleware: [uploadLimit, upload.single('image')] }, async ({ req, user }) => {
  if (!req.file) throw badRequest('IMAGE_REQUIRED', 'Attach an image');
  return toPhotoDto(await storeImage(user.id, req.file.buffer));
});

export const fileRoutes = Router();
fileRoutes.get('/:key', async (req, res) => {
  const { key } = req.params;
  if (env.STORAGE_DRIVER !== 'local' || !verifyLocalSignature(key, String(req.query.exp), String(req.query.sig))) throw notFound('File');
  const data = await storage.get(key).catch(() => null);
  if (!data) throw notFound('File');
  res.set({ 'Content-Type': 'image/jpeg', 'Cache-Control': 'private, max-age=600', 'X-Content-Type-Options': 'nosniff', 'Cross-Origin-Resource-Policy': 'cross-origin' }).send(data);
});

export const aiRoutes = Router();
const AI = '/api/v1/ai';
async function jobDto(id: string, owner: string): Promise<AnalysisJobDto> {
  const j = await AIAnalysis.findOne({ _id: id, owner }).lean();
  if (!j) throw notFound('Job');
  const photo = j.photo ? await Attachment.findById(j.photo).lean() : null;
  return {
    id: String(j._id), status: j.status, provider: j.provider, simulated: j.simulated, photo: photo ? await toPhotoDto(photo) : undefined,
    result: j.result, duplicates: j.duplicates, routing: j.routing, notice: j.notice, error: j.error,
  };
}
route(aiRoutes, AI, { method: 'post', path: '/analyze-image', summary: 'Upload a photo and queue AI analysis', tag: 'AI', auth: 'required', file: 'image', body: analyzeImageFields, status: 202, middleware: [aiLimit, uploadLimit, upload.single('image')] }, async ({ req, body, user }) => {
  await requireFlag('ai_image_analysis');
  if (!req.file) throw badRequest('IMAGE_REQUIRED', 'Attach an image');
  const photo = await storeImage(user.id, req.file.buffer);
  const p = aiProvider();
  const job = await AIAnalysis.create({ owner: user.id, photo: photo._id, hint: body.hint ?? '', language: body.language, lat: body.lat, lng: body.lng, provider: p.name, modelId: p.model, simulated: p.simulated });
  await queue().add('analyze-image', { analysisId: String(job._id) });
  return jobDto(String(job._id), user.id);
});
route(aiRoutes, AI, { method: 'post', path: '/analyze-text', summary: 'Draft a report from a typed or spoken description', tag: 'AI', auth: 'required', body: analyzeTextSchema, middleware: [aiLimit], example: { text: 'There is a big pothole near the school gate', language: 'en' } }, async ({ body }) => {
  await requireFlag('ai_image_analysis');
  const v = await analyzeIssue({ hint: body.text, language: body.language });
  return { result: v.result, routing: await suggestRouting(v.result), simulated: v.simulated, provider: v.provider, notice: v.simulated ? 'Simulated result from keyword rules.' : v.notice };
});
route(aiRoutes, AI, { method: 'get', path: '/jobs/:id', summary: 'Status and result of an analysis', tag: 'AI', auth: 'required', params: idParams }, ({ params, user }) => jobDto(params.id, user.id));
route(aiRoutes, AI, { method: 'post', path: '/detect-duplicates', summary: 'Find similar reports nearby', tag: 'AI', auth: 'required', body: detectDuplicatesSchema, middleware: [aiLimit], example: { lat: 12.9716, lng: 77.5946, category: 'ROAD_DAMAGE', text: 'pothole' } }, async ({ body, user }) => {
  if (body.photoId && !(await Attachment.exists({ _id: body.photoId, owner: user.id }))) throw notFound('Photo');
  return findDuplicates(body);
});
route(aiRoutes, AI, { method: 'post', path: '/chat', summary: 'Ask the civic assistant (English, Kannada, Hindi)', tag: 'AI', auth: 'optional', body: chatSchema, middleware: [aiLimit], example: { message: 'How do I report a pothole?' } }, async ({ body, user }) => {
  await requireFlag('civic_assistant');
  return chat({ ...body, user });
});

export const mapRoutes = Router();
const M = '/api/v1/map';
type MapQ = import('zod').output<typeof mapQuery>;
function mapFilter(q: MapQ): QueryFilter<ComplaintDoc> {
  const f: QueryFilter<ComplaintDoc> = { deletedAt: null, status: PUBLIC_STATUS_FILTER };
  const and: QueryFilter<ComplaintDoc>[] = [];
  if (q.status) and.push({ status: { $in: q.status } });
  if (q.resolved) and.push({ status: q.resolved === 'true' ? { $in: ['RESOLVED', 'CLOSED'] } : { $nin: ['RESOLVED', 'CLOSED'] } });
  if (q.category) f.category = { $in: q.category };
  if (q.severity) f.severity = { $in: q.severity };
  if (q.ward) f.ward = q.ward;
  if (q.department) f.department = q.department;
  if (q.from || q.to) f.createdAt = { ...(q.from ? { $gte: q.from } : {}), ...(q.to ? { $lte: q.to } : {}) };
  if (q.q) and.push({ $or: ['title', 'ticket'].map((k) => ({ [k]: new RegExp(svc.escapeRegex(q.q!), 'i') })) });
  if (q.lat !== undefined && q.lng !== undefined) and.push({ location: nearFilter(q.lat, q.lng, q.radius) });
  if (q.bbox) and.push({ location: { $geoWithin: { $box: [[q.bbox[0], q.bbox[1]], [q.bbox[2], q.bbox[3]]] } } });
  if (and.length) f.$and = and;
  return f;
}
route(mapRoutes, M, { method: 'get', path: '/complaints', summary: 'Markers for the city map; positions are rounded', tag: 'Map', auth: 'optional', query: mapQuery }, async ({ query }) => {
  await requireFlag('public_map');
  const docs = await Complaint.find(mapFilter(query)).sort({ createdAt: -1 }).limit(query.limit).select('ticket title category severity status location createdAt').lean<ComplaintDoc[]>();
  return docs.map((c): MapPointDto => ({
    id: String(c._id), ticket: c.ticket, title: c.title, category: c.category, severity: c.severity, status: c.status,
    resolved: c.status === 'RESOLVED' || c.status === 'CLOSED', lat: blur(c.location.coordinates[1]), lng: blur(c.location.coordinates[0]), createdAt: c.createdAt.toISOString(),
  }));
});
route(mapRoutes, M, { method: 'get', path: '/heatmap', summary: 'Complaint density by grid cell', tag: 'Map', auth: 'optional', query: mapQuery }, async ({ query }) => {
  await requireFlag('public_map');
  const cell = (i: number) => ({ $round: [{ $arrayElemAt: ['$location.coordinates', i] }, 3] });
  return Complaint.aggregate([
    { $match: Complaint.find(mapFilter(query)).cast(Complaint) as Record<string, unknown> },
    { $group: { _id: { lng: cell(0), lat: cell(1) }, count: { $sum: 1 }, weight: { $sum: { $add: [1, { $indexOfArray: [['LOW', 'MEDIUM', 'HIGH', 'CRITICAL'], '$severity'] }] } } } },
    { $project: { _id: 0, lat: '$_id.lat', lng: '$_id.lng', count: 1, weight: 1 } },
    { $limit: 5000 },
  ]);
});
route(mapRoutes, M, { method: 'get', path: '/wards', summary: 'Ward boundaries as GeoJSON', tag: 'Map', auth: 'none' }, async () => {
  const wards = await Ward.find().sort({ number: 1 }).lean();
  return { type: 'FeatureCollection', features: wards.map((w) => ({ type: 'Feature', geometry: w.boundary, properties: { id: String(w._id), number: w.number, name: w.name, isSample: w.isSample } })) };
});

export const publicRoutes = Router();
route(publicRoutes, '/api/v1/public', { method: 'get', path: '/stats', summary: 'Live platform totals for the landing page', tag: 'Public', auth: 'none' }, async () => {
  const visible = { deletedAt: null, status: PUBLIC_STATUS_FILTER };
  const [reports, resolved, demo, wards, citizens] = await Promise.all([
    Complaint.countDocuments(visible),
    Complaint.countDocuments({ ...visible, status: { $in: ['RESOLVED', 'CLOSED'] } }),
    Complaint.countDocuments({ ...visible, isDemo: true }),
    Ward.countDocuments(),
    User.countDocuments({ role: 'CITIZEN', deletedAt: null }),
  ]);
  return { reports, resolved, wards, citizens, demoReports: demo, aiSimulated: aiProvider().simulated };
});
route(publicRoutes, '/api/v1/public', { method: 'get', path: '/departments', summary: 'Departments', tag: 'Public', auth: 'none' }, async () =>
  (await Department.find({ isActive: true }).sort({ name: 1 }).lean()).map((d) => ({ id: String(d._id), code: d.code, name: d.name, description: d.description })));
