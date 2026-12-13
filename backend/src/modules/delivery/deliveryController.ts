import { Request, Response, NextFunction } from 'express';
import { v4 as uuidv4 } from 'uuid';
import { z } from 'zod';
import { query, transaction } from '../../db/index.js';
import { validateOrderTransition } from '../../utils/stateMachine.js';
import { interpolateCoordinates } from '../../services/locationService.js';
import { sendNotification } from '../../services/notificationService.js';
import { recordOrderStatusHistory } from '../../services/orderHistoryService.js';

const updateLocationSchema = z.object({
  latitude: z.number().min(-90).max(90),
  longitude: z.number().min(-180).max(180),
  heading: z.number().optional(),
  speed: z.number().min(0).optional(),
  progressRatio: z.number().min(0).max(1).optional(),
});

const partnerProfileSchema = z.object({
  vehicleType: z.enum(['BIKE', 'SCOOTER', 'BICYCLE', 'EV', 'CAR']),
  serviceArea: z.string().min(2).max(150).optional(),
  isAvailable: z.boolean().optional(),
});

const updateDeliveryStatusSchema = z.object({
  status: z.enum(['PICKED_UP', 'OUT_FOR_DELIVERY', 'DELIVERED', 'CANCELLED']),
});

export async function getAvailableFeed(req: Request, res: Response, next: NextFunction) {
  try {
    const partnerId = req.user!.id;

    // Verification gate check across users + delivery_partners
    const partnerRes = await query(
      `SELECT u.is_verified, dp.id as dp_id, dp.vehicle_type, dp.verification_status, dp.is_available, dp.service_area
       FROM users u
       LEFT JOIN delivery_partners dp ON dp.user_id = u.id
       WHERE u.id = $1`,
      [partnerId]
    );
    const partnerRow = partnerRes.rows[0];
    const isPartnerVerified =
      partnerRow &&
      partnerRow.is_verified &&
      (!partnerRow.dp_id || partnerRow.verification_status === 'VERIFIED');

    if (!isPartnerVerified) {
      res.status(403).json({
        success: false,
        isVerified: false,
        message: 'Your delivery partner account is pending admin background & vehicle verification. Assignments will appear once verified.',
      });
      return;
    }

    // Check if partner already has an active in-progress assignment
    const activeRes = await query(
      `SELECT o.*, da.id as assignment_id, da.status as assignment_status, da.estimated_earnings,
              r.name as restaurant_name, r.address as restaurant_address, r.latitude as restaurant_lat, r.longitude as restaurant_lng,
              r.phone as restaurant_phone
       FROM orders o
       JOIN delivery_assignments da ON da.order_id = o.id
       JOIN restaurants r ON r.id = o.restaurant_id
       WHERE da.delivery_partner_id = $1 AND da.status = 'ACCEPTED' AND o.status NOT IN ('DELIVERED', 'CANCELLED', 'FAILED', 'REFUNDED')
       LIMIT 1`,
      [partnerId]
    );

    // Fetch open delivery requests
    const openFeedRes = await query(
      `SELECT da.id as assignment_id, da.order_id, da.estimated_earnings, da.distance_km, da.created_at,
              o.order_number, o.status as order_status, o.total_amount, o.item_total,
              r.name as restaurant_name, r.address as restaurant_address, r.latitude as restaurant_lat, r.longitude as restaurant_lng,
              (o.delivery_address_snapshot->>'city') as customer_city,
              (o.delivery_address_snapshot->>'landmark') as customer_landmark
       FROM delivery_assignments da
       JOIN orders o ON o.id = da.order_id
       JOIN restaurants r ON r.id = o.restaurant_id
       WHERE da.status = 'REQUESTED'
         AND o.delivery_partner_id IS NULL
         AND o.status IN ('CONFIRMED', 'PREPARING', 'READY_FOR_PICKUP')
         AND (o.payment_method = 'COD' OR o.payment_status = 'PAID')
       ORDER BY da.created_at DESC`
    );

    res.json({
      success: true,
      isVerified: true,
      partnerProfile: partnerRow.dp_id
        ? {
            id: partnerRow.dp_id,
            vehicleType: partnerRow.vehicle_type,
            verificationStatus: partnerRow.verification_status,
            isAvailable: partnerRow.is_available,
            serviceArea: partnerRow.service_area,
          }
        : null,
      activeOrder: activeRes.rows.length > 0 ? activeRes.rows[0] : null,
      feed: openFeedRes.rows,
    });
  } catch (err) {
    next(err);
  }
}

