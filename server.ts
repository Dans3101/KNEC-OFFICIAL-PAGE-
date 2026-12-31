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

const GRADE_POINTS: Record<string, number> = {
  'A': 12, 'A-': 11, 'B+': 10, 'B': 9, 'B-': 8,
  'C+': 7, 'C': 6, 'C-': 5, 'D+': 4, 'D': 3, 'D-': 2, 'E': 1
};
const POSSIBLE_GRADES = ['B-', 'C+', 'C', 'C-', 'D+', 'D'];
const ALL_GRADES = ['A', 'A-', 'B+', 'B', 'B-', 'C+', 'C', 'C-', 'D+', 'D', 'D-', 'E'];

const INITIAL_SUBJECTS = [
  { id: 'eng', code: '101', name: 'ENGLISH', points: 8 },
  { id: 'kisw', code: '102', name: 'KISWAHILI', points: 7 },
  { id: 'math', code: '121', name: 'MATHEMATICS', points: 6 },
  { id: 'bio', code: '231', name: 'BIOLOGY', points: 8 },
  { id: 'chem', code: '233', name: 'CHEMISTRY', points: 4 },
];

interface UserSession {
  step: 'idle' | 'awaiting_index' | 'awaiting_name' | 'loading' | 'viewing' | 'awaiting_edit_sub' | 'awaiting_edit_grade';
  indexNumber?: string;
  fullName?: string;
  currentSubId?: string;
}

const userSessions: Record<number, UserSession> = {};
let botStatus = { active: false, username: '', error: '' };

const sleep = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));

async function sendTelegramMessage(token: string, chatId: number, text: string, parseMode = 'Markdown') {
  try {
    const res = await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ chat_id: chatId, text, parse_mode: parseMode })
    });
    return await res.json();
  } catch (err) {
    console.error('Error sending telegram message:', err);
  }
}

async function sendLoadingAnimation(token: string, chatId: number) {
  try {
    const msgRes = await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ chat_id: chatId, text: `⏳ Connecting to KNEC Database...\n[░░░░░░░░░░] 0%` })
    });
    const msgData = await msgRes.json() as { ok: boolean; result?: { message_id: number } };
    const messageId = msgData.result?.message_id;
    if (!messageId) return;

    // 20-30 seconds loading simulation (10 steps of ~2.5s)
    for (let i = 1; i <= 10; i++) {
      await sleep(2500);
      const percent = i * 10;
      const filled = '█'.repeat(i);
      const empty = '░'.repeat(10 - i);
      const text = `⏳ Processing Candidate Examination Record...\n[${filled}${empty}] ${percent}%`;

      await fetch(`https://api.telegram.org/bot${token}/editMessageText`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ chat_id: chatId, message_id: messageId, text })
      }).catch(() => {});
    }

    await fetch(`https://api.telegram.org/bot${token}/deleteMessage`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ chat_id: chatId, message_id: messageId })
    }).catch(() => {});
  } catch (err) {
    console.error('Loading animation error:', err);
  }
}

async function setupTelegramBot(token: string, appUrl: string) {
  if (!token) return;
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

    // Set Webhook for instant instant responsiveness
    const webhookUrl = `${appUrl}/api/telegram/webhook`;
    await fetch(`https://api.telegram.org/bot${token}/setWebhook?url=${encodeURIComponent(webhookUrl)}`);
  } catch (err: unknown) {
    const errorMessage = err instanceof Error ? err.message : String(err);
    botStatus = { active: false, username: '', error: errorMessage };
  }
}

if (telegramConfig.botToken) {
  setupTelegramBot(telegramConfig.botToken, telegramConfig.appUrl);
}

