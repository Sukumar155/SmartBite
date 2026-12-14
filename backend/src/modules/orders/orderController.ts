import { Request, Response, NextFunction } from 'express';
import { v4 as uuidv4 } from 'uuid';
import { z } from 'zod';
import { query, transaction } from '../../db/index.js';
import { calculateOrderTotals, calculateDeliveryPartnerEarnings } from '../../utils/calculator.js';
import { getRouteDistanceAndEta, isWithinServiceRadius } from '../../services/locationService.js';
import { validateOrderTransition } from '../../utils/stateMachine.js';
import { createRazorpayOrder, processRefund } from '../../services/paymentService.js';
import { sendNotification } from '../../services/notificationService.js';
import { logAuditEvent } from '../../services/auditService.js';
import { recordOrderStatusHistory } from '../../services/orderHistoryService.js';

const checkoutSchema = z.object({
  addressId: z.string().min(1, 'Delivery address is required'),
  paymentMethod: z.enum(['UPI', 'CARD', 'NET_BANKING', 'WALLET', 'COD']),
  couponCode: z.string().optional(),
  specialInstructions: z.string().optional(),
});

const cancelOrderSchema = z.object({
  reason: z.string().min(3, 'Cancellation reason required'),
});

export async function createOrder(req: Request, res: Response, next: NextFunction) {
  try {
    const userId = req.user!.id;
    const { addressId, paymentMethod, couponCode, specialInstructions } = checkoutSchema.parse(req.body);

    const result = await transaction(async (client) => {
      // 1. Fetch user's cart
      const cartRes = await client.query('SELECT * FROM carts WHERE user_id = $1 FOR UPDATE', [userId]);
      if (cartRes.rows.length === 0) {
        throw new Error('Your cart is empty. Please add items before checking out.');
      }

      const cart = cartRes.rows[0];

      // 2. Fetch cart items
      const itemsRes = await client.query(
        `SELECT ci.*, fi.name, fi.price, fi.is_veg, fi.is_available
         FROM cart_items ci
         JOIN food_items fi ON fi.id = ci.food_item_id
         WHERE ci.cart_id = $1
         FOR UPDATE OF fi`,
        [cart.id]
      );

      if (itemsRes.rows.length === 0) {
        throw new Error('Your cart is empty.');
      }

      // Check item availability
      for (const it of itemsRes.rows) {
        if (!it.is_available) {
          throw new Error(`Item "${it.name}" is sold out. Please remove it from your cart.`);
        }
      }

      // 3. Fetch Restaurant & Validate Orderability (Rule 3)
      const restRes = await client.query(
        `SELECT * FROM restaurants WHERE id = $1 FOR UPDATE`,
        [cart.restaurant_id]
      );

      if (restRes.rows.length === 0) {
        throw new Error('Restaurant not found.');
      }

      const restaurant = restRes.rows[0];

      if (!restaurant.is_approved) {
        throw new Error('This restaurant is currently pending platform approval and cannot accept orders.');
      }
      if (!restaurant.is_online || !restaurant.is_open) {
        throw new Error('This restaurant is currently offline or closed for orders.');
      }

      // 4. Fetch Delivery Address & Validate Radius
      let addrRes = await client.query(
        `SELECT * FROM user_addresses WHERE id = $1 AND user_id = $2`,
        [addressId, userId]
      );

      if (addrRes.rows.length === 0) {
        const normAddr = await client.query(
          `SELECT * FROM addresses WHERE id = $1 AND user_id = $2`,
          [addressId, userId]
        );
        if (normAddr.rows.length > 0) {
          const a = normAddr.rows[0];
          await client.query(
            `INSERT INTO user_addresses (id, user_id, label, address_line1, locality, city, state, postal_code, latitude, longitude, is_default)
             VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)
             ON CONFLICT (id) DO NOTHING`,
            [a.id, a.user_id, a.label, a.address_line, a.locality, a.city, a.state, a.pincode, a.latitude, a.longitude, a.is_default]
          );
          addrRes = await client.query(`SELECT * FROM user_addresses WHERE id = $1 AND user_id = $2`, [addressId, userId]);
        }
      }

      if (addrRes.rows.length === 0) {
        const err: any = new Error('Delivery address not found.');
        err.statusCode = 404;
        throw err;
      }

      const address = addrRes.rows[0];

      const routeEstimate = await getRouteDistanceAndEta(
        { latitude: Number(restaurant.latitude), longitude: Number(restaurant.longitude) },
        { latitude: Number(address.latitude), longitude: Number(address.longitude) },
        20
      );
      const distanceKm = routeEstimate.distanceKm;

      if (!isWithinServiceRadius(restaurant.latitude, restaurant.longitude, address.latitude, address.longitude, restaurant.delivery_radius_km)) {
        const err: any = new Error(
          `Delivery address is outside the restaurant's maximum service radius of ${restaurant.delivery_radius_km} km.`
        );
        err.statusCode = 400;
        throw err;
      }

      // 5. Atomic Coupon Validation & Consumption (Rule 8)
      let couponRecord = null;
      let couponDiscountConfig = null;

      if (couponCode) {
        const cRes = await client.query(
          `SELECT * FROM coupons
           WHERE code = $1 AND is_active = true
           AND (restaurant_id IS NULL OR restaurant_id = $2)
           AND (valid_from IS NULL OR valid_from <= NOW())
           AND (valid_to IS NULL OR valid_to > NOW())
           FOR UPDATE`,
          [couponCode.toUpperCase(), restaurant.id]
        );

        if (cRes.rows.length === 0) {
          const err: any = new Error('Invalid or expired coupon code.');
          err.statusCode = 400;
          throw err;
        }

        couponRecord = cRes.rows[0];

        // Check global usage limit
        if (couponRecord.times_used >= couponRecord.usage_limit) {
          const err: any = new Error('This coupon has reached its maximum global usage limit.');
          err.statusCode = 409;
          throw err;
        }

        // Check per-user limit against coupon_redemptions
        const perUserLimit = couponRecord.per_user_limit ?? 1;
        const userRedemptions = await client.query<{ cnt: string }>(
          `SELECT COUNT(*) AS cnt FROM coupon_redemptions WHERE coupon_id = $1 AND user_id = $2`,
          [couponRecord.id, userId]
        );
        if (parseInt(userRedemptions.rows[0].cnt, 10) >= perUserLimit) {
          const err: any = new Error('You have reached the maximum usage limit for this coupon.');
          err.statusCode = 409;
          throw err;
        }

        // Check first order limit
        if (couponRecord.is_first_order_only) {
          const prevOrders = await client.query(
            `SELECT id FROM orders WHERE customer_id = $1 AND status NOT IN ('CANCELLED', 'FAILED') LIMIT 1`,
            [userId]
          );
          if (prevOrders.rows.length > 0) {
            const err: any = new Error('This coupon is valid only on your first order.');
            err.statusCode = 400;
            throw err;
          }
        }

        couponDiscountConfig = {
          discountType: couponRecord.discount_type,
          discountValue: Number(couponRecord.discount_value),
          minOrderAmount: Number(couponRecord.min_order_amount),
          maxDiscountAmount: couponRecord.max_discount_amount ? Number(couponRecord.max_discount_amount) : undefined,
        };
      }

      // 6. Calculate Totals authoritatively on backend (Rule 1)
      const calcItems = itemsRes.rows.map((it) => ({
        price: Number(it.price),
        quantity: it.quantity,
      }));

      const totals = calculateOrderTotals(calcItems, distanceKm, couponDiscountConfig);

      if (restaurant.min_order_amount && totals.itemTotal < Number(restaurant.min_order_amount)) {
        const err: any = new Error(`Minimum order amount for ${restaurant.name} is ₹${restaurant.min_order_amount}`);
        err.statusCode = 400;
        throw err;
      }

      // If coupon was applied, atomically increment usage count under guard
      if (couponRecord) {
        const incRes = await client.query(
          `UPDATE coupons
           SET times_used = times_used + 1, updated_at = NOW()
           WHERE id = $1 AND times_used < usage_limit
           RETURNING id`,
          [couponRecord.id]
        );
        if (incRes.rows.length === 0) {
          const err: any = new Error('This coupon has reached its maximum global usage limit.');
          err.statusCode = 409;
          throw err;
        }
      }

      // 7. Create Order record with immutable snapshots (Rule 4)
      const orderId = 'order-' + uuidv4().substring(0, 8);
      const orderNumber = 'SB-' + new Date().getFullYear() + '-' + Math.floor(100000 + Math.random() * 900000);
      const etaMinutes = routeEstimate.etaMinutes;

      const addressSnapshot = {
        label: address.label,
        address_line1: address.address_line1,
        address_line2: address.address_line2,
        landmark: address.landmark,
        city: address.city,
        state: address.state,
        postal_code: address.postal_code,
        latitude: address.latitude,
        longitude: address.longitude,
      };

      const initialStatus = paymentMethod === 'COD' ? 'CONFIRMED' : 'PLACED';
      const initialPaymentStatus = 'PENDING';

      await client.query(
        `INSERT INTO orders (
          id, order_number, customer_id, restaurant_id, address_id, delivery_address_snapshot,
          status, order_status, item_total, subtotal, packaging_fee, delivery_fee,
          gst_amount, tax, discount_amount, discount, total_amount,
          coupon_id, payment_method, payment_status, special_instructions, estimated_delivery_minutes,
          placed_at, confirmed_at
        ) VALUES (
          $1, $2, $3, $4, $5, $6,
          $7, $7, $8, $8, $9, $10,
          $11, $11, $12, $12, $13,
          $14, $15, $16, $17, $18,
          NOW(), $19::timestamptz
        )`,
        [
          orderId,
          orderNumber,
          userId,
          restaurant.id,
          address.id,
          JSON.stringify(addressSnapshot),
          initialStatus,
          totals.itemTotal,
          totals.packagingFee,
          totals.deliveryFee,
          totals.gstAmount,
          totals.discountAmount,
          totals.totalAmount,
          couponRecord ? couponRecord.id : null,
          paymentMethod,
          initialPaymentStatus,
          specialInstructions || null,
          etaMinutes,
          initialStatus === 'CONFIRMED' ? new Date().toISOString() : null,
        ]
      );

      // Record coupon redemption atomically within the same order transaction
      if (couponRecord) {
        await client.query(
          `INSERT INTO coupon_redemptions (id, coupon_id, user_id, order_id, discount_applied, created_at, updated_at)
           VALUES ($1, $2, $3, $4, $5, NOW(), NOW())`,
          ['cr-' + uuidv4().substring(0, 10), couponRecord.id, userId, orderId, totals.discountAmount]
        );
      }

      // Record initial order status history inside the same transaction
      await recordOrderStatusHistory(client, {
        orderId,
        fromStatus: null,
        toStatus: initialStatus,
        actorId: userId,
        reason: paymentMethod === 'COD' ? 'COD order placed and confirmed' : 'Order placed awaiting payment',
      });

      // 8. Create immutable line item snapshots (Rule 4)
      for (const it of itemsRes.rows) {
        const itemSubtotal = Number((Number(it.price) * it.quantity).toFixed(2));
        await client.query(
          `INSERT INTO order_items (
            id, order_id, food_item_id, item_name_snapshot, name_snapshot,
            item_price_snapshot, price_snapshot, is_veg_snapshot,
            quantity, subtotal, special_instructions
          ) VALUES ($1, $2, $3, $4, $4, $5, $5, $6, $7, $8, $9)`,
          [
            'oi-' + uuidv4().substring(0, 8),
            orderId,
            it.food_item_id,
            it.name,
            it.price,
            it.is_veg,
            it.quantity,
            itemSubtotal,
            it.special_instructions,
          ]
        );
      }

      // 9. Clear the user's cart
      await client.query('DELETE FROM carts WHERE id = $1', [cart.id]);

      // 10. Auto-create delivery assignment record ready for delivery partner feed
      const estEarnings = calculateDeliveryPartnerEarnings(distanceKm);
      await client.query(
        `INSERT INTO delivery_assignments (
          id, order_id, status, pickup_latitude, pickup_longitude, drop_latitude, drop_longitude,
          estimated_earnings, earnings, distance_km
        ) VALUES ($1, $2, 'REQUESTED', $3, $4, $5, $6, $7, $7, $8)`,
        [
          'da-' + uuidv4().substring(0, 8),
          orderId,
          restaurant.latitude,
          restaurant.longitude,
          address.latitude,
          address.longitude,
          estEarnings,
          distanceKm,
        ]
      );

      // 11. If COD, create payment entry
      if (paymentMethod === 'COD') {
        await client.query(
          `INSERT INTO payments (id, order_id, gateway, amount, currency, status)
           VALUES ($1, $2, 'COD', $3, 'INR', 'PENDING')`,
          ['pay-' + uuidv4().substring(0, 8), orderId, totals.totalAmount]
        );

        // Notify restaurant
        await sendNotification({
          userId: restaurant.owner_id,
          title: 'New Order Received! 🔔',
          body: `Order ${orderNumber} for ₹${totals.totalAmount} has been placed.`,
          type: 'ORDER_UPDATE',
          data: { orderId },
        });
      }

      return {
        orderId,
        orderNumber,
        status: initialStatus,
        totals,
        paymentMethod,
        restaurantName: restaurant.name,
        estimatedDeliveryMinutes: etaMinutes,
      };
    });

    // If online payment (Razorpay), initiate gateway order
    let paymentGatewayData = null;
    if (result.paymentMethod !== 'COD') {
      paymentGatewayData = await createRazorpayOrder({
        orderId: result.orderId,
        amount: result.totals.totalAmount,
        customerEmail: req.user!.email,
        customerPhone: '+919876543210',
      });
    }

    res.status(201).json({
      success: true,
      message: 'Order placed successfully',
      order: result,
      payment: paymentGatewayData,
    });
  } catch (err) {
    next(err);
  }
}

