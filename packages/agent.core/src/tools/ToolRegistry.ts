/**
 * ToolRegistry
 *
 * Central registry for agent tools.
 * Provides registration, lookup, and execution of tools.
 */

import type {
  ToolDefinition,
  ToolExecutionContext,
  ToolExecutionResult,
  IToolRegistry
} from '../types/tool-types.js';

export class ToolRegistry implements IToolRegistry {
  private tools: Map<string, ToolDefinition> = new Map();

  constructor(initialTools?: ToolDefinition[]) {
    if (initialTools) {
      for (const tool of initialTools) {
        this.register(tool);
      }
    }
  }

  /**
   * Register a tool
   * Throws if tool with same name already exists
   */
  register(tool: ToolDefinition): void {
    if (this.tools.has(tool.name)) {
      throw new Error(`Tool '${tool.name}' is already registered`);
    }

    // Validate tool definition
    this.validateToolDefinition(tool);

    this.tools.set(tool.name, tool);
  }

  /**
   * Register multiple tools at once
   */
  registerAll(tools: ToolDefinition[]): void {
    for (const tool of tools) {
      this.register(tool);
    }
  }

  /**
   * Unregister a tool
   * Returns true if tool was found and removed
   */
  unregister(name: string): boolean {
    return this.tools.delete(name);
  }

  /**
   * Get tool by name
   */
  getTool(name: string): ToolDefinition | undefined {
    return this.tools.get(name);
  }

  /**
   * List all registered tools
   */
  listTools(): ToolDefinition[] {
    return Array.from(this.tools.values());
  }

  /**
   * Check if tool exists
   */
  hasTool(name: string): boolean {
    return this.tools.has(name);
  }

  /**
   * Execute a tool
   * Throws if tool not found or execution fails
   */
  async executeTool(
    name: string,
    params: Record<string, any>,
    context?: ToolExecutionContext
  ): Promise<ToolExecutionResult> {
    const tool = this.tools.get(name);
    if (!tool) {
      throw new Error(`Tool '${name}' not found`);
    }

    // Validate parameters against schema
    this.validateParameters(params, tool.inputSchema);

    try {
      // Execute tool with context
      const result = await tool.execute(params, context);

      // Ensure result has required fields
      if (result.success === undefined) {
        return {
          success: true,
          data: result,
          message: 'Tool executed successfully'
        };
      }

      return result;
    } catch (error) {
      // Tool execution failed - return error result
      return {
        success: false,
        error: (error as Error).message,
        message: `Tool '${name}' execution failed: ${(error as Error).message}`
      };
    }
  }

  /**
   * Get tool definitions formatted for LLM (MCP-style)
   */
  getToolDefinitionsForLLM(): any[] {
    return Array.from(this.tools.values()).map(tool => ({
      name: tool.name,
      description: tool.description,
      inputSchema: tool.inputSchema
    }));
  }

  /**
   * Clear all tools
   */
  clear(): void {
    this.tools.clear();
  }

  /**
   * Get tool count
   */
  get count(): number {
    return this.tools.size;
  }

  /**
   * Validate tool definition
   * Throws if invalid
   */
  private validateToolDefinition(tool: ToolDefinition): void {
    if (!tool.name || typeof tool.name !== 'string') {
      throw new Error('Tool name is required and must be a string');
    }

    if (!tool.description || typeof tool.description !== 'string') {
      throw new Error('Tool description is required and must be a string');
    }

    if (!tool.inputSchema || typeof tool.inputSchema !== 'object') {
      throw new Error('Tool inputSchema is required and must be an object');
    }

    if (tool.inputSchema.type !== 'object') {
      throw new Error('Tool inputSchema.type must be "object"');
    }

    if (!tool.execute || typeof tool.execute !== 'function') {
      throw new Error('Tool execute function is required');
    }
  }

  /**
   * Validate parameters against schema
   * Throws if validation fails
   */
  private validateParameters(
    params: Record<string, any>,
    schema: any
  ): void {
    // Check required parameters
    if (schema.required && Array.isArray(schema.required)) {
      for (const requiredParam of schema.required) {
        if (!(requiredParam in params)) {
          throw new Error(`Required parameter '${requiredParam}' is missing`);
        }
      }
    }

    // Basic type checking (not exhaustive - just prevent obvious errors)
    if (schema.properties) {
      for (const [key, value] of Object.entries(params)) {
        const paramSchema = schema.properties[key];
        if (paramSchema) {
          this.validateParameterType(key, value, paramSchema);
        }
      }
    }
  }

  /**
   * Validate individual parameter type
   */
  private validateParameterType(
    name: string,
    value: any,
    schema: any
  ): void {
    const actualType = Array.isArray(value) ? 'array' : typeof value;

    // Allow null/undefined for optional parameters
    if (value === null || value === undefined) {
      return;
    }

    // Basic type checking
    if (schema.type === 'string' && actualType !== 'string') {
      throw new Error(`Parameter '${name}' must be a string, got ${actualType}`);
    }

    if (schema.type === 'number' && actualType !== 'number') {
      throw new Error(`Parameter '${name}' must be a number, got ${actualType}`);
    }

    if (schema.type === 'boolean' && actualType !== 'boolean') {
      throw new Error(`Parameter '${name}' must be a boolean, got ${actualType}`);
    }

    if (schema.type === 'array' && !Array.isArray(value)) {
      throw new Error(`Parameter '${name}' must be an array, got ${actualType}`);
    }

    if (schema.type === 'object' && (actualType !== 'object' || Array.isArray(value))) {
      throw new Error(`Parameter '${name}' must be an object, got ${actualType}`);
    }
  }
}
