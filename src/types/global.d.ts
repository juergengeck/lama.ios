import type MultiUser from '@refinio/one.models/lib/models/Authenticator/MultiUser';

declare global {
  var __auth: MultiUser | undefined;
} 