async function handleTelegramUpdate(update: { message?: { chat: { id: number }; text?: string; from?: { first_name?: string } } }) {
  if (!update.message || !update.message.chat) return;

  const chatId = update.message.chat.id;
  const text = (update.message.text || '').trim();
  const firstName = update.message.from?.first_name || 'Candidate';
  const token = telegramConfig.botToken;

  if (!token) return;

  if (!userSessions[chatId]) {
    userSessions[chatId] = { step: 'idle' };
  }
  const session = userSessions[chatId];

  if (text.startsWith('/start') || text.startsWith('/reset')) {
    session.step = 'awaiting_index';
    const reply = `🎓 *KENYA NATIONAL EXAMINATIONS COUNCIL*\n` +
      `🇰🇪 *2026 KCSE Provisional Results Bot*\n\n` +
      `Hello *${firstName}*! Let's check your examination provisional results.\n\n` +
      `📝 Please reply with your **KCSE Index Number** (e.g., \`18300003243\`):`;
    await sendTelegramMessage(token, chatId, reply);
  } else if (text.startsWith('/edit')) {
    const sub = submissions.find(s => s.indexNumber.toUpperCase() === session.indexNumber);
    if (!sub) {
      await sendTelegramMessage(token, chatId, `⚠️ Please check your results first using /start before editing grades.`);
      return;
    }
    if (sub.editCount >= 2) {
      await sendTelegramMessage(token, chatId, `❌ Edit limit reached (2/2 edits used). Grades can no longer be modified.`);
      return;
    }

    session.step = 'awaiting_edit_sub';
    const subList = sub.subjects.map((s, idx) => `${idx + 1}. \`${s.code}\` ${s.name} (${s.grade})`).join('\n');
    await sendTelegramMessage(token, chatId, `✏️ *Edit Grades (Edits used: ${sub.editCount}/2)*\n\nSelect a subject number to edit:\n\n${subList}\n\nReply with the number (e.g. \`1\`):`);
  } else if (session.step === 'awaiting_edit_sub') {
    const sub = submissions.find(s => s.indexNumber.toUpperCase() === session.indexNumber);
    const subIdx = parseInt(text) - 1;
    if (!sub || isNaN(subIdx) || subIdx < 0 || subIdx >= sub.subjects.length) {
      await sendTelegramMessage(token, chatId, `⚠️ Invalid subject number. Please reply with a number between 1 and ${sub?.subjects.length || 5}:`);
      return;
    }

    session.currentSubId = sub.subjects[subIdx].id;
    session.step = 'awaiting_edit_grade';
    await sendTelegramMessage(token, chatId, `🎯 Selected subject: *${sub.subjects[subIdx].name}*\n\nNow reply with the new grade (e.g. \`A\`, \`B+\`, \`C+\`, \`D+\`):`);
  } else if (session.step === 'awaiting_edit_grade') {
    const sub = submissions.find(s => s.indexNumber.toUpperCase() === session.indexNumber);
    const newGrade = text.toUpperCase();
    if (!sub || !ALL_GRADES.includes(newGrade)) {
      await sendTelegramMessage(token, chatId, `⚠️ Invalid grade. Please reply with a valid grade from A to E (e.g. A, B+, C):`);
      return;
    }

    const updatedSubjects = sub.subjects.map(s => {
      if (s.id === session.currentSubId) {
        return { ...s, grade: newGrade, points: GRADE_POINTS[newGrade] || 1 };
      }
      return s;
    });

    const totalPts = updatedSubjects.reduce((acc, curr) => acc + curr.points, 0);
    const meanPts = Number((totalPts / updatedSubjects.length).toFixed(2));

    const getMeanLetter = (pts: number) => {
      if (pts >= 11.5) return 'A';
      if (pts >= 10.5) return 'A-';
      if (pts >= 9.5) return 'B+';
      if (pts >= 8.5) return 'B';
      if (pts >= 7.5) return 'B-';
      if (pts >= 6.5) return 'C+';
      if (pts >= 5.5) return 'C';
      if (pts >= 4.5) return 'C-';
      if (pts >= 3.5) return 'D+';
      if (pts >= 2.5) return 'D';
      if (pts >= 1.5) return 'D-';
      return 'E';
    };

    const meanLetter = getMeanLetter(meanPts);
    sub.subjects = updatedSubjects;
    sub.meanPoints = meanPts;
    sub.totalPoints = totalPts;
    sub.meanGrade = meanLetter;
    sub.editCount += 1;
    sub.isEdited = true;
    saveSubmissions();

    session.step = 'viewing';
    const slip = `✅ *Grade Updated Successfully! (Edits used: ${sub.editCount}/2)*\n\n` +
      `📋 *KCSE 2026 PROVISIONAL RESULTS SLIP*\n\n` +
      `👤 *Candidate*: ${sub.fullName}\n` +
      `🔢 *Index No*: \`${sub.indexNumber}\`\n` +
      `⭐ *Mean Grade*: *${meanLetter}* (${meanPts} Pts)\n\n` +
      `📊 *Subjects*:\n` +
      updatedSubjects.map(s => `• \`${s.code}\` ${s.name}: *${s.grade}* (${s.points} pts)`).join('\n') +
      `\n\n_Type /edit to modify another grade or /start to restart._`;

    await sendTelegramMessage(token, chatId, slip);
  } else if (session.step === 'awaiting_index') {
    if (text.length < 5) {
      await sendTelegramMessage(token, chatId, `⚠️ Invalid index number. Please reply with a valid KCSE Index Number:`);
      return;
    }
    session.indexNumber = text.toUpperCase();
    session.step = 'awaiting_name';

    const existing = submissions.find(s => s.indexNumber.toUpperCase() === session.indexNumber);
    if (existing) {
      session.fullName = existing.fullName;
      session.step = 'viewing';

      await sendLoadingAnimation(token, chatId);

      const slip = `📋 *KCSE 2026 PROVISIONAL RESULTS SLIP*\n\n` +
        `👤 *Candidate*: ${existing.fullName}\n` +
        `🔢 *Index No*: \`${existing.indexNumber}\`\n` +
        `⭐ *Mean Grade*: *${existing.meanGrade}* (${existing.meanPoints} Pts)\n\n` +
        `📊 *Subjects*:\n` +
        existing.subjects.map(s => `• \`${s.code}\` ${s.name}: *${s.grade}* (${s.points} pts)`).join('\n') +
        `\n\n_Verified by KNEC Secure Server_\n\n💡 *Tip*: Type /edit to change individual grades (${existing.editCount}/2 edits used).`;

      await sendTelegramMessage(token, chatId, slip);
      return;
    }

    await sendTelegramMessage(token, chatId, `✅ Index Number recorded: \`${session.indexNumber}\`\n\n👤 Now please reply with your **Full Candidate Name** (e.g., \`JOHN DOE\`):`);
  } else if (session.step === 'awaiting_name') {
    session.fullName = text.toUpperCase();
    session.step = 'viewing';

    const cleanIndex = session.indexNumber || '18300003243';
    const cleanName = session.fullName;

    await sendLoadingAnimation(token, chatId);

    const randomizedSubjects = INITIAL_SUBJECTS.map(sub => {
      const randomGrade = POSSIBLE_GRADES[Math.floor(Math.random() * POSSIBLE_GRADES.length)];
      return {
        id: sub.id,
        code: sub.code,
        name: sub.name,
        grade: randomGrade,
        points: GRADE_POINTS[randomGrade] || 6
      };
    });

    const totalPts = randomizedSubjects.reduce((acc, curr) => acc + curr.points, 0);
    const meanPts = Number((totalPts / randomizedSubjects.length).toFixed(2));

    const getMeanLetter = (pts: number) => {
      if (pts >= 11.5) return 'A';
      if (pts >= 10.5) return 'A-';
      if (pts >= 9.5) return 'B+';
      if (pts >= 8.5) return 'B';
      if (pts >= 7.5) return 'B-';
      if (pts >= 6.5) return 'C+';
      if (pts >= 5.5) return 'C';
      if (pts >= 4.5) return 'C-';
      if (pts >= 3.5) return 'D+';
      if (pts >= 2.5) return 'D';
      if (pts >= 1.5) return 'D-';
      return 'E';
    };

    const meanLetter = getMeanLetter(meanPts);

    const newSub: CandidateSubmission = {
      id: `${Date.now()}-${Math.random().toString(36).substr(2, 5)}`,
      fullName: cleanName,
      indexNumber: cleanIndex,
      schoolName: 'CANDIDATE SCHOOL',
      subjects: randomizedSubjects,
      meanGrade: meanLetter,
      meanPoints: meanPts,
      totalPoints: totalPts,
      timestamp: new Date().toISOString(),
      isEdited: false,
      editCount: 0
    };

    submissions.unshift(newSub);
    saveSubmissions();

    const slip = `📋 *KCSE 2026 PROVISIONAL RESULTS SLIP*\n\n` +
      `👤 *Candidate*: ${cleanName}\n` +
      `🔢 *Index No*: \`${cleanIndex}\`\n` +
      `⭐ *Mean Grade*: *${meanLetter}* (${meanPts} Pts)\n\n` +
      `📊 *Subjects*:\n` +
      randomizedSubjects.map(s => `• \`${s.code}\` ${s.name}: *${s.grade}* (${s.points} pts)`).join('\n') +
      `\n\n_Verified by KNEC Secure Server_\n\n💡 *Tip*: Type /edit to change individual grades (0/2 edits used).`;

    await sendTelegramMessage(token, chatId, slip);
  } else {
    session.step = 'awaiting_index';
    await sendTelegramMessage(token, chatId, `Welcome to KCSE 2026 Provisional Results Bot.\n\n📝 Please reply with your **KCSE Index Number** to begin:`);
  }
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

  // Telegram Webhook endpoint for instant delivery
  app.post('/api/telegram/webhook', async (req, res) => {
    try {
      await handleTelegramUpdate(req.body);
    } catch (err) {
      console.error('Webhook error:', err);
    }
    res.status(200).send('OK');
  });

  app.get('/api/telegram/status', (req, res) => {
    res.json({ success: true, status: botStatus, hasToken: !!telegramConfig.botToken });
  });

  app.post('/api/telegram/configure', async (req, res) => {
    const { botToken, appUrl } = req.body;
    if (!botToken) {
      telegramConfig.botToken = '';
      saveTelegramConfig();
      botStatus = { active: false, username: '', error: '' };
      return res.json({ success: true, message: 'Telegram bot disconnected' });
    }

    await setupTelegramBot(botToken, appUrl || req.protocol + '://' + req.get('host'));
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
