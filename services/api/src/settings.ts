/**
 * Server settings, editable by administrators. Stored as one JSON document per
 * section. Secrets are encrypted at rest and never sent back to a client: the
 * admin API reports only whether each one is set.
 */
import { z } from 'zod';
import type { Db } from './db.ts';
import type { SecretBox } from './crypto.ts';
import { newId } from './crypto.ts';

/** A setting that is well-formed but cannot be saved as it stands. */
export class SettingsError extends Error {}

export const GeneralSchema = z.object({
  siteName: z.string().trim().min(1).max(80),
  /** Where members reach the web app; used in emailed links. */
  publicUrl: z.url(),
  allowRegistration: z.boolean(),
  maxClipSeconds: z.number().int().min(1).max(3600),
  maxUploadMb: z.number().int().min(1).max(8192),
  /** When on, a clip without a passed on-device check or a Cameraperson badge is refused. */
  requireDeviceCheck: z.boolean(),
});
export type General = z.infer<typeof GeneralSchema>;

export const SmtpSchema = z.object({
  enabled: z.boolean(),
  host: z.string().trim().max(255),
  port: z.number().int().min(1).max(65535),
  /** `tls` connects encrypted (usually 465); `starttls` upgrades (usually 587); `none` is for local test servers. */
  security: z.enum(['starttls', 'tls', 'none']),
  username: z.string().max(255),
  password: z.string(),
  fromName: z.string().trim().max(80),
  fromAddress: z.union([z.email(), z.literal('')]),
});
export type Smtp = z.infer<typeof SmtpSchema>;

export const ProviderSchema = z.object({
  id: z.string(),
  name: z.string().trim().min(1).max(80),
  kind: z.enum(['anthropic', 'openai', 'openai_compatible']),
  /** Required for `openai_compatible` (for example http://localhost:11434/v1); optional override otherwise. */
  baseUrl: z.string().trim().max(500),
  apiKey: z.string(),
  enabled: z.boolean(),
});
export type Provider = z.infer<typeof ProviderSchema>;

export const InferenceSchema = z.object({
  providers: z.array(ProviderSchema).max(20),
  tasks: z.object({
    /** Advisory check of a few frames from each received clip, shown to the Reviewer. Never approves or rejects. */
    clipScreening: z.object({
      enabled: z.boolean(),
      providerId: z.string().nullable(),
      model: z.string().trim().max(120),
      frames: z.number().int().min(1).max(8),
    }),
  }),
});
export type Inference = z.infer<typeof InferenceSchema>;

const DEFAULTS = {
  general: {
    siteName: 'Player+',
    // Where people reach the app. Used in emailed links; change it in Settings once the server has a real address.
    publicUrl: process.env.PUBLIC_URL ?? `http://localhost:${process.env.PORT ?? 8787}`,
    allowRegistration: true,
    maxClipSeconds: 60,
    maxUploadMb: 500,
    requireDeviceCheck: false,
  } satisfies General,
  smtp: { enabled: false, host: '', port: 587, security: 'starttls', username: '', password: '', fromName: 'Player+', fromAddress: '' } satisfies Smtp,
  inference: { providers: [], tasks: { clipScreening: { enabled: false, providerId: null, model: '', frames: 4 } } } satisfies Inference,
};

export class Settings {
  private readonly db: Db;
  private readonly box: SecretBox;
  constructor(db: Db, box: SecretBox) {
    this.db = db;
    this.box = box;
  }

  private read<T>(key: keyof typeof DEFAULTS, schema: z.ZodType<T>): T {
    const row = this.db.prepare('SELECT value FROM settings WHERE key = ?').get(key) as { value: string } | undefined;
    if (!row) return DEFAULTS[key] as T;
    const parsed = schema.safeParse({ ...DEFAULTS[key], ...JSON.parse(row.value) });
    return parsed.success ? parsed.data : (DEFAULTS[key] as T);
  }
  private write(key: string, value: unknown): void {
    this.db.prepare('INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value').run(key, JSON.stringify(value));
  }

  get general(): General {
    return this.read('general', GeneralSchema);
  }
  /** With the password decrypted. For sending mail only. */
  get smtp(): Smtp {
    const s = this.read('smtp', SmtpSchema);
    return { ...s, password: s.password ? this.box.open(s.password) : '' };
  }
  /** With API keys decrypted. For calling providers only. */
  get inference(): Inference {
    const i = this.read('inference', InferenceSchema);
    return { ...i, providers: i.providers.map((p) => ({ ...p, apiKey: p.apiKey ? this.box.open(p.apiKey) : '' })) };
  }

  /** What an administrator sees: every secret replaced by a flag. */
  forAdmin() {
    const smtp = this.read('smtp', SmtpSchema);
    const inference = this.read('inference', InferenceSchema);
    return {
      general: this.general,
      smtp: { ...smtp, password: undefined, passwordSet: smtp.password !== '' },
      inference: { ...inference, providers: inference.providers.map((p) => ({ ...p, apiKey: undefined, apiKeySet: p.apiKey !== '' })) },
    };
  }

  setGeneral(input: unknown): General {
    const value = GeneralSchema.parse(input);
    this.write('general', { ...value, publicUrl: value.publicUrl.replace(/\/+$/, '') });
    return this.general;
  }

  /** `password` omitted or empty keeps the stored one; `null` clears it. */
  setSmtp(input: unknown): void {
    const body = SmtpSchema.extend({ password: z.string().nullable().optional() }).parse(input);
    const current = this.read('smtp', SmtpSchema);
    const password = body.password === null ? '' : body.password ? this.box.seal(body.password) : current.password;
    if (body.enabled && (!body.host || !body.fromAddress)) throw new SettingsError('A host and a from address are required to enable email');
    this.write('smtp', { ...body, password });
  }

  /** Providers are matched by `id`. `apiKey` omitted or empty keeps the stored one; `null` clears it. A provider with no `id` is new. */
  setInference(input: unknown): void {
    const body = InferenceSchema.extend({
      providers: z.array(ProviderSchema.extend({ id: z.string().optional(), apiKey: z.string().nullable().optional() })).max(20),
    }).parse(input);
    const current = this.read('inference', InferenceSchema);
    const providers: Provider[] = body.providers.map((p) => {
      const existing = p.id ? current.providers.find((c) => c.id === p.id) : undefined;
      if (p.kind === 'openai_compatible' && !p.baseUrl) throw new SettingsError(`${p.name}: a base URL is required for an OpenAI-compatible provider`);
      const apiKey = p.apiKey === null ? '' : p.apiKey ? this.box.seal(p.apiKey) : (existing?.apiKey ?? '');
      return { ...p, id: existing?.id ?? newId('prov'), apiKey, baseUrl: p.baseUrl.replace(/\/+$/, '') };
    });
    const task = body.tasks.clipScreening;
    const chosen = providers.find((p) => p.id === task.providerId);
    if (task.enabled && (!chosen || !chosen.enabled || !task.model)) {
      throw new SettingsError('Clip screening needs an enabled provider and a model');
    }
    this.write('inference', { providers, tasks: { clipScreening: { ...task, providerId: chosen ? chosen.id : null } } });
  }
}
