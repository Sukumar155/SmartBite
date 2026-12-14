import { Request, Response, NextFunction } from 'express';
import { v4 as uuidv4 } from 'uuid';
import { z } from 'zod';
import { query, transaction } from '../../db/index.js';
import { calculateOrderTotals } from '../../utils/calculator.js';
import { calculateDistanceKm } from '../../services/locationService.js';

const addToCartSchema = z.object({
  restaurantId: z.string(),
  foodItemId: z.string(),
  quantity: z.number().int().min(1).default(1),
  specialInstructions: z.string().optional(),
  replaceExisting: z.boolean().default(false),
});

const updateCartItemSchema = z.object({
  quantity: z.number().int().min(0), // 0 means remove
  specialInstructions: z.string().optional(),
});

export async function getCart(req: Request, res: Response, next: NextFunction) {
  try {
    const userId = req.user!.id;
    const { addressId, couponCode } = req.query;

    const cartRes = await query('SELECT * FROM carts WHERE user_id = $1', [userId]);
    if (cartRes.rows.length === 0) {
      res.json({
        success: true,
        cart: null,
        items: [],
        totals: {
          itemTotal: 0,
          packagingFee: 0,
          deliveryFee: 0,
          gstAmount: 0,
          discountAmount: 0,
          totalAmount: 0,
        },
      });
      return;
    }

    const cart = cartRes.rows[0];

    const restaurantRes = await query('SELECT * FROM restaurants WHERE id = $1', [cart.restaurant_id]);
    const restaurant = restaurantRes.rows[0];

    const itemsRes = await query(
      `SELECT ci.id, ci.cart_id, ci.food_item_id, ci.quantity, ci.special_instructions,
              fi.name, fi.price, fi.is_veg, fi.is_available, fi.image_url
       FROM cart_items ci
       JOIN food_items fi ON fi.id = ci.food_item_id
       WHERE ci.cart_id = $1
       ORDER BY ci.created_at ASC`,
      [cart.id]
    );

    // Calculate distance & deliverability if address provided (ownership-checked)
    let distanceKm = 2.5;
    let deliveryCheck: {
      hasAddress: boolean;
      isDeliverable: boolean;
      distanceKm: number;
      deliveryRadiusKm: number;
      restaurantCity: string | null;
      addressCity: string | null;
    } | null = null;

    if (addressId) {
      let addrRes = await query<{ latitude: number; longitude: number; city: string }>(
        'SELECT latitude, longitude, city FROM user_addresses WHERE id = $1 AND user_id = $2',
        [addressId, userId]
      );
      if (addrRes.rows.length === 0) {
        addrRes = await query<{ latitude: number; longitude: number; city: string }>(
          'SELECT latitude, longitude, city FROM addresses WHERE id = $1 AND user_id = $2',
          [addressId, userId]
        );
      }
      if (addrRes.rows.length > 0 && restaurant) {
        distanceKm = calculateDistanceKm(
          restaurant.latitude,
          restaurant.longitude,
          addrRes.rows[0].latitude,
          addrRes.rows[0].longitude
        );
        const radiusKm = Number(restaurant.delivery_radius_km || 10);
        deliveryCheck = {
          hasAddress: true,
          isDeliverable: distanceKm <= radiusKm,
          distanceKm,
          deliveryRadiusKm: radiusKm,
          restaurantCity: restaurant.city || null,
          addressCity: addrRes.rows[0].city || null,
        };
      }
    }

    // Check coupon if provided
    let couponDiscount = null;
    if (couponCode) {
      const cRes = await query(
        `SELECT * FROM coupons
         WHERE code = $1 AND is_active = true
         AND (restaurant_id IS NULL OR restaurant_id = $2)
         AND (valid_to IS NULL OR valid_to > NOW())`,
        [(couponCode as string).toUpperCase(), cart.restaurant_id]
      );
      if (cRes.rows.length > 0) {
        const c = cRes.rows[0];
        couponDiscount = {
          discountType: c.discount_type,
          discountValue: Number(c.discount_value),
          minOrderAmount: Number(c.min_order_amount),
          maxDiscountAmount: c.max_discount_amount ? Number(c.max_discount_amount) : undefined,
        };
      }
    }

    // Authoritative pricing calculation
    const calcItems = itemsRes.rows.map((it) => ({
      price: Number(it.price),
      quantity: it.quantity,
    }));

    const totals = calculateOrderTotals(calcItems, distanceKm, couponDiscount);

    res.json({
      success: true,
      cart: {
        id: cart.id,
        restaurantId: cart.restaurant_id,
        restaurantName: restaurant?.name,
        restaurantCity: restaurant?.city,
        deliveryRadiusKm: restaurant?.delivery_radius_km ? Number(restaurant.delivery_radius_km) : null,
        restaurantImage: restaurant?.image_url,
        isRestaurantOpen: restaurant?.is_open && restaurant?.is_online,
      },
      items: itemsRes.rows,
      totals,
      distanceKm,
      deliveryCheck,
    });
  } catch (err) {
    next(err);
  }
}

