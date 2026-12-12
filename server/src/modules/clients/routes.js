import { Router } from 'express';
import { requirePermission, requireStaff } from '../../middleware/auth.js';
import { diskUpload, verifyUploads } from '../../middleware/upload.js';
import * as c from './controller.js';

const r = Router();
r.use(requireStaff);
r.get('/', requirePermission('view_clients'), c.list);
r.get('/industries', requirePermission('view_clients'), c.industries);
r.post('/', requirePermission('manage_clients'), c.create);
r.get('/:id', requirePermission('view_clients'), c.detail);
r.patch('/:id', requirePermission('manage_clients'), c.update);
r.delete('/:id', requirePermission('manage_clients'), c.remove);
r.post('/:id/documents', requirePermission('manage_clients'), diskUpload('documents').array('files', 10), verifyUploads, c.uploadDocuments);
r.get('/:id/documents/:docId', requirePermission('view_clients'), c.downloadDocument);
r.delete('/:id/documents/:docId', requirePermission('manage_clients'), c.deleteDocument);
export default r;
