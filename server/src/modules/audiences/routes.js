import { Router } from 'express';
import { requirePermission, requireStaff } from '../../middleware/auth.js';
import * as c from './controller.js';

const r = Router();
r.use(requireStaff, requirePermission('view_audiences'));
r.get('/', c.list);
r.get('/analytics', c.analytics);
r.get('/compare', c.compare);
r.post('/', requirePermission('manage_audiences'), c.create);
r.get('/:id', c.detail);
r.patch('/:id', requirePermission('manage_audiences'), c.update);
r.delete('/:id', requirePermission('manage_audiences'), c.remove);
r.put('/:id/campaigns', requirePermission('manage_audiences'), c.setCampaigns);
export default r;
