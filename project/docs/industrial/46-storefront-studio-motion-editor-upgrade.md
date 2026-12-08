# Storefront Studio Motion Editor Upgrade

## Scope

This upgrade adds a persistent motion configuration layer to the Part 09–10 visual storefront editor. It does not alter the CMS publication model, permissions, existing commerce flows, or historical migrations.

## Editor experience

- Adds a dedicated **Motion** inspector tab beside Content, Design, and Settings.
- Adds ten motion choices: none, fade, fade up/down, slide left/right, zoom, pop, blur, and reveal.
- Exposes duration (150–2,400 ms in the editor), delay (0–3,000 ms), easing, load/scroll trigger, and repeat behaviour.
- Adds a per-section timeline below the editor with section tracks, delay offsets, duration bars, selected-track navigation, and a preview action.
- Motion changes are stored inside each section's existing `config.animation` JSON object. They are therefore part of the existing versioned CMS draft and follow the existing save/review/publish controls.

## Storefront runtime

- Applies saved motion settings to built-in homepage sections and custom CMS sections.
- Implements scroll-triggered playback using `IntersectionObserver`.
- Includes replay messaging for the isolated studio preview.
- Disables motion under `prefers-reduced-motion: reduce`.
- Keeps the animation system CSS-based and dependency-free; it does not add another animation runtime.

## Data shape

```json
{
  "animation": {
    "enabled": true,
    "preset": "fade-up",
    "duration": 700,
    "delay": 0,
    "easing": "ease-out",
    "trigger": "scroll",
    "repeat": 1
  }
}
```

## Verification

- Part 09–10 static verifier: 47 checks passed.
- Full cumulative `npm run verify:all-static`: passed.
- TypeScript typecheck is blocked by incomplete local `node_modules` type packages (`@types/react`, `@types/react-dom`, and several implicit type libraries are missing). This is an environment/dependency issue; a clean dependency install and browser build remain required.
- No Supabase migration was added or deployed for this upgrade. Motion configuration uses the existing CMS JSON `config` field.
- Browser interaction, visual regression, real scroll behaviour on mobile, and live publication still require staging verification.
