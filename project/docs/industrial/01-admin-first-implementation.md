# The Daily Shop 2.0 — First Admin-First Implementation

## 1. Objective

Establish a more professional operational admin experience while reusing the existing database, CMS records, authentication and storage policies. This is the first vertical slice, not the complete admin transformation.

## 2. Implemented interface capabilities

### 2.1 Admin shell

- Grouped workspaces: Command, Commerce operations, Catalogue & stock, Storefront & growth, Customers & insight, Administration.
- Responsive sidebar with mobile overlay.
- Desktop collapse/expand control.
- Current-page context trail.
- Storefront shortcut.
- Sign-out action.
- Keyboard command palette (`Ctrl/Cmd + K`; `/` when not typing).
- Arrow-key command navigation and Enter activation.
- Search of known admin navigation destinations and curated quick navigation commands.

The command palette is navigation search, not yet a global database record search. Its wording is intentionally limited to tools and actions that are actually wired.

### 2.2 Homepage builder

- Reads existing `homepage_sections` rows.
- Shows visible/hidden/configured counts.
- Shows section order and current content.
- Toggles section visibility.
- Reorders sections with up/down actions.
- Edits title, subtitle, description, CTA label, CTA URL and image URL.
- Validates field lengths and accepts only internal paths or HTTPS destinations for CTAs; image URLs must be HTTPS.
- Shows database load/write errors rather than treating them as an empty configuration.
- Links to the actual storefront preview.

Publication still writes the current section record immediately. Draft/live versioning, approval and scheduled page releases remain future work.

### 2.3 Media library

- Reads existing `image_slots` rows.
- Searches by slot, page, description, alt text and filename.
- Filters by media section.
- Shows current/fallback image and slot status.
- Replaces assets in the existing `media` storage bucket.
- Accepts JPEG, PNG, WebP and AVIF only; SVG is rejected.
- Enforces a 5 MB upload limit in the editor.
- Edits alternative text.
- Restores a previous image URL where a previous URL exists.
- Removes a just-uploaded asset if the subsequent metadata update fails.
- Does not automatically delete old media files when replacing an image.

The editor manages predefined image slots; it is not yet a general-purpose folder/file manager or campaign canvas editor.

### 2.4 Shared reliability fixes

- CMS hooks expose loading errors and refresh actions.
- Audit events use the authenticated user's email, falling back to the user ID, rather than the hard-coded text `developer`.
- Audit updates include previous/new record snapshots where available.
- Duplicate toast insertion is removed.

## 3. Existing access requirements

The new routes are nested inside the existing `/admin` guard and remain admin-only at the application router. The existing database migration policies permit `admin`/`developer` writes for homepage sections and image slots, and storage writes for the media bucket are likewise restricted to authorized operators. This slice does not grant manager or billing roles access to the full admin shell.

## 4. Acceptance checks for this slice

- TypeScript compile passes.
- ESLint reports no new errors.
- Admin routes remain behind the existing admin guard.
- Homepage page uses existing table/RLS, no new DB tables.
- Media page uses existing image slot table/storage bucket.
- Upload types and size are checked before storage upload.
- Failed metadata update triggers cleanup of a newly uploaded object.
- Command palette routes only to registered destinations.
- Empty/error/loading states are visible.

## 5. Remaining validation

- Browser interaction testing in a real browser.
- Admin authentication against staging.
- Actual RLS read/write verification.
- Actual media bucket upload/cleanup/restore test.
- Vite production build after a clean Linux-compatible install.
- Deno test suite in a Deno-enabled environment.

No feature in this document is claimed to have been verified against the live production database.
