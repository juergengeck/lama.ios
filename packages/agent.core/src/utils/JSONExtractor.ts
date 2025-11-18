/**
 * JSONExtractor
 *
 * Robust JSON extraction from LLM responses using brace-counting algorithm.
 * Extracted from lama.core/services/llm-manager.ts:740-804
 *
 * Handles:
 * - Nested objects and arrays
 * - Escaped quotes in strings
 * - Malformed/partial JSON
 * - JSON embedded in natural language text
 */

export class JSONExtractor {
  /**
   * Extract complete JSON object from text using brace counting.
   * Searches for "tool" key and extracts surrounding JSON object.
   *
   * More robust than regex - handles nested structures correctly.
   *
   * @param text - Text containing JSON (possibly with surrounding content)
   * @returns Extracted JSON string, or null if not found
   */
  static extractToolCallJSON(text: string): string | null {
    // Try to find JSON with "tool" and "parameters" keys
    const toolIndex = text.indexOf('"tool"');
    if (toolIndex === -1) return null;

    // Search backwards from "tool" to find the opening brace
    let startIdx = -1;
    for (let i = toolIndex - 1; i >= 0; i--) {
      const char = text[i];
      if (char === '{') {
        startIdx = i;
        break;
      }
      // Stop if we hit characters that can't be part of JSON structure
      if (char !== ' ' && char !== '\n' && char !== '\t' && char !== '\r' && char !== ',') {
        break;
      }
    }

    if (startIdx === -1) return null;

    // Count braces to find matching closing brace
    let depth = 0;
    let inString = false;
    let escape = false;

    for (let i = startIdx; i < text.length; i++) {
      const char = text[i];

      // Handle escape sequences in strings
      if (escape) {
        escape = false;
        continue;
      }

      if (char === '\\' && inString) {
        escape = true;
        continue;
      }

      // Track string boundaries (JSON strings use double quotes)
      if (char === '"' && !escape) {
        inString = !inString;
        continue;
      }

      // Only count braces outside of strings
      if (!inString) {
        if (char === '{') {
          depth++;
        } else if (char === '}') {
          depth--;
          // Found matching closing brace
          if (depth === 0) {
            return text.substring(startIdx, i + 1);
          }
        }
      }
    }

    return null;
  }

  /**
   * Extract any JSON object from text (not tool-specific).
   * Finds first balanced JSON object in text.
   *
   * @param text - Text containing JSON
   * @returns Extracted JSON string, or null if not found
   */
  static extractFirstJSON(text: string): string | null {
    const firstBrace = text.indexOf('{');
    if (firstBrace === -1) return null;

    let depth = 0;
    let inString = false;
    let escape = false;

    for (let i = firstBrace; i < text.length; i++) {
      const char = text[i];

      if (escape) {
        escape = false;
        continue;
      }

      if (char === '\\' && inString) {
        escape = true;
        continue;
      }

      if (char === '"' && !escape) {
        inString = !inString;
        continue;
      }

      if (!inString) {
        if (char === '{') {
          depth++;
        } else if (char === '}') {
          depth--;
          if (depth === 0) {
            return text.substring(firstBrace, i + 1);
          }
        }
      }
    }

    return null;
  }

  /**
   * Extract and parse JSON tool call from LLM response.
   * Tries both markdown-wrapped (```json) and plain JSON formats.
   *
   * @param text - LLM response text
   * @returns Parsed tool call object, or null if not found/invalid
   */
  static parseToolCall(text: string): { tool: string; parameters?: any } | null {
    // Try markdown-wrapped JSON first
    const markdownMatch = text.match(/```json\s*({[\s\S]*?})\s*```/);
    if (markdownMatch) {
      try {
        return JSON.parse(markdownMatch[1]);
      } catch (e) {
        // Fall through to brace counting
      }
    }

    // Try brace counting extraction
    const jsonStr = this.extractToolCallJSON(text);
    if (jsonStr) {
      try {
        return JSON.parse(jsonStr);
      } catch (e) {
        return null;
      }
    }

    return null;
  }

  /**
   * Extract JSON array from text using bracket counting.
   * Similar to object extraction but for arrays.
   *
   * @param text - Text containing JSON array
   * @returns Extracted JSON array string, or null if not found
   */
  static extractFirstArray(text: string): string | null {
    const firstBracket = text.indexOf('[');
    if (firstBracket === -1) return null;

    let depth = 0;
    let inString = false;
    let escape = false;

    for (let i = firstBracket; i < text.length; i++) {
      const char = text[i];

      if (escape) {
        escape = false;
        continue;
      }

      if (char === '\\' && inString) {
        escape = true;
        continue;
      }

      if (char === '"' && !escape) {
        inString = !inString;
        continue;
      }

      if (!inString) {
        if (char === '[') {
          depth++;
        } else if (char === ']') {
          depth--;
          if (depth === 0) {
            return text.substring(firstBracket, i + 1);
          }
        }
      }
    }

    return null;
  }
}
