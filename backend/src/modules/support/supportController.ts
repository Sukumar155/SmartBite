import { Request, Response, NextFunction } from 'express';
import { v4 as uuidv4 } from 'uuid';
import { z } from 'zod';
import { query, transaction } from '../../db/index.js';
import { logAuditEvent } from '../../services/auditService.js';
import { sendNotification } from '../../services/notificationService.js';

const createTicketSchema = z.object({
  orderId: z.string().optional(),
  issueType: z.enum(['ORDER_DELAYED', 'WRONG_ITEMS', 'MISSING_ITEMS', 'FOOD_QUALITY', 'PAYMENT_ISSUE', 'OTHER']),
  subject: z.string().min(3),
  description: z.string().min(5),
  priority: z.enum(['LOW', 'MEDIUM', 'HIGH', 'URGENT']).default('MEDIUM'),
});

const updateTicketSchema = z.object({
  status: z.enum(['OPEN', 'IN_PROGRESS', 'RESOLVED', 'REOPENED', 'CLOSED']),
  resolutionNotes: z.string().optional(),
  assignedAdminId: z.string().optional(),
});

const createMessageSchema = z.object({
  message: z.string().min(1, 'Message cannot be empty'),
  isInternal: z.boolean().default(false),
});

export async function createTicket(req: Request, res: Response, next: NextFunction) {
  try {
    const userId = req.user!.id;
    const data = createTicketSchema.parse(req.body);

    const ticketId = 'tkt-' + uuidv4().substring(0, 8);
    const ticketNumber = 'TKT-' + new Date().getFullYear() + '-' + Math.floor(1000 + Math.random() * 9000);

    const createdTicket = await transaction(async (client) => {
      if (data.orderId) {
        const ordRes = await client.query('SELECT id, customer_id FROM orders WHERE id = $1', [data.orderId]);
        if (ordRes.rows.length === 0) {
          const err: any = new Error('Order not found');
          err.statusCode = 404;
          throw err;
        }
        if (req.user!.role === 'CUSTOMER' && ordRes.rows[0].customer_id !== userId) {
          const err: any = new Error('Forbidden. You cannot raise a ticket for another user order.');
          err.statusCode = 403;
          throw err;
        }
      }

      const tRes = await client.query(
        `INSERT INTO support_tickets (
          id, ticket_number, customer_id, user_id, order_id, issue_type, category,
          subject, description, status, priority, created_at, updated_at
        ) VALUES ($1, $2, $3, $3, $4, $5, $5, $6, $7, 'OPEN', $8, NOW(), NOW())
        RETURNING *`,
        [
          ticketId,
          ticketNumber,
          userId,
          data.orderId || null,
          data.issueType,
          data.subject,
          data.description,
          data.priority,
        ]
      );

      await client.query(
        `INSERT INTO ticket_messages (id, ticket_id, sender_id, sender_role, message, is_internal, created_at, updated_at)
         VALUES ($1, $2, $3, $4, $5, false, NOW(), NOW())`,
        ['tm-' + uuidv4().substring(0, 10), ticketId, userId, req.user!.role, data.description]
      );

      return tRes.rows[0];
    });

    res.status(201).json({
      success: true,
      message: 'Support ticket raised successfully. Our customer delight team will review it shortly.',
      ticket: createdTicket,
    });
  } catch (err) {
    next(err);
  }
}

export async function getCustomerTickets(req: Request, res: Response, next: NextFunction) {
  try {
    const userId = req.user!.id;
    const result = await query(
      `SELECT st.*, o.order_number, r.name as restaurant_name
       FROM support_tickets st
       LEFT JOIN orders o ON o.id = st.order_id
       LEFT JOIN restaurants r ON r.id = o.restaurant_id
       WHERE st.customer_id = $1
       ORDER BY st.created_at DESC`,
      [userId]
    );

    res.json({ success: true, tickets: result.rows });
  } catch (err) {
    next(err);
  }
}

export async function getAllTicketsAdmin(req: Request, res: Response, next: NextFunction) {
  try {
    const { status } = req.query;

    let sql = `
      SELECT st.*, u.name as customer_name, u.phone as customer_phone, u.email as customer_email,
             o.order_number, o.total_amount, o.status as order_status,
             r.name as restaurant_name
      FROM support_tickets st
      JOIN users u ON u.id = st.customer_id
      LEFT JOIN orders o ON o.id = st.order_id
      LEFT JOIN restaurants r ON r.id = o.restaurant_id
    `;
    const params: any[] = [];

    if (status) {
      sql += ' WHERE st.status = $1';
      params.push(status);
    }

    sql += ' ORDER BY st.created_at DESC';

    const result = await query(sql, params);
    res.json({ success: true, tickets: result.rows });
  } catch (err) {
    next(err);
  }
}

