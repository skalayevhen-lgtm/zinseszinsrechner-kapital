import { useEffect, useId, useMemo, useRef, useState } from "react";

type Currency = "USD" | "EUR";
type ContributionFrequency = "monthly" | "yearly";

type CalculatorFieldProps = {
  label: string;
  value: number;
  min: number;
  max: number;
  inputMax?: number;
  step: number;
  suffix: string;
  onChange: (value: number) => void;
};

type YearResult = {
  year: number;
  balance: number;
  contributions: number;
  income: number;
  annualGrowth: number;
};

type ChartPoint = {
  year: number;
  balance: number;
  contributions: number;
  income: number;
};

type PlotCoord = {
  x: number;
  y: number;
};

const CURRENCY_SYMBOLS: Record<Currency, string> = {
  USD: "$",
  EUR: "€",
};

const FAQ_ITEMS = [
  {
    question: "Wie funktioniert der Zinseszinsrechner mit Inflation?",
    answer:
      "Der Zinseszinsrechner ermittelt zunächst den Nominalwert Ihres Endkapitals inklusive aller Einzahlungen und Zinserträge. Anschließend berechnet er bei eingegebener Inflationsrate die reale Kaufkraft nach der Formel: Realkapital = Nominalwert / (1 + Inflation)^Jahre. So sehen Sie sofort, wie viel Ihr angespartes Vermögen in heutiger Kaufkraft wert ist.",
  },
  {
    question:
      "Wie berechnet man den Zinseszins bei einem ETF-Sparplan mit monatlicher Sparrate?",
    answer:
      "Bei monatlicher Zinsgutschrift und regelmäßiger Sparrate wird der Kontostand jeden Monat nach der Formel K = P × (1 + r/12)^n + A × ((1 + r/12)^n − 1) / (r/12) fortgeschrieben, wobei P das Startkapital, A die monatliche Sparrate, r der Jahreszinssatz und n die Anzahl der Monate ist. Beispiel: Bei 10.000 € Startkapital, 500 € monatlicher Sparrate und 8 % Rendite p.a. wächst das Kapital in 20 Jahren auf rund 343.778 € – davon sind 130.000 € eigene Einzahlungen und 213.778 € Zinsertrag.",
  },
  {
    question:
      "Was ist der Unterschied zwischen monatlicher und jährlicher Zinsgutschrift?",
    answer:
      "Bei der monatlichen Zinsgutschrift werden erwirtschaftete Zinsen zwölfmal im Jahr dem Kapital zugeschlagen und verzinsen sich direkt weiter. Bei der jährlichen Zinsgutschrift erfolgt dies nur einmal am Jahresende. Durch das häufigere Wiederanlegen fällt das Endkapital bei monatlicher Zinsgutschrift bei gleichem Zinssatz etwas höher aus.",
  },
  {
    question: "Worin liegt der Unterschied zwischen einfachen Zinsen und Zinseszins?",
    answer:
      "Bei einfachen Zinsen wird der Zinssatz immer nur auf das ursprüngliche Startkapital berechnet, sodass der jährliche Ertrag konstant bleibt. Beim Zinseszins werden die bereits gutgeschriebenen Zinsen mitverzinst („Zinsen auf Zinsen“), wodurch das Vermögen über längere Zeiträume exponentiell wächst.",
  },
];

const money = new Intl.NumberFormat("de-DE", {
  maximumFractionDigits: 0,
});

function formatMoney(value: number, currency: Currency) {
  const symbol = CURRENCY_SYMBOLS[currency];
  if (!Number.isFinite(value)) {
    return `∞ ${symbol}`;
  }
  return `${money.format(Math.round(value))} ${symbol}`;
}

function formatPercent(value: number) {
  return value.toLocaleString("de-DE", { maximumFractionDigits: 1 });
}

function formatYearsLabel(years: number) {
  return years === 1 ? "Jahr" : "Jahre";
}

function formatScaledUnit(value: number, divisor: number, unit: string, symbol: string) {
  const scaled = value / divisor;
  const formatted =
    scaled >= 1000
      ? scaled.toExponential(1).replace(".", ",")
      : Number.isInteger(scaled)
        ? String(scaled)
        : scaled.toLocaleString("de-DE", { maximumFractionDigits: 1 });
  return `${formatted} ${unit} ${symbol}`;
}

