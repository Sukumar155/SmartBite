import { Request, Response, NextFunction } from 'express';
import { v4 as uuidv4 } from 'uuid';
import { z } from 'zod';
import { DbClient, query, transaction } from '../../db/index.js';
import { calculateDistanceKm, calculateEtaMinutes } from '../../services/locationService.js';
import { areSameIndianCity } from '../../data/indianLocations.js';
import { validateOrderTransition } from '../../utils/stateMachine.js';
import { sendNotification } from '../../services/notificationService.js';
import { logAuditEvent } from '../../services/auditService.js';
import { recordOrderStatusHistory } from '../../services/orderHistoryService.js';
import { processRefund } from '../../services/paymentService.js';

const restaurantOnboardingSchema = z.object({
  name: z.string().min(2),
  description: z.string().optional(),
  cuisineTypes: z.array(z.string()).min(1, 'Select at least one cuisine'),
  imageUrl: z.string().url().optional(),
  address: z.string().min(5),
  city: z.string().min(2),
  latitude: z.number().min(-90).max(90),
  longitude: z.number().min(-180).max(180),
  deliveryRadiusKm: z.number().min(1).max(30).default(10),
  openingTime: z.string().default('09:00'),
  closingTime: z.string().default('23:00'),
  minOrderAmount: z.number().min(0).default(0),
});

const categorySchema = z.object({
  name: z.string().min(2),
  displayOrder: z.number().default(0),
});

const foodItemSchema = z.object({
  categoryId: z.string().optional(),
  name: z.string().min(2),
  description: z.string().optional(),
  price: z.number().min(1, 'Price must be greater than 0'),
  isVeg: z.boolean().default(true),
  isAvailable: z.boolean().default(true),
  imageUrl: z.string().url().optional(),
  preparationTimeMinutes: z.number().min(5).max(120).default(20),
  tags: z.array(z.string()).optional(),
});

async function syncFoodItemTags(client: DbClient, foodItemId: string, tags?: string[]): Promise<string[]> {
  if (!tags) {
    const existing = await client.query<{ name: string }>(
      `SELECT mt.name
       FROM food_item_tags fit
       JOIN menu_tags mt ON mt.id = fit.tag_id
       WHERE fit.food_item_id = $1
       ORDER BY mt.name ASC`,
      [foodItemId]
    );
    return existing.rows.map((r) => r.name);
  }

  await client.query('DELETE FROM food_item_tags WHERE food_item_id = $1', [foodItemId]);
  if (tags.length === 0) {
    return [];
  }

  const normalized = tags.map((t) => t.trim().toLowerCase()).filter(Boolean);
  const tagRows = await client.query<{ id: string; name: string }>(
    `SELECT id, name FROM menu_tags WHERE LOWER(name) = ANY($1) OR id = ANY($2)`,
    [normalized, tags]
  );

  for (const tag of tagRows.rows) {
    await client.query(
      `INSERT INTO food_item_tags (id, food_item_id, tag_id, created_at, updated_at)
       VALUES ($1, $2, $3, NOW(), NOW())
       ON CONFLICT (food_item_id, tag_id) DO NOTHING`,
      ['fit-' + uuidv4().substring(0, 10), foodItemId, tag.id]
    );
  }

  return tagRows.rows.map((r) => r.name);
}

// ================= CUSTOMER / PUBLIC DISCOVERY ================= //

export async function listMenuTags(req: Request, res: Response, next: NextFunction) {
  try {
    const result = await query('SELECT id, name, description FROM menu_tags ORDER BY name ASC');
    res.json({ success: true, tags: result.rows });
  } catch (err) {
    next(err);
  }
}

