# Contributing to Refinio Packages

Thank you for your interest in contributing to the Refinio API and CLI packages!

## Getting Started

1. Fork the repository on GitHub
2. Clone your fork locally:
   ```bash
   git clone https://github.com/YOUR_USERNAME/refinio-packages.git
   cd refinio-packages
   ```
3. Install dependencies:
   ```bash
   npm install
   cd refinio.api && npm install
   cd ../refinio.cli && npm install
   ```

## Development Workflow

### 1. Create a Feature Branch

```bash
git checkout -b feature/your-feature-name
```

### 2. Make Your Changes

- Follow the existing code style
- Add tests for new functionality
- Update documentation as needed

### 3. Test Your Changes

```bash
# Run tests for both packages
npm run test:all

# Build both packages
npm run build:all

# Test the CLI locally
cd refinio.cli
npm link
refinio --help
```

### 4. Commit Your Changes

Use clear, descriptive commit messages:

```bash
git add .
git commit -m "feat: add new feature X"
```

Commit message format:
- `feat:` - New feature
- `fix:` - Bug fix
- `docs:` - Documentation changes
- `style:` - Code style changes (formatting, etc)
- `refactor:` - Code refactoring
- `test:` - Test additions or changes
- `chore:` - Build process or auxiliary tool changes

### 5. Push to Your Fork

```bash
git push origin feature/your-feature-name
```

### 6. Create a Pull Request

1. Go to the original repository on GitHub
2. Click "New Pull Request"
3. Select your fork and branch
4. Provide a clear description of your changes

## Code Style Guidelines

### TypeScript

- Use TypeScript for all new code
- Enable strict mode
- Provide type definitions for all exports
- Document complex types with JSDoc comments

### Formatting

- Use 2 spaces for indentation
- Use semicolons
- Use single quotes for strings
- Maximum line length: 100 characters

### Naming Conventions

- Classes: `PascalCase`
- Interfaces: `PascalCase` (prefix with `I` only if necessary)
- Functions/Methods: `camelCase`
- Constants: `UPPER_SNAKE_CASE`
- Files: `kebab-case.ts`

## Testing

### Unit Tests

- Write tests for all new functionality
- Place tests in `__tests__` directories or use `.test.ts` suffix
- Aim for >80% code coverage

### Integration Tests

- Test API server and CLI interaction
- Test with real ONE Instance (use temp directories)
- Test error conditions and edge cases

Example test:

```typescript
describe('ObjectHandler', () => {
  it('should create a new object', async () => {
    const handler = new ObjectHandler();
    await handler.initialize(mockInstance);
    
    const result = await handler.create({
      type: 'Person',
      data: { name: 'Test' }
    });
    
    expect(result.success).toBe(true);
    expect(result.id).toBeDefined();
  });
});
```

## Documentation

### Code Documentation

- Add JSDoc comments for public APIs
- Include parameter descriptions
- Provide usage examples

```typescript
/**
 * Creates a new ONE object
 * @param type - The object type (e.g., 'Person', 'Profile')
 * @param data - The object data
 * @returns The created object with ID and version
 * @example
 * const person = await create('Person', { name: 'Alice' });
 */
async create(type: string, data: any): Promise<CreateResult> {
  // Implementation
}
```

### README Updates

Update relevant README files when:
- Adding new features
- Changing APIs
- Modifying configuration options
- Adding new commands

## Architecture Guidelines

### Refinio API

- Keep handlers stateless when possible
- Use dependency injection for testability
- Follow ONE platform patterns
- Maintain Instance sovereignty

### Refinio CLI

- Keep commands focused and single-purpose
- Provide helpful error messages
- Support both JSON and human-readable output
- Handle network errors gracefully

## Security

- Never log sensitive information (keys, secrets)
- Validate all inputs
- Use proper authentication checks
- Follow ONE platform security patterns

## Questions?

If you have questions or need help:

1. Check existing issues on GitHub
2. Join the discussion in issues
3. Open a new issue for bugs or feature requests

## License

By contributing, you agree that your contributions will be licensed under the MIT License.