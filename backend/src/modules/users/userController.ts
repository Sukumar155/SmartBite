import { Request, Response, NextFunction } from 'express';
import { v4 as uuidv4 } from 'uuid';
import { z } from 'zod';
import { query, transaction } from '../../db/index.js';
import { listUserNotifications, markUserNotificationRead } from '../../services/notificationService.js';
import { resolveIndianLocationCoordinates } from '../../data/indianLocations.js';
import { calculateDistanceKm } from '../../services/locationService.js';

const addressSchema = z.object({
  label: z.string().default('Home'),
  addressLine1: z.string().min(3, 'Address line 1 is required').optional(),
  addressLine: z.string().min(3, 'Address line is required').optional(),
  addressLine2: z.string().optional(),
  landmark: z.string().optional(),
  locality: z.string().optional(),
  city: z.string().min(2, 'City is required'),
  state: z.string().min(2, 'State is required'),
  postalCode: z.string().min(4, 'Postal code is required').optional(),
  pincode: z.string().min(4, 'Pincode is required').optional(),
  latitude: z.number().min(-90).max(90).optional(),
  longitude: z.number().min(-180).max(180).optional(),
  isDefault: z.boolean().default(false),
}).refine((val) => Boolean(val.addressLine1 || val.addressLine), {
  message: 'Address line is required',
  path: ['addressLine1'],
}).refine((val) => Boolean(val.postalCode || val.pincode), {
  message: 'Postal code / pincode is required',
  path: ['postalCode'],
});

function resolveServerAddressLocation(params: {
  state: string;
  city: string;
  clientLatitude?: number;
  clientLongitude?: number;
  forceRecalculate?: boolean;
}): { state: string; city: string; latitude: number; longitude: number } {
  const isProd = process.env.NODE_ENV === 'production';
  const resolved = resolveIndianLocationCoordinates(params.state, params.city);

  if (isProd) {
    if (!resolved) {
      const err: any = new Error(
        `Please select a valid Indian state and city/town from the supported locations list.`
      );
      err.statusCode = 400;
      throw err;
    }
    return {
      state: resolved.canonicalState,
      city: resolved.canonicalCity,
      latitude: resolved.latitude,
      longitude: resolved.longitude,
    };
  }

  const hasClientCoords =
    typeof params.clientLatitude === 'number' &&
    typeof params.clientLongitude === 'number' &&
    Number.isFinite(params.clientLatitude) &&
    Number.isFinite(params.clientLongitude) &&
    !(params.clientLatitude === 0 && params.clientLongitude === 0);

  if (resolved) {
    if (params.forceRecalculate || !hasClientCoords) {
      return {
        state: resolved.canonicalState,
        city: resolved.canonicalCity,
        latitude: resolved.latitude,
        longitude: resolved.longitude,
      };
    }

    const clientDist = calculateDistanceKm(
      params.clientLatitude!,
      params.clientLongitude!,
      resolved.latitude,
      resolved.longitude
    );
    if (clientDist > 25) {
      return {
        state: resolved.canonicalState,
        city: resolved.canonicalCity,
        latitude: resolved.latitude,
        longitude: resolved.longitude,
      };
    }

    return {
      state: resolved.canonicalState,
      city: resolved.canonicalCity,
      latitude: params.clientLatitude!,
      longitude: params.clientLongitude!,
    };
  }

  if (hasClientCoords) {
    return {
      state: params.state.trim(),
      city: params.city.trim(),
      latitude: params.clientLatitude!,
      longitude: params.clientLongitude!,
    };
  }

  const err: any = new Error(
    `Could not determine coordinates for "${params.city}, ${params.state}". Please select a valid state and city.`
  );
  err.statusCode = 400;
  throw err;
}

