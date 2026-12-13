import { Request, Response, NextFunction } from 'express';
import { z } from 'zod';
import { query, transaction } from '../../db/index.js';
import { logAuditEvent } from '../../services/auditService.js';
import { sendNotification } from '../../services/notificationService.js';

// ================= ANALYTICS DASHBOARD ================= //

export async function getMarketplaceAnalytics(req: Request, res: Response, next: NextFunction) {
  try {
    // 1. Order Status Counts
    const statusCounts = await query(`
      SELECT status, COUNT(*) as count, COALESCE(SUM(total_amount), 0) as volume
      FROM orders
      GROUP BY status
    `);

    // 2. High level metrics
    const metricsRes = await query(`
      SELECT
        COUNT(*) as total_orders,
        COUNT(CASE WHEN status = 'DELIVERED' THEN 1 END) as delivered_orders,
        COUNT(CASE WHEN status = 'CANCELLED' THEN 1 END) as cancelled_orders,
        COUNT(CASE WHEN status = 'REFUNDED' THEN 1 END) as refunded_orders,
        COALESCE(SUM(CASE WHEN status = 'DELIVERED' THEN total_amount ELSE 0 END), 0) as gross_merchandise_value,
        COALESCE(SUM(CASE WHEN status = 'DELIVERED' THEN (item_total * 0.15) ELSE 0 END), 0) as estimated_platform_commission,
        COALESCE(AVG(CASE WHEN status = 'DELIVERED' THEN total_amount ELSE NULL END), 0) as avg_order_value
      FROM orders
    `);

    // 3. User & Partner Breakdown
    const userBreakdown = await query(`
      SELECT role, is_verified, is_blocked, COUNT(*) as count
      FROM users
      GROUP BY role, is_verified, is_blocked
    `);

    // 4. Restaurant Performance
    const topRestaurants = await query(`
      SELECT r.id, r.name, r.city, r.is_approved, r.is_online, r.avg_rating, r.rating_count,
             COUNT(o.id) as total_orders,
             COALESCE(SUM(o.total_amount), 0) as total_revenue
      FROM restaurants r
      LEFT JOIN orders o ON o.restaurant_id = r.id AND o.status = 'DELIVERED'
      GROUP BY r.id
      ORDER BY total_revenue DESC
      LIMIT 10
    `);

    // 5. Support Tickets Summary
    const supportSummary = await query(`
      SELECT status, priority, COUNT(*) as count
      FROM support_tickets
      GROUP BY status, priority
    `);

    // 6. Recent Audit Events
    const recentAudits = await query(`
      SELECT ae.*, u.name as actor_name, u.email as actor_email
      FROM audit_events ae
      LEFT JOIN users u ON u.id = ae.actor_id
      ORDER BY ae.created_at DESC
      LIMIT 15
    `);

    res.json({
      success: true,
      metrics: metricsRes.rows[0],
      orderStatusDistribution: statusCounts.rows,
      userDistribution: userBreakdown.rows,
      topRestaurants: topRestaurants.rows,
      supportSummary: supportSummary.rows,
      recentAudits: recentAudits.rows,
    });
  } catch (err) {
    next(err);
  }
}

// ================= USER MANAGEMENT ================= //

export async function getAllUsers(req: Request, res: Response, next: NextFunction) {
  try {
    const { role, isBlocked } = req.query;
    let sql = 'SELECT id, name, email, phone, role, is_verified, is_blocked, created_at FROM users';
    const params: any[] = [];
    const conditions: string[] = [];

    if (role) {
      params.push(role);
      conditions.push(`role = $${params.length}`);
    }
    if (isBlocked !== undefined) {
      params.push(isBlocked === 'true');
      conditions.push(`is_blocked = $${params.length}`);
    }

    if (conditions.length > 0) {
      sql += ' WHERE ' + conditions.join(' AND ');
    }

    sql += ' ORDER BY created_at DESC';

    const result = await query(sql, params);
    res.json({ success: true, users: result.rows });
  } catch (err) {
    next(err);
  }
}

const toggleBlockSchema = z.object({
  isBlocked: z.boolean(),
  reason: z.string().max(500).optional(),
});

const approveRestaurantSchema = z.object({
  isApproved: z.boolean(),
  reason: z.string().max(500).optional(),
});

