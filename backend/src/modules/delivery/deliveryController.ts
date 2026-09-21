import { Request, Response, NextFunction } from 'express';
import { v4 as uuidv4 } from 'uuid';
import { z } from 'zod';
import { query, transaction } from '../../db/index.js';
import { validateOrderTransition, OrderStatus } from '../../utils/stateMachine.js';
import { interpolateCoordinates } from '../../services/locationService.js';
import { sendNotification } from '../../services/notificationService.js';

const updateLocationSchema = z.object({
  latitude: z.number(),
  longitude: z.number(),
  heading: z.number().optional(),
  speed: z.number().optional(),
  progressRatio: z.number().min(0).max(1).optional(), // 0.0 to 1.0 for simulated GPS tracking
});

export async function getAvailableFeed(req: Request, res: Response, next: NextFunction) {
  try {
    const partnerId = req.user!.id;

    // Rule: Verification gate check
    const userRes = await query('SELECT is_verified FROM users WHERE id = $1', [partnerId]);
    if (userRes.rows.length === 0 || !userRes.rows[0].is_verified) {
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
       WHERE da.status = 'REQUESTED' AND o.status IN ('CONFIRMED', 'PREPARING', 'READY_FOR_PICKUP')
       ORDER BY da.created_at DESC`
    );

    res.json({
      success: true,
      isVerified: true,
      activeOrder: activeRes.rows.length > 0 ? activeRes.rows[0] : null,
      feed: openFeedRes.rows,
    });
  } catch (err) {
    next(err);
  }
}

export async function acceptDelivery(req: Request, res: Response, next: NextFunction) {
  try {
    const { assignmentId } = req.params;
    const partnerId = req.user!.id;

    // Verification check
    const userRes = await query('SELECT is_verified FROM users WHERE id = $1', [partnerId]);
    if (!userRes.rows[0]?.is_verified) {
      res.status(403).json({ success: false, message: 'Only verified delivery partners can accept orders.' });
      return;
    }

    const result = await transaction(async (client) => {
      // Check if assignment is still available
      const daRes = await client.query(
        `SELECT da.*, o.id as order_id, o.order_number, o.customer_id, o.restaurant_id, o.status as order_status
         FROM delivery_assignments da
         JOIN orders o ON o.id = da.order_id
         WHERE da.id = $1 FOR UPDATE`,
        [assignmentId]
      );

      if (daRes.rows.length === 0) {
        throw new Error('Delivery assignment not found.');
      }

      const assignment = daRes.rows[0];

      if (assignment.status !== 'REQUESTED') {
        throw new Error('This delivery request was already accepted by another partner.');
      }

      // Assign to current partner
      await client.query(
        `UPDATE delivery_assignments
         SET status = 'ACCEPTED', delivery_partner_id = $1, updated_at = NOW()
         WHERE id = $2`,
        [partnerId, assignmentId]
      );

      await client.query(
        `UPDATE orders
         SET delivery_partner_id = $1, updated_at = NOW()
         WHERE id = $2`,
        [partnerId, assignment.order_id]
      );

      // Notify customer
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
    const { status } = req.body as { status: OrderStatus };
    const partnerId = req.user!.id;

    const orderRes = await query(
      `SELECT o.*, r.name as restaurant_name
       FROM orders o
       JOIN restaurants r ON r.id = o.restaurant_id
       WHERE o.id = $1 AND o.delivery_partner_id = $2`,
      [orderId, partnerId]
    );

    if (orderRes.rows.length === 0) {
      res.status(404).json({ success: false, message: 'Order not found or not assigned to you' });
      return;
    }

    const order = orderRes.rows[0];

    // Allowed delivery status updates:
    // READY_FOR_PICKUP / PREPARING -> PICKED_UP
    // PICKED_UP -> OUT_FOR_DELIVERY
    // OUT_FOR_DELIVERY -> DELIVERED
    validateOrderTransition(order.status, status);

    await transaction(async (client) => {
      await client.query(
        `UPDATE orders SET status = $1, updated_at = NOW() WHERE id = $2`,
        [status, orderId]
      );

      if (status === 'PICKED_UP') {
        await client.query(
          `UPDATE delivery_assignments SET pickup_time = NOW() WHERE order_id = $1 AND delivery_partner_id = $2`,
          [orderId, partnerId]
        );
      } else if (status === 'DELIVERED') {
        await client.query(
          `UPDATE delivery_assignments SET status = 'COMPLETED', delivered_time = NOW() WHERE order_id = $1 AND delivery_partner_id = $2`,
          [orderId, partnerId]
        );

        // If COD, mark payment paid upon delivery
        if (order.payment_method === 'COD') {
          await client.query(
            `UPDATE orders SET payment_status = 'PAID' WHERE id = $1`,
            [orderId]
          );
          await client.query(
            `UPDATE payments SET status = 'CAPTURED', updated_at = NOW() WHERE order_id = $1`,
            [orderId]
          );
        }
      }
    });

    // Notify customer of real-time milestone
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

    let finalLat = data.latitude;
    let finalLng = data.longitude;

    // Support simulation: If progressRatio provided, interpolate between restaurant and destination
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
    await query(
      `INSERT INTO delivery_locations (id, order_id, delivery_partner_id, latitude, longitude, heading, speed)
       VALUES ($1, $2, $3, $4, $5, $6, $7)`,
      [locId, orderId, partnerId, finalLat, finalLng, data.heading || 0, data.speed || 25]
    );

    res.json({
      success: true,
      location: { latitude: finalLat, longitude: finalLng, heading: data.heading || 0 },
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
