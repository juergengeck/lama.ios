# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Build & Test Commands
- Build: `npm run build:ios` or `npm run build:android`
- Prebuild: `npm run prebuild` (required before building)
- Start: `npm start` or `npm run simulator` (iOS simulator)
- Test: `npm test` (full suite), `npm test -- -t "test name"` (single test)
- Lint: `npx eslint src/**/*.{ts,tsx}`
- Type check: `npx tsc --noEmit`
- Clean build: `npm run clean && npm run prebuild && npm run pod-install`

## Code Style Guidelines
- **TypeScript**: Use strict mode, explicit types, and proper null handling
- **Imports**: Use path aliases (@src/*, @app/*) for internal imports
- **Object Relationships**: Follow Refinio ONE object relationships (Person→Profile→Someone)
- **Events**: Use wrapper adapters for OEvent type handling, avoid direct type assertions
- **Error Handling**: Prefer clean failures over defensive programming; avoid timeouts/delays
- **JSDoc**: Document changes with JSDoc comments in code
- **Types**: Use `!` for runtime-initialized properties and `?` for optional properties
- **Architecture**: Prefer importing from one.core/one.models over implementing platform code

## Native Module Integration
- **llama.rn**: Uses a custom plugin in `llama-module-plugin.js` to handle iOS/tvOS conflicts
  - Issues with both iOS and tvOS headers loading simultaneously (fixed by plugin)
  - ARC support issues require `requires_arc = true` in podspec
  - Always run `npm run prebuild` after changes to native module configuration
- **UDPModule/UDPDirectModule**: Uses separate plugins configured in `app.config.js`
  - Socket reference counting ensures proper lifecycle management
  - Every `acquireDiscoverySocket` must have a matching `releaseDiscoverySocket` call
  - C++ implementation (UDPDirectModuleCxxImpl) must use promise-based JSI methods (returning jsi::Value) 
    rather than callback-based methods with resolve/reject parameters
  - Auto-generated JSI specs define the required interface that must be implemented exactly

## UDPDirectModule Implementation Notes
- The `UDPDirectModuleCxxImpl` class must implement methods from the auto-generated `NativeUdpModuleCxxSpecJSI` interface
- All promise-based methods should return `jsi::Value` containing a Promise, not use callback parameters
- Method signatures must match exactly:
  - Parameters should be passed by value, not reference (e.g., `jsi::String` vs `const jsi::String&`)
  - No explicit `resolve`/`reject` parameters (these are handled inside the Promise implementation)
  - Return values must be `jsi::Value` containing a Promise (except for `getLocalIPAddresses` and `getConstants`)
- For Promise implementations, use `Promise.callAsConstructor` with a JSI host function
- Common Implementation Patterns:
  - Never capture `rt` by reference in lambda functions - use a new parameter name like `runtime` in the lambda
  - Never use `getUnsafe()` on jsi objects - it doesn't exist
  - For multicast methods, interfaceAddress should be `jsi::String` and not `std::optional<jsi::String>`
  - Remember to use the correct parameter name inside lambda functions (`runtime` instead of `rt`)
- The ios-custom-modules directory serves as a staging area for Expo prebuild - changes here are copied to the ios directory

## Development Philosophy
- Avoid redundant implementations; understand existing code before adding new features
- Fix root causes instead of working around issues with defensive code
- Verify data integrity after creation operations
- Take time to understand the codebase before implementing quick fixes
- Use the bridge pattern for native modules (see `llama-rn.js` for example)