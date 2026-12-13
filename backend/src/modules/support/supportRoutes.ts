import { Router } from 'express';
import {
  createTicket,
  getCustomerTickets,
  getAllTicketsAdmin,
  updateTicketStatusAdmin,
  getTicketMessages,
  addTicketMessage,
} from './supportController.js';
import { authenticate } from '../../middleware/auth.js';
import { requireRole } from '../../middleware/roleGuard.js';

const router = Router();

router.use(authenticate);

router.post('/', createTicket);
router.get('/my-tickets', getCustomerTickets);
router.get('/admin', requireRole(['ADMIN', 'SUPPORT']), getAllTicketsAdmin);
router.put('/admin/:id', requireRole(['ADMIN', 'SUPPORT']), updateTicketStatusAdmin);
router.get('/:id/messages', getTicketMessages);
router.post('/:id/messages', addTicketMessage);

export default router;
