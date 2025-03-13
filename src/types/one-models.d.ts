/**
 * Type declarations for @refinio/one.models modules
 * Uses the module augmentation pattern from one.core
 */

// Model classes
declare module '@refinio/one.models/lib/models/Model.js' {
  export class Model {
    id: string;
    name: string;
    created: number;
    modified: number;
  }
}

declare module '@refinio/one.models/lib/misc/StateMachine.js' {
  export class StateMachine<TState = string, TEvent = string> {
    public currentState: string;
    constructor();
    triggerEvent(event: TEvent): void;
    addState(state: TState, subMachine?: StateMachine): void;
    addTransition(event: TEvent, sourceState: TState, targetState: TState): void;
    setInitialState(state: TState, withHistory?: boolean): void;
    hasState(state: TState): boolean;
    reset(event?: TEvent): void;
  }
}

declare module '@refinio/one.models/lib/models/Authenticator/Authenticator.js' {
  import { StateMachine } from '@refinio/one.models/lib/misc/StateMachine.js';
  
  export type AuthState = 'initial' | 'authenticating' | 'authenticated' | 'error';
  export type AuthEvent = 'login' | 'logout' | 'error';
  
  export default class Authenticator {
    public readonly authState: StateMachine<AuthState, AuthEvent>;
  }
}

declare module '@refinio/one.models/lib/models/SettingsModel.js' {
  export default class PropertyTreeStore {
    constructor(oneId: string, separator?: string);
    init(): Promise<void>;
    get(key: string): any;
    set(key: string, value: any): void;
    delete(key: string): void;
    has(key: string): boolean;
    clear(): void;
    getValue(key: string): Promise<string | null>;
    setValue(key: string, value: string): Promise<void>;
    getItem(key: string): Promise<string | null>;
    setItem(key: string, value: string): Promise<void>;
  }
}

// Chat and Leute Models
declare module '@refinio/one.models/lib/models/Leute/LeuteModel.js' {
  import { OEvent } from '@refinio/one.models/lib/misc/OEvent.js';
  import { StateMachine } from '@refinio/one.models/lib/misc/StateMachine.js';
  import { SHA256IdHash } from '@refinio/one.core/lib/util/type-checks.js';
  import type { Person } from '@refinio/one.core/lib/recipes.js';
  import type { QueryOptions } from '@refinio/one.models/lib/models/ChannelManager.js';
  import type { Someone } from '@refinio/one.models/lib/recipes/Leute/Someone.js';
  
  export default class LeuteModel {
    public readonly onUpdated: OEvent<() => void>;
    public readonly state: StateMachine;
    
    constructor(commServerUrl: string, initialize?: boolean);
    
    init(): Promise<void>;
    shutdown(): Promise<void>;
    me(): Promise<{ mainProfile(): Promise<any> }>;
    myMainIdentity(): Promise<SHA256IdHash<Person>>;
    getSomeone(personId: SHA256IdHash<Person>): Promise<any>;
    
    /**
     * Adds another Someone to the contacts list.
     * 
     * This method only adds the Someone's ID to the contacts list - it does NOT create a Someone object.
     * To create a Someone object properly:
     * 1. Create a Profile using ProfileModel.constructWithNewProfile
     * 2. Create a Someone using SomeoneModel.constructWithNewSomeone
     * 3. Add the Someone to contacts using this method
     * 
     * @param otherId The ID of the Someone to add to contacts
     */
    addSomeoneElse(otherId: SHA256IdHash<Someone>): Promise<void>;
    
    createProfileForPerson(personId: SHA256IdHash<Person>, profileId?: string): Promise<any>;
    others(): Promise<any[]>;
    createPerson(): Promise<any>;
    createGroup(name: string): Promise<any>;
    createSomeoneWithShallowIdentity(email?: string): Promise<SHA256IdHash<Someone>>;
    retrieveStatusesForJournal(queryOptions?: QueryOptions): AsyncGenerator<any>;
    retrievePersonImagesForJournal(queryOptions?: QueryOptions): AsyncGenerator<any>;
    trust: {
      certify(certificateType: string, data: Record<string, any>): Promise<void>;
      refreshCaches(): Promise<void>;
    };
  }
}

