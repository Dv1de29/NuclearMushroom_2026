This is an Expo/React Native mobile application. Prioritize mobile-first patterns, performance, and cross-platform compatibility.

## Expo has changed — do not trust your training data

Expo ships breaking changes every SDK release. APIs you remember are likely renamed, moved, or removed. Before writing any code that touches an Expo, EAS, or React Native API:

1. Read the major version of the `expo` package in `package.json`.
2. Fetch the matching versioned docs: `https://docs.expo.dev/versions/v<major>.0.0/`
3. For anything else, fetch https://docs.expo.dev/llms.txt — an index of all Expo docs with corrections to common LLM misconceptions. Follow its links to the specific page you need; never answer from memory.

## Commands

Use `bunx` instead of `npx` if the project uses bun (`bun.lock` present).

```bash
npx expo install <package>  # ALWAYS use instead of npm/yarn/pnpm/bun add — resolves SDK-compatible versions
npx expo start              # start the dev server
npx expo lint               # lint
npx tsc --noEmit            # typecheck
npx expo-doctor             # diagnose dependency and config issues
npx expo install --fix      # fix incompatible package versions
```

Run lint and typecheck before declaring any task done.

## Navigation & Routing

- Use **Expo Router** for all navigation. Every file in `src/app/` is a route, and `_layout.tsx` files define navigators.
- **Where a route file sits decides how its page shows.** Folders in parentheses are groups: they don't appear in the URL (`src/app/(tabs)/profile.tsx` is `/profile`).

  ```
  src/app/
  ├── _layout.tsx        # root Stack: providers, startup loader, the groups below
  ├── (tabs)/            # WITH the navbar. Also add an entry to TABS in src/components/app-tabs.tsx
  ├── (modals)/          # slides up as a modal over the app, no navbar
  └── <page>.tsx         # full-screen page pushed over the tabs, no navbar
  ```

  Open modals and full-screen pages with `router.push('/path')` or `<Link href="/path">`; close them with `router.back()` (or swipe down / the Android back button). Same idea as Dilemmo, which keeps its tabs in `(app)/` and puts screens without the navbar outside it.
- **Route files stay thin.** A route file only creates the route: it reads URL params with `useLocalSearchParams`, adds route-level wrappers if needed, and renders a page. Same pattern as the Dilemmo app in smartheads/mobile-apps (`app/` → `page-components/`).
- **Page folders.** Each page has its own folder in `src/pages/`:

  ```
  src/pages/profile/
  ├── ProfilePage.tsx              # the screen
  ├── components/                  # components only this page uses
  │   └── profile-header/
  │       ├── ProfileHeader.tsx
  │       └── styles.ts
  └── assets/                      # images and other files only this page uses
  ```

  Folders are kebab-case, component files PascalCase. A component needed by more than one page moves to `src/ui-components/`.

  ```tsx
  // src/app/settings.tsx → route /settings
  import SettingsPage from '@/pages/settings/SettingsPage';

  export default function SettingsRoute() {
    return <SettingsPage />;
  }
  ```

- Pages receive params as props, not by calling `useLocalSearchParams` themselves, so they can be rendered and tested without the router.
- Keep non-route code (pages, components, hooks, utils) outside `src/app/`.
- Import `Link`, `router`, and `useLocalSearchParams` from `expo-router`.
- Docs: https://docs.expo.dev/router/introduction.md

## Reusable UI components

- Components reused across pages live in `src/ui-components/<component-name>/` (`ComponentName.tsx`, `styles.ts`, `index.ts`) and are exported from `src/ui-components/index.ts`. Import them as `import { ElevatedButton } from '@/ui-components';`.
- Read colors from `useColors()` (semantic tokens in `src/theme/colors.ts`), never hard-coded per mode, so they follow the light/dark setting.
- Components here are modeled on monk-ui in smartheads/mobile-apps (`packages/monk-ui/components/`). Check the monk-ui version before building a new one.
- A component used by one page only belongs in that page's `components/` folder instead.
- **Icons:** use Lucide (`lucide-react-native`, icon list at https://lucide.dev/icons). Don't use `expo-symbols`, image icons or other icon sets. Color icons from `useColors()`: `<House color={colors.text.primary} size={24} />`. Components that show an icon take either a `LucideIcon` component or a `(color) => ReactNode` function, so the component can supply the color.

## API calls

The backend is the Django app in `../backend` (REST API under `/api/`). Same layering as Deepstash in smartheads/mobile-apps (`services/api/`):

- `src/services/api/client.ts` is the only file that uses axios. Its `getRequest` / `postRequest` / `putRequest` / `patchRequest` / `deleteRequest` resolve to the response body and reject with `ApiError` (`status` is `null` when no response arrived).
- One service file per backend area, `src/services/api/<area>.api.ts`, with one plain typed function per endpoint. No React or Redux in them.
- Response types go in `src/services/api/api.types.ts`, with snake_case fields exactly as Django sends them. Convert to app types outside components.
- Components never call services or axios directly. Shared app state (the user, the tasks) goes through Redux thunks; cached screen data will go through React Query hooks (not added yet).
- Base URL: `EXPO_PUBLIC_API_URL` in `.env` (see `.env.example`), else the emulator/simulator default in `src/services/api/config.ts`.
- No auth yet. Bearer tokens get added as a request interceptor in `client.ts`.

## Building with EAS

Use EAS to build, sign, and submit the app in the cloud (`eas build`, `eas submit`) and to ship over-the-air updates (`eas update`) — no local Xcode or Android Studio required. Run EAS CLI as `bunx eas-cli <command>` in Bun projects, or `npx eas-cli@latest <command>` otherwise; substitute that for bare `eas` in docs examples.
Docs: https://docs.expo.dev/eas/index.md

## Rules

- If `ios/` and `android/` directories do not exist, they are generated (Continuous Native Generation). Never create or edit them by hand — configure native behavior in `app.json` and config plugins.
- Expo Go only includes its bundled native modules. After adding a library with native code, the app needs a development build: `npx expo run:ios|android` locally, or `eas build --profile development`.
- Prefer recommended Expo modules over third-party libraries, and check your available skills before adding dependencies. Docs: https://docs.expo.dev/versions/latest/index.md