export async function getCustomerOrders(req: Request, res: Response, next: NextFunction) {
  try {
    const userId = req.user!.id;

    const ordersRes = await query(
      `SELECT o.*,
              r.name as restaurant_name, r.image_url as restaurant_image, r.address as restaurant_address,
              dp.name as delivery_partner_name, dp.phone as delivery_partner_phone,
              (SELECT json_agg(oi.*) FROM order_items oi WHERE oi.order_id = o.id) as items
       FROM orders o
       JOIN restaurants r ON r.id = o.restaurant_id
       LEFT JOIN users dp ON dp.id = o.delivery_partner_id
       WHERE o.customer_id = $1
       ORDER BY o.created_at DESC`,
      [userId]
    );

    res.json({ success: true, orders: ordersRes.rows });
  } catch (err) {
    next(err);
  }
}

export async function getOrderDetail(req: Request, res: Response, next: NextFunction) {
  try {
    const { id } = req.params;
    const userId = req.user!.id;
    const role = req.user!.role;

    const orderRes = await query(
      `SELECT o.*,
              r.owner_id as restaurant_owner_id,
              r.name as restaurant_name, r.image_url as restaurant_image, r.address as restaurant_address,
              r.latitude as restaurant_latitude, r.longitude as restaurant_longitude, r.phone as restaurant_phone,
              dp.name as delivery_partner_name, dp.phone as delivery_partner_phone,
              (SELECT json_agg(oi.*) FROM order_items oi WHERE oi.order_id = o.id) as items,
              (SELECT json_agg(osh.* ORDER BY osh.created_at ASC) FROM order_status_history osh WHERE osh.order_id = o.id) as status_history,
              (SELECT row_to_json(p.*) FROM payments p WHERE p.order_id = o.id LIMIT 1) as payment,
              (SELECT row_to_json(dl.*) FROM delivery_locations dl WHERE dl.order_id = o.id ORDER BY dl.recorded_at DESC LIMIT 1) as live_location,
              (SELECT row_to_json(rev.*) FROM reviews rev WHERE rev.order_id = o.id LIMIT 1) as review
       FROM orders o
       JOIN restaurants r ON r.id = o.restaurant_id
       LEFT JOIN users dp ON dp.id = o.delivery_partner_id
       WHERE o.id = $1`,
      [id]
    );

    if (orderRes.rows.length === 0) {
      res.status(404).json({ success: false, message: 'Order not found' });
      return;
    }

    const order = orderRes.rows[0];

    // Authorization check: Customer can only view own order; Restaurant can only view their own orders;
    // Delivery partner can view assigned orders or verified partners can inspect READY_FOR_PICKUP orders; Admin can view all
    let isAuthorized = role === 'ADMIN';
    if (role === 'CUSTOMER') {
      isAuthorized = order.customer_id === userId;
    } else if (role === 'RESTAURANT_OWNER') {
      isAuthorized = order.restaurant_owner_id === userId;
    } else if (role === 'DELIVERY_PARTNER') {
      if (order.delivery_partner_id === userId) {
        isAuthorized = true;
      } else if (order.status === 'READY_FOR_PICKUP') {
        const partnerRes = await query<{ is_verified: boolean; verification_status: string | null }>(
          `SELECT u.is_verified, dp.verification_status
           FROM users u
           LEFT JOIN delivery_partners dp ON dp.user_id = u.id
           WHERE u.id = $1`,
          [userId]
        );
        const p = partnerRes.rows[0];
        isAuthorized = Boolean(p && p.is_verified && (!p.verification_status || p.verification_status === 'VERIFIED'));
      }
    }

    if (!isAuthorized) {
      res.status(403).json({ success: false, message: 'Forbidden. You do not have access to this order.' });
      return;
    }

    res.json({ success: true, order });
  } catch (err) {
    next(err);
  }
}

