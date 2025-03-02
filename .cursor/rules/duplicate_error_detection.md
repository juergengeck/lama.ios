# Duplicate Error Detection Rule

## Rule Description
When encountering the same error multiple times, investigate for duplicates and competing control flows in the codebase.

## Guidelines
- If an error occurs more than once, assume there might be duplicate code or competing implementations
- Look for multiple instances of similar functionality that might be conflicting
- Check for race conditions where multiple control flows interact with the same resources
- Identify and consolidate duplicate code paths
- Ensure only one component has ownership of a particular responsibility

## Implementation
When encountering repeated errors:

1. **Search for duplicates** of the failing code or functionality
2. **Trace control flows** to identify where they might be competing or overlapping
3. **Check initialization order** to ensure dependencies are properly sequenced
4. **Review event handlers** that might be registered multiple times
5. **Examine resource access patterns** for potential race conditions

## Examples

### Potential Duplicate Issues

1. **Multiple Initialization**
   ```typescript
   // In ComponentA
   this.initializeFeature();
   
   // In ComponentB (unaware of ComponentA)
   this.initializeFeature(); // Duplicate initialization
   ```

2. **Competing Event Handlers**
   ```typescript
   // In one part of the code
   element.addEventListener('click', handleClick);
   
   // In another part, potentially overriding the first
   element.addEventListener('click', handleClickDifferently);
   ```

3. **Resource Contention**
   ```typescript
   // In one process
   async function processA() {
     const data = await fetchResource();
     modifyResource(data);
   }
   
   // In another process running concurrently
   async function processB() {
     const data = await fetchResource();
     modifyResource(data); // Competing with processA
   }
   ```

## Resolution Strategies

1. **Centralize responsibility**: Ensure only one component owns each piece of functionality
2. **Implement singleton patterns** for services that should only exist once
3. **Use dependency injection** to share instances rather than creating new ones
4. **Add guards against duplicate initialization**:
   ```typescript
   function initialize() {
     if (this.isInitialized) {
       console.warn('Already initialized, skipping');
       return;
     }
     // Initialization logic
     this.isInitialized = true;
   }
   ```
5. **Document ownership** clearly in code comments and architecture diagrams

## Benefits
- Prevents hard-to-debug race conditions
- Reduces unexpected behavior from competing implementations
- Improves application stability
- Makes the codebase more maintainable by reducing duplication
- Clarifies component responsibilities 