function formatAxisValue(value: number, currency: Currency, compact: boolean) {
  if (value === 0) return "0";
  const symbol = CURRENCY_SYMBOLS[currency];

  if (!Number.isFinite(value)) {
    return `∞ ${symbol}`;
  }

  if (value >= 1_000_000_000_000) {
    return formatScaledUnit(value, 1_000_000_000_000, "Bio.", symbol);
  }

  if (value >= 1_000_000_000) {
    return formatScaledUnit(value, 1_000_000_000, "Mrd.", symbol);
  }

  if (value >= 1_000_000) {
    return formatScaledUnit(value, 1_000_000, "Mio.", symbol);
  }

  if (compact && value >= 1_000 && value % 1_000 === 0) {
    return `${value / 1_000} Tsd. ${symbol}`;
  }

  return `${money.format(value)} ${symbol}`;
}

function buildYAxisScale(maxValue: number) {
  const safeMax = Number.isFinite(maxValue) ? Math.max(maxValue, 1000) : 1_000_000_000_000;
  const rawStep = safeMax / 5;
  const magnitude = 10 ** Math.floor(Math.log10(rawStep));
  const candidates = [1, 2, 5, 10];
  let step = magnitude * 10;

  for (const factor of candidates) {
    const candidate = factor * magnitude;
    if (safeMax / candidate <= 6) {
      step = candidate;
      break;
    }
  }

  const top = Math.ceil(safeMax / step) * step;
  const ticks: number[] = [];
  for (let v = 0; v <= top + step * 0.001; v += step) {
    ticks.push(Math.round(v));
  }

  return { top, ticks };
}

function buildXAxisTicks(totalYears: number, plotWidth: number, compact: boolean) {
  const maxLabels = Math.max(2, Math.floor(plotWidth / (compact ? 42 : 56)));
  if (totalYears <= maxLabels) {
    return Array.from({ length: totalYears + 1 }, (_, i) => i);
  }

  const rawStep = totalYears / maxLabels;
  const niceSteps = [1, 2, 5, 10, 15, 20, 25, 50, 100];
  const step = niceSteps.find((s) => totalYears / s <= maxLabels) ?? Math.ceil(rawStep);

  const ticks: number[] = [0];
  for (let year = step; year < totalYears; year += step) {
    if (totalYears - year >= step * 0.45) {
      ticks.push(year);
    }
  }
  ticks.push(totalYears);
  return ticks;
}

function buildMonotonePath(points: PlotCoord[]) {
  if (points.length === 0) return "";
  if (points.length === 1) return `M ${points[0].x.toFixed(2)} ${points[0].y.toFixed(2)}`;
  if (points.length === 2) {
    return `M ${points[0].x.toFixed(2)} ${points[0].y.toFixed(2)} L ${points[1].x.toFixed(2)} ${points[1].y.toFixed(2)}`;
  }

  const n = points.length;
  const dx: number[] = [];
  const dy: number[] = [];
  const slopes: number[] = [];

  for (let i = 0; i < n - 1; i += 1) {
    const deltaX = points[i + 1].x - points[i].x;
    const deltaY = points[i + 1].y - points[i].y;
    dx.push(deltaX);
    dy.push(deltaY);
    slopes.push(deltaX !== 0 ? deltaY / deltaX : 0);
  }

  const tangents: number[] = new Array(n).fill(0);
  tangents[0] = slopes[0];
  tangents[n - 1] = slopes[n - 2];

  for (let i = 1; i < n - 1; i += 1) {
    if (slopes[i - 1] * slopes[i] <= 0) {
      tangents[i] = 0;
    } else {
      tangents[i] = (slopes[i - 1] + slopes[i]) / 2;
    }
  }

  for (let i = 0; i < n - 1; i += 1) {
    if (Math.abs(slopes[i]) < 1e-9) {
      tangents[i] = 0;
      tangents[i + 1] = 0;
    } else {
      const a = tangents[i] / slopes[i];
      const b = tangents[i + 1] / slopes[i];
      const hypot = Math.hypot(a, b);
      if (hypot > 3) {
        const scale = 3 / hypot;
        tangents[i] = scale * a * slopes[i];
        tangents[i + 1] = scale * b * slopes[i];
      }
    }
  }

  let path = `M ${points[0].x.toFixed(2)} ${points[0].y.toFixed(2)}`;
  for (let i = 0; i < n - 1; i += 1) {
    const h = dx[i] / 3;
    const cp1x = points[i].x + h;
    const cp1y = points[i].y + tangents[i] * h;
    const cp2x = points[i + 1].x - h;
    const cp2y = points[i + 1].y - tangents[i + 1] * h;
    path += ` C ${cp1x.toFixed(2)} ${cp1y.toFixed(2)}, ${cp2x.toFixed(2)} ${cp2y.toFixed(2)}, ${points[i + 1].x.toFixed(2)} ${points[i + 1].y.toFixed(2)}`;
  }
  return path;
}

