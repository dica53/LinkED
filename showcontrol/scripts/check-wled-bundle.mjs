import { readFileSync, readdirSync, statSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import path from 'node:path';

const distAssetsDir = path.resolve(process.cwd(), 'dist/assets');

const WLED_ROUTE_MAX_GZIP_KB = 24;
const SHARED_REALTIME_MAX_GZIP_KB = 60;

function toKb(bytes) {
  return bytes / 1024;
}

function formatKb(bytes) {
  return `${toKb(bytes).toFixed(2)} kB`;
}

function getFileStats(filePath) {
  const source = readFileSync(filePath);
  return {
    rawBytes: statSync(filePath).size,
    gzipBytes: gzipSync(source).length,
    source,
  };
}

function findWledRouteChunk(jsFiles) {
  for (const filePath of jsFiles) {
    const source = readFileSync(filePath, 'utf8');
    if (source.includes('WLED Control') || source.includes('LED Strip Preview')) {
      return filePath;
    }
  }
  return null;
}

function findSharedRealtimeChunk(jsFiles) {
  return jsFiles.find((filePath) => path.basename(filePath).startsWith('useRealtime-')) ?? null;
}

function printBudgetResult(label, filePath, stats, maxGzipKb) {
  const withinBudget = toKb(stats.gzipBytes) <= maxGzipKb;
  const symbol = withinBudget ? 'OK' : 'WARN';

  console.log(
    `[${symbol}] ${label}: ${path.basename(filePath)} | raw ${formatKb(stats.rawBytes)} | gzip ${formatKb(stats.gzipBytes)} | budget ${maxGzipKb.toFixed(2)} kB gzip`
  );

  if (!withinBudget) {
    console.log(`      Consider reviewing route dependencies and lazy boundaries for ${label}.`);
  }
}

function main() {
  const entries = readdirSync(distAssetsDir);
  const jsFiles = entries
    .filter((entry) => entry.endsWith('.js'))
    .map((entry) => path.join(distAssetsDir, entry));

  if (jsFiles.length === 0) {
    console.log('[WARN] No JavaScript assets found in dist/assets. Run npm run build first.');
    return;
  }

  const wledChunk = findWledRouteChunk(jsFiles);
  if (wledChunk) {
    const stats = getFileStats(wledChunk);
    printBudgetResult('wled-route', wledChunk, stats, WLED_ROUTE_MAX_GZIP_KB);
  } else {
    console.log('[WARN] Could not detect WLED route chunk.');
  }

  const realtimeChunk = findSharedRealtimeChunk(jsFiles);
  if (realtimeChunk) {
    const stats = getFileStats(realtimeChunk);
    printBudgetResult('shared-realtime', realtimeChunk, stats, SHARED_REALTIME_MAX_GZIP_KB);
  } else {
    console.log('[WARN] Could not detect useRealtime shared chunk.');
  }
}

main();
