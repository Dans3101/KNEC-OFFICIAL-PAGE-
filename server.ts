import express from 'express';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { createServer as createViteServer } from 'vite';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

interface CandidateSubmission {
  id: string;
  fullName: string;
  indexNumber: string;
  schoolName: string;
  subjects: Array<{ id: string; code: string; name: string; grade: string; points: number }>;
  meanGrade: string;
  meanPoints: number;
  totalPoints: number;
  timestamp: string;
  isEdited: boolean;
  editCount: number;
}

const DATA_FILE = path.resolve(__dirname, 'submissions.json');
const CONFIG_FILE = path.resolve(__dirname, 'telegram-config.json');

let submissions: CandidateSubmission[] = [];
let telegramConfig = { botToken: '', appUrl: '' };

try {
  if (fs.existsSync(DATA_FILE)) {
    const data = fs.readFileSync(DATA_FILE, 'utf-8');
    submissions = JSON.parse(data);
  }
} catch (err) {
  console.error('Error loading submissions storage:', err);
}

try {
  if (fs.existsSync(CONFIG_FILE)) {
    const data = fs.readFileSync(CONFIG_FILE, 'utf-8');
    telegramConfig = JSON.parse(data);
  }
} catch (err) {
  console.error('Error loading telegram config:', err);
}

function saveSubmissions() {
  try {
    fs.writeFileSync(DATA_FILE, JSON.stringify(submissions, null, 2), 'utf-8');
  } catch (err) {
    console.error('Error saving submissions storage:', err);
  }
}

function saveTelegramConfig() {
  try {
    fs.writeFileSync(CONFIG_FILE, JSON.stringify(telegramConfig, null, 2), 'utf-8');
  } catch (err) {
    console.error('Error saving telegram config:', err);
  }
}

// Telegram Bot Polling service (1 second interval)
let botPollingInterval: NodeJS.Timeout | null = null;
let lastUpdateId = 0;
let botStatus = { active: false, username: '', error: '' };

async function startTelegramBotPolling(token: string, appUrl: string) {
  if (!token) return;
  stopTelegramBotPolling();

  telegramConfig.botToken = token;
  telegramConfig.appUrl = appUrl;
  saveTelegramConfig();

  try {
    const meRes = await fetch(`https://api.telegram.org/bot${token}/getMe`);
    const meData = await meRes.json() as { ok: boolean; result?: { username?: string }; description?: string };
    if (!meData.ok) {
      botStatus = { active: false, username: '', error: meData.description || 'Invalid Bot Token' };
      return;
    }
    botStatus = { active: true, username: meData.result?.username || 'KCSEResultsBot', error: '' };
  } catch (err: unknown) {
    const errorMessage = err instanceof Error ? err.message : String(err);
    botStatus = { active: false, username: '', error: errorMessage };
    return;
  }

  botPollingInterval = setInterval(async () => {
    try {
      const res = await fetch(`https://api.telegram.org/bot${token}/getUpdates?offset=${lastUpdateId + 1}&timeout=1`);
      const data = await res.json() as { ok: boolean; result?: Array<{ update_id: number; message?: { chat: { id: number }; text?: string; from?: { first_name?: string } } }> };
      if (!data.ok || !data.result) return;

      for (const update of data.result) {
        lastUpdateId = update.update_id;
        if (!update.message || !update.message.chat) continue;

        const chatId = update.message.chat.id;
        const text = (update.message.text || '').trim();
        const firstName = update.message.from?.first_name || 'Candidate';

        // User-friendly instant response with direct web app button
        const responseText = `🎓 *KENYA NATIONAL EXAMINATIONS COUNCIL*\n` +
          `🇰🇪 *2026 KCSE Provisional Results Portal*\n\n` +
          `Hello *${firstName}*! Tap the secure button below to launch the results portal instantly, verify candidate index numbers, and view official grade slips.`;

        await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            chat_id: chatId,
            text: responseText,
            parse_mode: 'Markdown',
            reply_markup: {
              inline_keyboard: [
                [
                  {
                    text: "🚀 Open KCSE 2026 Results Portal",
                    web_app: { url: appUrl || 'https://ais-dev-7diu24haua4iiunqeex3tv-359576585250.europe-west1.run.app' }
                  }
                ]
              ]
            }
          })
        });
      }
    } catch (err) {
      console.error('Telegram bot polling error:', err);
    }
  }, 1000);
}

