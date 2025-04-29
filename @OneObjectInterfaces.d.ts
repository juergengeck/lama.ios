/**
 * Type declarations for ONE object interfaces
 * Following the pattern from one.core to properly integrate with one.core types
 * 
 * IMPORTANT: This is the single source of truth for ONE Object interface declarations.
 * Do not create additional @OneObjectInterfaces.d.ts files elsewhere.
 */

// Essential imports from one.core needed globally
import type { SHA256Hash, SHA256IdHash } from '@refinio/one.core/lib/util/type-checks';
import type { BLOB, Person, Recipe, RecipeRule, OneObjectTypeNames, VersionNode } from '@refinio/one.core/lib/recipes';
// Import the GlobalLLMSettings interface
import type { GlobalLLMSettings } from './src/models/ai/LLMSettingsManager';
import type { LLM } from './src/types/llm';
import type { LLMSettings } from './src/types/ai';
import type { AIProviderConfig, AIProcessingStatus, AIResponse, LocalAIConfig } from './src/recipes/AIRecipes';
// Import device-related types from recipes
import type { Device, DeviceSettings, DeviceCredential, ESP32DataPresentation, DeviceSettingsGroup } from './src/recipes/device';
// NOTE: Specific type imports like AIMetadata, LLMSettings, etc., are removed.
//       The modules defining these types should augment the interfaces below.

/**
 * ONE Object interfaces for @OneObjectInterfaces module
 * This extends the core interfaces defined in one.core
 * Modules should augment these interfaces with their specific types.
 * e.g., in a file defining AIMetadata:
 *
 *   import type { AIMetadata as ActualAIMetadataType } from './path/to/AIMetadata';
 *   declare module '@OneObjectInterfaces' {
 *      interface OneUnversionedObjectInterfaces {
 *          AIMetadata: ActualAIMetadataType;
 *      }
 *      interface OneIdObjectInterfaces {
 *          AIMetadata: Pick<ActualAIMetadataType, '$type$' | 'id'>;
 *      }
 *      // ... add to OneVersionedObjectInterfaces if needed
 *   }
 */
declare module '@OneObjectInterfaces' {
    interface OneUnversionedObjectInterfaces {
        AIProviderConfig: AIProviderConfig;
        AIProcessingStatus: AIProcessingStatus;
        AIResponse: AIResponse;
        LocalAIConfig: LocalAIConfig;
        // Device-related types
        DeviceCredential: DeviceCredential;
        ESP32DataPresentation: ESP32DataPresentation;
        DeviceSettingsGroup: DeviceSettingsGroup;
        // Interfaces augmented by specific modules, e.g.:
        // AIMetadata: AIMetadata;
        // AICapability: AICapability;
        // AIResponse: { ... };
        // AIProviderConfig: { ... };
        // LocalAIConfig: { ... };
    }

    interface OneIdObjectInterfaces {
        GlobalLLMSettings: GlobalLLMSettings;
        LLM: Pick<LLM, '$type$' | 'name'>;
        LLMSettings: Pick<LLMSettings, '$type$' | 'name' | 'llm'>;
        // Device-related types
        Device: Pick<Device, '$type$' | 'id'>;
        DeviceSettings: Pick<DeviceSettings, '$type$' | 'deviceId'>;
        DeviceCredential: Pick<DeviceCredential, '$type$' | 'id'>;
        // Interfaces augmented by specific modules, e.g.:
        // AIMetadata: Pick<AIMetadata, '$type$' | 'id'>;
        // LLMSettings: Pick<LLMSettings, ...>;
    }

    interface OneVersionedObjectInterfaces {
        GlobalLLMSettings: GlobalLLMSettings & { $versionHash$?: string };
        LLM: LLM;
        LLMSettings: LLMSettings;
        // Device-related types
        Device: Device;
        DeviceSettings: DeviceSettings;
        // Interfaces augmented by specific modules, e.g.:
        // AIMetadata: AIMetadata;
        // LLM: LLM;
        // LLMSettings: LLMSettings;
        // Topic: Topic;
        // JournalEntry: JournalEntry;
        // MessageSignature: { ... };
    }
}

// NOTE: The export statement for specific types has been removed.
//       Types should be imported directly from their defining modules.