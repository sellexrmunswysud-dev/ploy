import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Calendar, ChevronDown, ChevronLeft, ChevronRight } from 'lucide-react';
import {
  formatThaiMonth,
  getTodayIsoDate,
  THAI_MONTHS,
  THAI_MONTHS_SHORT,
} from '../utils/formatters';

interface ThaiMonthCalendarPickerProps {
  value: string; // 'YYYY-MM' (CE) or 'all'
  onChange: (value: string) => void;
  allowAll?: boolean;
  allLabel?: string;
  activeMonths?: string[]; // Optional list of 'YYYY-MM' values that have records in DB
  ariaLabel?: string;
  align?: 'left' | 'right';
  size?: 'sm' | 'md';
  fullWidth?: boolean;
  className?: string;
}

function parseCeYearAndMonth(val: string): { yearCe: number; month: number } {
  if (val && val !== 'all' && /^\d{4}-\d{2}$/.test(val)) {
    const [yStr, mStr] = val.split('-');
    const y = Number(yStr);
    const m = Number(mStr);
    if (Number.isFinite(y) && y >= 1000 && y <= 9999 && m >= 1 && m <= 12) {
      return { yearCe: y, month: m };
    }
  }
  const today = getTodayIsoDate();
  return {
    yearCe: Number(today.slice(0, 4)) || 2026,
    month: Number(today.slice(5, 7)) || 1,
  };
}