function CalculatorField({
  label,
  value,
  min,
  max,
  inputMax = max,
  step,
  suffix,
  onChange,
}: CalculatorFieldProps) {
  const allowDecimal = step < 1;
  const [draft, setDraft] = useState<string>(() => String(value));
  const [isFocused, setIsFocused] = useState(false);

  useEffect(() => {
    if (!isFocused) {
      setDraft(String(value));
    }
  }, [value, isFocused]);

  const clampedSlider = Math.min(max, Math.max(min, value));
  const progress = ((clampedSlider - min) / (max - min)) * 100;

  const handleTextChange = (event: React.ChangeEvent<HTMLInputElement>) => {
    const raw = event.target.value.replace(/\s+/g, "").replace(",", ".");

    if (raw === "") {
      setDraft("");
      onChange(min);
      return;
    }

    const pattern = allowDecimal ? /^\d*\.?\d*$/ : /^\d*$/;
    if (!pattern.test(raw)) {
      return;
    }

    let normalized = raw.replace(/^0+(?=\d)/, "");
    if (allowDecimal && normalized.startsWith(".")) {
      normalized = `0${normalized}`;
    }

    const parsed = Number(normalized);
    if (!Number.isFinite(parsed)) {
      return;
    }

    if (parsed > inputMax) {
      setDraft(String(inputMax));
      onChange(inputMax);
      return;
    }

    setDraft(normalized);
    onChange(Math.max(min, parsed));
  };

  const handleBlur = () => {
    setIsFocused(false);
    if (draft === "" || draft === ".") {
      setDraft(String(min));
      onChange(min);
      return;
    }
    const parsed = Number(draft);
    const clamped = Number.isFinite(parsed)
      ? Math.min(inputMax, Math.max(min, parsed))
      : min;
    setDraft(String(clamped));
    onChange(clamped);
  };

  return (
    <label className="field">
      <span className="field-label">{label}</span>
      <span className="field-value">
        <input
          aria-label={label}
          inputMode={allowDecimal ? "decimal" : "numeric"}
          type="text"
          value={draft}
          onFocus={() => setIsFocused(true)}
          onBlur={handleBlur}
          onChange={handleTextChange}
        />
        <span>{suffix}</span>
      </span>
      <input
        aria-label={`${label}: Schieberegler`}
        className="range"
        min={min}
        max={max}
        step={step}
        type="range"
        value={clampedSlider}
        style={{ "--range-progress": `${progress}%` } as React.CSSProperties}
        onChange={(event) => {
          const nextValue = Number(event.target.value);
          setDraft(String(nextValue));
          onChange(nextValue);
        }}
      />
    </label>
  );
}

function calculateGrowth(
  initial: number,
  contribution: number,
  frequency: ContributionFrequency,
  years: number,
  annualRate: number,
): YearResult[] {
  const monthlyRate = annualRate / 100 / 12;
  let balance = initial;
  let contributions = initial;
  let previousYearBalance = initial;
  const result: YearResult[] = [];

  for (let month = 1; month <= years * 12; month += 1) {
    balance *= 1 + monthlyRate;

    if (frequency === "monthly") {
      balance += contribution;
      contributions += contribution;
    } else if (month % 12 === 0) {
      balance += contribution;
      contributions += contribution;
    }

    if (month % 12 === 0) {
      const year = month / 12;
      const yearlyDeposit = frequency === "monthly" ? contribution * 12 : contribution;
      result.push({
        year,
        balance,
        contributions,
        income: Math.max(0, balance - contributions),
        annualGrowth: balance - previousYearBalance - yearlyDeposit,
      });
      previousYearBalance = balance;
    }
  }

  return result;
}

type CapitalLineChartProps = {
  points: ChartPoint[];
  currency: Currency;
  years: number;
};

