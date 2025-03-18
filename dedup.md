# Fixing Duplicate Contacts for LLM Models

## Problem

Multiple Someone objects were being created for the same Person ID (same model), resulting in duplicate contacts appearing in the contacts list. This violates the core principle of content addressing, where the same data should produce exactly one object with a unique hash.

## Root Cause Analysis

Investigation revealed several issues:

1. **Multiple Creation Paths**: Several code paths could create contacts for the same model:
   - Direct creation in AIModelSettings.tsx using createPersonIfNotExist
   - Creation via AIAssistantModel.createAIContact
   - Model event handlers triggering duplicate creation

2. **Lack of Proper Deduplication**: When checking if a contact exists, only partial checks were performed:
   - Checking Person existence but not checking if a Someone already existed for that Person
   - Not checking if the Someone was already in the contacts list

3. **Concurrent Processing**: The same model could be processed multiple times through event handlers

## Changes Made

### 1. Modified `createAIContact` Method ✅

Enhanced to properly check for existing contacts:

- Now checks all contacts to find any Someone that references the same Person ID
- If found, reuses the existing Someone instead of creating a new one
- Updates profile data if needed
- If Someone exists but isn't in contacts, adds it to contacts

```typescript
async createAIContact(email, llmData) {
  // Get deterministic Person ID from email
  const existingId = await getPersonIdByEmail(emailString);
  
  // Check if any Someone in contacts list references this Person ID
  const contacts = await this.leuteModel.others();
  let existingSomeone = null;
  
  for (const contact of contacts) {
    if (contact.mainIdentity) {
      const contactPersonId = await contact.mainIdentity();
      if (contactPersonId === existingId) {
        existingSomeone = contact;
        break;
      }
    }
  }
  
  // Use existing Someone if found
  if (existingSomeone) {
    // Update profile data
    // Return existing IDs
    return { personId: existingId, someoneId: existingSomeone.idHash };
  }
  
  // Check if Someone exists but isn't in contacts
  const someone = await this.leuteModel.getSomeone(existingId);
  if (someone) {
    // Add to contacts
    await this.leuteModel.addSomeoneElse(someone.idHash);
    return { personId: existingId, someoneId: someone.idHash };
  }
  
  // Create new Someone only if needed
  // ...
}
```

### 2. Preventing Concurrent Processing ✅

Added maps to track which models and personIds are being processed:

- `processingModels` - Tracks models being processed by name
- `processingPersonIds` - Tracks models being processed by Person ID

```typescript
private processingModels = new Map<string, Promise<void>>();
private processingPersonIds = new Map<string, boolean>();

private async handleModelAddedOrUpdated(model: LLM): Promise<void> {
  // Check if already processing
  if (this.processingModels.has(modelName)) {
    throw new Error(`Duplicate processing flow detected for model ${modelName}`);
  }
  
  // Create processing promise
  const processingPromise = (async () => {
    // Get Person ID
    const personId = await getPersonIdByEmail(modelEmail);
    
    // Check if already processing by Person ID
    const personIdStr = String(personId);
    if (this.processingPersonIds.has(personIdStr)) {
      console.log(`Model with personId ${personIdStr} already being processed`);
      return;
    }
    
    // Mark as processing
    this.processingPersonIds.set(personIdStr, true);
    
    try {
      // Process model
      // ...
    } finally {
      // Always remove from processing maps
      this.processingPersonIds.delete(personIdStr);
    }
  })();
  
  // Store promise
  this.processingModels.set(modelName, processingPromise);
  
  try {
    await processingPromise;
  } finally {
    this.processingModels.delete(modelName);
  }
}
```

### 3. Centralizing Contact Creation ✅

Modified AIModelSettings.tsx to use the central contact creation method:

```typescript
// BEFORE:
const result = await createPersonIfNotExist(modelEmail);
const aiPersonId = result.personId;
// ...
await aiAssistantModel.createAIContact({ ... });

// AFTER:
const result = await aiAssistantModel.createAIContact({
  displayName: displayName,
  email: modelEmail,
  llmData: {
    name: importedModel.name,
    model: importedModel.filename,
    provider: importedModel.provider || 'lama',
    type: importedModel.modelType || 'local'
  }
});
```

### 4. Consistent Email Normalization ✅

Standardized email generation for models:

```typescript
private normalizeModelEmail(modelName: string): string {
  if (!modelName) {
    throw new Error('CRITICAL: Cannot normalize email - model name is missing');
  }
  if (typeof modelName !== 'string') {
    throw new Error('CRITICAL: Cannot normalize email - model name must be a string');
  }
  
  // Consistently slugify the model name
  const slugifiedName = modelName
    .toLowerCase()
    .replace(/\s+/g, '-')
    .replace(/[^a-z0-9-]/g, '');
  
  if (!slugifiedName) {
    throw new Error(`CRITICAL: Cannot normalize email - model name "${modelName}" produced empty slug`);
  }
  
  // Always use llama.local as the domain
  return `${slugifiedName}@llama.local`;
}
```

### 5. Contact Deduplication Utility ✅

Added a utility method to detect and clean up duplicate contacts if they exist:

