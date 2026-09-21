import { Router } from 'express';
import {
  createTicket,
  getCustomerTickets,
  getAllTicketsAdmin,
  updateTicketStatusAdmin,
} from './supportController.js';
import { authenticate } from '../../middleware/auth.js';
import { requireRole } from '../../middleware/roleGuard.js';

const router = Router();

router.use(authenticate);

router.post('/', createTicket);
router.get('/my-tickets', getCustomerTickets);
router.get('/admin', requireRole(['ADMIN']), getAllTicketsAdmin);
router.put('/admin/:id', requireRole(['ADMIN']), updateTicketStatusAdmin);

export default router;
