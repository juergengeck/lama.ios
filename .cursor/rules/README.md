# Cursor Rules

This directory contains repository-level rules that guide development practices in this project. The Cursor AI assistant will automatically choose which rules to follow based on the context.

## Available Rules

1. [Error Visibility Rule](./error_visibility.md) - Guidelines for ensuring errors are properly handled and visible throughout the codebase.
2. [Duplicate Error Detection Rule](./duplicate_error_detection.md) - Guidelines for investigating duplicate code and competing control flows when encountering repeated errors.
3. [Socket ID Handling Rule](./socket_id_handling.md) - Guidelines for consistent handling of socket identifiers across different formats and platforms.

## Adding New Rules

To add a new rule:

1. Create a new Markdown file in this directory with a descriptive name
2. Structure the rule with clear sections (Description, Guidelines, Examples)
3. Reference the rule in relevant code files using JSDoc comments: `@see .cursor/rules/your_rule.md`

## Benefits of Cursor Rules

- Consistent coding practices across the project
- Better guidance for developers and AI assistants
- Improved code quality and maintainability
- Centralized documentation of project standards 