import React, { useState } from 'react';
import { CheckCircle2, Plus, RotateCcw } from 'lucide-react';
import { useApp } from '../../data/dataService';
import { calculateGrade, calculateMcqScore } from '../../utils/logic';
import type { Exam } from '../../types';
import { EmptyState, StatusLabel } from '../ui/SharedUI';

export const AcademicsModule: React.FC<{ view: 'examinations' | 'mcq' | 'question-bank' | 'results' }> = ({ view }) => {
  const { db, updateDb, pushToast, tr } = useApp();
  const [answers, setAnswers] = useState<Record<string, number>>({});
  const [negativeMark, setNegativeMark] = useState(0.25);
  const [submitted, setSubmitted] = useState(false);

  const [newQ, setNewQ] = useState({ subject: '', topic: '', question: '', a: '', b: '', c: '', d: '', correctIndex: 0 });
  const [examTitle, setExamTitle] = useState('');
  const [examClassId, setExamClassId] = useState('');
  const [examType, setExamType] = useState<Exam['type']>('Term');
  const [examDate, setExamDate] = useState(new Date().toISOString().slice(0, 10));
  const [examMaxMarks, setExamMaxMarks] = useState('100');

  const [resExamId, setResExamId] = useState('');
  const [resStudentId, setResStudentId] = useState('');
  const [resMarks, setResMarks] = useState('');
  const [resRemarks, setResRemarks] = useState('');

  const addQuestion = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newQ.question.trim() || !newQ.a.trim() || !newQ.b.trim()) return;
    updateDb((prev) => ({
      ...prev,
      questionBank: [
        {
          id: `q-${Date.now()}`,
          subject: newQ.subject.trim() || 'General',
          topic: newQ.topic.trim() || 'General',
          difficulty: 'Medium',
          question: newQ.question.trim(),
          options: [newQ.a.trim(), newQ.b.trim(), newQ.c.trim() || 'Option C', newQ.d.trim() || 'Option D'],
          correctIndex: newQ.correctIndex,
          marks: 2,
          explanation: '',
        },
        ...prev.questionBank,
      ],
    }));
    setNewQ({ subject: '', topic: '', question: '', a: '', b: '', c: '', d: '', correctIndex: 0 });
    pushToast('Question added to question bank.', 'success');
  };

  const addExam = (e: React.FormEvent) => {
    e.preventDefault();
    if (!examTitle.trim()) return;
    updateDb((prev) => ({
      ...prev,
      exams: [
        {
          id: `ex-${Date.now()}`,
          title: examTitle.trim(),
          classId: examClassId || db.classes[0]?.id || '',
          type: examType,
          date: examDate,
          durationMinutes: 60,
          maxMarks: Math.max(1, Number(examMaxMarks) || 100),
          negativeMarking: 0.25,
          status: 'scheduled',
        },
        ...prev.exams,
      ],
    }));
    setExamTitle('');
    pushToast('Examination scheduled.', 'success');
  };

  const addResult = (e: React.FormEvent) => {
    e.preventDefault();
    const examId = resExamId || db.exams[0]?.id || '';
    const studentId = resStudentId || db.students[0]?.id || '';
    const exam = db.exams.find((x) => x.id === examId);
    const marks = Number(resMarks);
    if (!examId || !studentId || !Number.isFinite(marks) || marks < 0) return;
    updateDb((prev) => ({
      ...prev,
      results: [
        {
          id: `res-${Date.now()}`,
          examId,
          studentId,
          marks,
          maxMarks: exam?.maxMarks ?? 100,
          remarks: resRemarks.trim(),
        },
        ...prev.results,
      ],
    }));
    setResMarks('');
    setResRemarks('');
    pushToast('Assessment result recorded.', 'success');
  };

  if (view === 'mcq') {
    if (db.questionBank.length === 0) {
      return (
        <div className="space-y-5 max-w-4xl">
          <h1 className="text-2xl font-bold" style={{ color: 'var(--theme-primary)' }}>{tr('Online MCQ Examination')}</h1>
          <EmptyState
            title="No MCQ questions yet"
            description="Add questions in the Question Bank before taking or assigning an online MCQ assessment."
          />
        </div>
      );
    }

    const score = calculateMcqScore(db.questionBank, answers, negativeMark);
    const grade = calculateGrade(score.percentage);
    return (
      <div className="space-y-5 max-w-4xl">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold" style={{ color: 'var(--theme-primary)' }}>{tr('Online MCQ Examination')}</h1>
            <p className="text-sm text-[#64748B] mt-0.5">{tr('Automatic marking with configurable negative penalty per wrong answer.')}</p>
          </div>
          <label className="text-xs font-semibold inline-flex items-center gap-2" style={{ color: 'var(--theme-primary)' }}>
            {tr('Negative mark:')}
            <select value={negativeMark} onChange={(e) => setNegativeMark(Number(e.target.value))} className="px-2 py-1 border border-slate-300 rounded bg-white font-mono-num">
              <option value={0}>0</option>
              <option value={0.25}>-0.25</option>
              <option value={0.5}>-0.50</option>
            </select>
          </label>
        </div>

        {submitted && (
          <div className="theme-card-tint rounded-xl p-5 flex flex-wrap items-center justify-between gap-4">
            <div>
              <p className="text-xs font-semibold" style={{ color: 'var(--theme-accent)' }}>{tr('Auto-Graded Result')}</p>
              <p className="text-2xl font-bold font-mono-num mt-1" style={{ color: 'var(--theme-primary)' }}>
                {score.finalScore} / {score.maxScore} ({score.percentage}%) — {tr('Grade')} {grade.grade}
              </p>
              <p className="text-xs text-[#475569] mt-1">
                {tr('Correct')}: {score.correctCount} · {tr('Wrong')}: {score.wrongCount} · {tr('Unanswered')}: {score.unansweredCount}
              </p>
            </div>
            <button
              type="button"
              onClick={() => {
                setSubmitted(false);
                setAnswers({});
              }}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold bg-white border border-slate-300 rounded-lg"
            >
              <RotateCcw className="w-3.5 h-3.5" /> {tr('Retake Quiz')}
            </button>
          </div>
        )}

        <div className="space-y-4">
          {db.questionBank.map((q, idx) => (
            <div key={q.id} className="bg-white border border-slate-200 rounded-xl p-5">
              <p className="text-xs text-[#64748B] mb-1">Q{idx + 1} · {tr(q.subject)} · {q.topic} · {q.marks} {tr('marks')}</p>
              <p className="text-sm font-bold" style={{ color: 'var(--theme-primary)' }}>{q.question}</p>
              <div className="mt-3 grid grid-cols-1 sm:grid-cols-2 gap-2">
                {q.options.map((opt, optIdx) => {
                  const chosen = answers[q.id] === optIdx;
                  const isCorrect = submitted && optIdx === q.correctIndex;
                  const isWrongChosen = submitted && chosen && optIdx !== q.correctIndex;
                  return (
                    <button
                      key={`${q.id}-${optIdx}`}
                      type="button"
                      disabled={submitted}
                      onClick={() => setAnswers((prev) => ({ ...prev, [q.id]: optIdx }))}
                      className={`text-left px-3.5 py-2.5 text-xs rounded-lg border transition-colors ${
                        isCorrect
                          ? 'bg-green-50 border-[#16A34A] text-[#15803D] font-semibold'
                          : isWrongChosen
                          ? 'bg-red-50 border-[#DC2626] text-[#DC2626]'
                          : chosen
                          ? 'theme-card-tint font-semibold'
                          : 'bg-white border-slate-200 text-[#475569] hover:border-slate-400'
                      }`}
                    >
                      {String.fromCharCode(65 + optIdx)}. {opt}
                    </button>
                  );
                })}
              </div>
              {submitted && q.explanation && <p className="text-xs text-[#64748B] mt-3 pt-2 border-t border-slate-100">{tr('Explanation')}: {q.explanation}</p>}
            </div>
          ))}
        </div>

        {!submitted && (
          <button
            type="button"
            onClick={() => {
              setSubmitted(true);
              pushToast('MCQ exam auto-graded.', 'success');
            }}
            className="theme-accent-btn inline-flex items-center gap-2 px-6 py-2.5 text-sm font-semibold rounded-lg"
          >
            <CheckCircle2 className="w-4 h-4" /> {tr('Submit & Calculate Score')}
          </button>
        )}
      </div>
    );
  }

  if (view === 'question-bank') {
    return (
      <div className="space-y-5">
        <h1 className="text-2xl font-bold" style={{ color: 'var(--theme-primary)' }}>{tr('Question Bank')}</h1>
        <form onSubmit={addQuestion} className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <input value={newQ.subject} onChange={(e) => setNewQ({ ...newQ, subject: e.target.value })} placeholder={tr('Subject')} className="px-3 py-2 text-sm border border-slate-300 rounded-lg" />
            <input value={newQ.topic} onChange={(e) => setNewQ({ ...newQ, topic: e.target.value })} placeholder={tr('Topic')} className="px-3 py-2 text-sm border border-slate-300 rounded-lg" />
            <select value={newQ.correctIndex} onChange={(e) => setNewQ({ ...newQ, correctIndex: Number(e.target.value) })} className="px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white">
              <option value={0}>{tr('Correct: Option A')}</option>
              <option value={1}>{tr('Correct: Option B')}</option>
              <option value={2}>{tr('Correct: Option C')}</option>
              <option value={3}>{tr('Correct: Option D')}</option>
            </select>
          </div>
          <input value={newQ.question} onChange={(e) => setNewQ({ ...newQ, question: e.target.value })} placeholder={tr('Question prompt...')} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg" />
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
            <input value={newQ.a} onChange={(e) => setNewQ({ ...newQ, a: e.target.value })} placeholder={tr('Option A')} className="px-3 py-2 text-xs border border-slate-300 rounded-lg" />
            <input value={newQ.b} onChange={(e) => setNewQ({ ...newQ, b: e.target.value })} placeholder={tr('Option B')} className="px-3 py-2 text-xs border border-slate-300 rounded-lg" />
            <input value={newQ.c} onChange={(e) => setNewQ({ ...newQ, c: e.target.value })} placeholder={tr('Option C')} className="px-3 py-2 text-xs border border-slate-300 rounded-lg" />
            <input value={newQ.d} onChange={(e) => setNewQ({ ...newQ, d: e.target.value })} placeholder={tr('Option D')} className="px-3 py-2 text-xs border border-slate-300 rounded-lg" />
          </div>
          <button type="submit" className="theme-accent-btn inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-lg"><Plus className="w-3.5 h-3.5" /> {tr('Add Question')}</button>
        </form>

        {db.questionBank.length === 0 ? (
          <EmptyState title="Question bank is empty" description="Add multiple-choice questions above to build exams and quizzes." />
        ) : (
          <div className="space-y-3">
            {db.questionBank.map((q) => (
              <div key={q.id} className="bg-white border border-slate-200 rounded-xl p-4 text-xs">
                <p className="text-[#64748B]">{tr(q.subject)} · {q.topic} · {tr(q.difficulty)}</p>
                <p className="text-sm font-bold mt-1" style={{ color: 'var(--theme-primary)' }}>{q.question}</p>
                <p className="text-[#15803D] mt-1 font-medium">{tr('Answer')}: {q.options[q.correctIndex]}</p>
              </div>
            ))}
          </div>
        )}
      </div>
    );
  }

  if (view === 'results') {
    const ranked = [...db.results].sort((a, b) => b.marks - a.marks);
    return (
      <div className="space-y-5">
        <h1 className="text-2xl font-bold" style={{ color: 'var(--theme-primary)' }}>{tr('Results & Class Rankings')}</h1>
        {db.exams.length > 0 && db.students.length > 0 && (
          <form onSubmit={addResult} className="bg-white border border-slate-200 rounded-xl p-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 items-end">
            <label className="block">
              <span className="text-xs font-semibold" style={{ color: 'var(--theme-primary)' }}>{tr('Exam')}</span>
              <select value={resExamId || db.exams[0]?.id || ''} onChange={(e) => setResExamId(e.target.value)} className="mt-1 w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white">
                {db.exams.map((ex) => <option key={ex.id} value={ex.id}>{ex.title}</option>)}
              </select>
            </label>
            <label className="block">
              <span className="text-xs font-semibold" style={{ color: 'var(--theme-primary)' }}>{tr('Student')}</span>
              <select value={resStudentId || db.students[0]?.id || ''} onChange={(e) => setResStudentId(e.target.value)} className="mt-1 w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white">
                {db.students.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
              </select>
            </label>
            <label className="block">
              <span className="text-xs font-semibold" style={{ color: 'var(--theme-primary)' }}>{tr('Marks *')}</span>
              <input type="number" min={0} value={resMarks} onChange={(e) => setResMarks(e.target.value)} className="mt-1 w-full px-3 py-2 text-sm border border-slate-300 rounded-lg font-mono-num" />
            </label>
            <label className="block">
              <span className="text-xs font-semibold" style={{ color: 'var(--theme-primary)' }}>{tr('Remarks')}</span>
              <input value={resRemarks} onChange={(e) => setResRemarks(e.target.value)} placeholder={tr('Optional note')} className="mt-1 w-full px-3 py-2 text-sm border border-slate-300 rounded-lg" />
            </label>
            <button type="submit" className="theme-accent-btn px-4 py-2 text-xs font-semibold rounded-lg h-[38px]">{tr('Record Result')}</button>
          </form>
        )}

        {ranked.length === 0 ? (
          <EmptyState
            title="No exam results recorded"
            description="Schedule an examination and register students before recording marks and rankings."
          />
        ) : (
          <div className="bg-white border border-slate-200 rounded-xl p-5 overflow-x-auto">
            <table className="w-full text-left text-sm min-w-[600px]">
              <thead><tr className="border-b border-slate-200 text-xs text-[#64748B]"><th className="py-2.5">{tr('Rank')}</th><th className="py-2.5">{tr('Student')}</th><th className="py-2.5">{tr('Examination')}</th><th className="py-2.5 text-right">{tr('Score')}</th><th className="py-2.5 text-right">{tr('Grade')}</th></tr></thead>
              <tbody className="divide-y divide-slate-100">
                {ranked.map((r, i) => {
                  const pct = Math.round((r.marks / Math.max(1, r.maxMarks)) * 100);
                  const g = calculateGrade(pct);
                  return (
                    <tr key={r.id}>
                      <td className="py-2.5 font-mono-num text-xs font-bold" style={{ color: 'var(--theme-primary)' }}>#{i + 1}</td>
                      <td className="py-2.5 text-xs font-semibold">{db.students.find((s) => s.id === r.studentId)?.name ?? r.studentId}</td>
                      <td className="py-2.5 text-xs text-[#475569]">{db.exams.find((e) => e.id === r.examId)?.title ?? r.examId}</td>
                      <td className="py-2.5 text-xs font-mono-num text-right font-bold">{r.marks}/{r.maxMarks} ({pct}%)</td>
                      <td className="py-2.5 text-xs text-right font-semibold text-[#15803D]">{g.grade} · {tr(g.label)}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="space-y-5">
      <h1 className="text-2xl font-bold" style={{ color: 'var(--theme-primary)' }}>{tr('Examinations & Assessments')}</h1>
      <form onSubmit={addExam} className="bg-white border border-slate-200 rounded-xl p-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-3 items-end">
        <label className="block lg:col-span-2">
          <span className="text-xs font-semibold" style={{ color: 'var(--theme-primary)' }}>{tr('Exam Title *')}</span>
          <input value={examTitle} onChange={(e) => setExamTitle(e.target.value)} placeholder={tr('e.g. Term 1 Paper')} className="mt-1 w-full px-3 py-2 text-sm border border-slate-300 rounded-lg" />
        </label>
        <label className="block">
          <span className="text-xs font-semibold" style={{ color: 'var(--theme-primary)' }}>{tr('Class')}</span>
          <select value={examClassId || db.classes[0]?.id || ''} onChange={(e) => setExamClassId(e.target.value)} className="mt-1 w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white">
            {db.classes.length === 0 ? <option value="">{tr('General')}</option> : db.classes.map((c) => <option key={c.id} value={c.id}>{c.title}</option>)}
          </select>
        </label>
        <label className="block">
          <span className="text-xs font-semibold" style={{ color: 'var(--theme-primary)' }}>{tr('Type')}</span>
          <select value={examType} onChange={(e) => setExamType(e.target.value as Exam['type'])} className="mt-1 w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white">
            {(['Class Test', 'Monthly', 'Term', 'Model', 'Revision', 'Practical'] as const).map((t) => <option key={t} value={t}>{tr(t)}</option>)}
          </select>
        </label>
        <label className="block">
          <span className="text-xs font-semibold" style={{ color: 'var(--theme-primary)' }}>{tr('Date')}</span>
          <input type="date" value={examDate} onChange={(e) => setExamDate(e.target.value)} className="mt-1 w-full px-3 py-2 text-sm border border-slate-300 rounded-lg font-mono-num" />
        </label>
        <div className="flex gap-2 items-end">
          <label className="block w-20">
            <span className="text-xs font-semibold" style={{ color: 'var(--theme-primary)' }}>{tr('Marks')}</span>
            <input type="number" min={1} value={examMaxMarks} onChange={(e) => setExamMaxMarks(e.target.value)} className="mt-1 w-full px-2 py-2 text-sm border border-slate-300 rounded-lg font-mono-num" />
          </label>
          <button type="submit" className="theme-accent-btn flex-1 px-3 py-2 text-xs font-semibold rounded-lg h-[38px]">{tr('Add')}</button>
        </div>
      </form>

      {db.exams.length === 0 ? (
        <EmptyState title="No examinations scheduled" description="Schedule an exam above to track assessments, marks, and class rankings." />
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
          {db.exams.map((ex) => (
            <article key={ex.id} className="bg-white border border-slate-200 rounded-xl p-5">
              <div className="flex justify-between items-start gap-2">
                <h2 className="text-sm font-bold" style={{ color: 'var(--theme-primary)' }}>{ex.title}</h2>
                <StatusLabel status={ex.status} />
              </div>
              <p className="text-xs text-[#64748B] mt-1">{tr(ex.type)} · {db.classes.find((c) => c.id === ex.classId)?.title ?? tr('General')}</p>
              <div className="mt-4 pt-3 border-t border-slate-100 text-xs space-y-1 text-[#475569]">
                <p>{tr('Date')}: <span className="font-mono-num">{ex.date}</span></p>
                <p>{tr('Max Marks')}: <span className="font-mono-num">{ex.maxMarks}</span> · {tr('Duration')}: {ex.durationMinutes} {tr('min')}</p>
                <p>{tr('Negative Marking')}: <span className="font-mono-num">{ex.negativeMarking}</span></p>
              </div>
            </article>
          ))}
        </div>
      )}
    </div>
  );
};
