# Error Visibility Rule

## Rule Description
Errors must be visible and properly handled throughout the codebase.

## Guidelines
- Never silently catch and ignore errors
- Always log errors with full details
- Throw meaningful errors with context information
- Do not continue execution after critical errors
- Use try/catch only for specific error handling, not for hiding problems

## Implementation
When implementing error handling:

1. **Log all errors** with sufficient context to understand where and why they occurred
2. **Include stack traces** when available
3. **Use descriptive error messages** that include:
   - The operation that failed
   - The component/module where the failure occurred
   - Any relevant parameters or state information
4. **Propagate errors** to the appropriate level for handling
5. **Avoid empty catch blocks** or catch blocks that suppress errors without proper handling

## Examples

### Good Practice
```typescript
try {
  await someOperation();
} catch (error) {
  const errorMsg = `Failed to perform operation: ${error instanceof Error ? error.message : String(error)}`;
  console.error('[ComponentName] ' + errorMsg, error);
  throw new Error(errorMsg);
}
```

### Bad Practice
```typescript
try {
  await someOperation();
} catch (error) {
  // Silently ignoring the error
  console.log('Something went wrong');
}
```

## Benefits
- Easier debugging and troubleshooting
- Better visibility into application issues
- Improved error reporting for users
- More robust application behavior 