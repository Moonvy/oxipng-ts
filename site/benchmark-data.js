// The charts and animation share this adapter to the canonical CLI benchmark.
export const ENGINES = [
  { id: 'rust', label: 'Rust oxipng', color: '#e39060', sizeKey: 'nativeSize', timeKey: 'nativeMs' },
  { id: 'node', label: 'Node.js', color: '#8fbe85', sizeKey: 'tsSize', timeKey: 'tsCliMs' },
  { id: 'porffor', label: 'Porffor', color: '#b69bd2', sizeKey: 'porfforSize', timeKey: 'porfforMs' },
  { id: 'scriptc', label: 'ScriptC', color: '#8ebac6', sizeKey: 'scriptcSize', timeKey: 'scriptcMs' },
  { id: 'tsn', label: 'tsn', color: '#dfb463', sizeKey: 'tsnSize', timeKey: 'tsnMs' },
  { id: 'bun', label: 'Bun AOT', color: '#e7a3b8', sizeKey: 'bunSize', timeKey: 'bunMs' },
];

function number(value, label, minimum = 0) {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < minimum) {
    throw new Error(`benchmark 中的 ${label} 无效`);
  }
  return value;
}

/** 提取适合图表展示的简洁运行时版本号，去掉重复引擎名前缀与括号内的构建哈希。 */
function formatRuntimeVersion(raw) {
  if (typeof raw !== 'string') return '';
  const cleaned = raw
    .trim()
    .replace(/^(?:oxipng|node(?:\.js)?|porffor|scriptc|tsn|bun)\s+/i, '')
    .replace(/\s*\([^)]*\)\s*$/, '')
    .trim();
  if (!cleaned) return '';
  return /^\d/.test(cleaned) ? `v${cleaned}` : cleaned;
}

