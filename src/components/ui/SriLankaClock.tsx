import React, { useEffect, useState } from 'react';
import { getSriLankaClock } from '../../utils/logic';

import { useApp } from '../../data/dataService';

/** Very small, unobtrusive live Sri Lanka (Asia/Colombo) clock for upper header corners. */
export const SriLankaClock: React.FC<{ className?: string; inverted?: boolean }> = ({ className = '', inverted = false }) => {
  const { tr, language } = useApp();
  const [timeText, setTimeText] = useState<string>(() => getSriLankaClock());

  useEffect(() => {
    const tick = () => setTimeText(getSriLankaClock());
    const msUntilNextSecond = 1000 - (Date.now() % 1000);
    let intervalId: number | undefined;
    const timeoutId = window.setTimeout(() => {
      tick();
      intervalId = window.setInterval(tick, 1000);
    }, msUntilNextSecond);
    return () => {
      window.clearTimeout(timeoutId);
      if (intervalId !== undefined) window.clearInterval(intervalId);
    };
  }, []);

  return (
    <span
      className={`inline-flex items-baseline gap-1 font-mono-num text-[10px] leading-none whitespace-nowrap shrink-0 select-none ${
        inverted ? 'text-slate-300' : 'text-[#64748B]'
      } ${className}`}
      title={tr('Sri Lanka Time (Asia/Colombo, UTC+05:30)')}
      aria-label={`${tr('Sri Lanka Time')} ${timeText}`}
    >
      <span className={`font-semibold ${inverted ? 'text-white' : 'text-[#475569]'}`}>{timeText}</span>
      <span className={`text-[8.5px] font-bold tracking-wider ${inverted ? 'text-cyan-300/80' : 'text-[#94A3B8]'}`}>
        {language === 'si' ? 'ශ්‍රී ලං' : 'SL'}
      </span>
    </span>
  );
};
