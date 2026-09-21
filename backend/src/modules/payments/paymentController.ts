import { Request, Response, NextFunction } from 'express';
import { z } from 'zod';
import {
  verifyRazorpaySignature,
  verifyWebhookSignature,
  processPaymentSuccessIdempotent,
  processRefund,
} from '../../services/paymentService.js';
import { logAuditEvent } from '../../services/auditService.js';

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

    const result = await processPaymentSuccessIdempotent(
      gatewayOrderId,
      gatewayPaymentId,
      gatewaySignature,
      `idemp_client_${gatewayPaymentId}`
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

    // Verify webhook signature (never trust client)
    const isVerified = verifyWebhookSignature(rawBody, signature);
    if (!isVerified) {
      console.warn('Webhook signature mismatch!');
      res.status(400).json({ success: false, message: 'Invalid webhook signature' });
      return;
    }

    const event = req.body.event;
    console.log(`[Razorpay Webhook Event Received]: ${event}`);

    if (event === 'payment.captured' || event === 'order.paid') {
      const paymentEntity = req.body.payload?.payment?.entity;
      if (paymentEntity) {
        await processPaymentSuccessIdempotent(
          paymentEntity.order_id,
          paymentEntity.id,
          signature,
          `idemp_webhook_${paymentEntity.id}`,
          req.body
        );
      }
    }

    // Always respond 200 OK immediately to gateway to acknowledge receipt
    res.status(200).json({ status: 'ok' });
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