export async function discoverRestaurants(req: Request, res: Response, next: NextFunction) {
  try {
    const {
      lat,
      lng,
      city,
      search,
      cuisine,
      tag,
      vegOnly,
      sortBy = 'rating', // 'rating' | 'distance' | 'delivery_time' | 'price'
      maxPrice,
    } = req.query;

    const userLat = lat ? parseFloat(lat as string) : 12.9784; // Default to Bangalore Indiranagar if omitted
    const userLng = lng ? parseFloat(lng as string) : 77.6408;
    const targetCity = typeof city === 'string' ? city.trim() : '';

    // Rule 3: Enforce orderability in query layer: is_approved = true AND deleted_at IS NULL
    const result = await query(
      `SELECT r.*,
              (SELECT json_agg(json_build_object(
                'id', fi.id, 'name', fi.name, 'price', fi.price, 'is_veg', fi.is_veg,
                'tags', COALESCE((
                  SELECT json_agg(mt.name ORDER BY mt.name)
                  FROM food_item_tags fit
                  JOIN menu_tags mt ON mt.id = fit.tag_id
                  WHERE fit.food_item_id = fi.id
                ), '[]'::json)
              ))
               FROM food_items fi WHERE fi.restaurant_id = r.id AND fi.is_available = true AND fi.deleted_at IS NULL) as sample_items
       FROM restaurants r
       WHERE r.is_approved = true AND r.deleted_at IS NULL
       ORDER BY r.avg_rating DESC`
    );

    let restaurants = result.rows
      .map((r) => {
        const distanceKm = calculateDistanceKm(r.latitude, r.longitude, userLat, userLng);
        const isWithinRadius = distanceKm <= r.delivery_radius_km;
        const isCurrentlyOrderable = r.is_approved && r.is_online && r.is_open && !r.deleted_at && isWithinRadius;
        const etaMinutes = calculateEtaMinutes(distanceKm, 20);

        return {
          ...r,
          distanceKm,
          isWithinRadius,
          isCurrentlyOrderable,
          etaMinutes,
        };
      })
      .filter((r) => {
        if (!r.isWithinRadius || !r.is_online || !r.is_open) {
          return false;
        }
        if (targetCity) {
          return areSameIndianCity(r.city, targetCity);
        }
        return true;
      });

    // Search filtering
    if (search) {
      const q = (search as string).toLowerCase();
      restaurants = restaurants.filter(
        (r) =>
          r.name.toLowerCase().includes(q) ||
          r.description?.toLowerCase().includes(q) ||
          r.cuisine_types.some((c: string) => c.toLowerCase().includes(q))
      );
    }

    if (cuisine) {
      const cQuery = (cuisine as string).toLowerCase();
      restaurants = restaurants.filter((r) =>
        r.cuisine_types.some((c: string) => c.toLowerCase() === cQuery)
      );
    }

    if (tag) {
      const tQuery = (tag as string).toLowerCase();
      restaurants = restaurants.filter(
        (r) =>
          Array.isArray(r.sample_items) &&
          r.sample_items.some((it: any) => Array.isArray(it.tags) && it.tags.some((t: string) => t.toLowerCase() === tQuery))
      );
    }

    // Sort
    if (sortBy === 'distance') {
      restaurants.sort((a, b) => a.distanceKm - b.distanceKm);
    } else if (sortBy === 'delivery_time') {
      restaurants.sort((a, b) => a.etaMinutes - b.etaMinutes);
    } else if (sortBy === 'rating') {
      restaurants.sort((a, b) => b.avg_rating - a.avg_rating);
    }

    res.json({
      success: true,
      userLocation: { latitude: userLat, longitude: userLng },
      count: restaurants.length,
      restaurants,
    });
  } catch (err) {
    next(err);
  }
}