export async function getAddresses(req: Request, res: Response, next: NextFunction) {
  try {
    const result = await query(
      `SELECT ua.*,
              COALESCE(a.address_line, ua.address_line1) as address_line,
              COALESCE(a.locality, ua.locality, ua.landmark) as locality,
              COALESCE(a.pincode, ua.postal_code) as pincode
       FROM user_addresses ua
       LEFT JOIN addresses a ON a.id = ua.id AND a.user_id = ua.user_id
       WHERE ua.user_id = $1
       ORDER BY ua.is_default DESC, ua.created_at DESC`,
      [req.user!.id]
    );
    res.json({ success: true, addresses: result.rows });
  } catch (err) {
    next(err);
  }
}

export async function addAddress(req: Request, res: Response, next: NextFunction) {
  try {
    const data = addressSchema.parse(req.body);
    const addressId = 'addr-' + uuidv4().substring(0, 8);
    const line1 = (data.addressLine1 || data.addressLine)!;
    const pincode = (data.postalCode || data.pincode)!;
    const locality = data.locality || data.landmark || data.addressLine2 || null;
    const location = resolveServerAddressLocation({
      state: data.state,
      city: data.city,
      clientLatitude: data.latitude,
      clientLongitude: data.longitude,
    });

    const created = await transaction(async (client) => {
      if (data.isDefault) {
        await client.query(`UPDATE user_addresses SET is_default = false, updated_at = NOW() WHERE user_id = $1`, [
          req.user!.id,
        ]);
        await client.query(`UPDATE addresses SET is_default = false, updated_at = NOW() WHERE user_id = $1`, [
          req.user!.id,
        ]);
      }

      const uaRes = await client.query(
        `INSERT INTO user_addresses (
          id, user_id, label, address_line1, address_line2, landmark, locality, city, state, postal_code, latitude, longitude, is_default, created_at, updated_at
        ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, NOW(), NOW())
        RETURNING *`,
        [
          addressId,
          req.user!.id,
          data.label,
          line1,
          data.addressLine2 || null,
          data.landmark || null,
          locality,
          location.city,
          location.state,
          pincode,
          location.latitude,
          location.longitude,
          data.isDefault,
        ]
      );

      await client.query(
        `INSERT INTO addresses (
          id, user_id, label, address_line, locality, city, state, pincode, latitude, longitude, is_default, created_at, updated_at
        ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, NOW(), NOW())`,
        [
          addressId,
          req.user!.id,
          data.label,
          line1,
          locality,
          location.city,
          location.state,
          pincode,
          location.latitude,
          location.longitude,
          data.isDefault,
        ]
      );

      return {
        ...uaRes.rows[0],
        address_line: line1,
        pincode,
      };
    });

    res.status(201).json({ success: true, message: 'Address saved successfully', address: created });
  } catch (err) {
    next(err);
  }
}

