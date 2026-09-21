import { Request, Response, NextFunction } from 'express';
import { v4 as uuidv4 } from 'uuid';
import { z } from 'zod';
import { query, transaction } from '../../db/index.js';

const addressSchema = z.object({
  label: z.string().default('Home'),
  addressLine1: z.string().min(3, 'Address line 1 is required'),
  addressLine2: z.string().optional(),
  landmark: z.string().optional(),
  city: z.string().min(2, 'City is required'),
  state: z.string().min(2, 'State is required'),
  postalCode: z.string().min(4, 'Postal code is required'),
  latitude: z.number(),
  longitude: z.number(),
  isDefault: z.boolean().default(false),
});

export async function getAddresses(req: Request, res: Response, next: NextFunction) {
  try {
    const result = await query(
      `SELECT * FROM user_addresses WHERE user_id = $1 ORDER BY is_default DESC, created_at DESC`,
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

    await transaction(async (client) => {
      if (data.isDefault) {
        await client.query(
          `UPDATE user_addresses SET is_default = false WHERE user_id = $1`,
          [req.user!.id]
        );
      }

      await client.query(
        `INSERT INTO user_addresses (
          id, user_id, label, address_line1, address_line2, landmark, city, state, postal_code, latitude, longitude, is_default
        ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12)`,
        [
          addressId,
          req.user!.id,
          data.label,
          data.addressLine1,
          data.addressLine2 || null,
          data.landmark || null,
          data.city,
          data.state,
          data.postalCode,
          data.latitude,
          data.longitude,
          data.isDefault,
        ]
      );
    });

    const created = await query('SELECT * FROM user_addresses WHERE id = $1', [addressId]);
    res.status(201).json({ success: true, message: 'Address saved successfully', address: created.rows[0] });
  } catch (err) {
    next(err);
  }
}

export async function updateAddress(req: Request, res: Response, next: NextFunction) {
  try {
    const { id } = req.params;
    const data = addressSchema.parse(req.body);

    await transaction(async (client) => {
      if (data.isDefault) {
        await client.query(
          `UPDATE user_addresses SET is_default = false WHERE user_id = $1`,
          [req.user!.id]
        );
      }

      const resUpdate = await client.query(
        `UPDATE user_addresses
         SET label = $1, address_line1 = $2, address_line2 = $3, landmark = $4,
             city = $5, state = $6, postal_code = $7, latitude = $8, longitude = $9, is_default = $10
         WHERE id = $11 AND user_id = $12
         RETURNING *`,
        [
          data.label,
          data.addressLine1,
          data.addressLine2 || null,
          data.landmark || null,
          data.city,
          data.state,
          data.postalCode,
          data.latitude,
          data.longitude,
          data.isDefault,
          id,
          req.user!.id,
        ]
      );

      if (resUpdate.rows.length === 0) {
        throw new Error('Address not found or unauthorized');
      }

      res.json({ success: true, message: 'Address updated successfully', address: resUpdate.rows[0] });
    });
  } catch (err) {
    next(err);
  }
}

export async function deleteAddress(req: Request, res: Response, next: NextFunction) {
  try {
    const { id } = req.params;
    const result = await query(
      `DELETE FROM user_addresses WHERE id = $1 AND user_id = $2 RETURNING id`,
      [id, req.user!.id]
    );

    if (result.rows.length === 0) {
      res.status(404).json({ success: false, message: 'Address not found or unauthorized' });
      return;
    }

    res.json({ success: true, message: 'Address deleted successfully' });
  } catch (err) {
    next(err);
  }
}
