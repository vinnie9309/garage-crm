# Garage CRM web

React + TypeScript frontend for the Garage CRM API, built with Vite, Mantine (components), TanStack Query (data fetching and caching) and React Router.

```bash
npm install
npm run dev     # http://localhost:5173; /api is proxied to the API on localhost:3000
npm run build   # type-check and build to dist/
npm run lint
```

## Layout

| Path | What it holds |
|---|---|
| `src/api/client.ts` | The only code that calls the API: adds the access token, refreshes it when it expires, turns errors into `ApiError` |
| `src/api/types.ts` | The shapes of the API's responses |
| `src/auth/AuthContext.tsx` | Who is logged in; login, logout, and `can(...roles)` for showing role-specific buttons |
| `src/components/` | The page frame (`Layout`), shared pieces, search pickers and the customer/vehicle forms |
| `src/lib/` | Money and date formatting, error toasts, and `useList` for "Load more" lists |
| `src/pages/` | One file per screen |

The API enforces every permission; hiding a button for a role is only for convenience.
