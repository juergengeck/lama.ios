/**
 * Type declarations for InviteManager
 */

declare module '@refinio/one.models/lib/models/InviteManager' {
  import { EventEmitter } from 'events';
  
  export interface InviteRequest {
    id: string;
    title: string;
    message: string;
    invitingPerson: string;
    invitedPerson: string;
    createdAt: number;
    expiresAt?: number;
    status: 'pending' | 'accepted' | 'rejected' | 'expired';
    type: string;
    payload?: any;
  }
  
  export class InviteManager extends EventEmitter {
    constructor(instance: any);
    
    // Methods
    sendInvite(options: {
      title: string;
      message: string;
      invitedPerson: string;
      type: string;
      expiresIn?: number;
      payload?: any;
    }): Promise<InviteRequest>;
    
    getInvites(): Promise<InviteRequest[]>;
    getInvite(id: string): Promise<InviteRequest | null>;
    acceptInvite(id: string): Promise<boolean>;
    rejectInvite(id: string): Promise<boolean>;
    cancelInvite(id: string): Promise<boolean>;
    
    // Events
    on(event: 'invite:received', listener: (invite: InviteRequest) => void): this;
    on(event: 'invite:accepted', listener: (invite: InviteRequest) => void): this;
    on(event: 'invite:rejected', listener: (invite: InviteRequest) => void): this;
    on(event: 'invite:expired', listener: (invite: InviteRequest) => void): this;
    on(event: 'invite:canceled', listener: (invite: InviteRequest) => void): this;
    on(event: string, listener: (...args: any[]) => void): this;
  }
  
  export default InviteManager;
} 