export async function getRestaurantDetail(req: Request, res: Response, next: NextFunction) {
  try {
    const { id } = req.params;
    const { lat, lng, tag } = req.query;

    const restRes = await query('SELECT * FROM restaurants WHERE id = $1 AND deleted_at IS NULL', [id]);
    if (restRes.rows.length === 0) {
      res.status(404).json({ success: false, message: 'Restaurant not found' });
      return;
    }

    const restaurant = restRes.rows[0];

    // Distance and serviceability calculation
    const userLat = lat ? parseFloat(lat as string) : restaurant.latitude;
    const userLng = lng ? parseFloat(lng as string) : restaurant.longitude;
    const distanceKm = calculateDistanceKm(restaurant.latitude, restaurant.longitude, userLat, userLng);
    const isWithinRadius = distanceKm <= restaurant.delivery_radius_km;
    const isCurrentlyOrderable = restaurant.is_approved && restaurant.is_online && restaurant.is_open && !restaurant.deleted_at && isWithinRadius;
    const etaMinutes = calculateEtaMinutes(distanceKm, 20);

    // Fetch categories and food items with tags
    const catRes = await query(
      `SELECT * FROM categories WHERE restaurant_id = $1 AND is_active = true ORDER BY display_order ASC`,
      [id]
    );

    const foodRes = await query(
      `SELECT fi.*,
              COALESCE((
                SELECT json_agg(mt.name ORDER BY mt.name)
                FROM food_item_tags fit
                JOIN menu_tags mt ON mt.id = fit.tag_id
                WHERE fit.food_item_id = fi.id
              ), '[]'::json) as tags
       FROM food_items fi
       WHERE fi.restaurant_id = $1 AND fi.deleted_at IS NULL
       ORDER BY fi.is_available DESC, fi.created_at ASC`,
      [id]
    );

    let menuItems = foodRes.rows.map((m: any) => ({
      ...m,
      ingredients: Array.isArray(m.ingredients) ? m.ingredients : [],
      allergens: m.allergens === null || m.allergens === undefined ? null : m.allergens,
      allergen_status: m.allergens === null || m.allergens === undefined ? 'unknown' : 'known',
      approx_calories: m.approx_calories !== null && m.approx_calories !== undefined ? Number(m.approx_calories) : null,
    }));
    if (tag) {
      const tQuery = (tag as string).toLowerCase();
      menuItems = menuItems.filter(
        (m: any) => Array.isArray(m.tags) && m.tags.some((t: string) => t.toLowerCase() === tQuery)
      );
    }

    // Fetch active coupons for this restaurant or platform-wide
    const couponRes = await query(
      `SELECT code, discount_type, discount_value, min_order_amount, max_discount_amount
       FROM coupons
       WHERE is_active = true AND (restaurant_id IS NULL OR restaurant_id = $1)
       AND (valid_to IS NULL OR valid_to > NOW())`,
      [id]
    );

    res.json({
      success: true,
      restaurant: {
        ...restaurant,
        distanceKm,
        isWithinRadius,
        isCurrentlyOrderable,
        etaMinutes,
      },
      categories: catRes.rows,
      menuItems,
      offers: couponRes.rows,
    });
  } catch (err) {
    next(err);
  }
}

// ================= RESTAURANT OPERATOR DASHBOARD & MENU ================= //

export async function getOperatorRestaurant(req: Request, res: Response, next: NextFunction) {
  try {
    const result = await query(
      `SELECT * FROM restaurants WHERE owner_id = $1 ORDER BY created_at ASC`,
      [req.user!.id]
    );

    if (result.rows.length === 0) {
      res.json({ success: true, hasRestaurant: false, restaurant: null, restaurants: [] });
      return;
    }

    res.json({ success: true, hasRestaurant: true, restaurant: result.rows[0], restaurants: result.rows });
  } catch (err) {
    next(err);
  }
}

export async function onboardRestaurant(req: Request, res: Response, next: NextFunction) {
  try {
    const data = restaurantOnboardingSchema.parse(req.body);
    const restId = 'rest-' + uuidv4().substring(0, 8);

    await query(
      `INSERT INTO restaurants (
        id, owner_id, name, description, cuisine_types, image_url, address, city,
        latitude, longitude, delivery_radius_km, is_approved, is_online, is_open,
        opening_time, closing_time, min_order_amount
      ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, false, true, true, $12, $13, $14)`,
      [
        restId,
        req.user!.id,
        data.name,
        data.description || null,
        data.cuisineTypes,
        data.imageUrl || 'https://images.unsplash.com/photo-1517248135467-4c7edcad34c4?w=600&auto=format&fit=crop',
        data.address,
        data.city,
        data.latitude,
        data.longitude,
        data.deliveryRadiusKm,
        data.openingTime,
        data.closingTime,
        data.minOrderAmount,
      ]
    );

    await logAuditEvent({
      actorId: req.user!.id,
      actorRole: req.user!.role,
      action: 'RESTAURANT_SUBMITTED_ONBOARDING',
      entity: 'RESTAURANT',
      entityId: restId,
      reason: 'Restaurant operator registered new storefront. Pending admin approval.',
    });

    const created = await query('SELECT * FROM restaurants WHERE id = $1', [restId]);
    res.status(201).json({
      success: true,
      message: 'Restaurant submitted successfully! Our team will review and approve within 24 hours.',
      restaurant: created.rows[0],
    });
  } catch (err) {
    next(err);
  }
}

