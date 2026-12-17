/** Outgoing email through the SMTP server chosen in settings. */
import nodemailer from 'nodemailer';
import type { Settings, Smtp } from './settings.ts';

export class MailNotConfigured extends Error {
  constructor() {
    super('Email is not configured');
  }
}

function transport(smtp: Smtp) {
  return nodemailer.createTransport({
    host: smtp.host,
    port: smtp.port,
    secure: smtp.security === 'tls',
    requireTLS: smtp.security === 'starttls',
    ignoreTLS: smtp.security === 'none',
    ...(smtp.username ? { auth: { user: smtp.username, pass: smtp.password } } : {}),
    connectionTimeout: 10_000,
    greetingTimeout: 10_000,
    socketTimeout: 20_000,
  });
}

export interface Message { to: string; subject: string; text: string }

export class Mailer {
  private readonly settings: Settings;
  constructor(settings: Settings) {
    this.settings = settings;
  }
  get enabled(): boolean {
    const s = this.settings.smtp;
    return s.enabled && !!s.host && !!s.fromAddress;
  }
  /** Sends with the saved settings, or with `override` when an administrator is testing unsaved ones. */
  async send(message: Message, override?: Smtp): Promise<void> {
    const smtp = override ?? this.settings.smtp;
    if (!smtp.host || !smtp.fromAddress || (!override && !smtp.enabled)) throw new MailNotConfigured();
    await transport(smtp).sendMail({ from: { name: smtp.fromName || this.settings.general.siteName, address: smtp.fromAddress }, ...message });
  }
}