function CapitalLineChart({ points, currency, years }: CapitalLineChartProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [containerWidth, setContainerWidth] = useState(760);
  const [activeIndex, setActiveIndex] = useState<number | null>(null);
  const gradientId = useId().replace(/:/g, "");

  useEffect(() => {
    const element = containerRef.current;
    if (!element) return;

    const updateWidth = () => {
      const nextWidth = Math.round(element.getBoundingClientRect().width);
      if (nextWidth > 0) {
        setContainerWidth(nextWidth);
      }
    };

    updateWidth();

    if (typeof ResizeObserver !== "undefined") {
      const observer = new ResizeObserver(updateWidth);
      observer.observe(element);
      return () => observer.disconnect();
    }

    window.addEventListener("resize", updateWidth);
    return () => window.removeEventListener("resize", updateWidth);
  }, []);

  useEffect(() => {
    if (activeIndex === null) return;
    const handleOutsideTap = (event: PointerEvent) => {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setActiveIndex(null);
      }
    };
    document.addEventListener("pointerdown", handleOutsideTap);
    return () => document.removeEventListener("pointerdown", handleOutsideTap);
  }, [activeIndex]);

  const isCompact = containerWidth < 540;
  const chartHeight = isCompact ? 260 : 320;

  const maxSeriesValue = useMemo(
    () =>
      points.reduce(
        (acc, point) => Math.max(acc, point.contributions, point.balance),
        0,
      ),
    [points],
  );

  const { top: yTop, ticks: yTicks } = useMemo(
    () => buildYAxisScale(maxSeriesValue),
    [maxSeriesValue],
  );

  const formattedYTicks = useMemo(
    () => yTicks.map((tick) => formatAxisValue(tick, currency, isCompact)),
    [yTicks, currency, isCompact],
  );

  const maxLabelLength = useMemo(
    () => formattedYTicks.reduce((max, label) => Math.max(max, label.length), 1),
    [formattedYTicks],
  );

  const paddingLeft = Math.max(isCompact ? 54 : 68, maxLabelLength * (isCompact ? 6.6 : 7.2) + 14);
  const paddingRight = isCompact ? 12 : 18;
  const paddingTop = 16;
  const paddingBottom = 30;

  const plotWidth = Math.max(120, containerWidth - paddingLeft - paddingRight);
  const plotHeight = Math.max(120, chartHeight - paddingTop - paddingBottom);
  const baselineY = paddingTop + plotHeight;

  const xTicks = useMemo(
    () => buildXAxisTicks(years, plotWidth, isCompact),
    [years, plotWidth, isCompact],
  );

  const { contributionCoords, balanceCoords } = useMemo(() => {
    const denominator = Math.max(1, points.length - 1);
    const contrib: PlotCoord[] = [];
    const total: PlotCoord[] = [];

    points.forEach((point, index) => {
      const x = paddingLeft + (index / denominator) * plotWidth;
      const contribRatio = Number.isFinite(point.contributions)
        ? Math.min(1, point.contributions / yTop)
        : 1;
      const balanceRatio = Number.isFinite(point.balance)
        ? Math.min(1, point.balance / yTop)
        : 1;
      const yContrib = baselineY - contribRatio * plotHeight;
      const yBalance = baselineY - balanceRatio * plotHeight;
      contrib.push({ x, y: yContrib });
      total.push({ x, y: yBalance });
    });

    return { contributionCoords: contrib, balanceCoords: total };
  }, [points, paddingLeft, plotWidth, baselineY, yTop, plotHeight]);

  const contributionPath = useMemo(
    () => buildMonotonePath(contributionCoords),
    [contributionCoords],
  );
  const balancePath = useMemo(() => buildMonotonePath(balanceCoords), [balanceCoords]);

  const contributionAreaPath = useMemo(() => {
    if (contributionCoords.length < 2) return "";
    const first = contributionCoords[0];
    const last = contributionCoords[contributionCoords.length - 1];
    return `${contributionPath} L ${last.x.toFixed(2)} ${baselineY.toFixed(2)} L ${first.x.toFixed(2)} ${baselineY.toFixed(2)} Z`;
  }, [contributionPath, contributionCoords, baselineY]);

  const balanceAreaPath = useMemo(() => {
    if (balanceCoords.length < 2) return "";
    const first = balanceCoords[0];
    const last = balanceCoords[balanceCoords.length - 1];
    return `${balancePath} L ${last.x.toFixed(2)} ${baselineY.toFixed(2)} L ${first.x.toFixed(2)} ${baselineY.toFixed(2)} Z`;
  }, [balancePath, balanceCoords, baselineY]);

  const updateActiveFromClientX = (clientX: number) => {
    const element = containerRef.current;
    if (!element || points.length === 0) return;
    const rect = element.getBoundingClientRect();
    const localX = clientX - rect.left;
    const ratio = Math.min(1, Math.max(0, (localX - paddingLeft) / plotWidth));
    const idx = Math.round(ratio * (points.length - 1));
    setActiveIndex(idx);
  };

  const activePoint = activeIndex !== null ? points[activeIndex] : null;
  const activeContribCoord = activeIndex !== null ? contributionCoords[activeIndex] : null;
  const activeBalanceCoord = activeIndex !== null ? balanceCoords[activeIndex] : null;

  const tooltipEstimatedWidth = isCompact ? 182 : 210;
  const tooltipLeft = (() => {
    if (!activeContribCoord) return 0;
    const x = activeContribCoord.x;
    if (x + 12 + tooltipEstimatedWidth <= containerWidth) {
      return x + 12;
    }
    if (x - 12 - tooltipEstimatedWidth >= 0) {
      return x - 12 - tooltipEstimatedWidth;
    }
    return Math.max(0, Math.min(containerWidth - tooltipEstimatedWidth, x - tooltipEstimatedWidth / 2));
  })();

  return (
    <div
      ref={containerRef}
      className="chart-wrap"
      onMouseLeave={() => setActiveIndex(null)}
    >
      <svg
        className="line-chart-svg"
        width={containerWidth}
        height={chartHeight}
        viewBox={`0 0 ${containerWidth} ${chartHeight}`}
        role="img"
        aria-label={`Liniendiagramm zum Kapitalwachstum über ${years} ${formatYearsLabel(years)}`}
        onMouseMove={(event) => updateActiveFromClientX(event.clientX)}
        onTouchStart={(event) => {
          if (event.touches[0]) updateActiveFromClientX(event.touches[0].clientX);
        }}
        onTouchMove={(event) => {
          if (event.touches[0]) updateActiveFromClientX(event.touches[0].clientX);
        }}
      >
        <defs>
          <linearGradient id={`${gradientId}-blue`} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="var(--chart-blue)" stopOpacity="0.16" />
            <stop offset="100%" stopColor="var(--chart-blue)" stopOpacity="0" />
          </linearGradient>
          <linearGradient id={`${gradientId}-green`} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="var(--chart-green)" stopOpacity="0.18" />
            <stop offset="100%" stopColor="var(--chart-green)" stopOpacity="0" />
          </linearGradient>
        </defs>

        {yTicks.map((tick, index) => {
          const y = baselineY - (tick / yTop) * plotHeight;
          return (
            <g key={tick}>
              <line
                x1={paddingLeft}
                y1={y}
                x2={paddingLeft + plotWidth}
                y2={y}
                className={tick === 0 ? "chart-axis-baseline" : "chart-grid-line"}
              />
              <text
                x={paddingLeft - 10}
                y={y}
                textAnchor="end"
                dominantBaseline="middle"
                className="chart-axis-label"
              >
                {formattedYTicks[index]}
              </text>
            </g>
          );
        })}

        {xTicks.map((yearTick) => {
          const ratio = years > 0 ? yearTick / years : 0;
          const x = paddingLeft + ratio * plotWidth;
          return (
            <text
              key={yearTick}
              x={x}
              y={baselineY + 18}
              textAnchor={
                yearTick === 0 ? "start" : yearTick === years ? "end" : "middle"
              }
              className="chart-axis-label"
            >
              {yearTick === 0 ? "0" : `${yearTick} J`}
            </text>
          );
        })}

        {balanceAreaPath && (
          <path d={balanceAreaPath} fill={`url(#${gradientId}-green)`} />
        )}
        {contributionAreaPath && (
          <path d={contributionAreaPath} fill={`url(#${gradientId}-blue)`} />
        )}

        <path
          d={contributionPath}
          fill="none"
          stroke="var(--chart-blue)"
          strokeWidth={2.75}
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <path
          d={balancePath}
          fill="none"
          stroke="var(--chart-green)"
          strokeWidth={2.75}
          strokeLinecap="round"
          strokeLinejoin="round"
        />

        {activePoint && activeContribCoord && activeBalanceCoord ? (
          <g>
            <line
              x1={activeContribCoord.x}
              y1={paddingTop}
              x2={activeContribCoord.x}
              y2={baselineY}
              className="chart-hover-line"
            />
            <circle
              cx={activeContribCoord.x}
              cy={activeContribCoord.y}
              r={5}
              fill="var(--chart-blue)"
              stroke="var(--surface)"
              strokeWidth={2.5}
            />
            <circle
              cx={activeBalanceCoord.x}
              cy={activeBalanceCoord.y}
              r={5}
              fill="var(--chart-green)"
              stroke="var(--surface)"
              strokeWidth={2.5}
            />
          </g>
        ) : (
          contributionCoords.length > 0 && (
            <g>
              <circle
                cx={contributionCoords[contributionCoords.length - 1].x}
                cy={contributionCoords[contributionCoords.length - 1].y}
                r={4}
                fill="var(--chart-blue)"
                stroke="var(--surface)"
                strokeWidth={2}
              />
              <circle
                cx={balanceCoords[balanceCoords.length - 1].x}
                cy={balanceCoords[balanceCoords.length - 1].y}
                r={4}
                fill="var(--chart-green)"
                stroke="var(--surface)"
                strokeWidth={2}
              />
            </g>
          )
        )}
      </svg>

      {activePoint && activeContribCoord && (
        <div
          className="chart-tooltip"
          style={{
            left: `${tooltipLeft}px`,
            width: `${tooltipEstimatedWidth}px`,
          }}
        >
          <div className="chart-tooltip-title">
            {activePoint.year === 0
              ? "Start (Jahr 0)"
              : `Jahr ${activePoint.year}`}
          </div>
          <div className="chart-tooltip-row">
            <span>
              <i className="dot dot-income" />
              Gesamtkapital
            </span>
            <strong>{formatMoney(activePoint.balance, currency)}</strong>
          </div>
          <div className="chart-tooltip-row">
            <span>
              <i className="dot dot-contributions" />
              Eigene Einzahlungen
            </span>
            <strong>{formatMoney(activePoint.contributions, currency)}</strong>
          </div>
          <div className="chart-tooltip-row">
            <span>Zinsertrag</span>
            <strong className="positive">+{formatMoney(activePoint.income, currency)}</strong>
          </div>
        </div>
      )}
    </div>
  );
}