const toggleOnlineSchema = z.object({
  isOnline: z.boolean(),
});

const restaurantOrderStatusSchema = z.object({
  status: z.enum([
    'PLACED',
    'CONFIRMED',
    'PREPARING',
    'READY_FOR_PICKUP',
    'PICKED_UP',
    'OUT_FOR_DELIVERY',
    'DELIVERED',
    'CANCELLED',
    'FAILED',
    'REFUND_INITIATED',
    'REFUNDED',
  ]),
  reason: z.string().max(500).optional(),
});

export async function toggleOnlineStatus(req: Request, res: Response, next: NextFunction) {
  try {
    const { isOnline } = toggleOnlineSchema.parse(req.body);
    const restRes = await query('SELECT id FROM restaurants WHERE owner_id = $1', [req.user!.id]);
    if (restRes.rows.length === 0) {
      res.status(404).json({ success: false, message: 'Restaurant not found' });
      return;
    }

    const restId = restRes.rows[0].id;
    await query('UPDATE restaurants SET is_online = $1, updated_at = NOW() WHERE id = $2', [
      isOnline,
      restId,
    ]);

    res.json({
      success: true,
      message: `Storefront is now ${isOnline ? 'ONLINE and accepting orders' : 'OFFLINE (hidden from discovery)'}`,
      isOnline,
    });
  } catch (err) {
    next(err);
  }
}

export async function addCategory(req: Request, res: Response, next: NextFunction) {
  try {
    const restRes = await query('SELECT id FROM restaurants WHERE owner_id = $1', [req.user!.id]);
    if (restRes.rows.length === 0) {
      res.status(404).json({ success: false, message: 'Restaurant not found' });
      return;
    }

    const { name, displayOrder } = categorySchema.parse(req.body);
    const catId = 'cat-' + uuidv4().substring(0, 8);

    await query(
      `INSERT INTO categories (id, restaurant_id, name, display_order, is_active)
       VALUES ($1, $2, $3, $4, true)`,
      [catId, restRes.rows[0].id, name, displayOrder]
    );

    const created = await query('SELECT * FROM categories WHERE id = $1', [catId]);
    res.status(201).json({ success: true, message: 'Category added', category: created.rows[0] });
  } catch (err) {
    next(err);
  }
}

export async function addFoodItem(req: Request, res: Response, next: NextFunction) {
  try {
    const restRes = await query('SELECT id FROM restaurants WHERE owner_id = $1', [req.user!.id]);
    if (restRes.rows.length === 0) {
      res.status(404).json({ success: false, message: 'Restaurant not found' });
      return;
    }

    const data = foodItemSchema.parse(req.body);
    const itemId = 'food-' + uuidv4().substring(0, 8);
    const img = data.imageUrl || 'https://images.unsplash.com/photo-1546069901-ba9599a7e63c?w=500&auto=format&fit=crop';

    const createdItem = await transaction(async (client) => {
      const insRes = await client.query(
        `INSERT INTO food_items (
          id, restaurant_id, category_id, name, description, price, is_veg, dietary_label,
          is_available, image_url, image, preparation_time_minutes, prep_time_minutes
        ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $10, $11, $11)
        RETURNING *`,
        [
          itemId,
          restRes.rows[0].id,
          data.categoryId || null,
          data.name,
          data.description || null,
          data.price,
          data.isVeg,
          data.isVeg ? 'VEG' : 'NON_VEG',
          data.isAvailable,
          img,
          data.preparationTimeMinutes,
        ]
      );

      const resolvedTags = await syncFoodItemTags(client, itemId, data.tags);
      return { ...insRes.rows[0], tags: resolvedTags };
    });

    res.status(201).json({ success: true, message: 'Menu item created', item: createdItem });
  } catch (err) {
    next(err);
  }
}

