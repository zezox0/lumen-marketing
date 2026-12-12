import { Router } from 'express';
import { requirePermission, requireStaff } from '../../middleware/auth.js';
import { diskUpload, verifyUploads } from '../../middleware/upload.js';
import * as c from './controller.js';

const r = Router();
r.use(requireStaff, requirePermission('view_budgets'));
r.get('/summary', c.summary);
r.get('/expenses', c.list);
r.post('/expenses', requirePermission('manage_budgets'), c.create);
r.patch('/expenses/:id', requirePermission('manage_budgets'), c.update);
r.delete('/expenses/:id', requirePermission('manage_budgets'), c.remove);
r.post('/expenses/:id/receipt', requirePermission('manage_budgets'), diskUpload('documents', { maxFiles: 1 }).single('receipt'), verifyUploads, c.uploadReceipt);
r.get('/expenses/:id/receipt', c.downloadReceipt);
export default r;
