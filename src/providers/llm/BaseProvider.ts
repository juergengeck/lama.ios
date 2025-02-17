export abstract class BaseProvider {
    protected validateBaseConfig(configToValidate: any): boolean {
        console.log('[BaseProvider] Validating base config:', configToValidate);

        if (!configToValidate) {
            console.error('[BaseProvider] No config provided');
            return false;
        }

        // Check for required fields
        const requiredFields = ['name', 'model'];
        for (const field of requiredFields) {
            if (!configToValidate[field]) {
                console.error(`[BaseProvider] Missing required field: ${field}`);
                return false;
            }
        }

        console.log('[BaseProvider] Base config validation successful');
        return true;
    }
} 