export async function updateFoodItem(req: Request, res: Response, next: NextFunction) {
  try {
    const { id } = req.params;
    const restRes = await query('SELECT id FROM restaurants WHERE owner_id = $1', [req.user!.id]);
    if (restRes.rows.length === 0) {
      res.status(404).json({ success: false, message: 'Restaurant not found' });
      return;
    }

    const data = foodItemSchema.parse(req.body);

    const updatedItem = await transaction(async (client) => {
      const result = await client.query(
        `UPDATE food_items
         SET category_id = $1, name = $2, description = $3, price = $4, is_veg = $5,
             is_available = $6, image_url = $7, image = COALESCE($7, image),
             preparation_time_minutes = $8, prep_time_minutes = $8, updated_at = NOW()
         WHERE id = $9 AND restaurant_id = $10 AND deleted_at IS NULL
         RETURNING *`,
        [
          data.categoryId || null,
          data.name,
          data.description || null,
          data.price,
          data.isVeg,
          data.isAvailable,
          data.imageUrl || null,
          data.preparationTimeMinutes,
          id,
          restRes.rows[0].id,
        ]
      );

      if (result.rows.length === 0) {
        return null;
      }

      const resolvedTags = await syncFoodItemTags(client, id, data.tags);
      return { ...result.rows[0], tags: resolvedTags };
    });

    if (!updatedItem) {
      res.status(404).json({ success: false, message: 'Food item not found or unauthorized' });
      return;
    }

    res.json({ success: true, message: 'Food item updated', item: updatedItem });
  } catch (err) {
    next(err);
  }
}

export async function deleteFoodItem(req: Request, res: Response, next: NextFunction) {
  try {
    const { id } = req.params;
    const restRes = await query<{ id: string }>('SELECT id FROM restaurants WHERE owner_id = $1', [req.user!.id]);
    if (restRes.rows.length === 0) {
      res.status(404).json({ success: false, message: 'Restaurant not found' });
      return;
    }
    const ownedIds = restRes.rows.map((r) => r.id);

    await query(
      `UPDATE food_items
       SET deleted_at = NOW(), is_available = false, updated_at = NOW()
       WHERE id = $1 AND restaurant_id = ANY($2::text[]) AND deleted_at IS NULL`,
      [id, ownedIds]
    );

    res.json({ success: true, message: 'Food item removed' });
  } catch (err) {
    next(err);
  }
}

// ================= RESTAURANT ORDER QUEUE & PROGRESSION ================= //

export async function getRestaurantOrders(req: Request, res: Response, next: NextFunction) {
  try {
    const restRes = await query<{ id: string }>('SELECT id FROM restaurants WHERE owner_id = $1', [req.user!.id]);
    if (restRes.rows.length === 0) {
      res.status(404).json({ success: false, message: 'Restaurant not found' });
      return;
    }

    const ownedIds = restRes.rows.map((r) => r.id);

    const ordersRes = await query(
      `SELECT o.*,
              r.name as restaurant_name,
              u.name as customer_name, u.phone as customer_phone,
              dp.name as delivery_partner_name, dp.phone as delivery_partner_phone,
              (SELECT json_agg(oi.*) FROM order_items oi WHERE oi.order_id = o.id) as items
       FROM orders o
       JOIN restaurants r ON r.id = o.restaurant_id
       JOIN users u ON u.id = o.customer_id
       LEFT JOIN users dp ON dp.id = o.delivery_partner_id
       WHERE o.restaurant_id = ANY($1::text[])
         AND (o.payment_method = 'COD' OR o.payment_status IN ('PAID', 'REFUND_INITIATED', 'REFUNDED'))
       ORDER BY o.created_at DESC`,
      [ownedIds]
    );

    res.json({ success: true, orders: ordersRes.rows });
  } catch (err) {
    next(err);
  }
}

