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
| `src/i18n/` | Translations: Bulgarian (`bg.ts`, the default) and English (`en.ts`), set up with react-i18next |

## Languages

The app starts in Bulgarian, and the BG / EN switch in the header remembers the choice in the browser. Every visible string is a key such as `t('workOrder.saveDetails')`. Keys are type-checked: a typo, or a key that's missing from `en.ts`, fails the build. Money and dates follow the language (`137,17 €` / `€137.17`), always in Sofia time. The API answers in English, so error toasts are built from the error's `code` instead of its message (`src/lib/errors.ts`).

To add a language, copy `en.ts`, translate it, and add it to `resources` and `LANGUAGES` in `src/i18n/index.ts`.

The API enforces every permission; hiding a button for a role is only for convenience.