export const ThaiMonthCalendarPicker: React.FC<ThaiMonthCalendarPickerProps> = ({
  value,
  onChange,
  allowAll = false,
  allLabel = 'ทุกเดือน / ทุก พ.ศ.',
  activeMonths,
  ariaLabel = 'เลือกเดือนและ พ.ศ.',
  align = 'right',
  size = 'md',
  fullWidth = false,
  className = '',
}) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
  const [panelView, setPanelView] = useState<'months' | 'years'>('months');

  const currentSelection = useMemo(() => parseCeYearAndMonth(value), [value]);
  const [viewYearBe, setViewYearBe] = useState<number>(currentSelection.yearCe + 543);
  const [yearInput, setYearInput] = useState<string>(String(currentSelection.yearCe + 543));
  const [decadeStartBe, setDecadeStartBe] = useState<number>(
    Math.floor((currentSelection.yearCe + 543) / 12) * 12
  );

  const activeMonthSet = useMemo(() => new Set(activeMonths || []), [activeMonths]);

  // Sync displayed calendar year whenever popover opens or external value changes
  useEffect(() => {
    const nextBe = currentSelection.yearCe + 543;
    setViewYearBe(nextBe);
    setYearInput(String(nextBe));
    setDecadeStartBe(Math.floor(nextBe / 12) * 12);
  }, [currentSelection.yearCe, open]);

  // Close on outside click or Escape key
  useEffect(() => {
    if (!open) return;
    const handlePointerDown = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [open]);

  function applyYearBe(nextBe: number) {
    // Allow virtually unlimited B.E. years (clamped only so CE stays valid 4-digit YYYY-MM)
    const minBe = 1543; // 1000 CE
    const maxBe = 9999; // 9456 CE
    const safeBe = Math.max(minBe, Math.min(maxBe, Math.round(nextBe)));
    setViewYearBe(safeBe);
    setYearInput(String(safeBe));
    setDecadeStartBe(Math.floor(safeBe / 12) * 12);
  }

  function handleYearInputSubmit() {
    const numeric = Number(yearInput.trim());
    if (Number.isFinite(numeric) && numeric >= 1543 && numeric <= 9999) {
      applyYearBe(numeric);
    } else if (Number.isFinite(numeric) && numeric >= 1000 && numeric < 1543) {
      // If user accidentally typed a CE year, leave exact input alone unless clear
      setYearInput(String(viewYearBe));
    } else {
      setYearInput(String(viewYearBe));
    }
  }

  function handleSelectMonth(monthNumber: number) {
    const ceYear = viewYearBe - 543;
    const ym = `${String(ceYear).padStart(4, '0')}-${String(monthNumber).padStart(2, '0')}`;
    onChange(ym);
    setOpen(false);
    setPanelView('months');
  }

  function handleSelectToday() {
    const todayYm = getTodayIsoDate().slice(0, 7);
    onChange(todayYm);
    setOpen(false);
    setPanelView('months');
  }

  function handleSelectAll() {
    onChange('all');
    setOpen(false);
    setPanelView('months');
  }

  const displayText = value === 'all' ? allLabel : formatThaiMonth(value);
  const viewCeYear = viewYearBe - 543;
  const viewYearHasData = (monthNumber: number) =>
    activeMonthSet.has(
      `${String(viewCeYear).padStart(4, '0')}-${String(monthNumber).padStart(2, '0')}`
    );

  const yearHasAnyData = (beYear: number) => {
    const cePrefix = `${String(beYear - 543).padStart(4, '0')}-`;
    for (const m of activeMonthSet) {
      if (m.startsWith(cePrefix)) return true;
    }
    return false;
  };

  const todayYm = getTodayIsoDate().slice(0, 7);

  return (
    <div
      ref={containerRef}
      className={`relative ${fullWidth ? 'w-full' : 'inline-block'} ${className}`}
    >
      <button
        type="button"
        aria-label={ariaLabel}
        aria-expanded={open}
        aria-haspopup="dialog"
        onClick={() => {
          setOpen((prev) => !prev);
          setPanelView('months');
        }}
        className={`inline-flex items-center justify-between gap-2 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100 hover:border-emerald-600 dark:hover:border-emerald-500 focus:outline-none focus:ring-2 focus:ring-emerald-700 transition-colors cursor-pointer whitespace-nowrap ${
          size === 'sm' ? 'px-3 py-1.5 text-sm font-medium' : 'px-3 py-2 text-sm'
        } ${fullWidth ? 'w-full' : 'min-w-[168px]'}`}
      >
        <span className="inline-flex items-center gap-2 min-w-0">
          <Calendar className="w-4 h-4 text-emerald-700 dark:text-emerald-400 shrink-0" />
          <span className="truncate">{displayText}</span>
        </span>
        <ChevronDown
          className={`w-3.5 h-3.5 text-slate-400 shrink-0 transition-transform ${
            open ? 'rotate-180' : ''
          }`}
        />
      </button>

      {open && (
        <div
          role="dialog"
          aria-label="ปฏิทินเลือกเดือนและ พ.ศ."
          className={`absolute top-full mt-1.5 z-50 w-[280px] sm:w-[292px] bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl shadow-xl p-3 ${
            align === 'right' ? 'right-0' : 'left-0'
          }`}
        >
          {panelView === 'months' ? (
            <>
              {/* Year Navigation Header */}
              <div className="flex items-center justify-between gap-1.5 pb-2.5 mb-2.5 border-b border-slate-100 dark:border-slate-800">
                <button
                  type="button"
                  onClick={() => applyYearBe(viewYearBe - 1)}
                  className="p-1.5 rounded-lg text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                  title="ปี พ.ศ. ก่อนหน้า"
                  aria-label="ปี พ.ศ. ก่อนหน้า"
                >
                  <ChevronLeft className="w-4 h-4" />
                </button>

                <div className="flex items-center gap-1">
                  <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
                    พ.ศ.
                  </span>
                  <input
                    type="number"
                    inputMode="numeric"
                    aria-label="พิมพ์ปี พ.ศ."
                    value={yearInput}
                    onChange={(e) => {
                      const raw = e.target.value;
                      setYearInput(raw);
                      const num = Number(raw);
                      if (raw.length === 4 && Number.isFinite(num) && num >= 1543 && num <= 9999) {
                        setViewYearBe(num);
                        setDecadeStartBe(Math.floor(num / 12) * 12);
                      }
                    }}
                    onBlur={handleYearInputSubmit}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        handleYearInputSubmit();
                      }
                    }}
                    className="w-[68px] px-1.5 py-1 text-center text-sm font-bold font-mono-num bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-md text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-emerald-700"
                  />
                  <button
                    type="button"
                    onClick={() => {
                      setDecadeStartBe(Math.floor(viewYearBe / 12) * 12);
                      setPanelView('years');
                    }}
                    className="px-1.5 py-1 text-[11px] font-medium text-emerald-700 dark:text-emerald-400 hover:bg-emerald-50 dark:hover:bg-emerald-950/60 rounded-md cursor-pointer whitespace-nowrap"
                    title="เปิดตารางเลือกปี พ.ศ."
                  >
                    เลือกปี
                  </button>
                </div>

                <button
                  type="button"
                  onClick={() => applyYearBe(viewYearBe + 1)}
                  className="p-1.5 rounded-lg text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                  title="ปี พ.ศ. ถัดไป"
                  aria-label="ปี พ.ศ. ถัดไป"
                >
                  <ChevronRight className="w-4 h-4" />
                </button>
              </div>

              {/* 4x3 Month Calendar Grid */}
              <div className="grid grid-cols-3 gap-1.5">
                {THAI_MONTHS_SHORT.map((shortLabel, idx) => {
                  const monthNum = idx + 1;
                  const ym = `${String(viewCeYear).padStart(4, '0')}-${String(monthNum).padStart(2, '0')}`;
                  const isSelected = value === ym;
                  const isCurrentToday = ym === todayYm;
                  const hasData = viewYearHasData(monthNum);

                  return (
                    <button
                      key={ym}
                      type="button"
                      onClick={() => handleSelectMonth(monthNum)}
                      title={`${THAI_MONTHS[idx]} ${viewYearBe}`}
                      className={`relative flex flex-col items-center justify-center py-2 px-1 rounded-lg text-xs font-medium transition-colors cursor-pointer ${
                        isSelected
                          ? 'bg-emerald-700 dark:bg-emerald-600 text-white font-semibold'
                          : isCurrentToday
                            ? 'bg-emerald-50 dark:bg-emerald-950/50 text-emerald-800 dark:text-emerald-300 border border-emerald-300 dark:border-emerald-700 hover:bg-emerald-100 dark:hover:bg-emerald-900/60'
                            : 'text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800'
                      }`}
                    >
                      <span>{shortLabel}</span>
                      {hasData && (
                        <span
                          className={`mt-0.5 w-1.5 h-1.5 rounded-full ${
                            isSelected ? 'bg-white' : 'bg-emerald-500 dark:bg-emerald-400'
                          }`}
                          aria-label="มีข้อมูลในเดือนนี้"
                        />
                      )}
                    </button>
                  );
                })}
              </div>
            </>
          ) : (
            <>
              {/* 12-Year B.E. Grid Header (Unlimited navigation) */}
              <div className="flex items-center justify-between gap-2 pb-2.5 mb-2.5 border-b border-slate-100 dark:border-slate-800">
                <button
                  type="button"
                  onClick={() => setDecadeStartBe((y) => Math.max(1543, y - 12))}
                  className="p-1.5 rounded-lg text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                  aria-label="ช่วงปีก่อนหน้า"
                >
                  <ChevronLeft className="w-4 h-4" />
                </button>
                <span className="text-xs font-bold font-mono-num text-slate-800 dark:text-slate-200">
                  พ.ศ. {decadeStartBe} – {decadeStartBe + 11}
                </span>
                <button
                  type="button"
                  onClick={() => setDecadeStartBe((y) => Math.min(9988, y + 12))}
                  className="p-1.5 rounded-lg text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                  aria-label="ช่วงปีถัดไป"
                >
                  <ChevronRight className="w-4 h-4" />
                </button>
              </div>

              <div className="grid grid-cols-3 gap-1.5">
                {Array.from({ length: 12 }, (_, idx) => {
                  const be = decadeStartBe + idx;
                  const isSelectedYear = be === viewYearBe;
                  const hasData = yearHasAnyData(be);
                  return (
                    <button
                      key={be}
                      type="button"
                      onClick={() => {
                        applyYearBe(be);
                        setPanelView('months');
                      }}
                      className={`relative flex flex-col items-center justify-center py-2 rounded-lg text-xs font-mono-num font-medium transition-colors cursor-pointer ${
                        isSelectedYear
                          ? 'bg-emerald-700 dark:bg-emerald-600 text-white font-semibold'
                          : 'text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800'
                      }`}
                    >
                      <span>{be}</span>
                      {hasData && (
                        <span
                          className={`mt-0.5 w-1.5 h-1.5 rounded-full ${
                            isSelectedYear ? 'bg-white' : 'bg-emerald-500 dark:bg-emerald-400'
                          }`}
                        />
                      )}
                    </button>
                  );
                })}
              </div>
            </>
          )}

          {/* Footer shortcuts */}
          <div className="mt-2.5 pt-2.5 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between gap-2 text-xs">
            <div className="flex items-center gap-1.5">
              {allowAll && (
                <button
                  type="button"
                  onClick={handleSelectAll}
                  className={`px-2 py-1 rounded-md font-medium cursor-pointer transition-colors ${
                    value === 'all'
                      ? 'bg-emerald-700 text-white'
                      : 'text-slate-600 dark:text-slate-300 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700'
                  }`}
                >
                  ทุกเดือน/ทุก พ.ศ.
                </button>
              )}
              <button
                type="button"
                onClick={handleSelectToday}
                className="px-2 py-1 rounded-md font-medium text-emerald-700 dark:text-emerald-400 hover:bg-emerald-50 dark:hover:bg-emerald-950/60 cursor-pointer"
              >
                เดือนปัจจุบัน
              </button>
            </div>
            {panelView === 'years' ? (
              <button
                type="button"
                onClick={() => setPanelView('months')}
                className="text-slate-500 hover:text-slate-700 dark:text-slate-400 dark:hover:text-slate-200 cursor-pointer"
              >
                กลับ
              </button>
            ) : (
              <span className="inline-flex items-center gap-1 text-[10px] text-slate-400 dark:text-slate-500">
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
                มีข้อมูล
              </span>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