export function normalizeBenchmark(report) {
  if (!report || !Array.isArray(report.rows) || report.rows.length === 0 ||
      typeof report.generatedAt !== 'string' || !Number.isFinite(Date.parse(report.generatedAt))) {
    throw new Error('benchmark 缺少有效的样本或生成时间');
  }
  const runs = number(report.options?.runs, 'runs', 1);
  const warmup = number(report.options?.warmup, 'warmup');
  const startupRuns = report.options?.startupRuns == null
    ? null
    : number(report.options.startupRuns, 'startupRuns', 1);
  const timeAggregation = report.options?.timeAggregation ?? 'fastest';
  const opt = String(report.options?.opt ?? '');
  if (!/^[0-6]$/.test(opt) || !Number.isInteger(runs) || !Number.isInteger(warmup) ||
      (startupRuns !== null && !Number.isInteger(startupRuns)) ||
      !['fastest', 'drop-fastest-mean'].includes(timeAggregation)) {
    throw new Error('benchmark 测量选项无效');
  }
  const activeEngines = ENGINES.filter(engine => ['rust', 'node'].includes(engine.id) ||
    report[engine.id] !== undefined || report.rows.some(row => row[engine.sizeKey] !== undefined || row[engine.timeKey] !== undefined));
  const rawRuntimeVersions = {
    rust: report.native?.version ?? '',
    node: report.environment?.node ?? '',
    porffor: report.porffor?.build?.version ?? '',
    scriptc: report.scriptc?.build?.version ?? '',
    tsn: report.tsn?.build?.version ?? '',
    bun: report.bun?.build?.version ?? '',
  };
  const enginesWithVersion = activeEngines.map(engine => {
    const full = typeof rawRuntimeVersions[engine.id] === 'string' ? rawRuntimeVersions[engine.id].trim() : '';
    return {
      ...engine,
      runtimeVersion: formatRuntimeVersion(full),
      runtimeVersionFull: full,
    };
  });
  const rows = report.rows.map((row, index) => {
    if (typeof row.name !== 'string' || !row.name) throw new Error('benchmark 样本名称无效');
    const inputBytes = number(row.originalSize, `${row.name} 原始尺寸`, 1);
    const engines = enginesWithVersion.map(engine => ({
      ...engine,
      bytes: number(row[engine.sizeKey], `${row.name} ${engine.label} 尺寸`),
      ms: number(row[engine.timeKey], `${row.name} ${engine.label} 耗时`, Number.MIN_VALUE),
    }));
    return { id: String(index), name: row.name, inputBytes, engines };
  });
  const all = {
    id: 'all', name: `全部 ${rows.length} 张图片`,
    inputBytes: rows.reduce((sum, row) => sum + row.inputBytes, 0),
    engines: enginesWithVersion.map((engine, index) => ({ ...engine,
      bytes: rows.reduce((sum, row) => sum + row.engines[index].bytes, 0),
      ms: rows.reduce((sum, row) => sum + row.engines[index].ms, 0),
    })),
  };
  const startupValues = {
    rust: report.native?.startupMs ?? report.totals?.nativeStartupMs,
    node: report.ts?.cliStartupMs ?? report.totals?.tsCliStartupMs,
    porffor: report.porffor?.startupMs ?? report.totals?.porfforStartupMs,
    scriptc: report.scriptc?.startupMs ?? report.totals?.scriptcStartupMs,
    tsn: report.tsn?.startupMs ?? report.totals?.tsnStartupMs,
    bun: report.bun?.startupMs ?? report.totals?.bunStartupMs,
  };
  const startups = enginesWithVersion.map(engine => {
    const value = startupValues[engine.id];
    return { ...engine, startupMs: value == null ? null : number(value, `${engine.label} 启动耗时`) };
  });
  const environment = report.environment ?? {};
  return {
    generatedAt: report.generatedAt,
    options: { opt, runs, warmup, startupRuns, timeAggregation },
    rows, all, startups,
    environment: {
      cpu: typeof environment.cpu === 'string' ? environment.cpu : '未记录 CPU',
      platform: typeof environment.platform === 'string' ? environment.platform : '未记录系统',
      arch: typeof environment.arch === 'string' ? environment.arch : '',
      node: typeof environment.node === 'string' ? environment.node : '',
    },
    versions: {
      rust: report.native?.version ?? 'Rust oxipng',
      node: `Node.js ${environment.node ?? ''}`.trim(),
      porffor: report.porffor?.version ?? 'Porffor',
      scriptc: report.scriptc?.version ?? 'ScriptC',
      tsn: report.tsn?.version ?? 'tsn',
      bun: report.bun?.version ?? 'Bun AOT',
    },
    matchingTs: report.rows.every(row => activeEngines.filter(engine => !['rust', 'node'].includes(engine.id))
      .every(engine => row[`${engine.id}MatchesTs`] === true)),
  };
}

/** 按压缩耗时从快到慢排序，并固定以 Rust 版耗时为 1.00× 基准派生相对速率与动画周期。 */
export function raceMetrics(engines, playback = 1) {
  number(playback, '演示倍速', Number.MIN_VALUE);
  const sorted = [...engines]
    .map(engine => ({ ...engine, ms: number(engine.ms, '动画耗时', Number.MIN_VALUE) }))
    .sort((a, b) => a.ms - b.ms);
  // 固定以 Rust 版耗时为 1.00× 基准；若数据中不含 Rust 项则回退到最快项
  const baseMs = (sorted.find(engine => engine.id === 'rust') ?? sorted[0]).ms;
  return sorted.map((engine, index) => ({
    ...engine,
    rank: index + 1,
    rate: baseMs / engine.ms,
    durationMs: 1600 * engine.ms / baseMs / playback,
  }));
}

export function formatBytes(bytes) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1048576) return `${(bytes / 1024).toFixed(1)} KiB`;
  return `${(bytes / 1048576).toFixed(2)} MiB`;
}

export function formatSeconds(ms) {
  return `${(ms / 1000).toFixed(ms < 10 ? 3 : 2)} s`;
}
