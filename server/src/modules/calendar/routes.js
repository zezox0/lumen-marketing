import { Router } from 'express';
import { requireStaff } from '../../middleware/auth.js';
import * as c from './controller.js';

const r = Router();
r.get('/', c.feed);
r.post('/events', requireStaff, c.createEvent);
r.patch('/events/:id', requireStaff, c.updateEvent);
r.delete('/events/:id', requireStaff, c.deleteEvent);
export default r;
