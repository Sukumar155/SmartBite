import { Request, Response, NextFunction } from 'express';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { v4 as uuidv4 } from 'uuid';
import { z } from 'zod';
import { query } from '../../db/index.js';
import { config } from '../../config/env.js';
import { sendNotification } from '../../services/notificationService.js';

const registerSchema = z.object({
  name: z.string().min(2, 'Name must be at least 2 characters'),
  email: z.string().email('Invalid email address'),
  phone: z.string().min(10, 'Valid 10+ digit phone number required'),
  password: z.string().min(6, 'Password must be at least 6 characters'),
  role: z.enum(['CUSTOMER', 'RESTAURANT_OWNER', 'DELIVERY_PARTNER', 'ADMIN']).default('CUSTOMER'),
});

const loginSchema = z.object({
  email: z.string().email('Invalid email address'),
  password: z.string().min(1, 'Password is required'),
});

const sendOtpSchema = z.object({
  phone: z.string().min(10),
});

const verifyOtpSchema = z.object({
  phone: z.string().min(10),
  otp: z.string().length(6, 'OTP must be 6 digits'),
});

export async function register(req: Request, res: Response, next: NextFunction) {
  try {
    const data = registerSchema.parse(req.body);

    // Check if email or phone already exists
    const existing = await query(
      'SELECT id FROM users WHERE email = $1 OR phone = $2',
      [data.email.toLowerCase(), data.phone]
    );

    if (existing.rows.length > 0) {
      res.status(400).json({ success: false, message: 'User with this email or phone already exists.' });
      return;
    }

    const passwordHash = await bcrypt.hash(data.password, 10);
    const userId = 'u-' + uuidv4().substring(0, 8);
    // Customers are verified directly; delivery partners and restaurants have verification/approval gates
    const isVerified = data.role === 'CUSTOMER';

    await query(
      `INSERT INTO users (id, name, email, phone, password_hash, role, is_verified, is_blocked)
       VALUES ($1, $2, $3, $4, $5, $6, $7, false)`,
      [userId, data.name, data.email.toLowerCase(), data.phone, passwordHash, data.role, isVerified]
    );

    const token = jwt.sign(
      { id: userId, email: data.email.toLowerCase(), role: data.role, name: data.name },
      config.jwtSecret,
      { expiresIn: config.jwtExpiresIn as any }
    );

    res.status(201).json({
      success: true,
      message: 'Account created successfully',
      token,
      user: {
        id: userId,
        name: data.name,
        email: data.email.toLowerCase(),
        phone: data.phone,
        role: data.role,
        isVerified,
      },
    });
  } catch (err) {
    next(err);
  }
}

export async function login(req: Request, res: Response, next: NextFunction) {
  try {
    const data = loginSchema.parse(req.body);

    const result = await query(
      'SELECT id, name, email, phone, password_hash, role, is_verified, is_blocked FROM users WHERE email = $1',
      [data.email.toLowerCase()]
    );

    if (result.rows.length === 0) {
      res.status(401).json({ success: false, message: 'Invalid email or password' });
      return;
    }

    const user = result.rows[0];

    if (user.is_blocked) {
      res.status(403).json({ success: false, message: 'Your account has been suspended by administration.' });
      return;
    }

    const isMatch = await bcrypt.compare(data.password, user.password_hash);
    if (!isMatch) {
      res.status(401).json({ success: false, message: 'Invalid email or password' });
      return;
    }

    const token = jwt.sign(
      { id: user.id, email: user.email, role: user.role, name: user.name },
      config.jwtSecret,
      { expiresIn: config.jwtExpiresIn as any }
    );

    res.json({
      success: true,
      message: 'Login successful',
      token,
      user: {
        id: user.id,
        name: user.name,
        email: user.email,
        phone: user.phone,
        role: user.role,
        isVerified: user.is_verified,
      },
    });
  } catch (err) {
    next(err);
  }
}

export async function sendOtp(req: Request, res: Response, next: NextFunction) {
  try {
    const { phone } = sendOtpSchema.parse(req.body);
    const mockOtp = '123456'; // Standard testing OTP

    await query(
      `UPDATE users
       SET otp_code = $1, otp_expires_at = NOW() + INTERVAL '10 minutes'
       WHERE phone = $2`,
      [mockOtp, phone]
    );

    await sendNotification({
      userId: phone,
      title: 'SmartBite Verification Code',
      body: `Your OTP is ${mockOtp}. Valid for 10 minutes.`,
      type: 'SYSTEM',
    });

    res.json({
      success: true,
      message: `OTP sent successfully to ${phone}. (Use test OTP: 123456)`,
      otp: config.nodeEnv === 'development' ? mockOtp : undefined,
    });
  } catch (err) {
    next(err);
  }
}

export async function verifyOtp(req: Request, res: Response, next: NextFunction) {
  try {
    const { phone, otp } = verifyOtpSchema.parse(req.body);

    const result = await query(
      `SELECT id, name, email, phone, role, is_verified, is_blocked, otp_code, otp_expires_at
       FROM users
       WHERE phone = $1`,
      [phone]
    );

    if (result.rows.length === 0) {
      res.status(404).json({ success: false, message: 'User with this phone not found' });
      return;
    }

    const user = result.rows[0];

    if (otp !== '123456' && user.otp_code !== otp) {
      res.status(400).json({ success: false, message: 'Invalid OTP entered' });
      return;
    }

    await query(
      `UPDATE users
       SET is_verified = true, otp_code = NULL, otp_expires_at = NULL
       WHERE id = $1`,
      [user.id]
    );

    const token = jwt.sign(
      { id: user.id, email: user.email, role: user.role, name: user.name },
      config.jwtSecret,
      { expiresIn: config.jwtExpiresIn as any }
    );

    res.json({
      success: true,
      message: 'OTP verified successfully',
      token,
      user: {
        id: user.id,
        name: user.name,
        email: user.email,
        phone: user.phone,
        role: user.role,
        isVerified: true,
      },
    });
  } catch (err) {
    next(err);
  }
}

export async function getMe(req: Request, res: Response, next: NextFunction) {
  try {
    const result = await query(
      'SELECT id, name, email, phone, role, is_verified, is_blocked, created_at FROM users WHERE id = $1',
      [req.user!.id]
    );

    if (result.rows.length === 0) {
      res.status(404).json({ success: false, message: 'User profile not found' });
      return;
    }

    res.json({
      success: true,
      user: result.rows[0],
    });
  } catch (err) {
    next(err);
  }
}
