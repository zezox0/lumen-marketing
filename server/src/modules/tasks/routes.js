import { Router } from 'express';
import { requirePermission, requireAnyPermission, requireStaff } from '../../middleware/auth.js';
import * as c from './controller.js';

const r = Router();
r.use(requireStaff);
r.get('/', c.list); // scoped: employees see their own tasks
r.post('/', requirePermission('manage_tasks'), c.create);
r.get('/:id', c.detail);
r.patch('/:id', requireAnyPermission('manage_tasks', 'update_own_tasks'), c.update);
r.delete('/:id', requirePermission('manage_tasks'), c.remove);
export default r;