export async function getPartnerProfile(req: Request, res: Response, next: NextFunction) {
  try {
    const userId = req.user!.id;
    const result = await query(
      `SELECT dp.*, u.name, u.email, u.phone, u.is_verified
       FROM users u
       LEFT JOIN delivery_partners dp ON dp.user_id = u.id
       WHERE u.id = $1`,
      [userId]
    );

    if (result.rows.length === 0) {
      res.status(404).json({ success: false, message: 'Delivery partner not found' });
      return;
    }

    res.json({ success: true, profile: result.rows[0] });
  } catch (err) {
    next(err);
  }
}

export async function upsertPartnerProfile(req: Request, res: Response, next: NextFunction) {
  try {
    const userId = req.user!.id;
    const data = partnerProfileSchema.parse(req.body);

    const profile = await transaction(async (client) => {
      const userRes = await client.query<{ is_verified: boolean }>(
        'SELECT is_verified FROM users WHERE id = $1',
        [userId]
      );
      if (userRes.rows.length === 0) {
        const err: any = new Error('User not found');
        err.statusCode = 404;
        throw err;
      }

      const defaultVerification = userRes.rows[0].is_verified ? 'VERIFIED' : 'PENDING';
      const dpId = 'dp-' + userId.replace(/^u-/, '');

      const upRes = await client.query(
        `INSERT INTO delivery_partners (id, user_id, vehicle_type, verification_status, is_available, service_area, created_at, updated_at)
         VALUES ($1, $2, $3, $4, $5, $6, NOW(), NOW())
         ON CONFLICT (user_id) DO UPDATE
         SET vehicle_type = EXCLUDED.vehicle_type,
             service_area = COALESCE(EXCLUDED.service_area, delivery_partners.service_area),
             is_available = COALESCE($7, delivery_partners.is_available),
             updated_at = NOW()
         RETURNING *`,
        [
          dpId,
          userId,
          data.vehicleType,
          defaultVerification,
          data.isAvailable ?? false,
          data.serviceArea || null,
          data.isAvailable ?? null,
        ]
      );
      return upRes.rows[0];
    });

    res.json({ success: true, profile });
  } catch (err) {
    next(err);
  }
}

export async function acceptDelivery(req: Request, res: Response, next: NextFunction) {
  try {
    const { assignmentId } = req.params;
    const partnerUserId = req.user!.id;

    const result = await transaction(async (client) => {
      // 1. Verify partner status in users + delivery_partners
      const partnerRes = await client.query<{
        is_verified: boolean;
        dp_id: string | null;
        verification_status: string | null;
      }>(
        `SELECT u.is_verified, dp.id as dp_id, dp.verification_status
         FROM users u
         LEFT JOIN delivery_partners dp ON dp.user_id = u.id
         WHERE u.id = $1
         FOR UPDATE OF u`,
        [partnerUserId]
      );

      const partnerRow = partnerRes.rows[0];
      const isPartnerVerified =
        partnerRow &&
        partnerRow.is_verified &&
        (!partnerRow.dp_id || partnerRow.verification_status === 'VERIFIED');

      if (!isPartnerVerified) {
        const err: any = new Error('Only verified delivery partners can accept orders.');
        err.statusCode = 403;
        throw err;
      }

      // Ensure a delivery_partners profile exists for FK linkage
      let partnerProfileId = partnerRow.dp_id;
      if (!partnerProfileId) {
        partnerProfileId = 'dp-' + partnerUserId.replace(/^u-/, '');
        await client.query(
          `INSERT INTO delivery_partners (id, user_id, vehicle_type, verification_status, is_available, created_at, updated_at)
           VALUES ($1, $2, 'BIKE', 'VERIFIED', true, NOW(), NOW())
           ON CONFLICT (user_id) DO NOTHING`,
          [partnerProfileId, partnerUserId]
        );
      }

      // 2. Ensure this partner does not already have an active accepted assignment
      const busyRes = await client.query(
        `SELECT id FROM delivery_assignments WHERE delivery_partner_id = $1 AND status = 'ACCEPTED' LIMIT 1`,
        [partnerUserId]
      );
      if (busyRes.rows.length > 0) {
        const err: any = new Error('You already have an active delivery assignment.');
        err.statusCode = 409;
        throw err;
      }

      // 3. Lock both assignment and order rows atomically
      const daRes = await client.query(
        `SELECT da.*, o.id as order_id, o.order_number, o.customer_id, o.restaurant_id,
                o.status as order_status, o.payment_method as order_payment_method,
                o.payment_status as order_payment_status, o.delivery_partner_id as order_delivery_partner_id
         FROM delivery_assignments da
         JOIN orders o ON o.id = da.order_id
         WHERE da.id = $1
         FOR UPDATE OF da, o`,
        [assignmentId]
      );

      if (daRes.rows.length === 0) {
        const err: any = new Error('Delivery assignment not found.');
        err.statusCode = 404;
        throw err;
      }

      const assignment = daRes.rows[0];

      if (
        assignment.order_status === 'PLACED' ||
        (assignment.order_payment_method !== 'COD' && assignment.order_payment_status !== 'PAID')
      ) {
        const err: any = new Error('Order payment has not been verified yet.');
        err.statusCode = 409;
        throw err;
      }

      if (assignment.status !== 'REQUESTED' || assignment.order_delivery_partner_id !== null) {
        const err: any = new Error('This delivery request was already accepted by another partner.');
        err.statusCode = 409;
        throw err;
      }

      const otherAccepted = await client.query(
        `SELECT id FROM delivery_assignments WHERE order_id = $1 AND status = 'ACCEPTED' AND id <> $2 LIMIT 1`,
        [assignment.order_id, assignmentId]
      );
      if (otherAccepted.rows.length > 0) {
        const err: any = new Error('This order has already been accepted by another delivery partner.');
        err.statusCode = 409;
        throw err;
      }

      // 4. Claim assignment and order conditionally
      const claimedDa = await client.query(
        `UPDATE delivery_assignments
         SET status = 'ACCEPTED',
             delivery_partner_id = $1,
             partner_id = $2,
             accepted_at = COALESCE(accepted_at, NOW()),
             updated_at = NOW()
         WHERE id = $3 AND status = 'REQUESTED'
         RETURNING id`,
        [partnerUserId, partnerProfileId, assignmentId]
      );
      if (claimedDa.rows.length === 0) {
        const err: any = new Error('This delivery request was already accepted by another partner.');
        err.statusCode = 409;
        throw err;
      }

      const claimedOrder = await client.query(
        `UPDATE orders
         SET delivery_partner_id = $1, updated_at = NOW()
         WHERE id = $2 AND delivery_partner_id IS NULL
         RETURNING id`,
        [partnerUserId, assignment.order_id]
      );
      if (claimedOrder.rows.length === 0) {
        const err: any = new Error('This order has already been assigned to another delivery partner.');
        err.statusCode = 409;
        throw err;
      }

      await sendNotification({
        userId: assignment.customer_id,
        title: 'Delivery Partner Assigned 🛵',
        body: `A delivery partner has accepted your order ${assignment.order_number} and is heading to the restaurant.`,
        type: 'ORDER_UPDATE',
        data: { orderId: assignment.order_id },
      });

      return assignment;
    });

    res.json({
      success: true,
      message: 'Delivery assignment accepted!',
      assignment: result,
    });
  } catch (err) {
    next(err);
  }
}

