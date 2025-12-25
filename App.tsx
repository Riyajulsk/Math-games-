import React, { useState, useEffect, useMemo, useRef } from 'react';
import { MathProblem, GameState, Difficulty, GameMode } from './types';
import { generateProblem } from './engine/mathEngine';
import { getMathTip } from './services/geminiService';
import Button from './components/Button';
import GameCard from './components/GameCard';

const INITIAL_TIME = 45;
const SCORE_PER_LEVEL = 150;

const App: React.FC = () => {
  const [gameState, setGameState] = useState<GameState>({
    score: 0,
    streak: 0,
    level: 1,
    highScore: parseInt(localStorage.getItem('math_pulse_highscore') || '0'),
    timeLeft: INITIAL_TIME,
    status: 'idle',
    totalAnswered: 0,
    correctAnswered: 0
  });

  const [difficulty, setDifficulty] = useState<Difficulty>('easy');
  const [mode, setMode] = useState<GameMode>('choice');
  const [currentProblem, setCurrentProblem] = useState<MathProblem | null>(null);
  const [feedback, setFeedback] = useState<'correct' | 'wrong' | null>(null);
  const [aiTip, setAiTip] = useState<string | null>(null);
  const [isProcessing, setIsProcessing] = useState(false);
  const [mascotText, setMascotText] = useState("Let's play!");
  const [showMascotBubble, setShowMascotBubble] = useState(true);
  
  const audioCtxRef = useRef<AudioContext | null>(null);

  const initAudio = () => {
    if (!audioCtxRef.current) {
      audioCtxRef.current = new (window.AudioContext || (window as any).webkitAudioContext)();
    }
  };

  const triggerHaptic = (type: 'success' | 'error') => {
    if (navigator.vibrate) {
      if (type === 'success') {
        navigator.vibrate(20); // Short tap
      } else {
        navigator.vibrate([40, 30, 40]); // Double thump
      }
    }
  };

  const playSound = (type: 'correct' | 'wrong' | 'start' | 'reward' | 'level' | 'burp') => {
    initAudio();
    const ctx = audioCtxRef.current!;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.connect(gain);
    gain.connect(ctx.destination);
    const now = ctx.currentTime;

    if (type === 'correct') {
      osc.type = 'sine';
      osc.frequency.setValueAtTime(523.25, now);
      osc.frequency.exponentialRampToValueAtTime(1046.50, now + 0.1);
      gain.gain.setValueAtTime(0.1, now);
      gain.gain.exponentialRampToValueAtTime(0.01, now + 0.3);
      osc.start(now);
      osc.stop(now + 0.3);
      triggerHaptic('success');
    } else if (type === 'burp') {
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(100, now);
      osc.frequency.exponentialRampToValueAtTime(40, now + 0.5);
      gain.gain.setValueAtTime(0.1, now);
      gain.gain.exponentialRampToValueAtTime(0.01, now + 0.5);
      osc.start(now);
      osc.stop(now + 0.5);
    } else if (type === 'level') {
      osc.type = 'triangle';
      [440, 554, 659, 880, 1108].forEach((f, i) => {
        osc.frequency.setValueAtTime(f, now + i * 0.1);
      });
      gain.gain.setValueAtTime(0.1, now);
      gain.gain.exponentialRampToValueAtTime(0.01, now + 0.6);
      osc.start(now);
      osc.stop(now + 0.6);
      if (navigator.vibrate) navigator.vibrate([30, 50, 30, 50, 100]);
    } else if (type === 'wrong') {
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(220, now);
      osc.frequency.exponentialRampToValueAtTime(110, now + 0.3);
      gain.gain.setValueAtTime(0.1, now);
      gain.gain.exponentialRampToValueAtTime(0.01, now + 0.3);
      osc.start(now);
      osc.stop(now + 0.3);
      triggerHaptic('error');
    } else if (type === 'start') {
      osc.type = 'square';
      [440, 554, 659, 880].forEach((f, i) => osc.frequency.setValueAtTime(f, now + i * 0.08));
      gain.gain.setValueAtTime(0.05, now);
      gain.gain.exponentialRampToValueAtTime(0.01, now + 0.4);
      osc.start(now);
      osc.stop(now + 0.4);
    }
  };

  const speak = (text: string) => {
    setMascotText(text);
    setShowMascotBubble(true);
    if ('speechSynthesis' in window) {
      window.speechSynthesis.cancel();
      const utterance = new SpeechSynthesisUtterance(text);
      utterance.pitch = 1.8; 
      utterance.rate = 1.1;
      const voices = window.speechSynthesis.getVoices();
      const preferred = voices.find(v => v.name.includes('Kid') || v.name.includes('Samantha') || v.name.includes('Google'));
      if (preferred) utterance.voice = preferred;
      window.speechSynthesis.speak(utterance);
    }
    setTimeout(() => setShowMascotBubble(false), 3000);
  };

  const startNewGame = () => {
    initAudio();
    setGameState({
      score: 0,
      streak: 0,
      level: 1,
      highScore: parseInt(localStorage.getItem('math_pulse_highscore') || '0'),
      timeLeft: INITIAL_TIME,
      status: 'playing',
      totalAnswered: 0,
      correctAnswered: 0
    });
    setAiTip(null);
    playSound('start');
    speak("Go Hero! Let's get silly!");
    nextQuestion(1);
  };

  const nextQuestion = (level: number) => {
    const problem = generateProblem(difficulty, mode, level);
    setCurrentProblem(problem);
    setFeedback(null);
    setIsProcessing(false);
  };

  const handleAnswer = async (userAnswer: string | number) => {
    if (isProcessing || !currentProblem) return;
    setIsProcessing(true);

    const isCorrect = userAnswer.toString().toUpperCase() === currentProblem.answer.toString().toUpperCase();

    setGameState(prev => ({
      ...prev,
      totalAnswered: prev.totalAnswered + 1,
      correctAnswered: isCorrect ? prev.correctAnswered + 1 : prev.correctAnswered
    }));

    if (isCorrect) {
      setFeedback('correct');
      playSound('correct');
      if (mode === 'monster_munch') playSound('burp');
      
      const cheers = ["Yippee! 🌈", "Star! ⭐", "Magic! 🪄", "Boom! 💥", "Wow! 🐯", "Silly Goose! 🦆", "Burp! 🫢"];
      speak(cheers[Math.floor(Math.random() * cheers.length)]);

      setGameState(prev => {
        const bonus = Math.floor(prev.streak / 5) * 5;
        const newScore = prev.score + 10 + bonus;
        const newStreak = prev.streak + 1;
        const newLevel = Math.floor(newScore / SCORE_PER_LEVEL) + 1;
        
        if (newLevel > prev.level) {
          playSound('level');
          speak(`Level ${newLevel}! High Five! 🐾`);
        }

        return { ...prev, score: newScore, streak: newStreak, level: newLevel, timeLeft: Math.min(prev.timeLeft + 3, INITIAL_TIME + 20) };
      });
      
      setTimeout(() => nextQuestion(gameState.level), 700);
    } else {
      setFeedback('wrong');
      playSound('wrong');
      const funnyFails = ["Whoopsie! 💩", "Wait, what? 🤡", "Almost had it! 🦖", "Monkey brains! 🐒"];
      speak(funnyFails[Math.floor(Math.random() * funnyFails.length)]);
      
      setGameState(prev => ({ ...prev, streak: 0 }));
      const tip = await getMathTip(currentProblem.question, userAnswer.toString());
      setAiTip(tip);
      setTimeout(() => nextQuestion(gameState.level), 2000);
    }
  };

  useEffect(() => {
    let timer: any;
    if (gameState.status === 'playing' && gameState.timeLeft > 0) {
      timer = setInterval(() => {
        setGameState(prev => {
          if (prev.timeLeft <= 1) {
            clearInterval(timer);
            speak("Time is up! You're a Math Wizard! 🍭");
            return { ...prev, timeLeft: 0, status: 'gameover' };
          }
          return { ...prev, timeLeft: prev.timeLeft - 1 };
        });
      }, 1000);
    }
    return () => clearInterval(timer);
  }, [gameState.status]);

  useEffect(() => {
    if (gameState.score > gameState.highScore) {
      setGameState(prev => ({ ...prev, highScore: prev.score }));
      localStorage.setItem('math_pulse_highscore', gameState.score.toString());
    }
  }, [gameState.score]);

  const levelProgress = useMemo(() => (gameState.score % SCORE_PER_LEVEL) / SCORE_PER_LEVEL * 100, [gameState.score]);
  const accuracy = gameState.totalAnswered > 0 ? Math.round((gameState.correctAnswered / gameState.totalAnswered) * 100) : 100;
  
  const reward = useMemo(() => {
    if (accuracy === 100) return { name: "Pro Fart Listener", badge: "💎", bg: "bg-[#B892FF]" };
    if (accuracy >= 85) return { name: "Unicorn Whisperer", badge: "🥇", bg: "bg-[#FFD670]" };
    return { name: "Dancing Banana", badge: "🥉", bg: "bg-[#99FFD3]" };
  }, [accuracy]);

  const modeLabels: Record<GameMode, { label: string, icon: string, color: string }> = {
    monster_munch: { label: 'Monster Munch', icon: '👹', color: 'bg-[#FF85B3]' },
    choice: { label: 'Potions', icon: '🧪', color: 'bg-[#B892FF]' },
    classic: { label: 'Number', icon: '⌨️', color: 'bg-[#70D6FF]' },
    comparison: { label: 'Balance', icon: '⚖️', color: 'bg-[#99FFD3]' },
    sequence: { label: 'Patterns', icon: '🔢', color: 'bg-[#FFD670]' },
    missing_op: { label: 'Hunter', icon: '❓', color: 'bg-[#FF85B3]' },
    true_false: { label: 'Yes/No', icon: '✅', color: 'bg-[#FFD670]' }
  };

  return (
    <div className="flex flex-col h-full w-full relative pt-[env(safe-area-inset-top)] pb-[env(safe-area-inset-bottom)]">
      
      {/* HUD - Native feeling top bar */}
      {gameState.status === 'playing' && (
        <header className="sticky top-0 left-0 w-full p-2 md:p-4 grid grid-cols-3 items-center z-50 pointer-events-none gap-2 bg-[#FFF9F2]/80 backdrop-blur-sm">
          <div className="flex flex-col gap-1">
            <button onClick={() => setGameState(prev => ({ ...prev, status: 'idle' }))} className="pointer-events-auto bg-white text-[#FF85B3] w-10 h-10 rounded-xl sticker-effect flex items-center justify-center">
              <i className="fas fa-home text-lg"></i>
            </button>
            <div className="bg-white rounded-xl p-2 sticker-effect pointer-events-auto flex flex-col">
              <div className="text-[8px] font-black uppercase text-slate-400 leading-none">Score 🍭</div>
              <div className="text-sm font-black text-[#FFD670] leading-tight">{gameState.score}</div>
            </div>
          </div>

          <div className="flex flex-col items-center">
            <div className="bg-white rounded-2xl px-3 py-2 flex items-center gap-2 sticker-effect pointer-events-auto">
              <div className="text-center">
                <div className="text-[8px] font-black uppercase text-slate-400 leading-none">Clock ⏰</div>
                <div className={`text-sm font-black ${gameState.timeLeft < 10 ? 'text-[#FF85B3] animate-pulse' : 'text-[#70D6FF]'}`}>{gameState.timeLeft}s</div>
              </div>
              <div className="w-0.5 h-6 bg-slate-50 rounded-full" />
              <div className="text-center">
                <div className="text-[8px] font-black uppercase text-slate-400 leading-none">🔥</div>
                <div className="text-sm font-black text-orange-400 leading-none">{gameState.streak}</div>
              </div>
            </div>
          </div>

          <div className="flex flex-col items-end">
            <div className="bg-white rounded-xl px-3 py-2 sticker-effect pointer-events-auto text-right">
              <div className="text-[8px] font-black uppercase text-slate-400 leading-none">Lvl 🐾</div>
              <div className="text-sm font-black text-[#B892FF] leading-none">#{gameState.level}</div>
            </div>
          </div>
        </header>
      )}

      {/* Hero Mascot */}
      {(gameState.status === 'playing' || gameState.status === 'idle') && (
        <div className="fixed bottom-4 right-4 z-[100] flex flex-col items-end pointer-events-none">
          {showMascotBubble && (
            <div className="speech-bubble mb-2 animate-bounce text-[10px] font-black text-slate-700 max-w-[120px] text-center">
              {mascotText}
            </div>
          )}
          <div className="w-16 h-16 bg-[#FFD670] rounded-full border-2 border-white shadow-xl flex items-center justify-center text-3xl animate-float sticker-effect pointer-events-auto">
            <i className="fas fa-otter"></i>
          </div>
        </div>
      )}

      {/* Main Content Area */}
      <main className="flex-1 flex flex-col items-center justify-center p-4 overflow-y-auto">
        
        {/* Idle Screen */}
        {gameState.status === 'idle' && (
          <div className="max-w-4xl w-full text-center space-y-6 animate-in fade-in zoom-in duration-500">
            <div className="space-y-2">
              <div className="inline-block bg-white px-4 py-1.5 rounded-full text-[#70D6FF] font-black text-[10px] sticker-effect animate-jiggle">
                 HI, SILLY GENIUS! 🤡
              </div>
              <h1 className="text-5xl font-black text-slate-800 drop-shadow-[0_6px_0_#FFE5D9]">
                Math<span className="text-[#70D6FF]">Pulse</span><span className="text-[#FFD670]">!</span>
              </h1>
            </div>

            <div className="bg-white rounded-3xl p-6 space-y-8 sticker-effect border-white shadow-2xl">
              <div className="grid grid-cols-1 gap-6">
                <div className="space-y-2 text-left">
                  <label className="text-[10px] font-black uppercase text-slate-400 tracking-widest ml-2">1. Difficulty 🦁</label>
                  <div className="grid grid-cols-3 gap-2">
                    {(['easy', 'medium', 'hard'] as Difficulty[]).map(d => (
                      <button key={d} onClick={() => setDifficulty(d)} className={`py-3 rounded-xl font-black text-sm transition-all border-b-4 ${difficulty === d ? 'bg-[#70D6FF] text-white border-[#5BB8E0] -translate-y-0.5' : 'bg-slate-50 text-slate-400 border-slate-200'}`}>
                        {d === 'easy' ? '⭐' : d === 'medium' ? '💎' : '👑'}
                      </button>
                    ))}
                  </div>
                </div>
                <div className="space-y-2 text-left">
                  <label className="text-[10px] font-black uppercase text-slate-400 tracking-widest ml-2">2. Pick Fun! 🧩</label>
                  <div className="grid grid-cols-3 gap-2">
                    {(Object.keys(modeLabels) as GameMode[]).map(m => (
                      <button key={m} onClick={() => setMode(m)} className={`p-2 rounded-xl transition-all border-b-4 flex flex-col items-center gap-0.5 ${mode === m ? `${modeLabels[m].color} text-white border-black/10 -translate-y-0.5` : 'bg-slate-100 text-slate-400 border-slate-200'}`}>
                        <span className="text-xl">{modeLabels[m].icon}</span>
                        <span className="font-black text-[8px] uppercase truncate w-full text-center">{modeLabels[m].label.split(' ')[0]}</span>
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              <Button onClick={startNewGame} variant="success" className="w-full py-6 text-2xl rounded-2xl border-b-8">
                LET'S GO! 🚀
              </Button>
            </div>
            
            <div className="text-[10px] font-black text-slate-300 uppercase tracking-widest">
              Best Score: {gameState.highScore}
            </div>
          </div>
        )}

        {/* Game Loop Screen */}
        {gameState.status === 'playing' && currentProblem && (
          <div className="w-full max-w-2xl flex flex-col items-center gap-6 animate-in fade-in slide-in-from-bottom-8">
            <GameCard problem={currentProblem} onAnswer={handleAnswer} feedback={feedback} />
            {aiTip && (
              <div className="w-full bg-white border-4 border-[#FDFFB6] rounded-2xl p-4 sticker-effect animate-in slide-in-from-bottom-4 shadow-lg">
                <div className="flex items-center gap-3">
                  <div className="bg-[#FFD670] text-white w-10 h-10 rounded-xl flex items-center justify-center text-xl shadow-md shrink-0"><i className="fas fa-lightbulb"></i></div>
                  <p className="text-slate-700 font-bold text-xs italic">"{aiTip}"</p>
                </div>
              </div>
            )}
          </div>
        )}

        {/* Results Screen */}
        {gameState.status === 'gameover' && (
          <div className="max-w-xl w-full text-center space-y-6 animate-in zoom-in fade-in duration-500 bg-white p-6 rounded-[40px] sticker-effect relative overflow-hidden">
            <div className="rainbow-bg absolute top-0 left-0 w-full h-2"></div>
            <div className={`${reward.bg} border-4 border-white rounded-3xl w-32 h-32 flex flex-col items-center justify-center mx-auto mb-4 shadow-xl animate-bounce`}>
              <div className="text-5xl">{reward.badge}</div>
              <div className="absolute -bottom-2 bg-white px-3 py-0.5 rounded-full text-[8px] font-black uppercase tracking-widest text-slate-700">{reward.name}</div>
            </div>
            <div className="space-y-1">
              <h2 className="text-4xl font-black text-slate-800 tracking-tighter">DONE! 🎈</h2>
              <p className="text-[10px] font-black text-slate-400">YOU ARE A HERO!</p>
            </div>
            <div className="grid grid-cols-3 gap-2">
              <div className="bg-[#FDFFB6] p-2 rounded-2xl border-b-4 border-[#EAD9C8]">
                <div className="text-[8px] font-black">Score</div>
                <div className="text-xl font-black">{gameState.score}</div>
              </div>
              <div className="bg-[#99FFD3] p-2 rounded-2xl border-b-4 border-[#B8EAD9]">
                <div className="text-[8px] font-black">Acc</div>
                <div className="text-xl font-black">{accuracy}%</div>
              </div>
              <div className="bg-[#70D6FF] p-2 rounded-2xl border-b-4 border-[#5BB8E0]">
                <div className="text-[8px] font-black">Lvl</div>
                <div className="text-xl font-black">{gameState.level}</div>
              </div>
            </div>
            <div className="space-y-3 pt-4">
              <Button onClick={startNewGame} variant="primary" className="w-full py-5 text-xl rounded-2xl">MORE SILLY! 🦖</Button>
              <Button variant="ghost" onClick={() => setGameState(prev => ({ ...prev, status: 'idle' }))} className="w-full py-3 text-sm rounded-xl opacity-60">HOME 🏠</Button>
            </div>
          </div>
        )}
      </main>
    </div>
  );
};

export default App;