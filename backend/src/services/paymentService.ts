import crypto from 'crypto';
import { v4 as uuidv4 } from 'uuid';
import { config, isMockPaymentsAllowed } from '../config/env.js';
import { DbClient, query, transaction } from '../db/index.js';
import { validateOrderTransition } from '../utils/stateMachine.js';
import { sendNotification } from './notificationService.js';
import { recordOrderStatusHistory } from './orderHistoryService.js';

export interface CreateGatewayOrderParams {
  orderId: string;
  amount: number; // in INR
  currency?: string;
  customerEmail: string;
  customerPhone: string;
}

export interface GatewayOrderResult {
  gatewayOrderId: string;
  amount: number;
  currency: string;
  keyId: string;
  mode: 'razorpay' | 'mock';
}

export function hasLiveRazorpayCredentials(): boolean {
  if (process.env.NODE_ENV === 'test') {
    return false;
  }
  const keyId = (config.razorpay.keyId || '').trim();
  const keySecret = (config.razorpay.keySecret || '').trim();
  return (
    Boolean(keyId && keySecret) &&
    keyId.startsWith('rzp_') &&
    keyId !== 'rzp_test_samplekey123456' &&
    keySecret !== 'sample_secret_key_abcdef123456' &&
    !keyId.startsWith('mock_') &&
    !keySecret.startsWith('mock_')
  );
}

function razorpayBasicAuthHeader(): string {
  const credentials = Buffer.from(`${config.razorpay.keyId}:${config.razorpay.keySecret}`).toString('base64');
  return `Basic ${credentials}`;
}

async function fetchGatewayPaymentDetails(
  gatewayPaymentId: string
): Promise<{ id: string; order_id: string; amount: number; currency: string; status: string } | null> {
  if (!hasLiveRazorpayCredentials()) {
    return null;
  }

  const res = await fetch(`https://api.razorpay.com/v1/payments/${encodeURIComponent(gatewayPaymentId)}`, {
    method: 'GET',
    headers: {
      Authorization: razorpayBasicAuthHeader(),
    },
  });

  if (!res.ok) {
    const errBody = await res.text();
    const err: any = new Error(`Razorpay payment lookup failed (${res.status}): ${errBody}`);
    err.statusCode = 502;
    throw err;
  }

  return (await res.json()) as {
    id: string;
    order_id: string;
    amount: number;
    currency: string;
    status: string;
  };
}

export interface WebhookEventParams {
  gatewayEventId: string;
  eventType: string;
  payload: any;
  signature: string;
}

/**
 * Creates a Razorpay gateway order on the backend (uses live Razorpay TEST API when real keys exist)
 */
export async function createRazorpayOrder(params: CreateGatewayOrderParams): Promise<GatewayOrderResult> {
  const currency = params.currency || 'INR';
  let gatewayOrderId = 'order_rzp_' + Date.now() + '_' + Math.random().toString(36).substring(2, 8);
  let mode: 'razorpay' | 'mock' = 'mock';

  if (hasLiveRazorpayCredentials()) {
    const amountPaise = Math.round(Number(params.amount) * 100);
    const response = await fetch('https://api.razorpay.com/v1/orders', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: razorpayBasicAuthHeader(),
      },
      body: JSON.stringify({
        amount: amountPaise,
        currency,
        receipt: params.orderId,
        notes: {
          orderId: params.orderId,
          customerEmail: params.customerEmail,
        },
      }),
    });

    if (!response.ok) {
      const errorText = await response.text();
      const err: any = new Error(`Failed to create Razorpay order (${response.status}): ${errorText}`);
      err.statusCode = 502;
      throw err;
    }

    const rzpOrder = (await response.json()) as { id: string; amount: number; currency: string };
    gatewayOrderId = rzpOrder.id;
    mode = 'razorpay';
  }

  const paymentId = 'pay-' + Date.now() + '-' + Math.random().toString(36).substring(2, 6);
  await query(
    `INSERT INTO payments (id, order_id, gateway, gateway_order_id, amount, currency, status)
     VALUES ($1, $2, 'RAZORPAY', $3, $4, $5, 'PENDING')
     ON CONFLICT (order_id) DO UPDATE
     SET gateway_order_id = EXCLUDED.gateway_order_id,
         amount = EXCLUDED.amount,
         currency = EXCLUDED.currency,
         status = 'PENDING',
         updated_at = NOW()`,
    [paymentId, params.orderId, gatewayOrderId, params.amount, currency]
  );

  return {
    gatewayOrderId,
    amount: params.amount,
    currency,
    keyId: config.razorpay.keyId,
    mode,
  };
}

