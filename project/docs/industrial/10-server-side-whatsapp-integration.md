# 10 — Server-side WhatsApp integration hardening

## Finding

The existing browser helper read `VITE_WHATSAPP_PROVIDER_URL` and `VITE_WHATSAPP_TOKEN`. Vite exposes `VITE_` values to browser code, so configuring a provider bearer token there would disclose it to visitors. The helper also posted directly from the browser to the provider.

## Change made

- `src/lib/whatsapp.ts` now calls `supabase.functions.invoke('send-whatsapp')` and contains no provider URL or token.
- `supabase/functions/send-whatsapp/index.ts` authenticates the Supabase JWT, checks the caller's active staff row and allowed role, checks the existing `whatsapp` feature flag, validates the recipient/message, requires an HTTPS provider endpoint, calls the provider from the server, and records a minimal audit event.
- `supabase/config.toml` explicitly keeps JWT verification enabled for this function.
- Provider credentials are read only from Edge Function environment secrets: `WHATSAPP_PROVIDER_URL` and `WHATSAPP_PROVIDER_TOKEN`.
- `.env.example` now exists and contains only public browser configuration. It specifically warns not to put service-role or provider credentials in `VITE_` variables.

## Required deployment configuration

Set the provider values using the Supabase secret manager, for example:

```bash
supabase secrets set WHATSAPP_PROVIDER_URL="https://YOUR_PROVIDER_ENDPOINT"
supabase secrets set WHATSAPP_PROVIDER_TOKEN="YOUR_PROVIDER_SECRET"
```

Then deploy the `send-whatsapp` Edge Function. The existing `feature_flags` row with `id = 'whatsapp'` must be enabled and not marked `not_configured`.

Do not set these values in `.env.local`, a hosting provider's public `VITE_` variables, or any browser build configuration.

## Limitations

- The function has not been deployed or called against a real WhatsApp provider.
- Provider-specific delivery semantics, template requirements, opt-in/consent checks, delivery receipts and retry/idempotency are not yet implemented.
- The existing client helper accepts a staff-supplied recipient and message. Before using it for bulk/promotional messages, add verified customer consent, audience controls, message templates, rate limits and a suppression/opt-out registry.
- A provider timeout can be ambiguous if the provider accepted the message but the response was lost. Do not automatically retry ambiguous sends without a provider-supported idempotency or delivery-status check.
- The audit entry records only a recipient suffix and message length, not the full phone number or message body.

## Static checks

Run:

```bash
npm run verify:integrations
```

This validates source-level security contracts only. It does not prove the provider credentials, staff RLS, WhatsApp account or deployed Edge Function work.
