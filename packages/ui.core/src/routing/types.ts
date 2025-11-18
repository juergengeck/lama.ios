/**
 * Platform-agnostic routing types
 * Works with both React (web) and React Native (mobile)
 */

import type { ComponentType } from 'react'

/**
 * Route parameters extracted from URL
 * Example: /chat/:conversationId => { conversationId: "abc123" }
 */
export type RouteParams = Record<string, string>;

/**
 * Query parameters from URL search string
 * Example: ?invited=true&mode=IoP => { invited: "true", mode: "IoP" }
 */
export type QueryParams = Record<string, string>;

/**
 * Navigation options for route changes
 */
export interface NavigationOptions {
  /** Replace current history entry instead of pushing new one */
  replace?: boolean;
  /** State to pass to the new route (platform-specific) */
  state?: any;
  /** Prevent navigation (for guards/confirmations) */
  preventNavigation?: boolean;
}

/**
 * Route location information
 */
export interface RouteLocation {
  /** Current path (e.g., "/chat/abc123") */
  pathname: string;
  /** Route parameters (e.g., { conversationId: "abc123" }) */
  params: RouteParams;
  /** Query parameters (e.g., { invited: "true" }) */
  query: QueryParams;
  /** URL hash (e.g., "#invitation-data") */
  hash: string;
  /** Platform-specific state */
  state?: any;
}

/**
 * Route definition for application
 */
export interface RouteDefinition {
  /** Route path with optional parameters (e.g., "/chat/:conversationId") */
  path: string;
  /** Route name for programmatic navigation */
  name: string;
  /** Route component to render (optional - platforms may handle differently) */
  component?: ComponentType<any>;
  /** Child routes (for nested routing) */
  children?: RouteDefinition[];
}

/**
 * Platform-agnostic router adapter interface
 * Platforms implement this to provide routing functionality
 */
export interface RouterAdapter {
  /**
   * Get current route location
   */
  getLocation(): RouteLocation;

  /**
   * Navigate to a path
   * @param path - Destination path (e.g., "/chat/abc123")
   * @param options - Navigation options
   */
  navigate(path: string, options?: NavigationOptions): void;

  /**
   * Navigate to a named route
   * @param name - Route name from route definitions
   * @param params - Route parameters to fill in path template
   * @param options - Navigation options
   */
  navigateToRoute(name: string, params?: RouteParams, options?: NavigationOptions): void;

  /**
   * Go back in history
   */
  goBack(): void;

  /**
   * Go forward in history
   */
  goForward(): void;

  /**
   * Listen to route changes
   * @param listener - Callback when route changes
   * @returns Cleanup function to stop listening
   */
  onRouteChange(listener: (location: RouteLocation) => void): () => void;

  /**
   * Check if can go back
   */
  canGoBack(): boolean;

  /**
   * Check if can go forward
   */
  canGoForward(): boolean;
}

/**
 * LAMA application routes
 */
export const LAMA_ROUTES: RouteDefinition[] = [
  {
    path: '/',
    name: 'root',
  },
  {
    path: '/login',
    name: 'login',
  },
  {
    path: '/onboarding',
    name: 'onboarding',
  },
  {
    path: '/chats',
    name: 'chats',
  },
  {
    path: '/chat/:conversationId',
    name: 'chat',
  },
  {
    path: '/journal',
    name: 'journal',
  },
  {
    path: '/contacts',
    name: 'contacts',
  },
  {
    path: '/contact/:personId',
    name: 'contact',
  },
  {
    path: '/devices',
    name: 'devices',
  },
  {
    path: '/settings',
    name: 'settings',
  },
  {
    path: '/settings/:section',
    name: 'settings-section',
  },
  {
    path: '/purchase',
    name: 'purchase',
  },
  {
    path: '/invites/inviteDevice',
    name: 'invite-device',
  },
  {
    path: '/invites/invitePartner',
    name: 'invite-partner',
  },
  {
    path: '/v/:shortCode',
    name: 'verification',
  },
];