export async function updateDeliveryStatus(req: Request, res: Response, next: NextFunction) {
  try {
    const { orderId } = req.params;
    const { status } = updateDeliveryStatusSchema.parse(req.body);
    const partnerId = req.user!.id;

    const order = await transaction(async (client) => {
      const orderRes = await client.query(
        `SELECT o.*, r.name as restaurant_name
         FROM orders o
         JOIN restaurants r ON r.id = o.restaurant_id
         WHERE o.id = $1 AND o.delivery_partner_id = $2
         FOR UPDATE OF o`,
        [orderId, partnerId]
      );

      if (orderRes.rows.length === 0) {
        const err: any = new Error('Order not found or not assigned to you');
        err.statusCode = 404;
        throw err;
      }

      const currentOrder = orderRes.rows[0];
      validateOrderTransition(currentOrder.status, status);

      await client.query(
        `UPDATE orders
         SET status = $1,
             order_status = $1,
             delivered_at = CASE WHEN $1::varchar = 'DELIVERED' THEN COALESCE(delivered_at, NOW()) ELSE delivered_at END,
             updated_at = NOW()
         WHERE id = $2`,
        [status, orderId]
      );

      await recordOrderStatusHistory(client, {
        orderId,
        fromStatus: currentOrder.status,
        toStatus: status,
        actorId: partnerId,
        reason: `Delivery partner updated status to ${status}`,
      });

      if (status === 'PICKED_UP') {
        await client.query(
          `UPDATE delivery_assignments
           SET pickup_time = NOW(), picked_up_at = COALESCE(picked_up_at, NOW()), updated_at = NOW()
           WHERE order_id = $1 AND delivery_partner_id = $2`,
          [orderId, partnerId]
        );
      } else if (status === 'DELIVERED') {
        await client.query(
          `UPDATE delivery_assignments
           SET status = 'COMPLETED',
               delivered_time = NOW(),
               completed_at = COALESCE(completed_at, NOW()),
               earnings = COALESCE(earnings, estimated_earnings),
               updated_at = NOW()
           WHERE order_id = $1 AND delivery_partner_id = $2`,
          [orderId, partnerId]
        );

        if (currentOrder.payment_method === 'COD') {
          await client.query(
            `UPDATE orders SET payment_status = 'PAID', updated_at = NOW() WHERE id = $1`,
            [orderId]
          );
          await client.query(
            `UPDATE payments SET status = 'CAPTURED', paid_at = COALESCE(paid_at, NOW()), updated_at = NOW() WHERE order_id = $1`,
            [orderId]
          );
        }
      }

      return currentOrder;
    });

    await sendNotification({
      userId: order.customer_id,
      title: status === 'DELIVERED' ? 'Order Delivered! Enjoy your meal 😋' : `Order Update: ${status.replace(/_/g, ' ')}`,
      body: status === 'DELIVERED'
        ? `Your order from ${order.restaurant_name} has been delivered. Please rate your experience!`
        : `Your order is now ${status.replace(/_/g, ' ')}.`,
      type: 'ORDER_UPDATE',
      data: { orderId, status },
    });

    res.json({ success: true, message: `Status updated to ${status}` });
  } catch (err) {
    next(err);
  }
}