function stopTelegramBotPolling() {
  if (botPollingInterval) {
    clearInterval(botPollingInterval);
    botPollingInterval = null;
  }
  botStatus = { active: false, username: '', error: '' };
}

if (telegramConfig.botToken) {
  startTelegramBotPolling(telegramConfig.botToken, telegramConfig.appUrl);
}

async function startServer() {
  const app = express();
  const PORT = process.env.PORT || 3000;

  app.use(express.json());

  app.get('/api/submissions', (req, res) => {
    res.json({ success: true, submissions });
  });

  app.get('/api/submissions/lookup/:indexNumber', (req, res) => {
    const { indexNumber } = req.params;
    const cleanIndex = indexNumber.trim().toUpperCase();
    const found = submissions.find(s => s.indexNumber.toUpperCase() === cleanIndex);
    if (found) {
      res.json({ success: true, submission: found });
    } else {
      res.status(404).json({ success: false, message: 'Not found' });
    }
  });

  app.post('/api/submissions', (req, res) => {
    const { fullName, indexNumber, schoolName, subjects, meanGrade, meanPoints, totalPoints, isEdited } = req.body;
    
    if (!fullName || !indexNumber) {
      return res.status(400).json({ success: false, message: 'Missing fullName or indexNumber' });
    }

    const cleanIndex = indexNumber.trim().toUpperCase();
    const cleanName = fullName.trim().toUpperCase();
    const cleanSchool = (schoolName || '').trim().toUpperCase();

    const existingIndex = submissions.findIndex(s => s.indexNumber.toUpperCase() === cleanIndex);

    let currentEditCount = 0;
    if (existingIndex >= 0) {
      currentEditCount = submissions[existingIndex].editCount || 0;
      if (isEdited) {
        currentEditCount += 1;
      }
    } else if (isEdited) {
      currentEditCount = 1;
    }

    const newSub: CandidateSubmission = {
      id: existingIndex >= 0 ? submissions[existingIndex].id : `${Date.now()}-${Math.random().toString(36).substr(2, 5)}`,
      fullName: cleanName,
      indexNumber: cleanIndex,
      schoolName: cleanSchool,
      subjects: subjects || [],
      meanGrade: meanGrade || 'D',
      meanPoints: meanPoints || 3.0,
      totalPoints: totalPoints || 24,
      timestamp: new Date().toISOString(),
      isEdited: currentEditCount > 0,
      editCount: currentEditCount
    };

    if (existingIndex >= 0) {
      if (currentEditCount > 2) {
        newSub.editCount = 2;
      }
      submissions[existingIndex] = newSub;
    } else {
      submissions.unshift(newSub);
    }

    saveSubmissions();
    res.json({ success: true, submission: newSub });
  });

  app.get('/api/telegram/status', (req, res) => {
    res.json({ success: true, status: botStatus, hasToken: !!telegramConfig.botToken });
  });

  app.post('/api/telegram/configure', async (req, res) => {
    const { botToken, appUrl } = req.body;
    if (!botToken) {
      stopTelegramBotPolling();
      telegramConfig.botToken = '';
      saveTelegramConfig();
      return res.json({ success: true, message: 'Telegram bot disconnected' });
    }

    await startTelegramBotPolling(botToken, appUrl || req.protocol + '://' + req.get('host'));
    res.json({ success: true, status: botStatus });
  });

  app.delete('/api/submissions/:id', (req, res) => {
    const { id } = req.params;
    submissions = submissions.filter(s => s.id !== id);
    saveSubmissions();
    res.json({ success: true, submissions });
  });

  app.delete('/api/submissions', (req, res) => {
    submissions = [];
    saveSubmissions();
    res.json({ success: true, message: 'All submissions cleared' });
  });

  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (req, res) => {
      res.sendFile(path.resolve(distPath, 'index.html'));
    });
  }

  app.listen(Number(PORT), '0.0.0.0', () => {
    console.log(`Server running on http://localhost:${PORT}`);
  });
}

startServer();
