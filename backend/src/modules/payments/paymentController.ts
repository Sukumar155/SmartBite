import { Request, Response, NextFunction } from 'express';
import { z } from 'zod';
import { query } from '../../db/index.js';
import {
  verifyRazorpaySignature,
  verifyWebhookSignature,
  processPaymentSuccessIdempotent,
  processWebhookEvent,
  processRefund,
} from '../../services/paymentService.js';

const verifyPaymentSchema = z.object({
  gatewayOrderId: z.string(),
  gatewayPaymentId: z.string(),
  gatewaySignature: z.string(),
});

const refundRequestSchema = z.object({
  orderId: z.string(),
  reason: z.string().min(3),
});

export async function verifyPayment(req: Request, res: Response, next: NextFunction) {
  try {
    const { gatewayOrderId, gatewayPaymentId, gatewaySignature } = verifyPaymentSchema.parse(req.body);

    const isValid = verifyRazorpaySignature(gatewayOrderId, gatewayPaymentId, gatewaySignature);
    if (!isValid) {
      res.status(400).json({ success: false, message: 'Invalid payment signature. Verification failed.' });
      return;
    }

    const expectedCustomerId = req.user!.role === 'ADMIN' ? undefined : req.user!.id;
    const result = await processPaymentSuccessIdempotent(
      gatewayOrderId,
      gatewayPaymentId,
      gatewaySignature,
      `idemp_client_${gatewayPaymentId}`,
      undefined,
      expectedCustomerId
    );

    res.json(result);
  } catch (err) {
    next(err);
  }
}

export async function handleRazorpayWebhook(req: Request, res: Response, next: NextFunction) {
  try {
    const signature = (req.headers['x-razorpay-signature'] as string) || '';
    const rawBody = JSON.stringify(req.body);

    const isVerified = verifyWebhookSignature(rawBody, signature);
    if (!isVerified) {
      res.status(400).json({ success: false, message: 'Invalid webhook signature' });
      return;
    }

    const event = String(req.body.event || 'unknown');
    const entityId =
      req.body.payload?.payment?.entity?.id ||
      req.body.payload?.refund?.entity?.id ||
      req.body.payload?.order?.entity?.id ||
      'none';
    const gatewayEventId =
      (req.headers['x-razorpay-event-id'] as string) ||
      req.body.event_id ||
      req.body.id ||
      `evt_${event}_${entityId}`;

    const result = await processWebhookEvent({
      gatewayEventId,
      eventType: event,
      payload: req.body,
      signature,
    });

    res.status(200).json({ status: 'ok', duplicate: result.duplicate, eventStatus: result.eventStatus });
  } catch (err) {
    next(err);
  }
}

export async function initiateRefund(req: Request, res: Response, next: NextFunction) {
  try {
    const { orderId, reason } = refundRequestSchema.parse(req.body);
    const actorId = req.user!.id;
    const actorRole = req.user!.role;

    const result = await processRefund(orderId, reason, actorId, actorRole);
    res.json(result);
  } catch (err) {
    next(err);
  }
}

export async function getOrderRefunds(req: Request, res: Response, next: NextFunction) {
  try {
    const { orderId } = req.params;
    const orderRes = await query<{ id: string; customer_id: string }>(
      'SELECT id, customer_id FROM orders WHERE id = $1',
      [orderId]
    );

    if (orderRes.rows.length === 0) {
      res.status(404).json({ success: false, message: 'Order not found' });
      return;
    }

    if (req.user!.role !== 'ADMIN' && orderRes.rows[0].customer_id !== req.user!.id) {
      res.status(403).json({ success: false, message: 'Forbidden. You do not have access to this order.' });
      return;
    }

    const refundsRes = await query(
      'SELECT * FROM refunds WHERE order_id = $1 ORDER BY created_at DESC',
      [orderId]
    );

    res.json({ success: true, refunds: refundsRes.rows });
  } catch (err) {
    next(err);
  }
}