export async function updateAddress(req: Request, res: Response, next: NextFunction) {
  try {
    const { id } = req.params;
    const data = addressSchema.parse(req.body);
    const line1 = (data.addressLine1 || data.addressLine)!;
    const pincode = (data.postalCode || data.pincode)!;
    const locality = data.locality || data.landmark || data.addressLine2 || null;

    const updated = await transaction(async (client) => {
      const existingRes = await client.query<{ state: string; city: string }>(
        `SELECT state, city FROM user_addresses WHERE id = $1 AND user_id = $2 FOR UPDATE`,
        [id, req.user!.id]
      );

      if (existingRes.rows.length === 0) {
        const err: any = new Error('Address not found or unauthorized');
        err.statusCode = 404;
        throw err;
      }

      const existing = existingRes.rows[0];
      const existingResolved = resolveIndianLocationCoordinates(existing.state || '', existing.city || '');
      const nextResolved = resolveIndianLocationCoordinates(data.state, data.city);
      const prevStateKey = (existingResolved?.canonicalState || existing.state || '').trim().toLowerCase();
      const prevCityKey = (existingResolved?.canonicalCity || existing.city || '').trim().toLowerCase();
      const nextStateKey = (nextResolved?.canonicalState || data.state).trim().toLowerCase();
      const nextCityKey = (nextResolved?.canonicalCity || data.city).trim().toLowerCase();
      const stateOrCityChanged = prevStateKey !== nextStateKey || prevCityKey !== nextCityKey;

      const location = resolveServerAddressLocation({
        state: data.state,
        city: data.city,
        clientLatitude: data.latitude,
        clientLongitude: data.longitude,
        forceRecalculate: stateOrCityChanged,
      });

      if (data.isDefault) {
        await client.query(`UPDATE user_addresses SET is_default = false, updated_at = NOW() WHERE user_id = $1`, [
          req.user!.id,
        ]);
        await client.query(`UPDATE addresses SET is_default = false, updated_at = NOW() WHERE user_id = $1`, [
          req.user!.id,
        ]);
      }

      const resUpdate = await client.query(
        `UPDATE user_addresses
         SET label = $1, address_line1 = $2, address_line2 = $3, landmark = $4, locality = $5,
             city = $6, state = $7, postal_code = $8, latitude = $9, longitude = $10, is_default = $11,
             updated_at = NOW()
         WHERE id = $12 AND user_id = $13
         RETURNING *`,
        [
          data.label,
          line1,
          data.addressLine2 || null,
          data.landmark || null,
          locality,
          location.city,
          location.state,
          pincode,
          location.latitude,
          location.longitude,
          data.isDefault,
          id,
          req.user!.id,
        ]
      );

      await client.query(
        `INSERT INTO addresses (
          id, user_id, label, address_line, locality, city, state, pincode, latitude, longitude, is_default, created_at, updated_at
        ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, NOW(), NOW())
        ON CONFLICT (id) DO UPDATE
        SET label = EXCLUDED.label,
            address_line = EXCLUDED.address_line,
            locality = EXCLUDED.locality,
            city = EXCLUDED.city,
            state = EXCLUDED.state,
            pincode = EXCLUDED.pincode,
            latitude = EXCLUDED.latitude,
            longitude = EXCLUDED.longitude,
            is_default = EXCLUDED.is_default,
            updated_at = NOW()`,
        [
          id,
          req.user!.id,
          data.label,
          line1,
          locality,
          location.city,
          location.state,
          pincode,
          location.latitude,
          location.longitude,
          data.isDefault,
        ]
      );

      return {
        ...resUpdate.rows[0],
        address_line: line1,
        pincode,
      };
    });

    res.json({ success: true, message: 'Address updated successfully', address: updated });
  } catch (err) {
    next(err);
  }
}

export async function deleteAddress(req: Request, res: Response, next: NextFunction) {
  try {
    const { id } = req.params;

    const outcome = await transaction(async (client) => {
      await client.query(`DELETE FROM addresses WHERE id = $1 AND user_id = $2`, [id, req.user!.id]);
      const result = await client.query<{ id: string; is_default: boolean }>(
        `DELETE FROM user_addresses WHERE id = $1 AND user_id = $2 RETURNING id, is_default`,
        [id, req.user!.id]
      );
      if (result.rows.length === 0) {
        return { deleted: false as const, newDefaultAddressId: null };
      }

      let newDefaultAddressId: string | null = null;
      if (result.rows[0].is_default) {
        const nextDefault = await client.query<{ id: string }>(
          `SELECT id FROM user_addresses
           WHERE user_id = $1
           ORDER BY created_at DESC
           LIMIT 1`,
          [req.user!.id]
        );
        if (nextDefault.rows.length > 0) {
          newDefaultAddressId = nextDefault.rows[0].id;
          await client.query(
            `UPDATE user_addresses SET is_default = true, updated_at = NOW() WHERE id = $1 AND user_id = $2`,
            [newDefaultAddressId, req.user!.id]
          );
          await client.query(
            `UPDATE addresses SET is_default = true, updated_at = NOW() WHERE id = $1 AND user_id = $2`,
            [newDefaultAddressId, req.user!.id]
          );
        }
      }

      return { deleted: true as const, newDefaultAddressId };
    });

    if (!outcome.deleted) {
      res.status(404).json({ success: false, message: 'Address not found or unauthorized' });
      return;
    }

    res.json({
      success: true,
      message: 'Address deleted successfully',
      newDefaultAddressId: outcome.newDefaultAddressId,
    });
  } catch (err) {
    next(err);
  }
}

