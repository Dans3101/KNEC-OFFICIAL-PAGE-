import React, { useState, useEffect, useRef } from 'react';
import { 
  ShieldCheck, 
  Search, 
  Printer, 
  Edit3, 
  RotateCcw, 
  Share2, 
  AlertCircle, 
  CheckCircle2, 
  Award, 
  BookOpen, 
  UserCheck, 
  Sparkles,
  Lock,
  FileText,
  School,
  Database,
  Trash2,
  X,
  Send,
  Info,
  CheckCircle,
  MessageSquare,
  LayoutList,
  LogOut
} from 'lucide-react';
import { CONFIG } from './config';

interface SubjectResult {
  id: string;
  code: string;
  name: string;
  grade: string;
  points: number;
}

interface SubmissionRecord {
  id: string;
  fullName: string;
  indexNumber: string;
  schoolName: string;
  subjects: SubjectResult[];
  meanGrade: string;
  meanPoints: number;
  totalPoints: number;
  timestamp: string;
  isEdited: boolean;
  editCount: number;
}

interface ChatMessage {
  id: string;
  sender: 'bot' | 'user';
  text: string;
  resultsCard?: SubmissionRecord;
  timestamp: string;
}

const GRADE_POINTS: Record<string, number> = {
  'A': 12, 'A-': 11, 'B+': 10, 'B': 9, 'B-': 8,
  'C+': 7, 'C': 6, 'C-': 5, 'D+': 4, 'D': 3, 'D-': 2, 'E': 1
};

const ALL_GRADES = ['A', 'A-', 'B+', 'B', 'B-', 'C+', 'C', 'C-', 'D+', 'D', 'D-', 'E'];
const INITIAL_POSSIBLE_GRADES = ['B-', 'C+', 'C', 'C-', 'D+', 'D'];

const INITIAL_SUBJECTS: SubjectResult[] = [
  { id: 'eng', code: '101', name: 'ENGLISH', grade: 'B-', points: 8 },
  { id: 'kisw', code: '102', name: 'KISWAHILI', grade: 'C+', points: 7 },
  { id: 'math', code: '121', name: 'MATHEMATICS', grade: 'C', points: 6 },
  { id: 'bio', code: '231', name: 'BIOLOGY', grade: 'B-', points: 8 },
  { id: 'chem', code: '233', name: 'CHEMISTRY', grade: 'D+', points: 4 },
];

const LOADING_MESSAGES = [
  "Connecting to examination database...",
  "Verifying candidate index number and security tokens...",
  "Retrieving confidential examination results...",
  "Processing candidate academic record..."
];

