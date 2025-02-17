# Contributing Guidelines

## Feature Change Policy

### Rule: No Unilateral Feature Changes

1. **Definition**
   - A feature is any functionality that users or other parts of the system rely on
   - This includes validation rules, required fields, API behaviors, and UI elements

2. **Core Policy**
   - DO NOT remove or modify existing features without prior discussion
   - DO NOT change validation rules or requirements without explicit agreement
   - DO NOT alter interfaces or APIs that other components depend on

3. **Process for Changes**
   - First discuss the proposed change and its implications
   - Get explicit agreement before implementing any feature modifications
   - Document the agreed-upon changes before implementation
   - Implement only what was agreed upon

4. **Exceptions**
   - Bug fixes that restore intended behavior
   - Security patches
   - Performance optimizations that don't affect functionality

5. **Documentation**
   - All feature changes must be documented
   - Include the rationale for the change
   - Note any migration steps or backward compatibility concerns

This policy ensures stability and predictability in the codebase while allowing for necessary evolution through proper discussion and agreement. 