import { Request, Response, NextFunction } from 'express';
import { v4 as uuidv4 } from 'uuid';
import { z } from 'zod';
import { query } from '../../db/index.js';
import { logAuditEvent } from '../../services/auditService.js';

const createCouponSchema = z.object({
  code: z.string().min(3).toUpperCase(),
  discountType: z.enum(['PERCENTAGE', 'FLAT', 'FREE_DELIVERY']),
  discountValue: z.number().min(1),
  minOrderAmount: z.number().min(0).default(0),
  maxDiscountAmount: z.number().optional(),
  validFrom: z.string().optional(),
  validTo: z.string().optional(),
  usageLimit: z.number().int().min(1).default(1000),
  restaurantId: z.string().optional(),
  isFirstOrderOnly: z.boolean().default(false),
});

export async function listActiveCoupons(req: Request, res: Response, next: NextFunction) {
  try {
    const { restaurantId } = req.query;

    let sql = `SELECT * FROM coupons WHERE is_active = true AND (valid_to IS NULL OR valid_to > NOW())`;
    const params: any[] = [];

    if (restaurantId) {
      sql += ` AND (restaurant_id IS NULL OR restaurant_id = $1)`;
      params.push(restaurantId);
    }

    sql += ` ORDER BY created_at DESC`;
    const result = await query(sql, params);
    res.json({ success: true, coupons: result.rows });
  } catch (err) {
    next(err);
  }
}

export async function createCoupon(req: Request, res: Response, next: NextFunction) {
  try {
    const data = createCouponSchema.parse(req.body);
    const couponId = 'c-' + uuidv4().substring(0, 8);

    await query(
      `INSERT INTO coupons (
        id, code, discount_type, discount_value, min_order_amount, max_discount_amount,
        valid_from, valid_to, usage_limit, restaurant_id, is_first_order_only, is_active
      ) VALUES ($1, $2, $3, $4, $5, $6, COALESCE($7::timestamptz, NOW()), $8::timestamptz, $9, $10, $11, true)`,
      [
        couponId,
        data.code,
        data.discountType,
        data.discountValue,
        data.minOrderAmount,
        data.maxDiscountAmount || null,
        data.validFrom || null,
        data.validTo || null,
        data.usageLimit,
        data.restaurantId || null,
        data.isFirstOrderOnly,
      ]
    );

    await logAuditEvent({
      actorId: req.user!.id,
      actorRole: req.user!.role,
      action: 'CREATE_COUPON',
      entity: 'COUPON',
      entityId: couponId,
      metadata: { code: data.code, discountType: data.discountType, discountValue: data.discountValue },
    });

    const created = await query('SELECT * FROM coupons WHERE id = $1', [couponId]);
    res.status(201).json({ success: true, message: 'Coupon created successfully', coupon: created.rows[0] });
  } catch (err) {
    next(err);
  }
}

const toggleCouponStatusSchema = z.object({
  isActive: z.boolean(),
});

export async function toggleCouponStatus(req: Request, res: Response, next: NextFunction) {
  try {
    const { id } = req.params;
    const { isActive } = toggleCouponStatusSchema.parse(req.body);

    const updated = await query('UPDATE coupons SET is_active = $1 WHERE id = $2 RETURNING id', [
      isActive,
      id,
    ]);
    if (updated.rows.length === 0) {
      res.status(404).json({ success: false, message: 'Coupon not found' });
      return;
    }

    await logAuditEvent({
      actorId: req.user!.id,
      actorRole: req.user!.role,
      action: 'TOGGLE_COUPON_STATUS',
      entity: 'COUPON',
      entityId: id,
      metadata: { isActive },
    });

    res.json({ success: true, message: `Coupon is now ${isActive ? 'active' : 'disabled'}` });
  } catch (err) {
    next(err);
  }
}