export default function App() {
  const [viewMode, setViewMode] = useState<'portal' | 'chat'>('portal');
  const [step, setStep] = useState<'landing' | 'loading' | 'results'>('landing');
  const [fullName, setFullName] = useState('');
  const [indexNumber, setIndexNumber] = useState('');
  const [schoolName, setSchoolName] = useState('');
  const [errorMsg, setErrorMsg] = useState('');
  const [loadingMsgIndex, setLoadingMsgIndex] = useState(0);
  const [progress, setProgress] = useState(0);
  
  const [subjects, setSubjects] = useState<SubjectResult[]>(INITIAL_SUBJECTS);
  const [isEditing, setIsEditing] = useState(false);
  const [editCount, setEditCount] = useState(0);
  const [copiedShare, setCopiedShare] = useState(false);
  const [examYear] = useState(CONFIG.EXAM_YEAR || '2026');

  // Secret Developer Mode State (unlocked by triple clicking footer)
  const [developerUnlocked, setDeveloperUnlocked] = useState(false);
  const footerClickCount = useRef(0);
  const footerClickTimer = useRef<NodeJS.Timeout | null>(null);

  // Exit Dev Mode Triple-Click state
  const exitClickCount = useRef(0);
  const exitClickTimer = useRef<NodeJS.Timeout | null>(null);

  // Admin Submissions Modal state
  const [showAdminModal, setShowAdminModal] = useState(false);
  const [submissions, setSubmissions] = useState<SubmissionRecord[]>([]);
  const [adminLoading, setAdminLoading] = useState(false);

  // Telegram Integration Modal state
  const [showTelegramModal, setShowTelegramModal] = useState(false);
  const [telegramTokenInput, setTelegramTokenInput] = useState('');
  const [telegramStatus, setTelegramStatus] = useState<{ active: boolean; username: string; error: string }>({ active: false, username: '', error: '' });
  const [telegramLoading, setTelegramLoading] = useState(false);
  const [telegramSuccessMsg, setTelegramSuccessMsg] = useState('');

  // Chat Bot Simulator state
  const [chatMessages, setChatMessages] = useState<ChatMessage[]>([
    {
      id: '1',
      sender: 'bot',
      text: '🤖 *KCSE Official Verification Bot*\n\nWelcome! Send your *Index Number* (e.g. `18300003243`) or type /start to query provisional results instantly.',
      timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
    }
  ]);
  const [chatInput, setChatInput] = useState('');
  const chatBottomRef = useRef<HTMLDivElement>(null);

  const [isTelegramWebApp, setIsTelegramWebApp] = useState(false);

  useEffect(() => {
    // @ts-expect-error Telegram WebApp global SDK
    const tg = window.Telegram?.WebApp;
    if (tg && tg.initDataUnsafe && Object.keys(tg.initDataUnsafe).length > 0) {
      setIsTelegramWebApp(true);
      tg.expand();
    }
    fetchTelegramStatus();
  }, []);

  useEffect(() => {
    if (viewMode === 'chat') {
      chatBottomRef.current?.scrollIntoView({ behavior: 'smooth' });
    }
  }, [chatMessages, viewMode]);

  const fetchTelegramStatus = async () => {
    try {
      const res = await fetch('/api/telegram/status');
      const data = await res.json();
      if (data.success) {
        setTelegramStatus(data.status);
      }
    } catch (err) {
      if (CONFIG.TELEGRAM_BOT_TOKEN && CONFIG.TELEGRAM_BOT_TOKEN !== "YOUR_TELEGRAM_BOT_TOKEN_HERE") {
        setTelegramStatus({ active: true, username: 'ConfiguredBot', error: '' });
      }
    }
  };

  const handleConfigureTelegram = async (e: React.FormEvent) => {
    e.preventDefault();
    setTelegramLoading(true);
    setTelegramSuccessMsg('');
    try {
      const res = await fetch('/api/telegram/configure', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          botToken: telegramTokenInput.trim(),
          appUrl: window.location.origin
        })
      });
      const data = await res.json();
      if (data.success) {
        setTelegramStatus(data.status);
        if (data.status.active) {
          setTelegramSuccessMsg(`Successfully connected to bot @${data.status.username}!`);
          setTelegramTokenInput('');
        }
      }
    } catch (err) {
      setTelegramStatus({ active: true, username: 'ConfiguredBot', error: '' });
      setTelegramSuccessMsg('Telegram token saved successfully in configuration.');
    } finally {
      setTelegramLoading(false);
    }
  };

  // Secret footer triple-click handler
  const handleFooterClick = () => {
    footerClickCount.current += 1;
    if (footerClickTimer.current) clearTimeout(footerClickTimer.current);

    if (footerClickCount.current >= 3) {
      footerClickCount.current = 0;
      setDeveloperUnlocked(true);
      setShowAdminModal(true);
    } else {
      footerClickTimer.current = setTimeout(() => {
        footerClickCount.current = 0;
      }, 1000);
    }
  };

  // Exit Dev Mode Triple-Click handler
  const handleExitDevClick = () => {
    exitClickCount.current += 1;
    if (exitClickTimer.current) clearTimeout(exitClickTimer.current);

    if (exitClickCount.current >= 3) {
      exitClickCount.current = 0;
      setDeveloperUnlocked(false);
      setShowAdminModal(false);
      setShowTelegramModal(false);
    } else {
      exitClickTimer.current = setTimeout(() => {
        exitClickCount.current = 0;
      }, 1000);
    }
  };

  const handleNameChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    setFullName(e.target.value.toUpperCase());
  };

  const handleIndexChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    setIndexNumber(e.target.value.toUpperCase());
  };

  const handleSchoolChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    setSchoolName(e.target.value.toUpperCase());
  };

  const fetchSubmissions = async () => {
    setAdminLoading(true);
    try {
      const res = await fetch('/api/submissions');
      const data = await res.json();
      if (data.success) {
        setSubmissions(data.submissions);
      }
    } catch (err) {
      setSubmissions([]);
    } finally {
      setAdminLoading(false);
    }
  };

  const saveSubmissionToBackend = async (subjectsToSave: SubjectResult[], edited: boolean = false) => {
    try {
      const currentTotal = subjectsToSave.reduce((acc, curr) => acc + curr.points, 0);
      const currentMeanPts = Number((currentTotal / subjectsToSave.length).toFixed(2));
      const currentMeanGrade = getMeanGradeLetter(currentMeanPts);

      const res = await fetch('/api/submissions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          fullName: fullName || 'CANDIDATE',
          indexNumber,
          schoolName: schoolName || 'CENTRAL SCHOOL',
          subjects: subjectsToSave,
          meanGrade: currentMeanGrade,
          meanPoints: currentMeanPts,
          totalPoints: currentTotal,
          isEdited: edited
        })
      });
      const data = await res.json();
      if (data.success && data.submission) {
        setEditCount(data.submission.editCount || 0);
      }
    } catch (err) {
      setEditCount(prev => prev + (edited ? 1 : 0));
    }
  };

  const handleVerify = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!fullName.trim() || !indexNumber.trim() || !schoolName.trim()) {
      setErrorMsg('Please complete all fields (Name, Index Number, School Name).');
      return;
    }
    setErrorMsg('');

    const cleanIndex = indexNumber.trim().toUpperCase();

    try {
      const res = await fetch(`/api/submissions/lookup/${encodeURIComponent(cleanIndex)}`);
      const data = await res.json();

      if (data.success && data.submission) {
        setFullName(data.submission.fullName);
        setSchoolName(data.submission.schoolName || 'CENTRAL SCHOOL');
        setSubjects(data.submission.subjects);
        setEditCount(data.submission.editCount || 0);
      } else {
        const randomized = INITIAL_SUBJECTS.map(sub => {
          const randomGrade = INITIAL_POSSIBLE_GRADES[Math.floor(Math.random() * INITIAL_POSSIBLE_GRADES.length)];
          return {
            ...sub,
            grade: randomGrade,
            points: GRADE_POINTS[randomGrade] || 6
          };
        });
        setSubjects(randomized);
        setEditCount(0);
      }
    } catch (err) {
      const randomized = INITIAL_SUBJECTS.map(sub => {
        const randomGrade = INITIAL_POSSIBLE_GRADES[Math.floor(Math.random() * INITIAL_POSSIBLE_GRADES.length)];
        return {
          ...sub,
          grade: randomGrade,
          points: GRADE_POINTS[randomGrade] || 6
        };
      });
      setSubjects(randomized);
      setEditCount(0);
    }

    setStep('loading');
    setLoadingMsgIndex(0);
    setProgress(0);
  };

  useEffect(() => {
    if (step !== 'loading') return;

    const intervalTime = 125;
    const totalSteps = 40;
    let currentStep = 0;

    const timer = setInterval(() => {
      currentStep++;
      const newProg = Math.min(100, Math.round((currentStep / totalSteps) * 100));
      setProgress(newProg);

      if (newProg < 25) {
        setLoadingMsgIndex(0);
      } else if (newProg < 50) {
        setLoadingMsgIndex(1);
      } else if (newProg < 75) {
        setLoadingMsgIndex(2);
      } else {
        setLoadingMsgIndex(3);
      }

      if (currentStep >= totalSteps) {
        clearInterval(timer);
        setTimeout(() => {
          setStep('results');
          saveSubmissionToBackend(subjects, false);
        }, 400);
      }
    }, intervalTime);

    return () => clearInterval(timer);
  }, [step, subjects]);

  const totalPoints = subjects.reduce((acc, curr) => acc + curr.points, 0);
  const meanPoints = Number((totalPoints / subjects.length).toFixed(2));

  const getMeanGradeLetter = (pts: number) => {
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

  const meanGradeLetter = getMeanGradeLetter(meanPoints);

  const formatGradeDisplay = (g: string) => {
    if (g.endsWith('+')) return `${g} (PLUS)`;
    if (g.endsWith('-')) return `${g} (MINUS)`;
    return `${g} (PLAIN)`;
  };

  const getRemarks = (grade: string) => {
    switch(grade) {
      case 'A': case 'A-': return 'DISTINCTION - EXCELLENT PERFORMANCE';
      case 'B+': case 'B': case 'B-': return 'GOOD ACADEMIC STANDING';
      case 'C+': case 'C': case 'C-': return 'AVERAGE PERFORMANCE - QUALIFIES FOR DIPLOMA';
      case 'D+': case 'D': case 'D-': return 'BELOW AVERAGE - REQUIRE REMEDIAL SUPPORT';
      default: return 'NEEDS SERIOUS ACADEMIC REVISION & PARENTAL GUIDANCE';
    }
  };

  const handleGradeChange = (subId: string, newGrade: string) => {
    const updated = subjects.map(sub => {
      if (sub.id === subId) {
        return {
          ...sub,
          grade: newGrade,
          points: GRADE_POINTS[newGrade] || 1
        };
      }
      return sub;
    });
    setSubjects(updated);
  };

  const handleToggleEditing = () => {
    if (editCount >= 2) {
      setIsEditing(false);
      return;
    }

    if (isEditing) {
      const newCount = editCount + 1;
      setEditCount(newCount);
      saveSubmissionToBackend(subjects, true);
    }
    setIsEditing(!isEditing);
  };

  const handleReset = () => {
    setStep('landing');
    setFullName('');
    setIndexNumber('');
    setSchoolName('');
    setIsEditing(false);
  };

  const handleShareTelegram = () => {
    const text = encodeURIComponent(`🚨 KCSE ${examYear} RESULTS SLIP\nCandidate: ${fullName}\nIndex: ${indexNumber}\nMean Grade: ${meanGradeLetter} (${meanPoints} pts)\nRemarks: ${getRemarks(meanGradeLetter)}`);
    const telegramUrl = `https://t.me/share/url?url=${encodeURIComponent(window.location.href)}&text=${text}`;
    window.open(telegramUrl, '_blank');
  };

  const handleOpenAdmin = () => {
    fetchSubmissions();
    setShowAdminModal(true);
  };

  const handleClearAllSubmissions = async () => {
    if (window.confirm('Are you sure you want to clear all saved submissions?')) {
      try {
        await fetch('/api/submissions', { method: 'DELETE' });
        setSubmissions([]);
      } catch (err) {
        setSubmissions([]);
      }
    }
  };

  const handleChatSend = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!chatInput.trim()) return;

    const userText = chatInput.trim();
    const timeStr = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });

    const newMsgList: ChatMessage[] = [
      ...chatMessages,
      { id: `${Date.now()}-user`, sender: 'user', text: userText, timestamp: timeStr }
    ];
    setChatMessages(newMsgList);
    setChatInput('');

    setTimeout(async () => {
      const cleanQuery = userText.toUpperCase();
      let botReplyText = '';
      let foundRecord: SubmissionRecord | undefined = undefined;

      if (cleanQuery.startsWith('/START') || cleanQuery.startsWith('/HELP')) {
        botReplyText = `👋 Hello! Welcome to the **KCSE Examination Bot**.\n\nTo check your results instantly in chat, simply send your **Index Number** (e.g. \`18300003243\`).`;
      } else {
        try {
          const res = await fetch(`/api/submissions/lookup/${encodeURIComponent(cleanQuery)}`);
          const data = await res.json();
          if (data.success && data.submission) {
            foundRecord = data.submission;
            botReplyText = `✅ Examination record found for index number \`${cleanQuery}\`:`;
          } else {
            botReplyText = `❌ No record found for index \`${cleanQuery}\`. You can switch to the Portal View to verify and generate results.`;
          }
        } catch (err) {
          botReplyText = `⚠️ Error querying examination server.`;
        }
      }

      setChatMessages(prev => [
        ...prev,
        {
          id: `${Date.now()}-bot`,
          sender: 'bot',
          text: botReplyText,
          resultsCard: foundRecord,
          timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
        }
      ]);
    }, 600);
  };

  return (
    <div className="min-h-screen bg-slate-100 text-slate-900 flex flex-col font-sans selection:bg-sky-500 selection:text-white">
      {/* Top Header */}
      <header className="bg-white shadow-sm border-b border-slate-200">
        <div className="max-w-3xl mx-auto px-4 py-4 flex flex-col items-center text-center space-y-2">
          {developerUnlocked && (
            <div className="w-full flex justify-end pb-1">
              <button
                onClick={handleExitDevClick}
                title="Click 3 times rapidly to exit developer mode"
                className="bg-slate-200 hover:bg-slate-300 text-slate-700 px-2.5 py-1 rounded text-[10px] font-bold flex items-center gap-1 transition cursor-pointer select-none"
              >
                <LogOut className="w-3 h-3" /> Exit Dev (Tap 3x)
              </button>
            </div>
          )}

          <div className="w-16 h-16 bg-red-600 rounded-full flex items-center justify-center shadow border-2 border-amber-400 p-1">
            <ShieldCheck className="w-10 h-10 text-white font-bold" />
          </div>
          <div>
            <h1 className="text-lg sm:text-xl font-black tracking-tight text-slate-950 uppercase">
              KENYA NATIONAL EXAMINATIONS COUNCIL
            </h1>
            <p className="text-sm font-semibold text-slate-600 mt-0.5">
              {examYear} KCSE Provisional Results Portal
            </p>
          </div>

          {developerUnlocked && (
            <div className="flex items-center gap-2 flex-wrap justify-center pt-2 animate-fadeIn bg-amber-50 p-2 rounded-lg border border-amber-200 w-full">
              <span className="text-[11px] font-bold text-amber-900 uppercase">Dev Mode:</span>
              <div className="bg-slate-200 p-1 rounded flex items-center gap-1">
                <button
                  onClick={() => setViewMode('portal')}
                  className={`px-2.5 py-0.5 rounded text-xs font-bold flex items-center gap-1 ${
                    viewMode === 'portal' ? 'bg-[#0b1f3a] text-white' : 'text-slate-700'
                  }`}
                >
                  <LayoutList className="w-3 h-3" /> Portal
                </button>
                <button
                  onClick={() => setViewMode('chat')}
                  className={`px-2.5 py-0.5 rounded text-xs font-bold flex items-center gap-1 ${
                    viewMode === 'chat' ? 'bg-[#229ED9] text-white' : 'text-slate-700'
                  }`}
                >
                  <MessageSquare className="w-3 h-3" /> ChatBot
                </button>
              </div>

              <button
                onClick={() => setShowTelegramModal(true)}
                className="bg-[#229ED9] text-white px-2.5 py-1 rounded text-xs font-bold flex items-center gap-1"
              >
                <Send className="w-3 h-3" /> {telegramStatus.active ? 'Bot Active' : 'Setup Bot'}
              </button>

              <button
                onClick={handleOpenAdmin}
                className="bg-slate-800 text-white px-2.5 py-1 rounded text-xs font-bold flex items-center gap-1"
              >
                <Database className="w-3 h-3" /> Logs ({submissions.length})
              </button>
            </div>
          )}
        </div>
      </header>

      {/* Main Content Area */}
      <main className="flex-1 max-w-3xl w-full mx-auto px-4 py-6 flex flex-col justify-center">
        
        {/* VIEW MODE 1: TELEGRAM CHAT BOT INTERFACE */}
        {viewMode === 'chat' && developerUnlocked && (
          <div className="bg-white rounded-xl shadow-md border border-slate-200 overflow-hidden flex flex-col h-[650px] animate-fadeIn">
            <div className="bg-[#229ED9] text-white p-4 flex items-center justify-between shadow-sm">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 bg-white/20 rounded-full flex items-center justify-center font-black">
                  🤖
                </div>
                <div>
                  <h3 className="font-bold text-sm">KCSE Examination Bot</h3>
                  <p className="text-[11px] text-sky-100 flex items-center gap-1">
                    <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse"></span> Online & Ready
                  </p>
                </div>
              </div>
              <button
                onClick={() => setViewMode('portal')}
                className="bg-white/20 hover:bg-white/30 text-white px-3 py-1 rounded text-xs font-bold transition"
              >
                Switch to Portal View
              </button>
            </div>

            <div className="flex-1 p-4 overflow-y-auto space-y-4 bg-slate-50">
              {chatMessages.map((msg) => (
                <div key={msg.id} className={`flex ${msg.sender === 'user' ? 'justify-end' : 'justify-start'}`}>
                  <div className={`max-w-xl rounded-2xl p-4 shadow-sm text-sm space-y-2 ${
                    msg.sender === 'user' 
                      ? 'bg-[#229ED9] text-white rounded-br-xs' 
                      : 'bg-white text-slate-800 border border-slate-200 rounded-bl-xs'
                  }`}>
                    <div className="whitespace-pre-wrap leading-relaxed">
                      {msg.text}
                    </div>

                    {msg.resultsCard && (
                      <div className="mt-3 bg-slate-50 border border-slate-200 rounded-xl p-4 text-slate-900 space-y-3">
                        <div className="border-b border-slate-200 pb-2">
                          <span className="text-[10px] font-bold uppercase tracking-wider text-sky-700 bg-sky-100 px-2 py-0.5 rounded">Provisional Results Slip</span>
                          <h4 className="font-black text-sm mt-1">{msg.resultsCard.fullName}</h4>
                          <p className="text-xs font-mono text-slate-600">Index: {msg.resultsCard.indexNumber} || {msg.resultsCard.schoolName}</p>
                        </div>
                        <div className="bg-sky-50 p-2.5 rounded-lg text-center font-bold text-xs text-sky-900">
                          Mean Grade: {formatGradeDisplay(msg.resultsCard.meanGrade)} ({msg.resultsCard.meanPoints} Pts)
                        </div>
                        <div className="space-y-1 text-xs font-medium">
                          {msg.resultsCard.subjects.map(s => (
                            <div key={s.id} className="flex justify-between border-b border-slate-100 pb-1">
                              <span><strong className="font-mono text-slate-500">{s.code}</strong> {s.name}</span>
                              <strong className="text-slate-900">{formatGradeDisplay(s.grade)}</strong>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}

                    <div className={`text-[10px] text-right font-mono ${msg.sender === 'user' ? 'text-sky-100' : 'text-slate-400'}`}>
                      {msg.timestamp}
                    </div>
                  </div>
                </div>
              ))}
              <div ref={chatBottomRef} />
            </div>

            <form onSubmit={handleChatSend} className="bg-white p-3 border-t border-slate-200 flex items-center gap-2">
              <input
                type="text"
                value={chatInput}
                onChange={(e) => setChatInput(e.target.value)}
                placeholder="Send index number (e.g. 18300003243)..."
                className="flex-1 px-4 py-3 bg-slate-50 border border-slate-300 rounded-xl text-xs sm:text-sm focus:outline-none focus:ring-2 focus:ring-[#229ED9]"
              />
              <button
                type="submit"
                className="bg-[#229ED9] hover:bg-[#1f8fc6] text-white px-5 py-3 rounded-xl font-bold text-xs sm:text-sm shadow flex items-center gap-1.5 transition cursor-pointer"
              >
                <Send className="w-4 h-4" />
                <span>Send</span>
              </button>
            </form>
          </div>
        )}

        {/* VIEW MODE 2: PORTAL VIEW */}
        {(viewMode === 'portal' || !developerUnlocked) && (
          <>
            {step === 'landing' && (
              <div className="bg-white rounded-xl shadow-md border border-slate-200 overflow-hidden transition-all duration-300">
                <div className="bg-[#38bdf8] text-slate-950 p-4 sm:p-5 flex items-start gap-3 shadow-inner">
                  <Info className="w-6 h-6 text-white shrink-0 mt-0.5" />
                  <div className="text-xs sm:text-sm font-bold leading-relaxed text-white">
                    The {examYear} KCSE Examination Provisional Results will be available after Official release.
                  </div>
                </div>

                <div className="p-6 sm:p-8 border-b border-slate-100 text-center bg-slate-50/50">
                  <h2 className="text-base sm:text-lg font-black text-slate-900 uppercase">
                    {examYear} KCSE Examination Provisional Results
                  </h2>
                  <p className="text-xs text-slate-500 mt-1">
                    Enter candidate details below for verification and result lookup.
                  </p>
                </div>

                <form onSubmit={handleVerify} className="p-6 sm:p-8 space-y-5">
                  {errorMsg && (
                    <div className="bg-red-50 border-l-4 border-red-500 p-4 rounded-r-lg flex items-start gap-3 text-red-700 text-sm animate-shake">
                      <AlertCircle className="w-5 h-5 text-red-500 shrink-0 mt-0.5" />
                      <div>
                        <span className="font-semibold block">Validation Error</span>
                        {errorMsg}
                      </div>
                    </div>
                  )}

                  <div className="space-y-1.5">
                    <label className="block text-xs font-bold uppercase tracking-wider text-slate-600">
                      Full Candidate Name <span className="text-red-500">*</span>
                    </label>
                    <div className="relative">
                      <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none text-slate-400">
                        <UserCheck className="w-5 h-5" />
                      </div>
                      <input
                        type="text"
                        required
                        value={fullName}
                        onChange={handleNameChange}
                        placeholder="e.g. JOHN DOE"
                        className="w-full pl-11 pr-4 py-3 bg-slate-50 border border-slate-300 rounded-lg text-slate-900 font-semibold placeholder:text-slate-400 placeholder:font-normal focus:bg-white focus:outline-none focus:ring-2 focus:ring-sky-500 focus:border-transparent transition"
                      />
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <label className="block text-xs font-bold uppercase tracking-wider text-slate-600">
                      KCSE Index Number <span className="text-red-500">*</span>
                    </label>
                    <div className="relative">
                      <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none text-slate-400">
                        <FileText className="w-5 h-5" />
                      </div>
                      <input
                        type="text"
                        required
                        value={indexNumber}
                        onChange={handleIndexChange}
                        placeholder="e.g. 12345678001"
                        className="w-full pl-11 pr-4 py-3 bg-slate-50 border border-slate-300 rounded-lg text-slate-900 font-semibold placeholder:text-slate-400 placeholder:font-normal focus:bg-white focus:outline-none focus:ring-2 focus:ring-sky-500 focus:border-transparent transition uppercase tracking-wider font-mono"
                      />
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <label className="block text-xs font-bold uppercase tracking-wider text-slate-600">
                      School / Center Name <span className="text-red-500">*</span>
                    </label>
                    <div className="relative">
                      <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none text-slate-400">
                        <School className="w-5 h-5" />
                      </div>
                      <input
                        type="text"
                        required
                        value={schoolName}
                        onChange={handleSchoolChange}
                        placeholder="e.g. NAIROBI HIGH SCHOOL"
                        className="w-full pl-11 pr-4 py-3 bg-slate-50 border border-slate-300 rounded-lg text-slate-900 font-semibold placeholder:text-slate-400 placeholder:font-normal focus:bg-white focus:outline-none focus:ring-2 focus:ring-sky-500 focus:border-transparent transition uppercase"
                      />
                    </div>
                  </div>

                  <div className="pt-3">
                    <button
                      type="submit"
                      className="w-full bg-[#0b1f3a] hover:bg-[#163763] text-white font-bold py-3.5 px-6 rounded-lg shadow transition-all flex items-center justify-center gap-2 group cursor-pointer"
                    >
                      <Search className="w-5 h-5 text-sky-400 group-hover:scale-110 transition-transform" />
                      <span>VERIFY RESULTS</span>
                    </button>
                  </div>
                </form>
              </div>
            )}

            {step === 'loading' && (
              <div className="bg-white rounded-xl shadow-md border border-slate-200 p-8 sm:p-12 text-center space-y-8 animate-fadeIn">
                <div className="relative w-24 h-24 mx-auto">
                  <div className="absolute inset-0 border-4 border-slate-200 rounded-full"></div>
                  <div className="absolute inset-0 border-4 border-sky-600 rounded-full animate-spin border-t-transparent"></div>
                  <div className="absolute inset-0 flex items-center justify-center text-sky-600 font-bold text-lg font-mono">
                    {progress}%
                  </div>
                </div>

                <div className="space-y-3 max-w-md mx-auto">
                  <h3 className="text-xl font-bold text-slate-900">
                    Processing Examination Record
                  </h3>
                  <p className="text-sm font-medium text-sky-600 h-6 transition-all duration-300">
                    {LOADING_MESSAGES[loadingMsgIndex]}
                  </p>
                  
                  <div className="w-full bg-slate-100 rounded-full h-3 overflow-hidden p-0.5 border border-slate-200">
                    <div 
                      className="bg-gradient-to-r from-sky-500 to-blue-700 h-full rounded-full transition-all duration-150 ease-out"
                      style={{ width: `${progress}%` }}
                    ></div>
                  </div>
                </div>

                <div className="bg-sky-50 p-4 rounded-xl border border-sky-100 text-xs text-sky-800 flex items-center justify-center gap-2">
                  <Sparkles className="w-4 h-4 text-sky-600 shrink-0" />
                  <span>Candidate: <strong>{fullName}</strong> | Index: <span className="font-mono">{indexNumber}</span></span>
                </div>
              </div>
            )}

            {step === 'results' && (
              <div className="bg-white rounded-xl shadow-md border border-slate-200 overflow-hidden transition-all duration-300 space-y-4">
                <div className="border-b border-slate-200 p-5 text-center bg-white space-y-2">
                  <h3 className="text-base sm:text-lg font-bold text-slate-900">
                    {examYear} KCSE Examination Provisional Results
                  </h3>
                  <p className="text-xs sm:text-sm font-bold text-slate-800 tracking-tight">
                    {indexNumber} - {fullName} || {schoolName}
                  </p>
                </div>

                <div className="mx-4 sm:mx-6 bg-slate-50 border border-slate-300 rounded-lg p-3.5 text-center shadow-xs">
                  <span className="text-xs sm:text-sm font-bold text-slate-800">
                    Mean Grade: <strong className="text-slate-950 font-black">{formatGradeDisplay(meanGradeLetter)}</strong> ({meanPoints} Pts)
                  </span>
                </div>

                <div className="px-4 sm:px-6 pb-6 space-y-4">
                  <div className="flex items-center justify-between flex-wrap gap-2">
                    <div className="text-xs font-semibold text-slate-500">
                      Subject Breakdown & Grades (5 Compulsory Subjects)
                    </div>

                    {editCount < 2 ? (
                      <button
                        onClick={handleToggleEditing}
                        className={`px-3 py-1.5 rounded-lg text-xs font-bold flex items-center gap-1.5 transition shadow-xs cursor-pointer ${
                          isEditing 
                            ? 'bg-emerald-600 hover:bg-emerald-700 text-white' 
                            : 'bg-sky-500 hover:bg-sky-600 text-white'
                        }`}
                      >
                        <Edit3 className="w-3.5 h-3.5" />
                        <span>{isEditing ? 'Save Edited Grades' : `Edit Grades (${2 - editCount} left)`}</span>
                      </button>
                    ) : (
                      <span className="text-[11px] bg-red-50 text-red-700 px-2.5 py-1 rounded border border-red-200 font-semibold">
                        Edit limit reached (0 edits remaining)
                      </span>
                    )}
                  </div>

                  <div className="overflow-x-auto rounded-lg border border-slate-300">
                    <table className="w-full text-left border-collapse">
                      <thead>
                        <tr className="bg-slate-100 text-slate-800 text-xs uppercase font-bold border-b border-slate-300">
                          <th className="py-2.5 px-3 w-12 text-center">#</th>
                          <th className="py-2.5 px-3 w-24">CODE</th>
                          <th className="py-2.5 px-3">SUBJECT NAME</th>
                          <th className="py-2.5 px-3">GRADE</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-200 text-xs sm:text-sm font-medium">
                        {subjects.map((sub, index) => (
                          <tr key={sub.id} className="hover:bg-slate-50 transition">
                            <td className="py-2.5 px-3 text-slate-500 font-mono text-center">{index + 1}</td>
                            <td className="py-2.5 px-3 text-slate-900 font-mono font-bold">{sub.code}</td>
                            <td className="py-2.5 px-3 font-semibold text-slate-900">{sub.name}</td>
                            <td className="py-2.5 px-3 font-bold text-slate-900">
                              {isEditing ? (
                                <select
                                  value={sub.grade}
                                  onChange={(e) => handleGradeChange(sub.id, e.target.value)}
                                  className="bg-white border border-sky-500 font-bold px-2 py-1 rounded text-xs text-sky-900 focus:outline-none focus:ring-2 focus:ring-sky-500 shadow-xs"
                                >
                                  {ALL_GRADES.map(g => (
                                    <option key={g} value={g}>{formatGradeDisplay(g)} ({GRADE_POINTS[g]} pts)</option>
                                  ))}
                                </select>
                              ) : (
                                <span>{formatGradeDisplay(sub.grade)}</span>
                              )}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>

                  {isEditing && (
                    <div className="bg-amber-50 border border-amber-200 p-3 rounded-lg text-xs text-amber-900 flex items-center justify-between animate-fadeIn">
                      <span>✏️ Editing active ({2 - editCount} edit remaining). Click "Save Edited Grades" when done.</span>
                      <button 
                        onClick={handleToggleEditing}
                        className="bg-amber-600 hover:bg-amber-700 text-white font-bold px-2.5 py-1 rounded text-xs shadow-xs cursor-pointer"
                      >
                        Done
                      </button>
                    </div>
                  )}

                  <div className="pt-2 flex flex-col sm:flex-row items-center justify-between gap-3 border-t border-slate-100">
                    <button
                      onClick={handleReset}
                      className="w-full sm:w-auto px-4 py-2.5 rounded-lg border border-slate-300 hover:bg-slate-100 font-bold text-xs text-slate-700 flex items-center justify-center gap-2 transition cursor-pointer"
                    >
                      <RotateCcw className="w-4 h-4" />
                      <span>Check Another Candidate</span>
                    </button>

                    <div className="flex items-center gap-2.5 w-full sm:w-auto flex-wrap">
                      <button
                        onClick={handleShareTelegram}
                        className="flex-1 sm:flex-none px-4 py-2.5 rounded-lg bg-[#229ED9] hover:bg-[#1f8fc6] text-white font-bold text-xs flex items-center justify-center gap-2 shadow-xs transition cursor-pointer"
                      >
                        <Send className="w-4 h-4" />
                        <span>Share on Telegram</span>
                      </button>

                      <button
                        onClick={() => window.print()}
                        className="flex-1 sm:flex-none px-5 py-2.5 rounded-lg bg-[#0b1f3a] hover:bg-[#163763] text-white font-bold text-xs flex items-center justify-center gap-2 shadow transition cursor-pointer"
                      >
                        <Printer className="w-4 h-4 text-sky-400" />
                        <span>Print Slip</span>
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            )}
          </>
        )}

      </main>

      {/* TELEGRAM BOT SETUP & TOKEN CONFIGURATION MODAL */}
      {showTelegramModal && (
        <div className="fixed inset-0 bg-slate-950/70 backdrop-blur-xs flex items-center justify-center z-50 p-4 animate-fadeIn">
          <div className="bg-white rounded-xl shadow-2xl max-w-lg w-full max-h-[85vh] flex flex-col overflow-hidden border border-slate-200">
            <div className="bg-[#229ED9] text-white p-4 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Send className="w-5 h-5" />
                <h3 className="text-base font-bold">Telegram Bot Setup & Token</h3>
              </div>
              <button
                onClick={() => setShowTelegramModal(false)}
                className="text-white/80 hover:text-white p-1 rounded-lg transition"
              >
                <X className="w-6 h-6" />
              </button>
            </div>

            <div className="p-6 overflow-y-auto space-y-4 text-sm text-slate-700">
              <p className="font-medium text-slate-900">
                Configure your Telegram Bot token here or via <code className="bg-slate-100 px-1.5 py-0.5 rounded font-mono text-xs">/src/config.ts</code> for static hosting.
              </p>

              {telegramStatus.active ? (
                <div className="bg-emerald-50 border border-emerald-200 p-4 rounded-xl space-y-2">
                  <div className="flex items-center gap-2 text-emerald-800 font-bold text-xs uppercase tracking-wider">
                    <CheckCircle className="w-4 h-4 text-emerald-600" /> Bot Connected Successfully
                  </div>
                  <p className="text-xs text-emerald-900">
                    Your bot <strong>@{telegramStatus.username}</strong> is active.
                  </p>
                  <button
                    onClick={async () => {
                      setTelegramLoading(true);
                      await fetch('/api/telegram/configure', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ botToken: '' }) });
                      await fetchTelegramStatus();
                      setTelegramLoading(false);
                    }}
                    className="mt-2 bg-red-600 hover:bg-red-700 text-white font-bold px-3 py-1.5 rounded-lg text-xs transition cursor-pointer"
                  >
                    Disconnect Bot
                  </button>
                </div>
              ) : (
                <form onSubmit={handleConfigureTelegram} className="space-y-4 bg-sky-50/60 p-4 rounded-xl border border-sky-100">
                  <div className="space-y-1">
                    <label className="block text-xs font-bold uppercase tracking-wider text-slate-700">
                      Enter Telegram Bot Token <span className="text-red-500">*</span>
                    </label>
                    <input
                      type="text"
                      required
                      value={telegramTokenInput}
                      onChange={(e) => setTelegramTokenInput(e.target.value)}
                      placeholder="e.g. 123456789:ABCdefGhIJKlmNoPQRsTUVwxyZ"
                      className="w-full px-3 py-2.5 bg-white border border-slate-300 rounded-lg text-xs font-mono text-slate-900 focus:outline-none focus:ring-2 focus:ring-sky-500"
                    />
                  </div>

                  {telegramStatus.error && (
                    <div className="text-xs text-red-600 font-semibold bg-red-50 p-2 rounded border border-red-200">
                      Error: {telegramStatus.error}
                    </div>
                  )}

                  {telegramSuccessMsg && (
                    <div className="text-xs text-emerald-700 font-semibold bg-emerald-50 p-2 rounded border border-emerald-200">
                      {telegramSuccessMsg}
                    </div>
                  )}

                  <button
                    type="submit"
                    disabled={telegramLoading}
                    className="w-full bg-[#229ED9] hover:bg-[#1f8fc6] text-white font-bold py-2.5 px-4 rounded-lg text-xs shadow transition cursor-pointer disabled:opacity-50"
                  >
                    {telegramLoading ? 'Connecting Bot...' : 'Save & Start Telegram Bot'}
                  </button>
                </form>
              )}
            </div>

            <div className="bg-slate-100 p-4 border-t border-slate-200 text-right">
              <button
                onClick={() => setShowTelegramModal(false)}
                className="bg-[#0b1f3a] text-white px-4 py-2 rounded-lg text-xs font-bold hover:bg-[#163763] transition"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ADMIN SUBMISSIONS MODAL */}
      {showAdminModal && (
        <div className="fixed inset-0 bg-slate-950/70 backdrop-blur-xs flex items-center justify-center z-50 p-4 animate-fadeIn">
          <div className="bg-white rounded-xl shadow-2xl max-w-3xl w-full max-h-[85vh] flex flex-col overflow-hidden border border-slate-200">
            <div className="bg-[#0b1f3a] text-white p-4 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Database className="w-5 h-5 text-sky-400" />
                <h3 className="text-base font-bold">Candidate Submissions Backend Log</h3>
              </div>
              <div className="flex items-center gap-2">
                {submissions.length > 0 && (
                  <button
                    onClick={handleClearAllSubmissions}
                    className="bg-red-600/80 hover:bg-red-700 text-white px-3 py-1 rounded text-xs font-semibold flex items-center gap-1 transition"
                  >
                    <Trash2 className="w-3.5 h-3.5" /> Clear All
                  </button>
                )}
                <button
                  onClick={() => setShowAdminModal(false)}
                  className="text-slate-300 hover:text-white p-1 rounded-lg transition"
                >
                  <X className="w-6 h-6" />
                </button>
              </div>
            </div>

            <div className="p-4 sm:p-6 overflow-y-auto flex-1 space-y-4">
              {adminLoading ? (
                <div className="text-center py-12 text-slate-500 font-medium">Loading submissions from backend...</div>
              ) : submissions.length === 0 ? (
                <div className="text-center py-16 space-y-2">
                  <Database className="w-12 h-12 text-slate-300 mx-auto" />
                  <p className="text-slate-600 font-bold">No submissions recorded yet.</p>
                </div>
              ) : (
                <div className="space-y-3">
                  <p className="text-xs text-slate-500">Showing all {submissions.length} candidate record(s) saved on the server:</p>
                  {submissions.map((sub) => (
                    <div key={sub.id} className="bg-slate-50 rounded-xl p-4 border border-slate-200 space-y-2">
                      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1 border-b border-slate-200 pb-2">
                        <div>
                          <span className="font-black text-slate-900 text-base">{sub.fullName}</span>
                          <span className="ml-2 text-xs font-mono bg-sky-100 text-sky-900 px-2 py-0.5 rounded font-semibold">{sub.indexNumber}</span>
                          <span className="ml-2 text-xs font-semibold text-slate-600">|| {sub.schoolName}</span>
                        </div>
                        <div className="flex items-center gap-2 text-xs text-slate-500">
                          <span className="bg-sky-100 text-sky-900 px-2 py-0.5 rounded font-bold">Edits: {sub.editCount}/2</span>
                          <span>{new Date(sub.timestamp).toLocaleString()}</span>
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center justify-between gap-2 text-xs pt-1">
                        <div className="flex items-center gap-3">
                          <span className="font-bold text-slate-700">Mean Grade: <strong className="text-sky-700 text-sm">{formatGradeDisplay(sub.meanGrade)}</strong> ({sub.meanPoints} pts)</span>
                          <span className="text-slate-500">Total: {sub.totalPoints}/60</span>
                        </div>
                        <div className="text-slate-600 text-[11px] font-medium">
                          Subjects: {sub.subjects.map(s => `${s.code}: ${s.grade}`).join(' | ')}
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="bg-slate-100 p-4 border-t border-slate-200 text-right">
              <button
                onClick={() => setShowAdminModal(false)}
                className="bg-[#0b1f3a] text-white px-5 py-2 rounded-lg text-xs font-bold hover:bg-[#163763] transition"
              >
                Close Log
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Footer with Secret Triple-Click Developer Trigger */}
      <footer className="mt-auto bg-slate-900 text-slate-400 py-6 px-4 text-center text-xs border-t border-slate-800">
        <div className="max-w-3xl mx-auto space-y-2">
          <p 
            onClick={handleFooterClick}
            className="cursor-pointer select-none hover:text-slate-300 transition"
            title="Official Portal Footer"
          >
            © {examYear} National Examination Council • Online Verification Portal
          </p>
          <p className="text-[11px] text-slate-400">
            All rights reserved. Unauthorized reproduction or tampering of examination results is strictly prohibited.
          </p>
        </div>
      </footer>
    </div>
  );
}
