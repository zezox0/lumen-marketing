import { Router } from 'express';
import { requirePermission } from '../../middleware/auth.js';
import { diskUpload, verifyUploads } from '../../middleware/upload.js';
import * as c from './controller.js';

const r = Router();
r.get('/', c.list); // scoped: clients only ever see approved/published content of their campaigns
r.post('/', requirePermission('manage_content'), c.create);
r.get('/:id', c.detail);
r.patch('/:id', requirePermission('manage_content'), c.update);
r.delete('/:id', requirePermission('manage_content'), c.remove);
r.post('/:id/assets', requirePermission('manage_content'), diskUpload('documents').array('files', 10), verifyUploads, c.uploadAssets);
r.get('/:id/assets/:assetId', c.downloadAsset);
r.delete('/:id/assets/:assetId', requirePermission('manage_content'), c.deleteAsset);
export default r;
