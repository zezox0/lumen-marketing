import { Router } from 'express';
import { requirePermission, requireStaff } from '../../middleware/auth.js';
import { memoryUpload, verifyUploads } from '../../middleware/upload.js';
import * as c from './controller.js';

const r = Router();
r.get('/export/:entity', requirePermission('export_reports'), c.exportEntity);
r.get('/campaign/:id/pdf', requirePermission('view_campaigns'), c.campaignPdf);
r.get('/jobs', requireStaff, c.jobs);
r.get('/import/:entity/fields', requireStaff, c.importFields);
r.get('/import/:entity/template', requireStaff, c.importTemplate);
r.post('/import/:entity/parse', requireStaff, memoryUpload('spreadsheets').single('file'), verifyUploads, c.importParse);
r.post('/import/:entity/validate', requireStaff, c.importValidate);
r.post('/import/:entity/commit', requireStaff, c.importCommit);
export default r;
