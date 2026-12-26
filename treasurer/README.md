# GFMS Treasurer data layer

## Current mode

The Treasurer UI reads and writes through `window.GUFATreasurerData`, defined in `data-provider.js`. The default provider is `local`, which preserves the existing `gufa_treasurer_local_v1` browser storage key and current data shape. No data migration or server is required for this refactor.

## Switching providers

The provider is selected before the app script loads:

```html
<script>window.GFMS_DATA_PROVIDER = 'local';</script>
<script src="data-provider.js"></script>
<script src="treasurer.js"></script>
```

Keep `local` until an API is implemented and deployed. Setting `GFMS_DATA_PROVIDER = 'api'` currently fails clearly because the API provider is only a migration seam, not an active backend.

## Provider contract

Every provider implements the same asynchronous contract:

- `load(seed)` returns the complete data object, filling missing top-level collections from the seed.
- `save(data)` persists the complete data object and resolves only after the write succeeds.

To migrate, implement those methods in `apiProvider` using the chosen authenticated API. The UI and business calculations should continue using `db` and must not call `localStorage` or `fetch` directly. Keep the data shape compatible initially: `fishTypes`, `operations`, `allocations`, `releases`, and `payments`.

## Before enabling a production API

1. Define API endpoints and server-side validation for catch, allocations, releases, payments, and fish types.
2. Add authentication and role-based authorization.
3. Add server-side transaction/stock checks to prevent concurrent over-release and overpayment.
4. Plan a one-time import of each device's local JSON backup; browser localStorage is per device and is not automatically uploaded.
5. Add conflict handling/versioning and audit history. Do not expose database credentials in the static GitHub Pages app.
