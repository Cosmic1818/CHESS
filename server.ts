import 'dotenv/config';
import express from 'express';
import path from 'path';
import fs from 'fs';
import { fileURLToPath } from 'url';
import { GoogleGenAI, ThinkingLevel } from '@google/genai';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3000);
const isProduction = process.env.NODE_ENV === 'production';

interface CoachRequestBody {
  fen?: string;
  sideToMove?: string;
  evalText?: string;
  bestLineSan?: string;
  secondLineSan?: string;
  lastMoveSan?: string;
  lastMoveGrade?: string;
  openingName?: string;
  tacticalNotes?: string[];
  sanHistory?: string;
}

function createGeminiClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    return null;
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '64kb' }));

  // Ensure Stockfish WASM files always carry the proper MIME type
  app.use('/engine', (req, res, next) => {
    if (req.path.endsWith('.wasm')) {
      res.setHeader('Content-Type', 'application/wasm');
    } else if (req.path.endsWith('.js')) {
      res.setHeader('Content-Type', 'application/javascript; charset=utf-8');
    }
    res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
    next();
  });

  // Server-side Gemini GM Coach explanation endpoint
  app.post('/api/gm-coach', async (req, res) => {
    const body = (req.body || {}) as CoachRequestBody;
    const fen = typeof body.fen === 'string' ? body.fen.trim() : '';

    if (!fen || fen.length > 120) {
      res.status(400).json({ error: 'A valid FEN position is required.' });
      return;
    }

    const ai = createGeminiClient();
    if (!ai) {
      res.status(503).json({
        error:
          'GM Coach AI requires a GEMINI_API_KEY configured in Settings > Secrets. Local Stockfish 19 tactical coaching remains fully active.',
      });
      return;
    }

    const promptParts = [
      `Position FEN: ${fen}`,
      `Side to move: ${body.sideToMove || 'White'}`,
      body.openingName ? `Opening: ${body.openingName}` : null,
      body.evalText ? `Stockfish 19 Evaluation: ${body.evalText}` : null,
      body.lastMoveSan
        ? `Last move played: ${body.lastMoveSan} (${body.lastMoveGrade || 'Evaluated'})`
        : null,
      body.bestLineSan ? `Stockfish Top PV Line: ${body.bestLineSan}` : null,
      body.secondLineSan ? `Alternative PV Line: ${body.secondLineSan}` : null,
      Array.isArray(body.tacticalNotes) && body.tacticalNotes.length > 0
        ? `Observed board features: ${body.tacticalNotes.join('; ')}`
        : null,
      body.sanHistory ? `Recent moves: ${body.sanHistory.slice(-260)}` : null,
    ].filter(Boolean);

    try {
      const response = await ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: `Explain the concrete positional and tactical plan behind Stockfish's top continuation in this position:\n\n${promptParts.join('\n')}`,
        config: {
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
          systemInstruction:
            'You are a warm, crystal-clear chess coach explaining the current board to an everyday player. ' +
            'Write 2 to 3 short, easy-to-understand sentences (60-90 words max). ' +
            'Always name pieces in plain English alongside the square (for example, "move your Knight to f3" instead of raw notation like "Nf3"). ' +
            'Explain: 1) What the main danger or opportunity on the board is right now, and 2) The single simplest goal to aim for on the next move. ' +
            'Never use technical jargon like centipawns, CPL, tempo, or markdown bullet points.',
        },
      });

      const explanation = (response.text || '').trim();
      if (!explanation) {
        res.status(502).json({ error: 'GM Coach returned an empty explanation. Please try again.' });
        return;
      }

      res.json({ explanation });
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : 'Unable to reach Gemini GM Coach.';
      const status =
        message.includes('429') || message.includes('RESOURCE_EXHAUSTED')
          ? 429
          : message.includes('403') || message.includes('400') || message.includes('API_KEY')
            ? 403
            : 502;
      res.status(status).json({ error: message });
    }
  });

  if (!isProduction) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (req, res, next) => {
      if (req.path.startsWith('/api/')) {
        next();
        return;
      }
      const indexHtml = path.join(distPath, 'index.html');
      if (fs.existsSync(indexHtml)) {
        res.sendFile(indexHtml);
      } else {
        res.status(404).send('Build output not found. Run npm run build first.');
      }
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`[Grandmaster Mentor] Server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('[Grandmaster Mentor] Fatal startup error:', err);
  process.exit(1);
});
