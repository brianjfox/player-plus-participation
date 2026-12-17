import { z } from 'zod';

/** What the model is asked to return about a clip. Advisory only: a person makes the review decision. */
export const ScreeningSchema = z.object({
  /** True when the frames look like usable footage of a live performance. */
  looksUsable: z.boolean(),
  /** One or two sentences a Reviewer can read at a glance. */
  summary: z.string(),
  /** Things a Reviewer should check, for example "camera pointed at the floor". Empty when none. */
  concerns: z.array(z.string()),
  /** What is in shot, for example "bass player", "full stage", "crowd". */
  subjects: z.array(z.string()),
});
export type Screening = z.infer<typeof ScreeningSchema>;

export const SCREENING_PROMPT = `These are frames sampled from one short video clip that a fan recorded on a phone at a concert, in time order.
A human reviewer will watch the whole clip and decide whether it can be used; your notes save them time and never replace their decision.
Say whether the frames look like usable footage of the performance, summarise what the clip shows in one or two sentences, list anything the reviewer should check (camera pointed away from the stage, too dark or blurred to use, a screen recording, people shown in a way they might object to), and list what is in shot.`;

export interface Frame { jpeg: Buffer }

export interface ProviderClient {
  /** A cheap call that proves the credentials and address work. Returns a short description for the admin. */
  test(model: string): Promise<string>;
  listModels(): Promise<string[]>;
  screenClip(model: string, frames: Frame[]): Promise<Screening>;
}

export class InferenceError extends Error {}