export async function addToCart(req: Request, res: Response, next: NextFunction) {
  try {
    const userId = req.user!.id;
    const data = addToCartSchema.parse(req.body);

    // Verify food item exists and is available
    const foodRes = await query(
      'SELECT id, restaurant_id, name, price, is_available FROM food_items WHERE id = $1',
      [data.foodItemId]
    );

    if (foodRes.rows.length === 0) {
      res.status(404).json({ success: false, message: 'Food item not found' });
      return;
    }

    const foodItem = foodRes.rows[0];
    if (!foodItem.is_available) {
      res.status(400).json({ success: false, message: `"${foodItem.name}" is currently sold out / unavailable.` });
      return;
    }

    if (foodItem.restaurant_id !== data.restaurantId) {
      res.status(400).json({ success: false, message: 'Item does not belong to specified restaurant.' });
      return;
    }

    await transaction(async (client) => {
      // Check existing cart
      const existingCart = await client.query('SELECT * FROM carts WHERE user_id = $1', [userId]);

      if (existingCart.rows.length > 0) {
        const currentCart = existingCart.rows[0];

        // Rule 2: Single-restaurant cart check
        if (currentCart.restaurant_id !== data.restaurantId) {
          if (!data.replaceExisting) {
            // Prompt user in frontend to replace or keep
            res.status(409).json({
              success: false,
              conflict: true,
              message: 'Your cart already contains items from a different restaurant. Would you like to reset your cart?',
            });
            return;
          }

          // Replace cart
          await client.query('DELETE FROM cart_items WHERE cart_id = $1', [currentCart.id]);
          await client.query('UPDATE carts SET restaurant_id = $1, updated_at = NOW() WHERE id = $2', [
            data.restaurantId,
            currentCart.id,
          ]);
        }

        // Add or increment item
        await client.query(
          `INSERT INTO cart_items (id, cart_id, food_item_id, quantity, special_instructions)
           VALUES ($1, $2, $3, $4, $5)
           ON CONFLICT (cart_id, food_item_id) DO UPDATE
           SET quantity = cart_items.quantity + EXCLUDED.quantity,
               special_instructions = COALESCE(EXCLUDED.special_instructions, cart_items.special_instructions),
               updated_at = NOW()`,
          [
            'ci-' + uuidv4().substring(0, 8),
            currentCart.id,
            data.foodItemId,
            data.quantity,
            data.specialInstructions || null,
          ]
        );
      } else {
        // Create new cart
        const newCartId = 'cart-' + uuidv4().substring(0, 8);
        await client.query(
          'INSERT INTO carts (id, user_id, restaurant_id) VALUES ($1, $2, $3)',
          [newCartId, userId, data.restaurantId]
        );

        await client.query(
          'INSERT INTO cart_items (id, cart_id, food_item_id, quantity, special_instructions) VALUES ($1, $2, $3, $4, $5)',
          [
            'ci-' + uuidv4().substring(0, 8),
            newCartId,
            data.foodItemId,
            data.quantity,
            data.specialInstructions || null,
          ]
        );
      }
    });

    if (!res.headersSent) {
      res.json({ success: true, message: `Added "${foodItem.name}" to cart` });
    }
  } catch (err) {
    next(err);
  }
}

export async function updateCartItem(req: Request, res: Response, next: NextFunction) {
  try {
    const { itemId } = req.params;
    const { quantity, specialInstructions } = updateCartItemSchema.parse(req.body);
    const userId = req.user!.id;

    const cartRes = await query('SELECT id FROM carts WHERE user_id = $1', [userId]);
    if (cartRes.rows.length === 0) {
      res.status(404).json({ success: false, message: 'Cart not found' });
      return;
    }

    const cartId = cartRes.rows[0].id;

    if (quantity === 0) {
      await query('DELETE FROM cart_items WHERE id = $1 AND cart_id = $2', [itemId, cartId]);
    } else {
      await query(
        `UPDATE cart_items
         SET quantity = $1,
             special_instructions = COALESCE($2, special_instructions),
             updated_at = NOW()
         WHERE id = $3 AND cart_id = $4`,
        [quantity, specialInstructions || null, itemId, cartId]
      );
    }

    // If no items remain, remove cart
    const remaining = await query('SELECT COUNT(*) as count FROM cart_items WHERE cart_id = $1', [cartId]);
    if (parseInt(remaining.rows[0].count, 10) === 0) {
      await query('DELETE FROM carts WHERE id = $1', [cartId]);
    }

    res.json({ success: true, message: 'Cart updated' });
  } catch (err) {
    next(err);
  }
}

export async function clearCart(req: Request, res: Response, next: NextFunction) {
  try {
    const userId = req.user!.id;
    await query('DELETE FROM carts WHERE user_id = $1', [userId]);
    res.json({ success: true, message: 'Cart cleared' });
  } catch (err) {
    next(err);
  }
}
