export const CONFIG = {
    COMMISSION_RATE: 0.10, // 10%
    // Free-tier Flash-Lite models only (fast, cheap); override with GEMINI_MODEL_VERSION / GEMINI_FALLBACK_MODEL.
    GEMINI_DEFAULT_MODEL: 'gemini-flash-lite-latest',
    // Used when the main model is overloaded, rate-limited, slow or unavailable.
    GEMINI_FALLBACK_MODEL: 'gemini-3.1-flash-lite',
    SUPPORTED_CURRENCIES: ['ETB'],

    // Add other constants as needed
    DATE_FORMAT: 'MMM dd, yyyy',
    TIME_FORMAT: 'hh:mm a',
};

export const DEFAULT_SERVICE_IMAGE = 'https://images.unsplash.com/photo-1661956602116-aa6865609028?ixlib=rb-4.0.3&ixid=M3wxMjA3fDF8MHxwaG90by1wYWdlfHx8fGVufDB8fHx8fA%3D%3D&auto=format&fit=crop&w=800&q=80';