const verifyPartnerSchema = z.object({
  isVerified: z.boolean(),
  reason: z.string().max(500).optional(),
});

export async function toggleUserBlock(req: Request, res: Response, next: NextFunction) {
  try {
    const { id } = req.params;
    const { isBlocked, reason } = toggleBlockSchema.parse(req.body);

    const result = await query(
      'UPDATE users SET is_blocked = $1, updated_at = NOW() WHERE id = $2 RETURNING id, name, email, role, is_blocked',
      [Boolean(isBlocked), id]
    );

    if (result.rows.length === 0) {
      res.status(404).json({ success: false, message: 'User not found' });
      return;
    }

    const user = result.rows[0];

    await logAuditEvent({
      actorId: req.user!.id,
      actorRole: req.user!.role,
      action: isBlocked ? 'BLOCK_USER' : 'UNBLOCK_USER',
      entity: 'USER',
      entityId: id,
      reason: reason || 'Admin moderation action',
    });

    res.json({
      success: true,
      message: `User ${user.name} is now ${isBlocked ? 'blocked' : 'active'}.`,
      user,
    });
  } catch (err) {
    next(err);
  }
}

// ================= RESTAURANT APPROVAL & GOVERNANCE ================= //

export async function getAllRestaurantsAdmin(req: Request, res: Response, next: NextFunction) {
  try {
    const result = await query(`
      SELECT r.*, u.name as owner_name, u.email as owner_email, u.phone as owner_phone,
             (SELECT COUNT(*) FROM food_items fi WHERE fi.restaurant_id = r.id) as item_count
      FROM restaurants r
      JOIN users u ON u.id = r.owner_id
      ORDER BY r.created_at DESC
    `);

    res.json({ success: true, restaurants: result.rows });
  } catch (err) {
    next(err);
  }
}

export async function approveRestaurant(req: Request, res: Response, next: NextFunction) {
  try {
    const { id } = req.params;
    const { isApproved, reason } = approveRestaurantSchema.parse(req.body);

    const result = await query(
      'UPDATE restaurants SET is_approved = $1, updated_at = NOW() WHERE id = $2 RETURNING *',
      [Boolean(isApproved), id]
    );

    if (result.rows.length === 0) {
      res.status(404).json({ success: false, message: 'Restaurant not found' });
      return;
    }

    const rest = result.rows[0];

    await logAuditEvent({
      actorId: req.user!.id,
      actorRole: req.user!.role,
      action: isApproved ? 'APPROVE_RESTAURANT' : 'REJECT_OR_SUSPEND_RESTAURANT',
      entity: 'RESTAURANT',
      entityId: id,
      reason: reason || 'Admin compliance check',
    });

    await sendNotification({
      userId: rest.owner_id,
      title: isApproved ? 'Storefront Approved! 🚀' : 'Storefront Status Update',
      body: isApproved
        ? `Congratulations! ${rest.name} is now live and can start accepting customer orders.`
        : `Your storefront approval status was updated: ${reason || 'Contact admin for details.'}`,
      type: 'SYSTEM',
    });

    res.json({
      success: true,
      message: `Restaurant is now ${isApproved ? 'Approved and Live' : 'Suspended / Rejected'}.`,
      restaurant: rest,
    });
  } catch (err) {
    next(err);
  }
}

// ================= DELIVERY PARTNER VERIFICATION ================= //

export async function getAllPartnersAdmin(req: Request, res: Response, next: NextFunction) {
  try {
    const result = await query(`
      SELECT u.id, u.name, u.email, u.phone, u.is_verified, u.is_blocked, u.created_at,
             dp.id as partner_profile_id, dp.vehicle_type, dp.verification_status, dp.is_available, dp.service_area,
             (SELECT COUNT(*) FROM delivery_assignments da WHERE da.delivery_partner_id = u.id AND da.status = 'COMPLETED') as completed_deliveries,
             (SELECT COALESCE(SUM(da.estimated_earnings), 0) FROM delivery_assignments da WHERE da.delivery_partner_id = u.id AND da.status = 'COMPLETED') as total_earnings
      FROM users u
      LEFT JOIN delivery_partners dp ON dp.user_id = u.id
      WHERE u.role = 'DELIVERY_PARTNER'
      ORDER BY u.created_at DESC
    `);

    res.json({ success: true, partners: result.rows });
  } catch (err) {
    next(err);
  }
}