export async function setDefaultAddress(req: Request, res: Response, next: NextFunction) {
  try {
    const { id } = req.params;

    const updated = await transaction(async (client) => {
      const existing = await client.query<{ id: string }>(
        `SELECT id FROM user_addresses WHERE id = $1 AND user_id = $2`,
        [id, req.user!.id]
      );
      if (existing.rows.length === 0) {
        const err: any = new Error('Address not found or unauthorized');
        err.statusCode = 404;
        throw err;
      }

      await client.query(`UPDATE user_addresses SET is_default = false, updated_at = NOW() WHERE user_id = $1`, [
        req.user!.id,
      ]);
      await client.query(`UPDATE addresses SET is_default = false, updated_at = NOW() WHERE user_id = $1`, [
        req.user!.id,
      ]);

      const uaRes = await client.query(
        `UPDATE user_addresses
         SET is_default = true, updated_at = NOW()
         WHERE id = $1 AND user_id = $2
         RETURNING *`,
        [id, req.user!.id]
      );

      await client.query(
        `UPDATE addresses
         SET is_default = true, updated_at = NOW()
         WHERE id = $1 AND user_id = $2`,
        [id, req.user!.id]
      );

      const row = uaRes.rows[0];
      return {
        ...row,
        address_line: row.address_line1,
        pincode: row.postal_code,
      };
    });

    res.json({ success: true, message: 'Default address updated successfully', address: updated });
  } catch (err) {
    next(err);
  }
}

// ================= FAVORITES ================= //

const favoriteSchema = z
  .object({
    restaurantId: z.string().optional(),
    foodItemId: z.string().optional(),
  })
  .refine(
    (v) =>
      (Boolean(v.restaurantId) && !v.foodItemId) ||
      (!v.restaurantId && Boolean(v.foodItemId)),
    { message: 'Provide exactly one of restaurantId or foodItemId' }
  );

export async function getFavorites(req: Request, res: Response, next: NextFunction) {
  try {
    const result = await query(
      `SELECT f.*,
              r.name as restaurant_name, r.image_url as restaurant_image, r.avg_rating as restaurant_rating,
              fi.name as food_item_name, fi.price as food_item_price, fi.image_url as food_item_image
       FROM favorites f
       LEFT JOIN restaurants r ON r.id = f.restaurant_id
       LEFT JOIN food_items fi ON fi.id = f.food_item_id
       WHERE f.user_id = $1
       ORDER BY f.created_at DESC`,
      [req.user!.id]
    );
    res.json({ success: true, favorites: result.rows });
  } catch (err) {
    next(err);
  }
}

export async function addFavorite(req: Request, res: Response, next: NextFunction) {
  try {
    const data = favoriteSchema.parse(req.body);
    const userId = req.user!.id;

    if (data.restaurantId) {
      const rCheck = await query('SELECT id FROM restaurants WHERE id = $1 AND deleted_at IS NULL', [
        data.restaurantId,
      ]);
      if (rCheck.rows.length === 0) {
        res.status(404).json({ success: false, message: 'Restaurant not found' });
        return;
      }
    } else if (data.foodItemId) {
      const fCheck = await query('SELECT id FROM food_items WHERE id = $1 AND deleted_at IS NULL', [
        data.foodItemId,
      ]);
      if (fCheck.rows.length === 0) {
        res.status(404).json({ success: false, message: 'Food item not found' });
        return;
      }
    }

    const favId = 'fav-' + uuidv4().substring(0, 10);
    await query(
      `INSERT INTO favorites (id, user_id, restaurant_id, food_item_id, created_at, updated_at)
       VALUES ($1, $2, $3, $4, NOW(), NOW())
       ON CONFLICT DO NOTHING`,
      [favId, userId, data.restaurantId || null, data.foodItemId || null]
    );

    const savedRes = data.restaurantId
      ? await query('SELECT * FROM favorites WHERE user_id = $1 AND restaurant_id = $2', [userId, data.restaurantId])
      : await query('SELECT * FROM favorites WHERE user_id = $1 AND food_item_id = $2', [userId, data.foodItemId]);

    res.status(201).json({ success: true, favorite: savedRes.rows[0] });
  } catch (err) {
    next(err);
  }
}