export default function App() {
  const [currency, setCurrency] = useState<Currency>("EUR");
  const [frequency, setFrequency] = useState<ContributionFrequency>("monthly");
  const [initial, setInitial] = useState(10000);
  const [contribution, setContribution] = useState(500);
  const [years, setYears] = useState(20);
  const [rate, setRate] = useState(8);
  const [inflation, setInflation] = useState(0);
  const [dark, setDark] = useState(false);
  const [openFaqIndex, setOpenFaqIndex] = useState<number | null>(null);

  const symbol = CURRENCY_SYMBOLS[currency];

  const yearlyResults = useMemo(
    () => calculateGrowth(initial, contribution, frequency, years, rate),
    [initial, contribution, frequency, years, rate],
  );

  const chartPoints = useMemo<ChartPoint[]>(() => {
    const startPoint: ChartPoint = {
      year: 0,
      balance: initial,
      contributions: initial,
      income: 0,
    };
    return [
      startPoint,
      ...yearlyResults.map((item) => ({
        year: item.year,
        balance: item.balance,
        contributions: item.contributions,
        income: item.income,
      })),
    ];
  }, [initial, yearlyResults]);

  const finalResult = yearlyResults[yearlyResults.length - 1];
  const finalBalance = finalResult?.balance ?? initial;
  const finalContributions = finalResult?.contributions ?? initial;
  const totalIncome = Math.max(0, finalBalance - finalContributions);
  const inflationFactor = Math.pow(1 + inflation / 100, years);
  const realBalance = Number.isFinite(inflationFactor) && inflationFactor > 0
    ? finalBalance / inflationFactor
    : 0;

  const contributionMaxSlider = frequency === "monthly" ? 5000 : 50000;
  const contributionStep = frequency === "monthly" ? 50 : 500;

  return (
    <main className={dark ? "app dark" : "app"}>
      <header className="header">
        <a className="brand" href="#calculator" aria-label="kapital.">
          kapital<span>.</span>
        </a>
        <button
          aria-label={dark ? "Helles Design aktivieren" : "Dunkles Design aktivieren"}
          className="theme-toggle"
          type="button"
          onClick={() => setDark((current) => !current)}
        >
          <span>{dark ? "Hell" : "Dunkel"}</span>
          {dark ? (
            <svg aria-hidden="true" viewBox="0 0 24 24">
              <circle cx="12" cy="12" r="3.5" />
              <path d="M12 2v2M12 20v2M4.93 4.93l1.42 1.42M17.65 17.65l1.42 1.42M2 12h2M20 12h2M4.93 19.07l1.42-1.42M17.65 6.35l1.42-1.42" />
            </svg>
          ) : (
            <svg aria-hidden="true" viewBox="0 0 24 24">
              <path d="M20.2 15.2A8.5 8.5 0 0 1 8.8 3.8 8.5 8.5 0 1 0 20.2 15.2Z" />
            </svg>
          )}
        </button>
      </header>

      <section className="calculator" id="calculator">
        <div className="calculator-heading">
          <div>
            <p className="eyebrow">INVESTITIONSRECHNER</p>
            <h1>Zinseszinsrechner</h1>
            <p className="calculator-subtitle">
              Kapitalwachstum berechnen – mit monatlicher Sparrate, Zinsgutschrift und Berücksichtigung der Inflation.
            </p>
          </div>
          <span className="calculation-badge">Monatliche Zinsgutschrift</span>
        </div>

        <div className="controls-bar" aria-label="Berechnungsparameter">
          <div className="segmented-group" role="group" aria-label="Währung">
            <span className="segmented-label">Währung</span>
            <div className="segmented-control">
              <button
                type="button"
                className={currency === "EUR" ? "segmented-btn active" : "segmented-btn"}
                aria-pressed={currency === "EUR"}
                onClick={() => setCurrency("EUR")}
              >
                € EUR
              </button>
              <button
                type="button"
                className={currency === "USD" ? "segmented-btn active" : "segmented-btn"}
                aria-pressed={currency === "USD"}
                onClick={() => setCurrency("USD")}
              >
                $ USD
              </button>
            </div>
          </div>

          <div className="segmented-group" role="group" aria-label="Sparrate">
            <span className="segmented-label">Sparrate</span>
            <div className="segmented-control">
              <button
                type="button"
                className={frequency === "monthly" ? "segmented-btn active" : "segmented-btn"}
                aria-pressed={frequency === "monthly"}
                onClick={() => setFrequency("monthly")}
              >
                Monatlich
              </button>
              <button
                type="button"
                className={frequency === "yearly" ? "segmented-btn active" : "segmented-btn"}
                aria-pressed={frequency === "yearly"}
                onClick={() => setFrequency("yearly")}
              >
                Jährlich
              </button>
            </div>
          </div>
        </div>

        <div className="fields-grid">
          <CalculatorField
            label="Startkapital"
            value={initial}
            min={0}
            max={100000}
            inputMax={1000000000}
            step={500}
            suffix={symbol}
            onChange={setInitial}
          />
          <CalculatorField
            label={frequency === "monthly" ? "Monatliche Sparrate" : "Jährliche Sparrate"}
            value={contribution}
            min={0}
            max={contributionMaxSlider}
            inputMax={1000000000}
            step={contributionStep}
            suffix={symbol}
            onChange={setContribution}
          />
          <CalculatorField
            label="Anlagedauer"
            value={years}
            min={1}
            max={50}
            inputMax={200}
            step={1}
            suffix={formatYearsLabel(years)}
            onChange={setYears}
          />
          <CalculatorField
            label="Zinssatz p.a."
            value={rate}
            min={0}
            max={30}
            inputMax={200}
            step={0.5}
            suffix="%"
            onChange={setRate}
          />
          <CalculatorField
            label="Inflation"
            value={inflation}
            min={0}
            max={30}
            inputMax={200}
            step={0.5}
            suffix="%"
            onChange={setInflation}
          />
        </div>

        <section className="result-panel" aria-live="polite">
          <div className="result-comparison">
            <div className="result-metric">
              <p className="result-metric-label">
                Endkapital nach {years} {years === 1 ? "Jahr" : "Jahren"}
              </p>
              <strong className="result-amount-nominal">
                {formatMoney(finalBalance, currency)}
              </strong>
            </div>

            {inflation > 0 && (
              <>
                <span className="result-arrow" aria-hidden="true">
                  <svg viewBox="0 0 38 20" fill="none">
                    <path
                      d="M2 9H34M34 9L26 3M34 9L26 15"
                      stroke="currentColor"
                      strokeWidth="2.2"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    />
                  </svg>
                </span>

                <div className="result-metric">
                  <p className="result-metric-label">
                    Inflationsbereinigt ({formatPercent(inflation)}% Inflation)
                  </p>
                  <strong className="result-amount-real is-reduced">
                    {formatMoney(realBalance, currency)}
                  </strong>
                </div>
              </>
            )}
          </div>
          <div className="result-details">
            <span>
              <i className="dot dot-contributions" />
              Eingezahlt: {formatMoney(finalContributions, currency)}
            </span>
            <span>
              <i className="dot dot-income" />
              Zinsertrag: +{formatMoney(totalIncome, currency)}
            </span>
          </div>
        </section>

        <section className="chart-section">
          <div className="section-heading">
            <div>
              <p className="eyebrow">KAPITALENTWICKLUNG</p>
              <h2>Wachstum nach Jahren</h2>
            </div>
            <div className="legend" aria-label="Diagrammlegende">
              <span>
                <i className="dot dot-contributions" />
                Eigene Einzahlungen
              </span>
              <span>
                <i className="dot dot-income" />
                Gesamtkapital
              </span>
            </div>
          </div>

          <CapitalLineChart points={chartPoints} currency={currency} years={years} />
        </section>

        <section className="yearly-section">
          <div className="section-heading">
            <div>
              <p className="eyebrow">DETAILLIERTE BERECHNUNG</p>
              <h2>Kapitalentwicklung nach Jahren</h2>
            </div>
          </div>
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Jahr</th>
                  <th>Gesamtkapital</th>
                  <th>Eingezahlt</th>
                  <th>Zinsertrag</th>
                  <th>Zinsen / Jahr</th>
                </tr>
              </thead>
              <tbody>
                {yearlyResults.map((item) => (
                  <tr key={item.year}>
                    <td>{item.year}</td>
                    <td>{formatMoney(item.balance, currency)}</td>
                    <td>{formatMoney(item.contributions, currency)}</td>
                    <td className="positive">+{formatMoney(item.income, currency)}</td>
                    <td className="positive">
                      +{formatMoney(Math.max(0, item.annualGrowth), currency)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="yearly-cards">
            {yearlyResults.map((item) => (
              <div className="yearly-card" key={item.year}>
                <div className="yearly-card-top">
                  <span className="yearly-card-year">Jahr {item.year}</span>
                  <strong className="yearly-card-balance">
                    {formatMoney(item.balance, currency)}
                  </strong>
                </div>
                <div className="yearly-card-meta">
                  <span>Eingezahlt {formatMoney(item.contributions, currency)}</span>
                  <span className="positive">
                    Zinsertrag +{formatMoney(item.income, currency)}
                  </span>
                  <span className="positive">
                    Zinsen / Jahr +{formatMoney(Math.max(0, item.annualGrowth), currency)}
                  </span>
                </div>
              </div>
            ))}
          </div>
        </section>

        <section className="faq-section" aria-label="Häufige Fragen">
          <div className="section-heading">
            <div>
              <p className="eyebrow">HÄUFIGE FRAGEN</p>
              <h2>Häufige Fragen</h2>
            </div>
          </div>

          <div className="faq-list">
            {FAQ_ITEMS.map((item, index) => {
              const isOpen = openFaqIndex === index;
              return (
                <div className={isOpen ? "faq-item open" : "faq-item"} key={item.question}>
                  <button
                    type="button"
                    className="faq-trigger"
                    aria-expanded={isOpen}
                    onClick={() =>
                      setOpenFaqIndex((current) => (current === index ? null : index))
                    }
                  >
                    <span>{item.question}</span>
                    <svg className="faq-chevron" aria-hidden="true" viewBox="0 0 20 20">
                      <path
                        d="M5 7.5L10 12.5L15 7.5"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="1.8"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                      />
                    </svg>
                  </button>
                  <div className="faq-panel">
                    <div className="faq-answer">
                      <p>{item.answer}</p>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </section>

        <footer>
          Unverbindliche Modellrechnung. Steuern (z. B. Abgeltungsteuer) sind nicht berücksichtigt.
        </footer>
      </section>
    </main>
  );
}
