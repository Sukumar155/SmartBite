import { Request, Response, NextFunction } from 'express';
import { v4 as uuidv4 } from 'uuid';
import { z } from 'zod';
import { query } from '../../db/index.js';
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

export async function createTicket(req: Request, res: Response, next: NextFunction) {
  try {
    const userId = req.user!.id;
    const data = createTicketSchema.parse(req.body);

    const ticketId = 'tkt-' + uuidv4().substring(0, 8);
    const ticketNumber = 'TKT-' + new Date().getFullYear() + '-' + Math.floor(1000 + Math.random() * 9000);

    await query(
      `INSERT INTO support_tickets (
        id, ticket_number, customer_id, order_id, issue_type, subject, description, status, priority
      ) VALUES ($1, $2, $3, $4, $5, $6, $7, 'OPEN', $8)`,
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

    const created = await query('SELECT * FROM support_tickets WHERE id = $1', [ticketId]);
    res.status(201).json({
      success: true,
      message: 'Support ticket raised successfully. Our customer delight team will review it shortly.',
      ticket: created.rows[0],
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

    const result = await query(
      `UPDATE support_tickets
       SET status = $1,
           resolution_notes = COALESCE($2, resolution_notes),
           assigned_admin_id = COALESCE($3, assigned_admin_id),
           updated_at = NOW()
       WHERE id = $4
       RETURNING *`,
      [status, resolutionNotes || null, assignedAdminId || req.user!.id, id]
    );

    if (result.rows.length === 0) {
      res.status(404).json({ success: false, message: 'Ticket not found' });
      return;
    }

    const ticket = result.rows[0];

    await logAuditEvent({
      actorId: req.user!.id,
      actorRole: req.user!.role,
      action: 'UPDATE_SUPPORT_TICKET',
      entity: 'SUPPORT_TICKET',
      entityId: id,
      reason: resolutionNotes,
      metadata: { status, assignedAdminId },
    });

    // Notify customer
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