export async function postLiveLocation(req: Request, res: Response, next: NextFunction) {
  try {
    const { orderId } = req.params;
    const partnerId = req.user!.id;
    const data = updateLocationSchema.parse(req.body);

    const assignmentRes = await query<{ id: string }>(
      `SELECT id FROM delivery_assignments WHERE order_id = $1 AND delivery_partner_id = $2 ORDER BY created_at DESC LIMIT 1`,
      [orderId, partnerId]
    );
    if (assignmentRes.rows.length === 0) {
      res.status(403).json({ success: false, message: 'Order assignment not found for this delivery partner' });
      return;
    }

    let finalLat = data.latitude;
    let finalLng = data.longitude;

    if (typeof data.progressRatio === 'number') {
      const coordsRes = await query(
        `SELECT r.latitude as rest_lat, r.longitude as rest_lng,
                o.delivery_address_snapshot
         FROM orders o
         JOIN restaurants r ON r.id = o.restaurant_id
         WHERE o.id = $1`,
        [orderId]
      );

      if (coordsRes.rows.length > 0) {
        const row = coordsRes.rows[0];
        const destLat = row.delivery_address_snapshot.latitude || 12.9784;
        const destLng = row.delivery_address_snapshot.longitude || 77.6408;

        const pos = interpolateCoordinates(
          { latitude: row.rest_lat, longitude: row.rest_lng },
          { latitude: destLat, longitude: destLng },
          data.progressRatio
        );
        finalLat = pos.latitude;
        finalLng = pos.longitude;
      }
    }

    const locId = 'dl-' + uuidv4().substring(0, 8);
    const source = typeof data.progressRatio === 'number' ? 'simulated' : 'live';
    await query(
      `INSERT INTO delivery_locations (id, order_id, assignment_id, delivery_partner_id, latitude, longitude, heading, speed, source)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)`,
      [locId, orderId, assignmentRes.rows[0].id, partnerId, finalLat, finalLng, data.heading || 0, data.speed || 25, source]
    );

    res.json({
      success: true,
      location: { latitude: finalLat, longitude: finalLng, heading: data.heading || 0, source },
    });
  } catch (err) {
    next(err);
  }
}

export async function getPartnerEarnings(req: Request, res: Response, next: NextFunction) {
  try {
    const partnerId = req.user!.id;

    const earningsRes = await query(
      `SELECT
        COUNT(CASE WHEN da.status = 'COMPLETED' THEN 1 END) as completed_deliveries,
        COALESCE(SUM(CASE WHEN da.status = 'COMPLETED' THEN da.estimated_earnings ELSE 0 END), 0) as total_earnings,
        COALESCE(SUM(CASE WHEN da.status = 'COMPLETED' THEN da.distance_km ELSE 0 END), 0) as total_distance_km
       FROM delivery_assignments da
       WHERE da.delivery_partner_id = $1`,
      [partnerId]
    );

    const historyRes = await query(
      `SELECT da.*, o.order_number, o.created_at as order_time, r.name as restaurant_name,
              o.delivery_address_snapshot->>'address_line1' as delivery_address
       FROM delivery_assignments da
       JOIN orders o ON o.id = da.order_id
       JOIN restaurants r ON r.id = o.restaurant_id
       WHERE da.delivery_partner_id = $1
       ORDER BY da.created_at DESC`,
      [partnerId]
    );

    res.json({
      success: true,
      summary: earningsRes.rows[0],
      history: historyRes.rows,
    });
  } catch (err) {
    next(err);
  }
}