/**
 * Verifies Razorpay signature using HMAC SHA256
 */
export function verifyRazorpaySignature(
  gatewayOrderId: string,
  gatewayPaymentId: string,
  signature: string
): boolean {
  if (!signature) return false;
  if (isMockPaymentsAllowed(process.env) && signature.startsWith('mock_sig_')) {
    return true;
  }
  const text = `${gatewayOrderId}|${gatewayPaymentId}`;
  const expectedSignature = crypto
    .createHmac('sha256', config.razorpay.keySecret)
    .update(text)
    .digest('hex');

  const sigBuf = Buffer.from(signature);
  const expBuf = Buffer.from(expectedSignature);
  if (sigBuf.length !== expBuf.length) {
    return false;
  }
  return crypto.timingSafeEqual(sigBuf, expBuf);
}

export function verifyWebhookSignature(
  rawBody: string,
  receivedSignature: string
): boolean {
  if (!receivedSignature) return false;
  if (isMockPaymentsAllowed(process.env) && receivedSignature.startsWith('mock_webhook_sig_')) {
    return true;
  }
  const expectedSignature = crypto
    .createHmac('sha256', config.razorpay.webhookSecret)
    .update(rawBody)
    .digest('hex');

  const sigBuf = Buffer.from(receivedSignature);
  const expBuf = Buffer.from(expectedSignature);
  if (sigBuf.length !== expBuf.length) {
    return false;
  }
  return crypto.timingSafeEqual(sigBuf, expBuf);
}

/**
 * Idempotent Payment Verification Handler
 */