export async function updateTicketStatusAdmin(req: Request, res: Response, next: NextFunction) {
  try {
    const { id } = req.params;
    const { status, resolutionNotes, assignedAdminId } = updateTicketSchema.parse(req.body);
    const staffId = req.user!.id;

    const ticket = await transaction(async (client) => {
      const result = await client.query(
        `UPDATE support_tickets
         SET status = $1,
             resolution_notes = COALESCE($2, resolution_notes),
             assigned_admin_id = COALESCE($3, assigned_admin_id),
             assigned_to = COALESCE($3, assigned_to),
             updated_at = NOW()
         WHERE id = $4
         RETURNING *`,
        [status, resolutionNotes || null, assignedAdminId || staffId, id]
      );

      if (result.rows.length === 0) {
        return null;
      }

      if (resolutionNotes) {
        await client.query(
          `INSERT INTO ticket_messages (id, ticket_id, sender_id, sender_role, message, is_internal, created_at, updated_at)
           VALUES ($1, $2, $3, $4, $5, false, NOW(), NOW())`,
          ['tm-' + uuidv4().substring(0, 10), id, staffId, req.user!.role, resolutionNotes]
        );
      }

      return result.rows[0];
    });

    if (!ticket) {
      res.status(404).json({ success: false, message: 'Ticket not found' });
      return;
    }

    await logAuditEvent({
      actorId: staffId,
      actorRole: req.user!.role,
      action: 'UPDATE_SUPPORT_TICKET',
      entity: 'SUPPORT_TICKET',
      entityId: id,
      reason: resolutionNotes,
      metadata: { status, assignedAdminId },
    });

    await sendNotification({
      userId: ticket.customer_id,
      title: `Support Ticket Update: ${ticket.ticket_number}`,
      body: `Your ticket regarding "${ticket.subject}" has been marked as ${status}. Notes: ${resolutionNotes || 'No extra notes.'}`,
      type: 'SYSTEM',
    });

    res.json({ success: true, message: 'Ticket updated', ticket });
  } catch (err) {
    next(err);
  }
}

export async function getTicketMessages(req: Request, res: Response, next: NextFunction) {
  try {
    const { id } = req.params;
    const userId = req.user!.id;
    const isStaff = req.user!.role === 'ADMIN' || req.user!.role === 'SUPPORT';

    const ticketRes = await query<{ id: string; customer_id: string }>(
      'SELECT id, customer_id FROM support_tickets WHERE id = $1',
      [id]
    );

    if (ticketRes.rows.length === 0) {
      res.status(404).json({ success: false, message: 'Ticket not found' });
      return;
    }

    if (!isStaff && ticketRes.rows[0].customer_id !== userId) {
      res.status(403).json({ success: false, message: 'Forbidden. You do not have access to this support ticket.' });
      return;
    }

    const msgRes = await query(
      `SELECT tm.*, u.name as sender_name
       FROM ticket_messages tm
       LEFT JOIN users u ON u.id = tm.sender_id
       WHERE tm.ticket_id = $1 ${isStaff ? '' : 'AND tm.is_internal = false'}
       ORDER BY tm.created_at ASC`,
      [id]
    );

    res.json({ success: true, messages: msgRes.rows });
  } catch (err) {
    next(err);
  }
}

export async function addTicketMessage(req: Request, res: Response, next: NextFunction) {
  try {
    const { id } = req.params;
    const userId = req.user!.id;
    const isStaff = req.user!.role === 'ADMIN' || req.user!.role === 'SUPPORT';
    const data = createMessageSchema.parse(req.body);

    const created = await transaction(async (client) => {
      const ticketRes = await client.query<{ id: string; customer_id: string }>(
        'SELECT id, customer_id FROM support_tickets WHERE id = $1 FOR UPDATE',
        [id]
      );

      if (ticketRes.rows.length === 0) {
        const err: any = new Error('Ticket not found');
        err.statusCode = 404;
        throw err;
      }

      if (!isStaff && ticketRes.rows[0].customer_id !== userId) {
        const err: any = new Error('Forbidden. You do not have access to this support ticket.');
        err.statusCode = 403;
        throw err;
      }

      const isInternal = isStaff ? Boolean(data.isInternal) : false;
      const msgRes = await client.query(
        `INSERT INTO ticket_messages (id, ticket_id, sender_id, sender_role, message, is_internal, created_at, updated_at)
         VALUES ($1, $2, $3, $4, $5, $6, NOW(), NOW())
         RETURNING *`,
        ['tm-' + uuidv4().substring(0, 10), id, userId, req.user!.role, data.message, isInternal]
      );

      await client.query(`UPDATE support_tickets SET updated_at = NOW() WHERE id = $1`, [id]);

      return msgRes.rows[0];
    });

    res.status(201).json({ success: true, message: created });
  } catch (err) {
    next(err);
  }
}
