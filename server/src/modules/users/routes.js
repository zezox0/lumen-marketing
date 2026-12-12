import { Router } from 'express';
import { requirePermission, requireAnyPermission, requireStaff } from '../../middleware/auth.js';
import { diskUpload, verifyUploads } from '../../middleware/upload.js';
import * as c from './controller.js';
import * as teams from './teams.js';

export const usersRouter = Router();
usersRouter.get('/:id/avatar', c.avatar);
usersRouter.use(requireStaff);
usersRouter.get('/options', requireAnyPermission('assign_campaigns', 'manage_tasks', 'manage_employees', 'manage_content', 'create_campaigns'), c.options);
usersRouter.get('/permissions', c.catalog);
usersRouter.get('/departments', requirePermission('manage_employees'), c.departments);
usersRouter.post('/:id/avatar', diskUpload('images', { maxFiles: 1 }).single('avatar'), verifyUploads, c.uploadAvatar);
usersRouter.get('/', requirePermission('manage_employees'), c.list);
usersRouter.post('/', requirePermission('manage_employees'), c.create);
usersRouter.get('/:id', c.detail); // scoped: non-managers can only open their own profile
usersRouter.patch('/:id', requirePermission('manage_employees'), c.update);
usersRouter.delete('/:id', requirePermission('manage_employees'), c.remove);
usersRouter.put('/:id/permissions', requirePermission('manage_employees'), c.setPermissions);

export const teamsRouter = Router();
teamsRouter.use(requireStaff);
teamsRouter.get('/', teams.list);
teamsRouter.post('/', requirePermission('manage_employees'), teams.create);
teamsRouter.patch('/:id', requirePermission('manage_employees'), teams.update);
teamsRouter.delete('/:id', requirePermission('manage_employees'), teams.remove);
