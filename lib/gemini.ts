import { GoogleGenerativeAI, type GenerationConfig } from "@google/generative-ai";
import { CONFIG } from '@/lib/constants';
import { createAdminClient } from '@/lib/supabase/admin';

/**
 * Gemini client. Lazy: without an API key nothing calls Google (no failing
 * requests, no error spam) and the assistant uses its built-in search instead.
 *
 * Keys: GOOGLE_API_KEY, GOOGLE_API_KEY_2, GOOGLE_API_KEY_3 (GEMINI_API_KEY[_2] also accepted).
 * The concierge rotates to the next key when one is rate-limited, out of quota or invalid.
 * A key pasted into GEMINI_MODEL_VERSION / GEMINI_FALLBACK_MODEL by mistake is used as a
 * key (never sent as a model name) and the default models apply.
 */
// Google API keys: classic "AIza…" and the newer "AQ.…" format.
const KEY_PATTERN = 'AIza[0-9A-Za-z_-]{20,}|AQ\\.[0-9A-Za-z_.-]{20,}';
const LOOKS_LIKE_KEY = new RegExp(`^(?:${KEY_PATTERN})$`);
const KEY_ANYWHERE = new RegExp(KEY_PATTERN, 'g');
/** Blank out anything that looks like an API key (for logs). */
export const redactKeys = (text: string) => text.replace(KEY_ANYWHERE, '[redacted-key]');
const env = (name: string) => (process.env[name] ?? '').trim();
const KEY_VARS = ['GOOGLE_API_KEY', 'GOOGLE_API_KEY_2', 'GOOGLE_API_KEY_3', 'GEMINI_API_KEY', 'GEMINI_API_KEY_2'];
const MODEL_VARS = ['GEMINI_MODEL_VERSION', 'GEMINI_FALLBACK_MODEL'];
const misplacedKeyVars = MODEL_VARS.filter((n) => LOOKS_LIKE_KEY.test(env(n)));
const apiKeys = [...new Set([...KEY_VARS, ...misplacedKeyVars].map(env).filter((k) => k.length > 10 && k !== 'changeme'))];
if (misplacedKeyVars.length) {
    console.warn(`[AI] ${misplacedKeyVars.join(' and ')} contain(s) an API key, not a model name. Using it as a key; move it to GOOGLE_API_KEY / GOOGLE_API_KEY_2.`);
}

// Stale names from older setups (Gemini 1.x / "gemini-pro") no longer exist at Google.
const RETIRED_MODEL = /^gemini-(pro|1\.0|1\.5)/;
// Only real Gemini model names are sent to Google; anything else (a key, a typo) → default model.
const VALID_MODEL = /^gemini-[a-z0-9][a-z0-9.-]*$/;
const modelFrom = (name: string, fallback: string) => {
    const v = env(name).replace(/^models\//, '').toLowerCase();
    if (!v) return fallback;
    if (LOOKS_LIKE_KEY.test(env(name)) || !VALID_MODEL.test(v) || RETIRED_MODEL.test(v)) {
        if (!LOOKS_LIKE_KEY.test(env(name))) console.warn(`[AI] ${name} is not a Gemini model name; using ${fallback}.`);
        return fallback;
    }
    return v;
};
export const GEMINI_MODEL_VERSION = modelFrom('GEMINI_MODEL_VERSION', CONFIG.GEMINI_DEFAULT_MODEL);
export const GEMINI_FALLBACK_MODEL = modelFrom('GEMINI_FALLBACK_MODEL', CONFIG.GEMINI_FALLBACK_MODEL);
export const AI_TEMPERATURE = parseFloat(process.env.AI_TEMPERATURE || '0.7');
export const AI_MAX_TOKENS = parseInt(process.env.AI_MAX_TOKENS || '2048', 10);
export const AI_TOP_P = parseFloat(process.env.AI_TOP_P || '0.9');
export const AI_TOP_K = parseInt(process.env.AI_TOP_K || '40', 10);

export function isAIConfigured(): boolean {
    return apiKeys.length > 0;
}

/** How many usable API keys are configured (values are never exposed). */
export function aiKeyCount(): number {
    return apiKeys.length;
}

const clients = new Map<number, GoogleGenerativeAI>();

/** Model with the given settings (defaults from env), using key #keyIndex. Throws if AI isn't configured. */
export const getModel = (overrides: Partial<GenerationConfig> & Record<string, unknown> = {}, systemInstruction?: string, modelName: string = GEMINI_MODEL_VERSION, keyIndex = 0) => {
    if (!isAIConfigured()) throw new Error('AI is not configured (GOOGLE_API_KEY missing)');
    const i = Math.abs(keyIndex) % apiKeys.length;
    let client = clients.get(i);
    if (!client) { client = new GoogleGenerativeAI(apiKeys[i]); clients.set(i, client); }
    return client.getGenerativeModel({
        model: modelName,
        systemInstruction,
        generationConfig: {
            temperature: AI_TEMPERATURE,
            maxOutputTokens: AI_MAX_TOKENS,
            topP: AI_TOP_P,
            topK: AI_TOP_K,
            ...overrides,
        } as GenerationConfig,
    });
};

interface AIRequestLogOptions {
    inputTokens?: number | null;
    outputTokens?: number | null;
    totalTokens?: number | null;
    fallbackUsed?: boolean;
    metadata?: Record<string, unknown>;
}

// Logging utility for AI operations
export async function logAIRequest(
    prompt: string,
    modelVersion: string,
    success: boolean,
    error?: Error,
    options: AIRequestLogOptions = {}
) {
    const timestamp = new Date().toISOString();
    modelVersion = redactKeys(modelVersion);
    const errorMessage = error ? redactKeys(error.message) : null;
    const logEntry = {
        timestamp,
        modelVersion,
        promptLength: prompt.length,
        success,
        error: errorMessage,
        inputTokens: options.inputTokens ?? null,
        outputTokens: options.outputTokens ?? null,
        totalTokens: options.totalTokens ?? null,
        fallbackUsed: options.fallbackUsed ?? false,
    };

    if (success) {
        console.log(`[${timestamp}] AI Request - Model: ${modelVersion}, Prompt Length: ${prompt.length}, Status: SUCCESS`);
    } else {
        console.error(`[${timestamp}] AI Request - Model: ${modelVersion}, Prompt Length: ${prompt.length}, Status: FAILED - ${errorMessage}`);
    }

    try {
        const supabase = createAdminClient() as any;
        const { error: insertError } = await supabase.from('ai_logs').insert({
            model_version: modelVersion,
            prompt_length: prompt.length,
            success,
            input_tokens: options.inputTokens ?? null,
            output_tokens: options.outputTokens ?? null,
            total_tokens: options.totalTokens ?? null,
            fallback_used: options.fallbackUsed ?? false,
            error_message: errorMessage,
            metadata: options.metadata ?? null,
        });

        if (insertError) {
            console.error('[AI] Failed to persist AI log:', insertError);
        }
    } catch (logError) {
        console.error('[AI] Failed to write AI log:', logError);
    }

    return logEntry;
}
