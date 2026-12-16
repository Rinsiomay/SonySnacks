// Pilih penerjemah pesan bot sesuai config.engine (lihat bot/config.js).
import { createAiServiceClient } from '../../clients/ai-service.js';
import { createGeminiProfileComposer, createProfileAnswerer } from '../knowledge/rag.js';
import { createLocalInterpreter } from './interpreter.js';
import { createGeminiToolChooser } from './llm.js';

export function createBotInterpreter({ prisma, config }) {
    if (config.engine === 'local') {
        const gemini = { apiKey: config.geminiApiKey, models: config.geminiModels, timeoutMs: config.llmTimeoutMs };
        return createLocalInterpreter({
            prisma,
            chooser: createGeminiToolChooser(gemini),
            profileAnswerer: createProfileAnswerer({ composer: createGeminiProfileComposer(gemini) }),
        });
    }
    return createAiServiceClient({
        baseURL: config.aiServiceUrl, timeout: config.aiTimeoutMs, internalKey: config.aiInternalKey,
    });
}
