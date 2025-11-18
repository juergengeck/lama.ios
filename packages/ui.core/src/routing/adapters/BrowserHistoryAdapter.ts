/**
 * Browser History API adapter for web platforms
 * Implements RouterAdapter using browser's pushState/popstate
 */

import type {
  RouterAdapter,
  RouteLocation,
  RouteParams,
  QueryParams,
  NavigationOptions,
  RouteDefinition,
} from '../types';

/**
 * Parse route path pattern and extract parameter names
 * Example: "/chat/:conversationId" => ["conversationId"]
 */
function parseRoutePattern(pattern: string): string[] {
  const paramRegex = /:([^/]+)/g;
  const params: string[] = [];
  let match;
  while ((match = paramRegex.exec(pattern)) !== null) {
    params.push(match[1]);
  }
  return params;
}

/**
 * Match a pathname against a route pattern and extract params
 * Example: pathname="/chat/abc123", pattern="/chat/:conversationId"
 * Returns: { conversationId: "abc123" }
 */
function matchRoute(pathname: string, pattern: string): RouteParams | null {
  const paramNames = parseRoutePattern(pattern);

  // Convert pattern to regex
  const regexPattern = pattern
    .replace(/\//g, '\\/')
    .replace(/:([^/]+)/g, '([^/]+)');

  const regex = new RegExp(`^${regexPattern}$`);
  const match = pathname.match(regex);

  if (!match) return null;

  const params: RouteParams = {};
  paramNames.forEach((name, index) => {
    params[name] = match[index + 1];
  });

  return params;
}

/**
 * Find matching route definition for pathname
 */
function findMatchingRoute(
  pathname: string,
  routes: RouteDefinition[]
): { route: RouteDefinition; params: RouteParams } | null {
  for (const route of routes) {
    const params = matchRoute(pathname, route.path);
    if (params !== null) {
      return { route, params };
    }
  }
  return null;
}

/**
 * Parse query string into object
 * Example: "?invited=true&mode=IoP" => { invited: "true", mode: "IoP" }
 */
function parseQueryString(search: string): QueryParams {
  const params: QueryParams = {};
  const searchParams = new URLSearchParams(search);
  searchParams.forEach((value, key) => {
    params[key] = value;
  });
  return params;
}

/**
 * Build query string from object
 */
function buildQueryString(params: QueryParams): string {
  const searchParams = new URLSearchParams();
  Object.entries(params).forEach(([key, value]) => {
    searchParams.append(key, value);
  });
  const str = searchParams.toString();
  return str ? `?${str}` : '';
}

/**
 * Build path from route pattern and params
 * Example: pattern="/chat/:conversationId", params={ conversationId: "abc123" }
 * Returns: "/chat/abc123"
 */
function buildPath(pattern: string, params: RouteParams = {}): string {
  let path = pattern;
  Object.entries(params).forEach(([key, value]) => {
    path = path.replace(`:${key}`, value);
  });
  return path;
}

export class BrowserHistoryAdapter implements RouterAdapter {
  private listeners: Set<(location: RouteLocation) => void> = new Set();
  private routes: RouteDefinition[];

  constructor(routes: RouteDefinition[]) {
    this.routes = routes;

    // Listen for browser back/forward
    window.addEventListener('popstate', this.handlePopState);

    // Listen for hash changes (for invitation URLs)
    window.addEventListener('hashchange', this.handleHashChange);
  }

  private handlePopState = () => {
    const location = this.getLocation();
    this.notifyListeners(location);
  };

  private handleHashChange = () => {
    const location = this.getLocation();
    this.notifyListeners(location);
  };

  private notifyListeners(location: RouteLocation) {
    this.listeners.forEach((listener) => listener(location));
  }

  getLocation(): RouteLocation {
    const pathname = window.location.pathname;
    const search = window.location.search;
    const hash = window.location.hash;

    // Try to match route and extract params
    const match = findMatchingRoute(pathname, this.routes);
    const params = match?.params || {};

    // Parse query params
    const query = parseQueryString(search);

    return {
      pathname,
      params,
      query,
      hash,
      state: window.history.state,
    };
  }

  navigate(path: string, options: NavigationOptions = {}): void {
    const { replace = false, state = null } = options;

    if (replace) {
      window.history.replaceState(state, '', path);
    } else {
      window.history.pushState(state, '', path);
    }

    // Notify listeners
    this.notifyListeners(this.getLocation());
  }

  navigateToRoute(name: string, params: RouteParams = {}, options: NavigationOptions = {}): void {
    const route = this.routes.find((r) => r.name === name);
    if (!route) {
      console.error(`[BrowserHistoryAdapter] Route not found: ${name}`);
      return;
    }

    const path = buildPath(route.path, params);
    this.navigate(path, options);
  }

  goBack(): void {
    window.history.back();
  }

  goForward(): void {
    window.history.forward();
  }

  canGoBack(): boolean {
    // Browser doesn't expose history length in a reliable way
    // We'll assume you can always go back (browser will just do nothing if at start)
    return window.history.length > 1;
  }

  canGoForward(): boolean {
    // Browser doesn't expose forward history
    // Return false as a safe default
    return false;
  }

  onRouteChange(listener: (location: RouteLocation) => void): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  /**
   * Cleanup - remove event listeners
   */
  dispose(): void {
    window.removeEventListener('popstate', this.handlePopState);
    window.removeEventListener('hashchange', this.handleHashChange);
    this.listeners.clear();
  }
}