export async function removeFavorite(req: Request, res: Response, next: NextFunction) {
  try {
    const { id } = req.params;
    const result = await query(
      `DELETE FROM favorites WHERE id = $1 AND user_id = $2 RETURNING id`,
      [id, req.user!.id]
    );

    if (result.rows.length === 0) {
      res.status(404).json({ success: false, message: 'Favorite not found or unauthorized' });
      return;
    }

    res.json({ success: true, message: 'Removed from favorites' });
  } catch (err) {
    next(err);
  }
}

// ================= NOTIFICATIONS & DEVICE TOKENS ================= //

const deviceTokenSchema = z.object({
  token: z.string().min(8, 'Valid device token required'),
  platform: z.enum(['ANDROID', 'IOS', 'WEB', 'android', 'ios', 'web']),
});

export async function getNotifications(req: Request, res: Response, next: NextFunction) {
  try {
    const notifications = await listUserNotifications(req.user!.id);
    res.json({ success: true, notifications });
  } catch (err) {
    next(err);
  }
}

export async function markNotificationRead(req: Request, res: Response, next: NextFunction) {
  try {
    const { id } = req.params;
    const updated = await markUserNotificationRead(req.user!.id, id);
    if (!updated) {
      res.status(404).json({ success: false, message: 'Notification not found or unauthorized' });
      return;
    }
    res.json({ success: true, notification: updated });
  } catch (err) {
    next(err);
  }
}

export async function getDeviceTokens(req: Request, res: Response, next: NextFunction) {
  try {
    const result = await query(
      `SELECT * FROM device_tokens WHERE user_id = $1 ORDER BY updated_at DESC`,
      [req.user!.id]
    );
    res.json({ success: true, deviceTokens: result.rows });
  } catch (err) {
    next(err);
  }
}

export async function registerDeviceToken(req: Request, res: Response, next: NextFunction) {
  try {
    const data = deviceTokenSchema.parse(req.body);
    const id = 'dt-' + uuidv4().substring(0, 10);

    const resUpsert = await query(
      `INSERT INTO device_tokens (id, user_id, token, platform, is_active, last_seen_at, created_at, updated_at)
       VALUES ($1, $2, $3, $4, true, NOW(), NOW(), NOW())
       ON CONFLICT (token) DO UPDATE
       SET user_id = EXCLUDED.user_id,
           platform = EXCLUDED.platform,
           is_active = true,
           last_seen_at = NOW(),
           updated_at = NOW()
       RETURNING *`,
      [id, req.user!.id, data.token, data.platform.toUpperCase()]
    );

    res.status(201).json({ success: true, deviceToken: resUpsert.rows[0] });
  } catch (err) {
    next(err);
  }
}

export async function deleteDeviceToken(req: Request, res: Response, next: NextFunction) {
  try {
    const { id } = req.params;
    const result = await query(
      `DELETE FROM device_tokens WHERE id = $1 AND user_id = $2 RETURNING id`,
      [id, req.user!.id]
    );

    if (result.rows.length === 0) {
      res.status(404).json({ success: false, message: 'Device token not found or unauthorized' });
      return;
    }

    res.json({ success: true, message: 'Device token removed' });
  } catch (err) {
    next(err);
  }
}
