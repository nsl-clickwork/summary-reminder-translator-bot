require('dotenv').config();
const OpenAI = require('openai');

let openai = null;
const MODELS = [
    process.env.AI_MODEL_NAME || 'openai/gpt-oss-120b',
    'openai/gpt-oss-20b',
    'qwen/qwen3.8-27b',
    'groq/compound-mini'
];

function getOpenAI() {
    if (!openai) {
        if (!process.env.AI_API_KEY) {
            console.warn('⚠️ AI_API_KEY is missing! AI features will fail if triggered.');
        }
        openai = new OpenAI({
            apiKey: process.env.AI_API_KEY || 'placeholder_to_avoid_crash',
            baseURL: process.env.AI_BASE_URL, 
        });
    }
    return openai;
}

const sleep = (ms) => new Promise(resolve => setTimeout(resolve, ms));

// gpt-oss models think before they answer, and the thinking counts towards max_tokens.
// With a small limit the answer comes back empty or cut, still with HTTP 200.
const MAX_TOKENS = 2048;

// Asks the models one after the other until one gives a complete answer.
// Returns the longest cut answer if none is complete, or '' if there is none.
async function askModels(messages, temperature, pauseMs) {
    const ai = getOpenAI();
    let longestCut = '';

    for (let i = 0; i < MODELS.length; i++) {
        const model = MODELS[i];
        try {
            const response = await ai.chat.completions.create({
                model,
                messages,
                temperature,
                max_tokens: MAX_TOKENS,
                ...(model.includes('gpt-oss') ? { reasoning_effort: 'low' } : {})
            });

            const choice = response?.choices?.[0];
            const content = (choice?.message?.content || '').trim();
            if (content && choice.finish_reason !== 'length') return content;

            if (content.length > longestCut.length) longestCut = content;
            console.warn(`[AI Engine] Model ${model} gave ${content ? 'a cut' : 'an empty'} answer (finish_reason: ${choice?.finish_reason}). Trying fallback...`);
        } catch (error) {
            console.warn(`[AI Engine] Model ${model} failed (${error.status || error.message}). Trying fallback...`);
        }
        // Brief pause before the next model to respect rate limits
        if (i < MODELS.length - 1) await sleep(pauseMs);
    }

    return longestCut;
}

async function summarizeText(text) {
    if (!text || text.trim() === '') return '';

    // Truncate text to avoid token limits (keep the most recent 14,000 characters)
    let cleanedText = text;
    if (cleanedText.length > 14000) {
        cleanedText = '...[older messages truncated for brevity]...\n' + cleanedText.slice(cleanedText.length - 14000);
    }

    const summary = await askModels([
        { role: 'system', content: 'You are an Executive Assistant. Summarize the given chat logs concisely in English with Key Decisions and Action Items.' },
        { role: 'user', content: cleanedText }
    ], 0.3, 2000);
    if (summary) return summary;

    console.error('[AI Engine] All AI models failed to summarize.');
    return '*Không có cập nhật kinh doanh đáng chú ý hoặc AI đang tạm thời đạt giới hạn tần suất.*';
}

async function translateText(text, targetLang) {
    if (!text || text.trim() === '') return '';

    const translation = await askModels([
        {
            role: 'system',
            content: `You are a professional translator for a corporate environment. Translate the given text to ${targetLang}. Preserve the original tone and formatting. Do not add any conversational text, just output the translation.`
        },
        { role: 'user', content: text }
    ], 0.1, 1500);
    if (translation) return translation;

    throw new Error('All AI models failed during translation.');
}

module.exports = {
    summarizeText,
    translateText
};
