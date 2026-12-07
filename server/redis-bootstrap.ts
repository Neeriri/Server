import { spawn, execFileSync, type ChildProcess } from 'node:child_process';
import fs from 'node:fs';
import net from 'node:net';
import path from 'node:path';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';

const REDIS_WIN_RELEASE_URL =
  'https://github.com/redis-windows/redis-windows/releases/download/8.12.1/Redis-8.12.1-Windows-x64-msys2.zip';

let managedProcess: ChildProcess | null = null;

function checkPortOpen(host: string, port: number, timeoutMs = 600): Promise<boolean> {
  return new Promise((resolve) => {
    const socket = new net.Socket();
    let settled = false;

    const done = (ok: boolean) => {
      if (!settled) {
        settled = true;
        socket.destroy();
        resolve(ok);
      }
    };

    socket.setTimeout(timeoutMs);
    socket.once('connect', () => done(true));
    socket.once('timeout', () => done(false));
    socket.once('error', () => done(false));
    socket.connect(port, host);
  });
}

function findExecutable(dir: string, exeName: string): string | null {
  if (!fs.existsSync(dir)) return null;
  const entries = fs.readdirSync(dir, { withFileTypes: true });
  for (const entry of entries) {
    const full = path.join(dir, entry.name);
    if (entry.isFile() && entry.name.toLowerCase() === exeName.toLowerCase()) {
      return full;
    }
    if (entry.isDirectory()) {
      const nested = findExecutable(full, exeName);
      if (nested) return nested;
    }
  }
  return null;
}

async function ensureWindowsBinary(binDir: string): Promise<string> {
  const existing = findExecutable(binDir, 'redis-server.exe');
  if (existing) return existing;

  fs.mkdirSync(binDir, { recursive: true });
  const zipPath = path.join(binDir, 'redis-win-x64.zip');

  console.log('[redis] Downloading native redis-server binary for Windows x64...');
  const response = await fetch(REDIS_WIN_RELEASE_URL, {
    headers: { 'User-Agent': 'neeriri-portfolio-bootstrap' },
    redirect: 'follow',
  });

  if (!response.ok || !response.body) {
    throw new Error(`Failed to download Redis binary: HTTP ${response.status}`);
  }

  await pipeline(
    Readable.fromWeb(response.body as import('node:stream/web').ReadableStream),
    fs.createWriteStream(zipPath)
  );

  execFileSync('tar.exe', ['-xf', zipPath, '-C', binDir], { stdio: 'ignore' });
  fs.rmSync(zipPath, { force: true });

  const resolved = findExecutable(binDir, 'redis-server.exe');
  if (!resolved) {
    throw new Error('redis-server.exe not found inside extracted archive');
  }

  return resolved;
}

export async function ensureLocalRedis(redisUrl: string, autoStart: boolean): Promise<void> {
  const parsed = new URL(redisUrl);
  const host = parsed.hostname || '127.0.0.1';
  const port = Number(parsed.port || 6379);

  if (await checkPortOpen(host, port)) {
    return;
  }

  const isLocal = host === '127.0.0.1' || host === 'localhost';
  if (!autoStart || !isLocal || process.platform !== 'win32') {
    return;
  }

  const rootDir = process.cwd();
  const binDir = path.join(rootDir, '.bin', 'redis');
  const dataDir = path.join(rootDir, '.redis-data');
  fs.mkdirSync(dataDir, { recursive: true });

  const exePath = await ensureWindowsBinary(binDir);
  console.log(`[redis] Starting local redis-server on ${host}:${port}`);

  managedProcess = spawn(
    exePath,
    [
      '--bind',
      '127.0.0.1',
      '--port',
      String(port),
      '--dir',
      dataDir,
      '--save',
      '',
      '--appendonly',
      'no',
    ],
    {
      cwd: path.dirname(exePath),
      stdio: 'ignore',
      windowsHide: true,
    }
  );

  managedProcess.unref();

  const deadline = Date.now() + 7000;
  while (Date.now() < deadline) {
    if (await checkPortOpen(host, port, 400)) {
      return;
    }
    await new Promise((r) => setTimeout(r, 150));
  }

  throw new Error(`Timed out waiting for local redis-server on ${host}:${port}`);
}

export function stopManagedRedis(): void {
  if (managedProcess && !managedProcess.killed) {
    managedProcess.kill();
    managedProcess = null;
  }
}