export async function verifyPartnerAdmin(req: Request, res: Response, next: NextFunction) {
  try {
    const { id } = req.params;
    const { isVerified, reason } = verifyPartnerSchema.parse(req.body);

    const partner = await transaction(async (client) => {
      const result = await client.query(
        `UPDATE users SET is_verified = $1, updated_at = NOW()
         WHERE id = $2 AND role = 'DELIVERY_PARTNER'
         RETURNING id, name, is_verified`,
        [Boolean(isVerified), id]
      );

      if (result.rows.length === 0) {
        return null;
      }

      const verificationStatus = isVerified ? 'VERIFIED' : 'REJECTED';
      await client.query(
        `INSERT INTO delivery_partners (id, user_id, vehicle_type, verification_status, is_available, created_at, updated_at)
         VALUES ($1, $2, 'BIKE', $3, $4, NOW(), NOW())
         ON CONFLICT (user_id) DO UPDATE
         SET verification_status = EXCLUDED.verification_status,
             is_available = CASE WHEN EXCLUDED.verification_status = 'VERIFIED' THEN delivery_partners.is_available ELSE false END,
             updated_at = NOW()`,
        ['dp-' + id.replace(/^u-/, ''), id, verificationStatus, Boolean(isVerified)]
      );

      return result.rows[0];
    });

    if (!partner) {
      res.status(404).json({ success: false, message: 'Delivery partner not found' });
      return;
    }

    await logAuditEvent({
      actorId: req.user!.id,
      actorRole: req.user!.role,
      action: isVerified ? 'VERIFY_DELIVERY_PARTNER' : 'UNVERIFY_DELIVERY_PARTNER',
      entity: 'USER',
      entityId: id,
      reason: reason || 'KYC / Vehicle Verification Complete',
    });

    await sendNotification({
      userId: id,
      title: isVerified ? 'Partner Verification Approved! 🛵' : 'Verification Update',
      body: isVerified
        ? 'Your background and vehicle details are verified. You can now accept deliveries!'
        : 'Your verification status was updated by admin.',
      type: 'SYSTEM',
    });

    res.json({
      success: true,
      message: `Delivery partner ${partner.name} is now ${isVerified ? 'verified' : 'unverified'}.`,
    });
  } catch (err) {
    next(err);
  }
}

// ================= ALL ORDERS (ADMIN SEARCH & INSPECT) ================= //

export async function getAllOrdersAdmin(req: Request, res: Response, next: NextFunction) {
  try {
    const { status, search } = req.query;

    let sql = `
      SELECT o.*,
             u.name as customer_name, u.email as customer_email, u.phone as customer_phone,
             r.name as restaurant_name,
             dp.name as delivery_partner_name,
             p.status as payment_status_db, p.gateway_order_id, p.gateway_payment_id
      FROM orders o
      JOIN users u ON u.id = o.customer_id
      JOIN restaurants r ON r.id = o.restaurant_id
      LEFT JOIN users dp ON dp.id = o.delivery_partner_id
      LEFT JOIN payments p ON p.order_id = o.id
    `;

    const params: any[] = [];
    const conditions: string[] = [];

    if (status) {
      params.push(status);
      conditions.push(`o.status = $${params.length}`);
    }

    if (search) {
      params.push(`%${search}%`);
      conditions.push(`(o.order_number ILIKE $${params.length} OR u.name ILIKE $${params.length} OR r.name ILIKE $${params.length})`);
    }

    if (conditions.length > 0) {
      sql += ' WHERE ' + conditions.join(' AND ');
    }

    sql += ' ORDER BY o.created_at DESC LIMIT 50';

    const result = await query(sql, params);
    res.json({ success: true, orders: result.rows });
  } catch (err) {
    next(err);
  }
}

// ================= AUDIT LOGS ================= //

export async function getAuditLogs(req: Request, res: Response, next: NextFunction) {
  try {
    const result = await query(`
      SELECT ae.*, u.name as actor_name, u.email as actor_email
      FROM audit_events ae
      LEFT JOIN users u ON u.id = ae.actor_id
      ORDER BY ae.created_at DESC
      LIMIT 100
    `);

    res.json({ success: true, logs: result.rows });
  } catch (err) {
    next(err);
  }
}
