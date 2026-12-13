import nodemailer, { Transporter } from 'nodemailer';
import { config } from '../config/env.js';

export interface OtpDispatchRequest {
  otp: string;
  purpose: string;
  ttlMinutes: number;
  email?: string | null;
  phone?: string | null;
  userName?: string | null;
}

export interface OtpDeliveryResult {
  channel: 'email' | 'sms' | 'mock';
  delivered: boolean;
  provider: string;
  error?: string;
}

export interface OtpChannelAdapter {
  readonly name: string;
  isConfigured(): boolean;
  sendOtp(req: OtpDispatchRequest): Promise<OtpDeliveryResult>;
}

let customEmailTransporter: Transporter | null = null;

export function setEmailTransportOverrideForTests(transporter: Transporter | null): void {
  customEmailTransporter = transporter;
}

export function hasLiveSmtpConfig(): boolean {
  if (customEmailTransporter) {
    return true;
  }
  if (process.env.NODE_ENV === 'test') {
    return false;
  }
  const { host, user, pass } = config.smtp;
  if (!host || !user || !pass) {
    return false;
  }
  const lowerHost = host.toLowerCase();
  const lowerUser = user.toLowerCase();
  if (
    lowerHost.includes('example') ||
    lowerHost.startsWith('mock_') ||
    lowerUser.startsWith('mock_') ||
    lowerUser.includes('your_')
  ) {
    return false;
  }
  return true;
}

export class NodemailerEmailOtpAdapter implements OtpChannelAdapter {
  readonly name = 'nodemailer';

  isConfigured(): boolean {
    return hasLiveSmtpConfig();
  }

  async sendOtp(req: OtpDispatchRequest): Promise<OtpDeliveryResult> {
    if (!req.email) {
      return { channel: 'email', delivered: false, provider: this.name, error: 'Missing recipient email' };
    }
    if (!this.isConfigured()) {
      return { channel: 'email', delivered: false, provider: this.name, error: 'SMTP is not configured' };
    }

    try {
      const transporter =
        customEmailTransporter ||
        nodemailer.createTransport({
          host: config.smtp.host,
          port: config.smtp.port,
          secure: config.smtp.port === 465,
          auth: {
            user: config.smtp.user,
            pass: config.smtp.pass,
          },
        });

      const recipientName = req.userName ? ` ${req.userName}` : '';
      const subject = `SmartBite Verification Code (${req.purpose})`;
      const text = `Hi${recipientName},\n\nYour SmartBite verification code is ${req.otp}.\nIt is valid for ${req.ttlMinutes} minutes.\n\nIf you did not request this code, please ignore this email.`;
      const html = `
        <div style="font-family: Arial, sans-serif; max-width: 480px; margin: 0 auto; color: #111827;">
          <h2 style="color: #ea580c;">SmartBite Verification Code</h2>
          <p>Hi${recipientName},</p>
          <p>Use the one-time password below to complete your <strong>${req.purpose}</strong> request:</p>
          <div style="font-size: 28px; font-weight: bold; letter-spacing: 6px; padding: 14px 20px; background: #fff7ed; border: 1px solid #fdba74; border-radius: 8px; display: inline-block; margin: 12px 0;">
            ${req.otp}
          </div>
          <p style="color: #4b5563; font-size: 13px;">This code expires in ${req.ttlMinutes} minutes and can only be used once.</p>
        </div>
      `;

      await transporter.sendMail({
        from: config.smtp.from,
        to: req.email,
        subject,
        text,
        html,
      });

      return { channel: 'email', delivered: true, provider: this.name };
    } catch (error: any) {
      console.error('[OTP Delivery] Email dispatch failed (non-fatal):', error?.message || error);
      return {
        channel: 'email',
        delivered: false,
        provider: this.name,
        error: error?.message || 'Email delivery failed',
      };
    }
  }
}

class DefaultPluggableSmsOtpAdapter implements OtpChannelAdapter {
  readonly name = 'mock_sms';

  isConfigured(): boolean {
    return false;
  }

  async sendOtp(req: OtpDispatchRequest): Promise<OtpDeliveryResult> {
    if (!req.phone) {
      return { channel: 'sms', delivered: false, provider: this.name, error: 'Missing recipient phone' };
    }
    return {
      channel: 'mock',
      delivered: false,
      provider: this.name,
      error: 'No live SMS provider configured; mock adapter active',
    };
  }
}

const emailAdapter = new NodemailerEmailOtpAdapter();
let smsAdapter: OtpChannelAdapter = new DefaultPluggableSmsOtpAdapter();

export function setSmsOtpAdapter(adapter: OtpChannelAdapter): void {
  smsAdapter = adapter;
}

export function resetSmsOtpAdapter(): void {
  smsAdapter = new DefaultPluggableSmsOtpAdapter();
}

export async function dispatchOtp(req: OtpDispatchRequest): Promise<OtpDeliveryResult> {
  if (req.email && emailAdapter.isConfigured()) {
    const emailResult = await emailAdapter.sendOtp(req);
    if (emailResult.delivered) {
      return emailResult;
    }
  }

  if (req.phone && smsAdapter.isConfigured()) {
    const smsResult = await smsAdapter.sendOtp(req);
    if (smsResult.delivered) {
      return smsResult;
    }
  }

  if (req.phone) {
    return await smsAdapter.sendOtp(req);
  }

  return {
    channel: 'mock',
    delivered: false,
    provider: req.email ? 'nodemailer' : smsAdapter.name,
    error: 'No configured live OTP transport; dev/mock mode active',
  };
}
