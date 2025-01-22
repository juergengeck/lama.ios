/**
 * Digionko-specific data types
 * 
 * UI-specific types and tracking for the digionko app.
 * Note: Core questionnaire functionality uses one.models types directly.
 */

// UI state tracking
export interface DigionkoFormProgress {
    $type$: 'DigionkoFormProgress';
    questionnaireUrl: string;
    currentQuestionIndex: number;
    totalQuestions: number;
    startedAt: number;
    lastUpdatedAt: number;
}

export interface DigionkoValidationError {
    $type$: 'DigionkoValidationError';
    questionId: string;
    message: string;
    code: string;
    timestamp: number;
}

export interface DigionkoUserInteraction {
    $type$: 'DigionkoUserInteraction';
    type: 'view' | 'input' | 'navigation' | 'error';
    questionnaireUrl?: string;
    questionId?: string;
    details?: Record<string, unknown>;
    timestamp: number;
}

// Factory functions
export function createFormProgress(questionnaireUrl: string, totalQuestions: number): DigionkoFormProgress {
    const now = Date.now();
    return {
        $type$: 'DigionkoFormProgress',
        questionnaireUrl,
        currentQuestionIndex: 0,
        totalQuestions,
        startedAt: now,
        lastUpdatedAt: now
    };
}

export function createValidationError(questionId: string, message: string, code: string): DigionkoValidationError {
    return {
        $type$: 'DigionkoValidationError',
        questionId,
        message,
        code,
        timestamp: Date.now()
    };
}

export function createUserInteraction(type: DigionkoUserInteraction['type'], details?: DigionkoUserInteraction['details']): DigionkoUserInteraction {
    return {
        $type$: 'DigionkoUserInteraction',
        type,
        ...details && { details },
        timestamp: Date.now()
    };
}

// Type guards
export function isFormProgress(value: unknown): value is DigionkoFormProgress {
    return typeof value === 'object' && value !== null && '$type$' in value && value.$type$ === 'DigionkoFormProgress';
}

export function isValidationError(value: unknown): value is DigionkoValidationError {
    return typeof value === 'object' && value !== null && '$type$' in value && value.$type$ === 'DigionkoValidationError';
}

export function isUserInteraction(value: unknown): value is DigionkoUserInteraction {
    return typeof value === 'object' && value !== null && '$type$' in value && value.$type$ === 'DigionkoUserInteraction';
}

export default {};