export async function processPaymentSuccessIdempotent(
  gatewayOrderId: string,
  gatewayPaymentId: string,
  gatewaySignature: string,
  idempotencyKey?: string,
  rawPayload?: any,
  expectedCustomerId?: string
): Promise<{ success: boolean; message: string; orderId?: string }> {
  return await transaction(async (client) => {
    const payRes = await client.query(
      `SELECT p.*, o.status as order_status, o.customer_id, o.restaurant_id, o.total_amount
       FROM payments p
       JOIN orders o ON o.id = p.order_id
       WHERE p.gateway_order_id = $1
       FOR UPDATE OF p, o`,
      [gatewayOrderId]
    );

    if (payRes.rows.length === 0) {
      return { success: false, message: 'Payment record not found for gateway order ID' };
    }

    const payment = payRes.rows[0];

    if (expectedCustomerId && payment.customer_id !== expectedCustomerId) {
      const err: any = new Error('Forbidden. You do not own this payment order.');
      err.statusCode = 403;
      throw err;
    }

    if (Number(payment.amount) !== Number(payment.total_amount)) {
      const err: any = new Error('Payment amount mismatch against order total.');
      err.statusCode = 400;
      throw err;
    }

    if (payment.status === 'CAPTURED' || payment.status === 'REFUNDED') {
      return {
        success: true,
        message: 'Payment already processed (idempotent no-op)',
        orderId: payment.order_id,
      };
    }

    // Verify amount/order/status directly with Razorpay API when live credentials are active
    let gatewayPayload = rawPayload || {};
    if (hasLiveRazorpayCredentials()) {
      const remotePayment = await fetchGatewayPaymentDetails(gatewayPaymentId);
      if (remotePayment) {
        const expectedPaise = Math.round(Number(payment.amount) * 100);
        if (
          remotePayment.order_id !== gatewayOrderId ||
          Number(remotePayment.amount) !== expectedPaise ||
          remotePayment.currency.toUpperCase() !== String(payment.currency || 'INR').toUpperCase() ||
          !['captured', 'authorized'].includes(remotePayment.status)
        ) {
          const err: any = new Error('Gateway payment details do not match order amount or status.');
          err.statusCode = 400;
          throw err;
        }
        gatewayPayload = remotePayment;
      }
    }

    const key = idempotencyKey || `idemp_pay_${gatewayPaymentId}`;
    await client.query(
      `UPDATE payments
       SET status = 'CAPTURED',
           gateway_payment_id = $1,
           transaction_id = COALESCE(transaction_id, $1),
           gateway_signature = $2,
           idempotency_key = $3,
           paid_at = COALESCE(paid_at, NOW()),
           raw_response = $4,
           updated_at = NOW()
       WHERE id = $5`,
      [gatewayPaymentId, gatewaySignature, key, JSON.stringify(gatewayPayload), payment.id]
    );

    if (payment.order_status === 'PLACED') {
      await client.query(
        `UPDATE orders
         SET payment_status = 'PAID',
             status = 'CONFIRMED',
             order_status = 'CONFIRMED',
             confirmed_at = COALESCE(confirmed_at, NOW()),
             updated_at = NOW()
         WHERE id = $1`,
        [payment.order_id]
      );

      await recordOrderStatusHistory(client, {
        orderId: payment.order_id,
        fromStatus: 'PLACED',
        toStatus: 'CONFIRMED',
        actorId: payment.customer_id,
        reason: 'Payment verified and captured',
      });

      await sendNotification({
        userId: payment.customer_id,
        title: 'Payment Successful & Order Confirmed! 🎉',
        body: `Your payment of ₹${payment.total_amount} was received. The restaurant has been notified!`,
        type: 'PAYMENT_UPDATE',
        data: { orderId: payment.order_id },
      });
    } else if (payment.order_status !== 'REFUNDED') {
      await client.query(
        `UPDATE orders
         SET payment_status = 'PAID',
             updated_at = NOW()
         WHERE id = $1`,
        [payment.order_id]
      );
    }

    return {
      success: true,
      message: 'Payment verified and order confirmed successfully',
      orderId: payment.order_id,
    };
  });
}

/**
 * Idempotent & Out-of-Order Safe Webhook Event Processor backed by payment_events
 */