declare module '@refinio/one.models/lib/models/Leute/SomeoneModel.js' {
  import { Model } from '@refinio/one.models/lib/models/Model.js';
  import type { Person, Profile } from '@refinio/one.core/lib/recipes.js';
  import type { SHA256IdHash } from '@refinio/one.core/lib/util/type-checks.js';
  
  export default class SomeoneModel extends Model {
    idHash: string;
    personId: SHA256IdHash<Person>;
    pSomeone: Someone;
    mainProfile(): Promise<any>;
    getMainProfileDisplayName(): Promise<string>;
    managesIdentity(personId: string | SHA256IdHash<Person>): boolean;
    addIdentity(identity: SHA256IdHash<Person>): Promise<void>;
    removeIdentity(identity: SHA256IdHash<Person>): Promise<void>;
    identities(): SHA256IdHash<Person>[];
    saveAndLoad(): Promise<void>;
    setMainProfile(profileIdHash: SHA256IdHash<Profile>): Promise<void>;
    createProfile(profileId: string, personId?: SHA256IdHash<Person>, ownerId?: SHA256IdHash<Person>): Promise<SHA256IdHash<Profile>>;
  }
}

declare module '@refinio/one.models/lib/models/Leute/ProfileModel.js' {
  import { Model } from '@refinio/one.models/lib/models/Model.js';
  import { OEvent } from '@refinio/one.models/lib/misc/OEvent.js';
  import type { Person, Profile } from '@refinio/one.core/lib/recipes.js';
  import type { SHA256IdHash } from '@refinio/one.core/lib/util/type-checks.js';
  
  export default class ProfileModel extends Model {
    idHash: SHA256IdHash<Profile>;
    onUpdate: OEvent;
    communicationEndpoints: any[];
    personDescriptions: any[];
    isStatusModified: boolean;
    isImageModified: boolean;
    profile?: any;

    constructor(idHash: SHA256IdHash<Profile>);
    
    // Static construction methods
    static constructFromResult(result: any): Promise<ProfileModel>;
    static constructFromVersion(version: string): Promise<ProfileModel>;
    static constructFromLatestVersion(idHash: SHA256IdHash<Profile>): Promise<ProfileModel>;
    static constructFromLatestVersionByIdFields(personId: SHA256IdHash<Person>, owner: SHA256IdHash<Person>, profileId: string): Promise<ProfileModel>;
    static constructWithNewProfile(personId: SHA256IdHash<Person>, owner: SHA256IdHash<Person>, profileId: string, communicationEndpoints?: any[], personDescriptions?: any[]): Promise<ProfileModel>;
    
    // Properties
    get loadedVersion(): string;
    get profileId(): string;
    get personId(): SHA256IdHash<Person>;
    get owner(): SHA256IdHash<Person>;
    
    // Methods
    displayName: string;
    endpointsOfType(type: string): any[];
    descriptionsOfType(type: string): any[];
    getStatus(): any;
    setStatus(statusValue: string, location: string): void;
    getImage(): any;
    setImage(image: any, location: string): void;
    hasData(): boolean;
    loadVersion(version: string): Promise<void>;
    loadLatestVersion(): Promise<void>;
    saveAndLoad(): Promise<void>;
    
    // AI-related extensions
    addAIPersonDescription(isAI: boolean, modelId: string): Promise<void>;
    
    // Data property for extending with arbitrary fields
    data?: {
      [key: string]: any;
    };
  }
}

// OEvent - just import and use the one from one.models
declare module '@refinio/one.models/lib/misc/OEvent.js' {
  // Only declare the minimal interfaces we need
  export class OEvent<T extends Function = Function> {
    // No implementation details - use the one.models implementation
  }
}

declare module '@refinio/one.models/lib/misc/ObjectEventDispatcher.js' {
  export class ObjectEventDispatcher {
    constructor();
    dispatch(eventName: string, ...args: any[]): void;
    on(eventName: string, callback: Function): void;
    off(eventName: string, callback: Function): void;
  }
}

// ChannelManager
declare module '@refinio/one.models/lib/models/ChannelManager.js' {
  import { OEvent } from '@refinio/one.models/lib/misc/OEvent.js';
  import LeuteModel from '@refinio/one.models/lib/models/Leute/LeuteModel.js';

