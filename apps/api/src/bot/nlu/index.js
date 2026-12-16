// Pilih penerjemah pesan bot sesuai config.engine (lihat bot/config.js).
import { createAiServiceClient } from '../../clients/ai-service.js';
import { createGeminiProfileComposer, createProfileAnswerer } from '../knowledge/rag.js';
import { createLocalInterpreter } from './interpreter.js';
import { createGeminiToolChooser } from './llm.js';

export function createBotInterpreter({ prisma, config }) {
    if (config.engine === 'local') {
        const gemini = { apiKey: config.geminiApiKey, models: config.geminiModels, timeoutMs: config.llmTimeoutMs };
        // Pencarian vektor RAG di ai-service (embedding Gemini + FAISS). Tanpa kunci internal, atau BOT_RAG_VECTOR=0,
        // RAG memakai pencarian kata kunci saja.
        const aiService = config.ragVector && config.aiInternalKey
            ? createAiServiceClient({ baseURL: config.aiServiceUrl, timeout: config.aiTimeoutMs, internalKey: config.aiInternalKey })
            : null;
        return createLocalInterpreter({
            prisma,
            chooser: createGeminiToolChooser(gemini),
            profileAnswerer: createProfileAnswerer({
                composer: createGeminiProfileComposer(gemini),
                vectorSearch: aiService && { search: async (input) => (await aiService.profileSearch(input)).hits },
            }),
        });
    }
    return createAiServiceClient({
        baseURL: config.aiServiceUrl, timeout: config.aiTimeoutMs, internalKey: config.aiInternalKey,
    });
}