```typescript
async deduplicateContacts(): Promise<number> {
  if (!this.leuteModel) {
    throw new Error('CRITICAL: Cannot deduplicate contacts - LeuteModel not available');
  }
  
  console.log('[AIAssistantModel] Starting contact deduplication...');
  
  try {
    // Get all contacts
    const contacts = await this.leuteModel.others();
    
    // Map personId to Someone objects
    const personIdMap = new Map<string, any>();
    const duplicates = new Set<string>();
    
    // First pass: identify duplicates
    for (const contact of contacts) {
      try {
        const personId = await contact.mainIdentity();
        if (personId) {
          // If we already have a Someone for this Person, mark as duplicate
          if (personIdMap.has(personId)) {
            // Keep the most recently created one (assumed to be the one with higher ID value)
            const existing = personIdMap.get(personId);
            const existingId = existing.idHash;
            const duplicateId = contact.idHash;
            
            if (duplicateId > existingId) {
              // Keep the duplicate, mark existing as duplicate
              duplicates.add(existingId);
              personIdMap.set(personId, contact);
            } else {
              // Keep existing, mark duplicate as duplicate
              duplicates.add(duplicateId);
            }
          } else {
            personIdMap.set(personId, contact);
          }
        }
      } catch (error) {
        console.warn(`Error getting personId for contact:`, error);
      }
    }
    
    // If there are duplicates, repair the contacts list
    if (duplicates.size > 0) {
      // Get the internal leute object to fix its 'other' array
      const leuteObj = (this.leuteModel as any).leute;
      
      // Filter out duplicates from the other array
      leuteObj.other = leuteObj.other.filter((id: string) => !duplicates.has(id));
      
      // Save the Leute state
      await this.appModel.saveLeuteState();
    }
    
    return duplicates.size;
  } catch (error) {
    console.error('Error deduplicating contacts:', error);
    throw error;
  }
}
```

This method is called during the `initialize` method to clean up any existing duplicates, but should not be needed for new contacts after the fix in `createAIContact`:

```typescript
async initialize(channelManager: ChannelManager): Promise<void> {
  // ... existing initialization code ...
  
  // Clean up any duplicate contacts that may exist
  try {
    const duplicatesRemoved = await this.deduplicateContacts();
    if (duplicatesRemoved > 0) {
      console.log(`Cleaned up ${duplicatesRemoved} duplicate contacts during initialization`);
    }
  } catch (dedupError) {
    console.error('Error deduplicating contacts during initialization:', dedupError);
    // Do not throw here - allow initialization to continue even if deduplication fails
  }
}
```

### 6. Enhanced Error Handling and Validation ✅

Added strict validation and error throwing throughout contact creation flow:

#### In `createAIContact`:
```typescript
async createAIContact(email, llmData) {
  // Process arguments - handle both string and object formats
  let emailString: string;
  let displayName: string | undefined;
  let metadata: any = {};

  if (typeof email === 'string') {
    emailString = email;
    metadata = llmData || {};
  } else {
    if (!email.email) {
      throw new Error('[AIAssistantModel] CRITICAL: Email is required when using object parameter');
    }
    emailString = email.email;
    displayName = email.displayName;
    metadata = email.llmData || llmData || {};
  }
  
  // Validate email format - must include @ and domain
  if (!emailString.includes('@') || !emailString.includes('.')) {
    throw new Error(`[AIAssistantModel] CRITICAL: Invalid email format: ${emailString}`);
  }
  
  // Check for required name field
  if (!metadata?.name && !metadata?.model && !metadata?.modelName) {
    throw new Error('[AIAssistantModel] CRITICAL: LLM data missing required name field');
  }
  
  // Continue with contact creation...
}
```

#### In `handleModelAddedOrUpdated`:
```typescript
private async handleModelAddedOrUpdated(model: LLM): Promise<void> {
  const modelName = model?.name;
  if (!modelName) {
    throw new Error('[AIAssistantModel] CRITICAL: Invalid model object received - name is missing');
  }
  
  // Check if we're already processing this model
  if (this.processingModels.has(modelName)) {
    throw new Error(`[AIAssistantModel] CRITICAL: Duplicate processing flow detected for model ${modelName}`);
  }
  
  // Continue with model processing...
}
```

#### In `createTopicForModelSafe`:
```typescript
private async createTopicForModelSafe(model: LLM): Promise<void> {
  if (!model.personId) {
    throw new Error(`[AIAssistantModel] CRITICAL: Cannot create topic - model ${model.name} has no personId`);
  }
  
  // Continue with topic creation...
}
```

#### In `initialize`:
```typescript
async initialize(channelManager: ChannelManager): Promise<void> {
  if (!this.leuteModel) {
    throw new Error('[AIAssistantModel] CRITICAL: LeuteModel not available');
  }
  
  if (!this._ownerPersonId) {
    throw new Error('[AIAssistantModel] CRITICAL: Owner personId not available');
  }
  
  // Continue with initialization...
}
```

These validations ensure:
1. Required data is always present before proceeding with contact creation
2. Invalid data is caught early with clear error messages
3. Email addresses follow a consistent format
4. Duplicate flows are detected and prevented
5. Initialization only proceeds with valid dependencies

This helps prevent invalid or duplicate contacts by failing fast when required data is missing.

## Implementation Status

All changes have been successfully implemented in the codebase. The key components are:

1. ✅ Enhanced `createAIContact` method with proper deduplication
2. ✅ Concurrent processing protection with `processingModels` and `processingPersonIds` maps
3. ✅ Consistent email normalization with validation in `normalizeModelEmail`
4. ✅ Contact deduplication utility in `deduplicateContacts`
5. ✅ Improved error handling and validation throughout the contact creation flow
6. ✅ Updated documentation in method comments explaining the purpose of each component

## Conclusion

All changes focus on respecting content addressing principles:
1. Ensure only one Someone exists per Person ID
2. Use a single, deterministic hash for each model based on its email
3. Properly implement the ONE architecture pattern where content-addressed objects should have a single representation

The key improvement is the enhanced checking in `createAIContact`, which now properly handles existing contacts. This appears to be sufficient to prevent duplicates, even without the concurrent processing protection. 

The deduplication utility (`deduplicateContacts`) provides a safety net to clean up any existing duplicates, but should not be needed for ongoing operation if the contact creation process is working correctly. 