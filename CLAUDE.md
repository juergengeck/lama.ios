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

## Development Philosophy
- Avoid redundant implementations; understand existing code before adding new features
- Fix root causes instead of working around issues with defensive code
- Verify data integrity after creation operations
- Take time to understand the codebase before implementing quick fixes
- Use the bridge pattern for native modules (see `llama-rn.js` for example)