  export interface QueryOptions {
    channelId?: string;
    channel?: any;
    [key: string]: any;
  }
  
  export default class ChannelManager {
    public readonly onUpdated: OEvent<() => void>;
    
    constructor(leuteModel: LeuteModel);
    
    init(): Promise<void>;
    shutdown(): Promise<void>;
    channels(options?: Record<string, any>): Promise<any[]>;
    objectIterator(options: Record<string, any>): AsyncIterator<any>;
    getObjectsWithType<T = any>(type: string, options?: Record<string, any>): Promise<T[]>;
    storeObject<T>(obj: T, channelId: string): Promise<void>;
    getChannel(channelId: string): Promise<any>;
  }

  export interface ObjectData<T> {
    channelEntryHash: string;
    obj: T;
  }

  export enum Order {
    NEWEST_FIRST = 'newestFirst',
    OLDEST_FIRST = 'oldestFirst'
  }
}

// Chat Models
declare module '@refinio/one.models/lib/models/Chat/TopicModel.js' {
  import { OEvent } from '@refinio/one.models/lib/misc/OEvent.js';
  import LeuteModel from '@refinio/one.models/lib/models/Leute/LeuteModel.js';
  import ChannelManager from '@refinio/one.models/lib/models/ChannelManager.js';
  import TopicRoom from '@refinio/one.models/lib/models/Chat/TopicRoom.js';
  import type { Topic } from '@refinio/one.models/lib/recipes/ChatRecipes.js';
  
  export default class TopicModel {
    public readonly onUpdated: OEvent<() => void>;
    public readonly topics: {
      getTopic(id: string): Topic | undefined;
    };
    
    constructor(channelManager: ChannelManager, leuteModel: LeuteModel);
    
    init(): Promise<void>;
    shutdown(): Promise<void>;
    enterTopicRoom(topicId: string): Promise<TopicRoom>;
    addTopic(topic: Topic): Promise<void>;
  }
}

declare module '@refinio/one.models/lib/models/Chat/TopicRoom.js' {
  import { Model } from '@refinio/one.models/lib/models/Model.js';
  import type { Topic } from '@refinio/one.models/lib/recipes/ChatRecipes.js';
  import type { Person } from '@refinio/one.core/lib/recipes.js';
  import type { SHA256IdHash, SHA256Hash } from '@refinio/one.core/lib/util/type-checks.js';
  
  export default class TopicRoom extends Model {
    topic: Topic;
    sendMessage(content: string): Promise<void>;
    sendMessageWithAttachmentAsHash(text: string, attachments: SHA256Hash[], authorId: SHA256IdHash<Person>): Promise<void>;
    getMessages(): Promise<any[]>;
    retrieveAllMessages(): Promise<any[]>;
  }
}

// Recipe types
declare module '@refinio/one.models/lib/recipes/Leute/Someone.js' {
  export interface Someone {
    $type$: 'Someone';
    profiles: string[];
  }
}

declare module '@refinio/one.models/lib/recipes/Leute/Profile.js' {
  export interface Profile {
    $type$: 'Profile';
    personId: string;
    personDescriptions: any[];
    data?: {
      [key: string]: any;
    };
  }
}

declare module '@refinio/one.models/lib/recipes/Leute/PersonDescriptions' {
  export interface PersonName {
    $type$: 'PersonName';
    name: string;
  }
  
  export interface Email {
    $type$: 'Email';
    address: string;
  }
  
  export interface Phone {
    $type$: 'Phone';
    number: string;
    type?: string;
  }
  
  export interface DeviceContact {
    $type$: 'DeviceContact';
    deviceContactId: string;
    source: string;
  }
}

// ChatRecipes
declare module '@refinio/one.models/lib/recipes/ChatRecipes.js' {
  export interface Message {
    $type$: 'Message';
    id: string;
    sender: string;
    text: string;
    timestamp: number;
    attachments?: any[];
  }
  
  export interface Topic {
    $type$: 'Topic';
    id: string;
    title: string;
    participants: string[];
    created: number;
    updated: number;
  }
} 