export async function cancelOrder(req: Request, res: Response, next: NextFunction) {
  try {
    const { id } = req.params;
    const { reason } = cancelOrderSchema.parse(req.body);
    const userId = req.user!.id;
    const role = req.user!.role;

    const outcome = await transaction(async (client) => {
      const orderRes = await client.query('SELECT * FROM orders WHERE id = $1 FOR UPDATE', [id]);
      if (orderRes.rows.length === 0) {
        return { ok: false as const, status: 404, message: 'Order not found' };
      }

      const order = orderRes.rows[0];

      if (role !== 'ADMIN' && (role !== 'CUSTOMER' || order.customer_id !== userId)) {
        return { ok: false as const, status: 403, message: 'Forbidden' };
      }

      if (role === 'CUSTOMER' && !['PLACED', 'CONFIRMED'].includes(order.status)) {
        return {
          ok: false as const,
          status: 400,
          message: 'Order is already being prepared by the kitchen and cannot be cancelled by customer.',
        };
      }

      validateOrderTransition(order.status, 'CANCELLED');

      await client.query(
        `UPDATE orders
         SET status = 'CANCELLED',
             order_status = 'CANCELLED',
             cancellation_reason = $1,
             cancelled_at = COALESCE(cancelled_at, NOW()),
             updated_at = NOW()
         WHERE id = $2`,
        [reason, id]
      );

      await recordOrderStatusHistory(client, {
        orderId: id,
        fromStatus: order.status,
        toStatus: 'CANCELLED',
        actorId: userId,
        reason,
      });

      if (order.payment_status === 'PAID') {
        await processRefund(id, `Order cancelled: ${reason}`, userId, role, client);
      }

      return { ok: true as const };
    });

    if (!outcome.ok) {
      res.status(outcome.status).json({ success: false, message: outcome.message });
      return;
    }

    await logAuditEvent({
      actorId: userId,
      actorRole: role,
      action: 'CANCEL_ORDER',
      entity: 'ORDER',
      entityId: id,
      reason,
    });

    res.json({ success: true, message: 'Order has been cancelled successfully.' });
  } catch (err) {
    next(err);
  }
}