export async function processWebhookEvent(
  params: WebhookEventParams
): Promise<{ status: string; duplicate: boolean; eventStatus: string; orderId?: string }> {
  return await transaction(async (client) => {
    const eventRowId = 'pe-' + uuidv4().substring(0, 10);

    // Claim gateway_event_id atomically; duplicates hit ON CONFLICT DO NOTHING
    const insertEvent = await client.query<{ id: string }>(
      `INSERT INTO payment_events (id, gateway_event_id, event_type, payload, status, created_at, updated_at)
       VALUES ($1, $2, $3, $4, 'RECEIVED', NOW(), NOW())
       ON CONFLICT (gateway_event_id) DO NOTHING
       RETURNING id`,
      [eventRowId, params.gatewayEventId, params.eventType, JSON.stringify(params.payload || {})]
    );

    if (insertEvent.rows.length === 0) {
      return { status: 'ok', duplicate: true, eventStatus: 'DUPLICATE' };
    }

    let linkedPaymentId: string | null = null;
    let finalEventStatus: 'PROCESSED' | 'IGNORED' | 'FAILED' = 'IGNORED';
    let orderId: string | undefined;

    if (params.eventType === 'payment.captured' || params.eventType === 'order.paid') {
      const paymentEntity = params.payload?.payload?.payment?.entity;
      if (paymentEntity?.order_id) {
        const payRes = await client.query(
          `SELECT p.*, o.status as order_status, o.customer_id, o.total_amount
           FROM payments p
           JOIN orders o ON o.id = p.order_id
           WHERE p.gateway_order_id = $1
           FOR UPDATE OF p, o`,
          [paymentEntity.order_id]
        );

        if (payRes.rows.length > 0) {
          const payment = payRes.rows[0];
          linkedPaymentId = payment.id;
          orderId = payment.order_id;

          if (payment.status === 'CAPTURED' || payment.status === 'REFUNDED') {
            // Already captured or refunded (out-of-order late capture): do not regress state
            finalEventStatus = 'IGNORED';
          } else if (
            (paymentEntity.amount !== undefined &&
              Number(paymentEntity.amount) !== Math.round(Number(payment.amount) * 100)) ||
            (paymentEntity.currency &&
              String(paymentEntity.currency).toUpperCase() !== String(payment.currency || 'INR').toUpperCase())
          ) {
            // Amount or currency mismatch: mark event failed without confirming order
            finalEventStatus = 'FAILED';
          } else {
            await client.query(
              `UPDATE payments
               SET status = 'CAPTURED',
                   gateway_payment_id = $1,
                   transaction_id = COALESCE(transaction_id, $1),
                   gateway_signature = $2,
                   idempotency_key = COALESCE(idempotency_key, $3),
                   paid_at = COALESCE(paid_at, NOW()),
                   raw_response = $4,
                   updated_at = NOW()
               WHERE id = $5`,
              [
                paymentEntity.id,
                params.signature,
                `idemp_webhook_${paymentEntity.id}`,
                JSON.stringify(params.payload || {}),
                payment.id,
              ]
            );

            if (payment.order_status === 'PLACED' || payment.order_status === 'FAILED') {
              await client.query(
                `UPDATE orders
                 SET payment_status = 'PAID',
                     status = 'CONFIRMED',
                     order_status = 'CONFIRMED',
                     confirmed_at = COALESCE(confirmed_at, NOW()),
                     updated_at = NOW()
                 WHERE id = $1`,
                [payment.order_id]
              );
              await recordOrderStatusHistory(client, {
                orderId: payment.order_id,
                fromStatus: payment.order_status,
                toStatus: 'CONFIRMED',
                actorId: null,
                reason: `Payment captured via webhook (${params.eventType})`,
              });
            } else {
              await client.query(
                `UPDATE orders SET payment_status = 'PAID', updated_at = NOW() WHERE id = $1`,
                [payment.order_id]
              );
            }

            finalEventStatus = 'PROCESSED';
          }
        }
      }
    } else if (params.eventType === 'payment.failed') {
      const paymentEntity = params.payload?.payload?.payment?.entity;
      if (paymentEntity?.order_id) {
        const payRes = await client.query(
          `SELECT p.*, o.status as order_status
           FROM payments p
           JOIN orders o ON o.id = p.order_id
           WHERE p.gateway_order_id = $1
           FOR UPDATE OF p, o`,
          [paymentEntity.order_id]
        );

        if (payRes.rows.length > 0) {
          const payment = payRes.rows[0];
          linkedPaymentId = payment.id;
          orderId = payment.order_id;

          // Out-of-order protection: never overwrite CAPTURED or REFUNDED payments with a late failure
          if (payment.status === 'CAPTURED' || payment.status === 'REFUNDED') {
            finalEventStatus = 'IGNORED';
          } else {
            await client.query(
              `UPDATE payments
               SET status = 'FAILED',
                   gateway_payment_id = COALESCE(gateway_payment_id, $1),
                   failure_reason = $2,
                   raw_response = $3,
                   updated_at = NOW()
               WHERE id = $4`,
              [
                paymentEntity.id || null,
                paymentEntity.error_description || 'Payment failed at gateway',
                JSON.stringify(params.payload || {}),
                payment.id,
              ]
            );

            if (payment.order_status === 'PLACED') {
              await client.query(
                `UPDATE orders
                 SET payment_status = 'FAILED',
                     status = 'FAILED',
                     order_status = 'FAILED',
                     updated_at = NOW()
                 WHERE id = $1`,
                [payment.order_id]
              );
              await recordOrderStatusHistory(client, {
                orderId: payment.order_id,
                fromStatus: 'PLACED',
                toStatus: 'FAILED',
                actorId: null,
                reason: paymentEntity.error_description || 'Payment failed at gateway',
              });
            } else {
              await client.query(
                `UPDATE orders SET payment_status = 'FAILED', updated_at = NOW() WHERE id = $1`,
                [payment.order_id]
              );
            }

            finalEventStatus = 'PROCESSED';
          }
        }
      }
    } else if (params.eventType === 'refund.processed' || params.eventType === 'refund.created') {
      const refundEntity = params.payload?.payload?.refund?.entity;
      const gatewayPaymentId = refundEntity?.payment_id;
      if (gatewayPaymentId) {
        const payRes = await client.query(
          `SELECT p.*, o.status as order_status
           FROM payments p
           JOIN orders o ON o.id = p.order_id
           WHERE p.gateway_payment_id = $1
           FOR UPDATE OF p, o`,
          [gatewayPaymentId]
        );

        if (payRes.rows.length > 0) {
          const payment = payRes.rows[0];
          linkedPaymentId = payment.id;
          orderId = payment.order_id;
          const refundStatus = params.eventType === 'refund.processed' ? 'COMPLETED' : 'INITIATED';
          const refundAmount = refundEntity?.amount ? Number((Number(refundEntity.amount) / 100).toFixed(2)) : Number(payment.amount);

          const existingRefund = await client.query(
            `SELECT id FROM refunds WHERE order_id = $1 OR (gateway_refund_id IS NOT NULL AND gateway_refund_id = $2) LIMIT 1`,
            [payment.order_id, refundEntity?.id || '']
          );

          if (existingRefund.rows.length === 0) {
            await client.query(
              `INSERT INTO refunds (id, payment_id, order_id, amount, status, reason, gateway_refund_id, created_at, updated_at)
               VALUES ($1, $2, $3, $4, $5, $6, $7, NOW(), NOW())`,
              [
                'ref-' + uuidv4().substring(0, 10),
                payment.id,
                payment.order_id,
                refundAmount,
                refundStatus,
                refundEntity?.notes?.reason || 'Gateway refund webhook',
                refundEntity?.id || null,
              ]
            );
          } else {
            await client.query(
              `UPDATE refunds SET status = $1, gateway_refund_id = COALESCE(gateway_refund_id, $2), updated_at = NOW() WHERE id = $3`,
              [refundStatus, refundEntity?.id || null, existingRefund.rows[0].id]
            );
          }

          if (refundStatus === 'COMPLETED') {
            await client.query(`UPDATE payments SET status = 'REFUNDED', updated_at = NOW() WHERE id = $1`, [payment.id]);
            if (payment.order_status !== 'REFUNDED') {
              await client.query(
                `UPDATE orders SET status = 'REFUNDED', order_status = 'REFUNDED', payment_status = 'REFUNDED', updated_at = NOW() WHERE id = $1`,
                [payment.order_id]
              );
              await recordOrderStatusHistory(client, {
                orderId: payment.order_id,
                fromStatus: payment.order_status,
                toStatus: 'REFUNDED',
                actorId: null,
                reason: 'Refund completed via gateway webhook',
              });
            }
          }
          finalEventStatus = 'PROCESSED';
        }
      }
    }

    await client.query(
      `UPDATE payment_events
       SET payment_id = $1, status = $2, processed_at = NOW(), updated_at = NOW()
       WHERE id = $3`,
      [linkedPaymentId, finalEventStatus, eventRowId]
    );

    return { status: 'ok', duplicate: false, eventStatus: finalEventStatus, orderId };
  });
}

