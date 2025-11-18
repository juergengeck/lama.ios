/**
 * Platform-agnostic routing for lama.ui
 *
 * Provides routing abstraction that works with:
 * - Web: Browser History API
 * - React Native: Expo Router or React Navigation
 *
 * @example Web usage
 * ```tsx
 * import { RouterProvider, BrowserHistoryAdapter, LAMA_ROUTES } from '@lama/ui/routing';
 *
 * const adapter = new BrowserHistoryAdapter(LAMA_ROUTES);
 *
 * <RouterProvider adapter={adapter}>
 *   <App />
 * </RouterProvider>
 * ```
 *
 * @example React Native usage
 * See ./adapters/README-ReactNative.md for implementation guide
 */

// Core types
export type {
  RouterAdapter,
  RouteLocation,
  RouteParams,
  QueryParams,
  NavigationOptions,
  RouteDefinition,
} from './types';

export { LAMA_ROUTES } from './types';

// Context and hooks
export {
  RouterProvider,
  useRouter,
  useLocation,
  useNavigate,
  useParams,
  useQuery,
  useIsRoute,
  useNavigationActions,
} from './RouterContext';

// Web adapter
export { BrowserHistoryAdapter } from './adapters/BrowserHistoryAdapter';

// React Native adapters are documented but not exported
// (They require platform-specific dependencies like expo-router)
// See ./adapters/README-ReactNative.md for implementation