export async function updateOrderStatusByRestaurant(req: Request, res: Response, next: NextFunction) {
  try {
    const { id } = req.params;
    const { status, reason } = restaurantOrderStatusSchema.parse(req.body);

    const restRes = await query<{ id: string; name: string }>('SELECT id, name FROM restaurants WHERE owner_id = $1', [
      req.user!.id,
    ]);
    if (restRes.rows.length === 0) {
      res.status(404).json({ success: false, message: 'Restaurant not found' });
      return;
    }

    const ownedById = new Map(restRes.rows.map((r) => [r.id, r]));
    const ownedIds = restRes.rows.map((r) => r.id);

    await transaction(async (client) => {
      const orderRes = await client.query(
        'SELECT * FROM orders WHERE id = $1 AND restaurant_id = ANY($2::text[]) FOR UPDATE',
        [id, ownedIds]
      );

      if (orderRes.rows.length === 0) {
        const err: any = new Error('Order not found');
        err.statusCode = 404;
        throw err;
      }

      const currentOrder = orderRes.rows[0];
      if (currentOrder.payment_method !== 'COD' && currentOrder.payment_status !== 'PAID') {
        const err: any = new Error('Order payment has not been verified yet.');
        err.statusCode = 409;
        throw err;
      }
      if (currentOrder.status === 'PLACED') {
        const err: any = new Error('Order cannot be processed while in PLACED status.');
        err.statusCode = 409;
        throw err;
      }

      validateOrderTransition(currentOrder.status, status);

      await client.query(
        `UPDATE orders
         SET status = $1,
             order_status = $1,
             cancellation_reason = COALESCE($2, cancellation_reason),
             cancelled_at = CASE WHEN $1::varchar = 'CANCELLED' THEN COALESCE(cancelled_at, NOW()) ELSE cancelled_at END,
             updated_at = NOW()
         WHERE id = $3`,
        [status, reason || null, id]
      );

      await recordOrderStatusHistory(client, {
        orderId: id,
        fromStatus: currentOrder.status,
        toStatus: status,
        actorId: req.user!.id,
        reason: reason || `Restaurant updated status to ${status}`,
      });

      if (status === 'CANCELLED' && currentOrder.payment_status === 'PAID') {
        await processRefund(
          id,
          reason ? `Restaurant rejected order: ${reason}` : 'Order rejected by restaurant',
          req.user!.id,
          req.user!.role,
          client
        );
      }

      const restName = ownedById.get(currentOrder.restaurant_id)?.name || restRes.rows[0].name;

      await sendNotification({
        userId: currentOrder.customer_id,
        title: `Order Update: ${status.replace(/_/g, ' ')}`,
        body: `${restName} has marked your order ${currentOrder.order_number} as ${status.replace(/_/g, ' ')}.`,
        type: 'ORDER_UPDATE',
        data: { orderId: id, status },
      });
    });

    res.json({
      success: true,
      message: `Order status updated to ${status}`,
    });
  } catch (err) {
    next(err);
  }
}

export async function getRestaurantDashboardSummary(req: Request, res: Response, next: NextFunction) {
  try {
    const restRes = await query('SELECT id, name, avg_rating FROM restaurants WHERE owner_id = $1', [
      req.user!.id,
    ]);

    if (restRes.rows.length === 0) {
      res.status(404).json({ success: false, message: 'Restaurant not found' });
      return;
    }

    const ownedIds = restRes.rows.map((r) => r.id);

    // Metrics calculation: Gross revenue, Completed Orders, Active Orders, Avg Order Value
    const metricsRes = await query(
      `SELECT
        COUNT(CASE WHEN status = 'DELIVERED' THEN 1 END) as completed_orders,
        COUNT(CASE WHEN status IN ('CONFIRMED', 'PREPARING', 'READY_FOR_PICKUP', 'PICKED_UP', 'OUT_FOR_DELIVERY') AND (payment_method = 'COD' OR payment_status = 'PAID') THEN 1 END) as active_orders,
        COUNT(CASE WHEN status = 'CANCELLED' THEN 1 END) as cancelled_orders,
        COALESCE(SUM(CASE WHEN status = 'DELIVERED' THEN item_total ELSE 0 END), 0) as gross_revenue,
        COALESCE(AVG(CASE WHEN status = 'DELIVERED' THEN item_total ELSE NULL END), 0) as avg_order_value
       FROM orders
       WHERE restaurant_id = ANY($1::text[])`,
      [ownedIds]
    );

    res.json({
      success: true,
      restaurant: restRes.rows[0],
      summary: metricsRes.rows[0],
    });
  } catch (err) {
    next(err);
  }
}