async function executeRefundWithClient(
  client: DbClient,
  orderId: string,
  reason: string,
  actorId: string,
  actorRole: string
): Promise<{ success: boolean; refundId: string; refundAmount: number; message: string }> {
  const orderRes = await client.query(
    `SELECT o.*
     FROM orders o
     WHERE o.id = $1
     FOR UPDATE`,
    [orderId]
  );

  if (orderRes.rows.length === 0) {
    const err: any = new Error('Order not found');
    err.statusCode = 404;
    throw err;
  }

  const order = orderRes.rows[0];

  if (order.payment_status !== 'PAID') {
    const err: any = new Error(`Cannot refund order with payment status '${order.payment_status}'`);
    err.statusCode = 400;
    throw err;
  }

  const payRes = await client.query(
    `SELECT * FROM payments WHERE order_id = $1 FOR UPDATE`,
    [orderId]
  );

  if (payRes.rows.length === 0) {
    const err: any = new Error('Payment record not found for order');
    err.statusCode = 404;
    throw err;
  }

  const payment = payRes.rows[0];
  const refundAmount = Number(order.total_amount);

  validateOrderTransition(order.status, 'REFUND_INITIATED');
  validateOrderTransition('REFUND_INITIATED', 'REFUNDED');

  await client.query(
    `UPDATE orders
     SET status = 'REFUNDED',
         order_status = 'REFUNDED',
         payment_status = 'REFUNDED',
         cancellation_reason = $1,
         cancelled_at = COALESCE(cancelled_at, NOW()),
         updated_at = NOW()
     WHERE id = $2`,
    [reason, orderId]
  );

  await recordOrderStatusHistory(client, {
    orderId,
    fromStatus: order.status,
    toStatus: 'REFUND_INITIATED',
    actorId,
    reason,
  });
  await recordOrderStatusHistory(client, {
    orderId,
    fromStatus: 'REFUND_INITIATED',
    toStatus: 'REFUNDED',
    actorId,
    reason,
  });

  await client.query(
    `UPDATE payments
     SET status = 'REFUNDED',
         updated_at = NOW()
     WHERE id = $1`,
    [payment.id]
  );

  const refundId = 'ref-' + uuidv4().substring(0, 10);
  let gatewayRefundId = 'rfnd_rzp_' + uuidv4().substring(0, 10);

  if (hasLiveRazorpayCredentials() && payment.gateway_payment_id) {
    const rzpRefundRes = await fetch(
      `https://api.razorpay.com/v1/payments/${encodeURIComponent(payment.gateway_payment_id)}/refund`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: razorpayBasicAuthHeader(),
        },
        body: JSON.stringify({
          amount: Math.round(refundAmount * 100),
          notes: { orderId, reason },
        }),
      }
    );

    if (!rzpRefundRes.ok) {
      const errText = await rzpRefundRes.text();
      const err: any = new Error(`Razorpay refund failed (${rzpRefundRes.status}): ${errText}`);
      err.statusCode = 502;
      throw err;
    }

    const rzpRefund = (await rzpRefundRes.json()) as { id: string };
    gatewayRefundId = rzpRefund.id;
  }

  await client.query(
    `INSERT INTO refunds (id, payment_id, order_id, amount, status, reason, gateway_refund_id, created_at, updated_at)
     VALUES ($1, $2, $3, $4, 'COMPLETED', $5, $6, NOW(), NOW())`,
    [refundId, payment.id, orderId, refundAmount, reason, gatewayRefundId]
  );

  await client.query(
    `INSERT INTO audit_events (id, actor_id, actor_role, action, entity, entity_id, reason, metadata)
     VALUES ($1, $2, $3, 'PROCESS_REFUND', 'ORDER', $4, $5, $6)`,
    [
      'ae-' + uuidv4().substring(0, 10),
      actorId,
      actorRole,
      orderId,
      reason,
      JSON.stringify({ refundId, refundAmount, gatewayRefundId, originalTotal: order.total_amount }),
    ]
  );

  await sendNotification({
    userId: order.customer_id,
    title: 'Refund Processed 💳',
    body: `A full refund of ₹${refundAmount} has been processed for order ${order.order_number}. Reason: ${reason}`,
    type: 'PAYMENT_UPDATE',
    data: { orderId, refundId, refundAmount },
  });

  return {
    success: true,
    refundId,
    refundAmount,
    message: `Refund of ₹${refundAmount} successfully executed.`,
  };
}

/**
 * Initiates and executes refund lifecycle and persists refunds row
 */
export async function processRefund(
  orderId: string,
  reason: string,
  actorId: string,
  actorRole: string,
  externalClient?: DbClient
): Promise<{ success: boolean; refundId: string; refundAmount: number; message: string }> {
  if (externalClient) {
    return executeRefundWithClient(externalClient, orderId, reason, actorId, actorRole);
  }
  return await transaction(async (client) => executeRefundWithClient(client, orderId, reason, actorId, actorRole));
}
