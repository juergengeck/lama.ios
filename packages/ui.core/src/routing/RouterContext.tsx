/**
 * Platform-agnostic routing context
 * Provides routing functionality to React components
 */

import React, { createContext, useContext, useEffect, useState, useCallback } from 'react';
import type { RouterAdapter, RouteLocation, RouteParams, NavigationOptions, RouteDefinition } from './types.js';
import { LAMA_ROUTES } from './types.js';

interface RouterContextValue {
  /** Current route location */
  location: RouteLocation;
  /** Navigate to a path */
  navigate: (path: string, options?: NavigationOptions) => void;
  /** Navigate to a named route */
  navigateToRoute: (name: string, params?: RouteParams, options?: NavigationOptions) => void;
  /** Go back in history */
  goBack: () => void;
  /** Go forward in history */
  goForward: () => void;
  /** Can go back */
  canGoBack: boolean;
  /** Can go forward */
  canGoForward: boolean;
  /** Route definitions */
  routes: RouteDefinition[];
  /** Platform adapter */
  adapter: RouterAdapter;
}

const RouterContext = createContext<RouterContextValue | null>(null);

interface RouterProviderProps {
  /** Platform-specific router adapter */
  adapter: RouterAdapter;
  /** Route definitions (defaults to LAMA_ROUTES) */
  routes?: RouteDefinition[];
  children: React.ReactNode;
}

/**
 * Router provider - wraps app with routing context
 * Platform-agnostic - uses injected adapter
 */
export function RouterProvider({ adapter, routes = LAMA_ROUTES, children }: RouterProviderProps) {
  const [location, setLocation] = useState<RouteLocation>(adapter.getLocation());
  const [canGoBack, setCanGoBack] = useState(adapter.canGoBack());
  const [canGoForward, setCanGoForward] = useState(adapter.canGoForward());

  // Listen to route changes
  useEffect(() => {
    const unsubscribe = adapter.onRouteChange((newLocation) => {
      setLocation(newLocation);
      setCanGoBack(adapter.canGoBack());
      setCanGoForward(adapter.canGoForward());
    });

    return unsubscribe;
  }, [adapter]);

  const navigate = useCallback(
    (path: string, options?: NavigationOptions) => {
      adapter.navigate(path, options);
    },
    [adapter]
  );

  const navigateToRoute = useCallback(
    (name: string, params?: RouteParams, options?: NavigationOptions) => {
      adapter.navigateToRoute(name, params, options);
    },
    [adapter]
  );

  const goBack = useCallback(() => {
    adapter.goBack();
  }, [adapter]);

  const goForward = useCallback(() => {
    adapter.goForward();
  }, [adapter]);

  const value: RouterContextValue = {
    location,
    navigate,
    navigateToRoute,
    goBack,
    goForward,
    canGoBack,
    canGoForward,
    routes,
    adapter,
  };

  return <RouterContext.Provider value={value}>{children}</RouterContext.Provider>;
}

/**
 * Hook to access router context
 * @throws Error if used outside RouterProvider
 */
export function useRouter(): RouterContextValue {
  const context = useContext(RouterContext);
  if (!context) {
    throw new Error('useRouter must be used within RouterProvider');
  }
  return context;
}

/**
 * Hook to get current route location
 */
export function useLocation(): RouteLocation {
  const { location } = useRouter();
  return location;
}

/**
 * Hook to get navigation function
 */
export function useNavigate() {
  const { navigate } = useRouter();
  return navigate;
}

/**
 * Hook to get route parameters
 */
export function useParams<T extends RouteParams = RouteParams>(): T {
  const { location } = useRouter();
  return location.params as T;
}

/**
 * Hook to get query parameters
 */
export function useQuery() {
  const { location } = useRouter();
  return location.query;
}

/**
 * Hook to check if on a specific route
 * @param routeName - Route name to check
 * @returns True if current route matches
 */
export function useIsRoute(routeName: string): boolean {
  const { location, routes } = useRouter();
  const route = routes.find((r) => r.name === routeName);
  if (!route) return false;

  // Simple path matching (exact match for now)
  // Could be enhanced with pattern matching for params
  return location.pathname === route.path;
}

/**
 * Hook for navigation actions
 */
export function useNavigationActions() {
  const { navigate, navigateToRoute, goBack, goForward, canGoBack, canGoForward } = useRouter();
  return {
    navigate,
    navigateToRoute,
    goBack,
    goForward,
    canGoBack,
    canGoForward,
  };
}