export async function reorder(req: Request, res: Response, next: NextFunction) {
  try {
    const { id } = req.params;
    const userId = req.user!.id;

    // Fetch previous order items
    const prevItems = await query(
      `SELECT oi.food_item_id, oi.quantity, oi.special_instructions, o.restaurant_id
       FROM order_items oi
       JOIN orders o ON o.id = oi.order_id
       WHERE oi.order_id = $1 AND o.customer_id = $2`,
      [id, userId]
    );

    if (prevItems.rows.length === 0) {
      res.status(404).json({ success: false, message: 'Previous order not found' });
      return;
    }

    const restaurantId = prevItems.rows[0].restaurant_id;

    // Reset cart with reordered items
    await transaction(async (client) => {
      await client.query('DELETE FROM carts WHERE user_id = $1', [userId]);

      const newCartId = 'cart-' + uuidv4().substring(0, 8);
      await client.query(
        'INSERT INTO carts (id, user_id, restaurant_id) VALUES ($1, $2, $3)',
        [newCartId, userId, restaurantId]
      );

      for (const it of prevItems.rows) {
        // Validate item still exists
        const itemRes = await client.query('SELECT is_available FROM food_items WHERE id = $1', [it.food_item_id]);
        if (itemRes.rows.length > 0 && itemRes.rows[0].is_available) {
          await client.query(
            `INSERT INTO cart_items (id, cart_id, food_item_id, quantity, special_instructions)
             VALUES ($1, $2, $3, $4, $5)`,
            ['ci-' + uuidv4().substring(0, 8), newCartId, it.food_item_id, it.quantity, it.special_instructions]
          );
        }
      }
    });

    res.json({ success: true, message: 'Items added to your cart for checkout.' });
  } catch (err) {
    next(err);
  }
}
