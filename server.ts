import 'dotenv/config';
import express from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { GoogleGenAI, ThinkingLevel } from '@google/genai';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3000);
const IS_PROD = process.env.NODE_ENV === 'production';

type VoiceLanguage = 'my' | 'en';
type VoiceGender = 'female' | 'male';
type RecapTone = 'recap' | 'emotional' | 'suspense' | 'casual';

interface VoiceProfile {
  id: string;
  language: VoiceLanguage;
  gender: VoiceGender;
  voiceName: 'Kore' | 'Zephyr' | 'Fenrir' | 'Charon' | 'Puck';
  baseStyle: string;
}

const VOICE_PROFILES: Record<string, VoiceProfile> = {
  // Burmese Female voices
  'my-female-warm': {
    id: 'my-female-warm',
    language: 'my',
    gender: 'female',
    voiceName: 'Kore',
    baseStyle:
      'Natural Burmese female movie-recap narrator with a clear, crisp, engaging storytelling voice and smooth phrasing',
  },
  'my-female-dramatic': {
    id: 'my-female-dramatic',
    language: 'my',
    gender: 'female',
    voiceName: 'Zephyr',
    baseStyle:
      'Expressive Burmese female cinematic movie-recap storyteller with warm emotional emphasis and lively rhythm',
  },
  // Burmese Male voices
  'my-male-deep': {
    id: 'my-male-deep',
    language: 'my',
    gender: 'male',
    voiceName: 'Fenrir',
    baseStyle:
      'Deep, resonant Burmese male movie-recap narrator with confident cinematic authority and clear diction',
  },
  'my-male-calm': {
    id: 'my-male-calm',
    language: 'my',
    gender: 'male',
    voiceName: 'Charon',
    baseStyle:
      'Smooth, calm Burmese male movie-recap storyteller with warm baritone tone and steady pacing',
  },
  'my-male-lively': {
    id: 'my-male-lively',
    language: 'my',
    gender: 'male',
    voiceName: 'Puck',
    baseStyle:
      'Energetic, fast-paced Burmese male TikTok and YouTube movie-recap narrator with upbeat punchy delivery',
  },
  // English Female voices
  'en-female-recap': {
    id: 'en-female-recap',
    language: 'en',
    gender: 'female',
    voiceName: 'Kore',
    baseStyle:
      'Crisp, engaging English female movie-recap narrator with clear cinematic pacing and natural inflection',
  },
  'en-female-cinematic': {
    id: 'en-female-cinematic',
    language: 'en',
    gender: 'female',
    voiceName: 'Zephyr',
    baseStyle:
      'Warm, expressive English female documentary and movie-recap storyteller with emotive cadence',
  },
  // English Male voices
  'en-male-recap': {
    id: 'en-male-recap',
    language: 'en',
    gender: 'male',
    voiceName: 'Fenrir',
    baseStyle:
      'Deep, authoritative English male movie-recap narrator with dramatic trailer-style presence',
  },
  'en-male-narrator': {
    id: 'en-male-narrator',
    language: 'en',
    gender: 'male',
    voiceName: 'Charon',
    baseStyle:
      'Smooth, composed English male film-recap narrator with clear conversational flow',
  },
  'en-male-energetic': {
    id: 'en-male-energetic',
    language: 'en',
    gender: 'male',
    voiceName: 'Puck',
    baseStyle:
      'Fast-paced, energetic English male short-form movie-recap narrator with sharp hooks',
  },
};

const TONE_DIRECTIONS: Record<RecapTone, string> = {
  recap: 'Classic Movie Recap pacing: punchy opening hook, clear narrative flow, steady engaging rhythm',
  emotional: 'Warm, heartfelt emotional storytelling with gentle pauses and sincere warmth',
  suspense: 'Dramatic suspenseful cinema narration with heightened tension and crisp emphasis',
  casual: 'Friendly, natural conversational voiceover like sharing a favorite story with a friend',
};

function createGeminiClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || !apiKey.trim()) {
    return null;
  }
  return new GoogleGenAI({
    apiKey: apiKey.trim(),
    apiVersion: 'v1beta',
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

function estimateWavDurationSec(wavBuffer: Buffer): number {
  if (wavBuffer.length < 44) return 0;
  // Standard RIFF WAV header: byteRate is uint32LE at byte offset 28, data size at offset 40 (or scan for 'data' chunk)
  const riff = wavBuffer.toString('ascii', 0, 4);
  const wave = wavBuffer.toString('ascii', 8, 12);
  if (riff !== 'RIFF' || wave !== 'WAVE') return 0;

  const byteRate = wavBuffer.readUInt32LE(28);
  if (byteRate <= 0) return 0;

  // Locate the 'data' subchunk safely
  let offset = 12;
  while (offset + 8 <= wavBuffer.length) {
    const chunkId = wavBuffer.toString('ascii', offset, offset + 4);
    const chunkSize = wavBuffer.readUInt32LE(offset + 4);
    if (chunkId === 'data') {
      const actualBytes = Math.min(chunkSize, wavBuffer.length - (offset + 8));
      return actualBytes / byteRate;
    }
    offset += 8 + chunkSize + (chunkSize % 2);
  }

  return (wavBuffer.length - 44) / byteRate;
}

function formatApiError(err: unknown): { status: number; message: string } {
  let raw = err instanceof Error ? err.message : String(err);
  try {
    const parsed = JSON.parse(raw) as { error?: { message?: string } };
    if (parsed?.error?.message) {
      raw = parsed.error.message;
    }
  } catch {
    // Keep raw string when not JSON
  }
  if (raw.includes('API_KEY_INVALID') || raw.includes('PERMISSION_DENIED') || raw.includes('403')) {
    return {
      status: 403,
      message: 'API key is invalid or unauthorized. Please verify GEMINI_API_KEY in Settings > Secrets.',
    };
  }
  if (raw.includes('RESOURCE_EXHAUSTED') || raw.includes('429')) {
    return {
      status: 429,
      message: 'Rate limit reached. Please wait a few seconds and try again.',
    };
  }
  return {
    status: 500,
    message: raw || 'Voice generation failed. Please try again.',
  };
}

async function callWithRetry<T>(fn: () => Promise<T>, maxRetries = 2): Promise<T> {
  let lastErr: unknown;
  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    try {
      return await fn();
    } catch (err) {
      lastErr = err;
      const msg = err instanceof Error ? err.message : String(err);
      const isTransient =
        msg.includes('503') ||
        msg.includes('UNAVAILABLE') ||
        msg.includes('high demand') ||
        msg.includes('overloaded');
      if (!isTransient || attempt === maxRetries) {
        throw err;
      }
      await new Promise((r) => setTimeout(r, 600 * (attempt + 1)));
    }
  }
  throw lastErr;
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '2mb' }));

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true });
  });

  // Auto-write a Movie Recap script timed to the exact video duration
  app.post('/api/voiceover/generate-script', async (req, res) => {
    const ai = createGeminiClient();
    if (!ai) {
      res.status(503).json({
        error: 'GEMINI_API_KEY is not configured. Please check Settings > Secrets.',
      });
      return;
    }

    const body = req.body as {
      voiceLanguage?: VoiceLanguage;
      tone?: RecapTone;
      videoDurationSec?: number;
      title?: string;
      captions?: string[];
      storyHint?: string;
    };

    const voiceLanguage: VoiceLanguage = body.voiceLanguage === 'en' ? 'en' : 'my';
    const tone: RecapTone =
      body.tone && body.tone in TONE_DIRECTIONS ? body.tone : 'recap';
    const durationSec = Math.max(3, Math.min(180, Number(body.videoDurationSec) || 10));
    const title = typeof body.title === 'string' ? body.title.trim().slice(0, 120) : '';
    const storyHint =
      typeof body.storyHint === 'string' ? body.storyHint.trim().slice(0, 400) : '';
    const captions = Array.isArray(body.captions)
      ? body.captions
          .filter((c): c is string => typeof c === 'string' && c.trim().length > 0)
          .slice(0, 20)
      : [];

    // Approximate natural speaking word/syllable budget for the video duration
    const targetEnglishWords = Math.max(10, Math.round(durationSec * 2.5));
    const targetBurmeseSentences = Math.max(2, Math.round(durationSec / 3.2));

    const prompt =
      voiceLanguage === 'my'
        ? `Write a natural, spoken Myanmar (Burmese) Movie Recap style voiceover script for a short video that is exactly ${durationSec.toFixed(1)} seconds long.
Tone: ${TONE_DIRECTIONS[tone]}.
Video title: ${title || 'အမှတ်တရ ဗီဒီယို'}.
Scene notes / captions: ${captions.length > 0 ? captions.join(' | ') : 'Short photo memory sequence'}.
Extra user story hint: ${storyHint || 'None'}.
Rules:
- Write ONLY the spoken Burmese narration text (no timestamps, no brackets, no stage directions, no markdown, no speaker labels).
- Keep it concise so a narrator speaking naturally finishes in about ${durationSec.toFixed(1)} seconds (around ${targetBurmeseSentences} smooth, punchy Burmese sentences).
- Use natural spoken Myanmar movie-recap phrasing ("ဒီနေ့မှာတော့...", "တကယ်တမ်းကြည့်လိုက်တော့...", etc.) that sounds vivid and human when read aloud.`
        : `Write a natural, spoken English Movie Recap style voiceover script for a short video that is exactly ${durationSec.toFixed(1)} seconds long.
Tone: ${TONE_DIRECTIONS[tone]}.
Video title: ${title || 'Our Sweet Moments'}.
Scene notes / captions: ${captions.length > 0 ? captions.join(' | ') : 'Short photo memory sequence'}.
Extra user story hint: ${storyHint || 'None'}.
Rules:
- Output ONLY the spoken English narration text (no timestamps, no brackets, no markdown, no speaker labels).
- Target approximately ${targetEnglishWords} words so a narrator finishes right around ${durationSec.toFixed(1)} seconds at a natural movie-recap pace.
- Start with an engaging movie-recap hook and wrap up smoothly at the end.`;

    try {
      const response = await callWithRetry(() =>
        ai.models.generateContent({
          model: 'gemini-4-hydrogen',
          contents: prompt,
          config: {
            thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
            systemInstruction:
              'You are an expert short-form Movie Recap scriptwriter fluent in natural spoken Myanmar (Burmese) and English. Always return clean narration text ready to be spoken directly by a voice actor.',
          },
        })
      );

      const script = (response.text ?? '').trim();
      if (!script) {
        res.status(502).json({ error: 'No script returned. Please try again.' });
        return;
      }

      res.json({ script });
    } catch (err) {
      const formatted = formatApiError(err);
      res.status(formatted.status).json({ error: formatted.message });
    }
  });

  // Synthesize Movie Recap TTS audio using gemini-3.8-flash-lite-tts
  app.post('/api/voiceover/tts', async (req, res) => {
    const ai = createGeminiClient();
    if (!ai) {
      res.status(503).json({
        error: 'GEMINI_API_KEY is not configured. Please check Settings > Secrets.',
      });
      return;
    }

    const body = req.body as {
      text?: string;
      voiceId?: string;
      tone?: RecapTone;
      targetDurationSec?: number;
    };

    const text = typeof body.text === 'string' ? body.text.trim() : '';
    if (!text) {
      res.status(400).json({ error: 'Please enter narration text first.' });
      return;
    }
    if (text.length > 2500) {
      res.status(400).json({ error: 'Narration text is too long (max 2,500 characters).' });
      return;
    }

    const profile =
      (body.voiceId && VOICE_PROFILES[body.voiceId]) || VOICE_PROFILES['my-female-warm'];
    const tone: RecapTone =
      body.tone && body.tone in TONE_DIRECTIONS ? body.tone : 'recap';
    const targetDuration = Number(body.targetDurationSec);
    const pacingHint =
      Number.isFinite(targetDuration) && targetDuration > 0
        ? ` Pace the narration naturally for a ${targetDuration.toFixed(1)}-second video.`
        : '';

    const langDirective =
      profile.language === 'my'
        ? 'Speak in clear, natural Myanmar (Burmese) pronunciation.'
        : 'Speak in clear, natural English pronunciation.';

    const styleDirective = `${profile.baseStyle}. ${TONE_DIRECTIONS[tone]}. ${langDirective}${pacingHint}`;

    try {
      const response = await callWithRetry(() =>
        ai.models.generateContent({
          model: 'gemini-3.8-flash-lite-tts',
          contents: [
            {
              role: 'user',
              parts: [
                {
                  text,
                  speechMetadata: {
                    style: styleDirective,
                  },
                },
              ],
            },
          ],
          config: {
            responseModalities: ['AUDIO'],
            speechConfig: {
              voiceConfig: {
                prebuiltVoiceConfig: {
                  voiceName: profile.voiceName,
                },
              },
            },
          },
        })
      );

      const part = response.candidates?.[0]?.content?.parts?.find((p) => p.inlineData?.data);
      const base64Audio = part?.inlineData?.data;
      const mimeType = part?.inlineData?.mimeType || 'audio/wav';

      if (!base64Audio) {
        res.status(502).json({
          error: 'Audio could not be generated for this text. Please adjust the script and try again.',
        });
        return;
      }

      const wavBuffer = Buffer.from(base64Audio, 'base64');
      const durationSec = estimateWavDurationSec(wavBuffer);

      res.json({
        audioBase64: base64Audio,
        mimeType,
        durationSec,
        voiceId: profile.id,
      });
    } catch (err) {
      const formatted = formatApiError(err);
      res.status(formatted.status).json({ error: formatted.message });
    }
  });

  if (!IS_PROD) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      const indexPath = path.join(distDir, 'index.html');
      if (fs.existsSync(indexPath)) {
        res.sendFile(indexPath);
      } else {
        res.status(404).send('Build output not found.');
      }
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`MomoReel server listening on http://0.0.0.0:${PORT}`);
  });
}

void startServer();
