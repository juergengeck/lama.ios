export abstract class BaseProvider {
    protected validateBaseConfig(configToValidate: any): boolean {
        console.log('[BaseProvider] Validating base config:', configToValidate);

        if (!configToValidate) {
            console.error('[BaseProvider] No config provided');
            return false;
        }

        // Check for required fields
        if (!configToValidate.llmName) {
            console.error('[BaseProvider] Missing required field: llmName');
            return false;
        }

        console.log('[BaseProvider] Base config validation successful');
        return true;
    }
} 