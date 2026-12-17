# Player+ Creator's App and Viewing Experience

Source material is in `docs/`. The plan is in `BUILD-PLAN.md`.

```
npm install
npm run check            # typecheck and tests
npm run spike:alignment  # Spike B results, about 90 seconds
```

Requires Node 24 or later; TypeScript runs directly, with no build step.

| Path | Contents |
| --- | --- |
| `packages/timeline` | Event-clock intervals, edit lists, replay building |
| `packages/availability` | The single resolver for what footage may be used, by whom, for what |
| `packages/fixtures` | The "Static Bloom" test event from the prototype |
| `packages/ui` | Design tokens from the prototype |
| `spikes/alignment` | Spike B: audio alignment of phone clips, with results |
