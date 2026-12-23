import { spawn, type ChildProcess } from 'child_process';
import dns from 'dns/promises';

export type TunnelProvider = 'cloudflared' | 'ssh' | 'none';
export type TunnelPhase = 'stopped' | 'starting' | 'running' | 'error';

export interface TunnelStatus {
  phase: TunnelPhase;
  provider: TunnelProvider;
  publicUrl: string | null;
  startedAt: number | null;
  error: string | null;
  hint: string | null;
}

const CLOUDFLARED_RE = /https:\/\/[a-z0-9-]+\.trycloudflare\.com/i;
const LHR_RE = /https:\/\/[a-z0-9-]+\.lhr\.life/i;

export function extractTunnelUrl(chunk: string): string | null {
  const cf = chunk.match(CLOUDFLARED_RE);
  if (cf) return cf[0];
  const lhr = chunk.match(LHR_RE);
  if (lhr) return lhr[0];
  return null;
}

async function waitForDnsReady(publicUrl: string, timeoutMs = 8_000): Promise<boolean> {
  let hostname = '';
  try {
    hostname = new URL(publicUrl).hostname;
  } catch {
    return true;
  }
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    try {
      await dns.lookup(hostname);
      return true;
    } catch {
      await new Promise((r) => setTimeout(r, 1000));
    }
  }
  return false;
}

class TunnelManager {
  private proc: ChildProcess | null = null;
  private status: TunnelStatus = {
    phase: 'stopped',
    provider: 'none',
    publicUrl: null,
    startedAt: null,
    error: null,
    hint: null,
  };
  private cleanupRegistered = false;

  private ensureCleanupHooks(): void {
    if (this.cleanupRegistered) return;
    this.cleanupRegistered = true;
    const stopNow = () => this.stop();
    process.on('exit', stopNow);
    process.on('SIGINT', stopNow);
    process.on('SIGTERM', stopNow);
  }

  getStatus(): TunnelStatus {
    return { ...this.status };
  }

  getPublicUrl(): string | null {
    return this.status.phase === 'running' ? this.status.publicUrl : null;
  }

  stop(): TunnelStatus {
    if (this.proc) {
      try {
        this.proc.kill('SIGTERM');
      } catch {
        // ignore
      }
      this.proc = null;
    }
    this.status = {
      phase: 'stopped',
      provider: 'none',
      publicUrl: null,
      startedAt: null,
      error: null,
      hint: null,
    };
    return this.getStatus();
  }

  async start(
    port: number,
    preferred: 'auto' | 'ssh' | 'cloudflared' = 'auto',
  ): Promise<TunnelStatus> {
    this.ensureCleanupHooks();
    if (this.status.phase === 'running' && this.status.publicUrl) {
      return this.getStatus();
    }
    if (this.status.phase === 'starting') {
      return this.getStatus();
    }

    this.stop();

    const trySsh = async () => {
      this.status = {
        phase: 'starting',
        provider: 'ssh',
        publicUrl: null,
        startedAt: Date.now(),
        error: null,
        hint: null,
      };
      return this.trySpawn(
        'ssh',
        [
          '-o', 'StrictHostKeyChecking=no',
          '-o', 'UserKnownHostsFile=/dev/null',
          '-o', 'ServerAliveInterval=30',
          '-R', `80:127.0.0.1:${port}`,
          'nokey@localhost.run',
        ],
        'ssh',
        16_000,
      );
    };

    const tryCloudflared = async () => {
      this.status = {
        phase: 'starting',
        provider: 'cloudflared',
        publicUrl: null,
        startedAt: Date.now(),
        error: null,
        hint: null,
      };
      return this.trySpawn(
        'cloudflared',
        ['tunnel', '--url', `http://127.0.0.1:${port}`, '--no-autoupdate'],
        'cloudflared',
        14_000,
      );
    };

    if (preferred === 'ssh') {
      const sshRes = await trySsh();
      if (sshRes) return sshRes;
    } else if (preferred === 'cloudflared') {
      const cfRes = await tryCloudflared();
      if (cfRes) return cfRes;
    } else {
      // Auto: try SSH (localhost.run) first because it resolves instantly on Turkish ISP DNS
      const sshRes = await trySsh();
      if (sshRes) return sshRes;
      const cfRes = await tryCloudflared();
      if (cfRes) return cfRes;
    }

    this.status = {
      phase: 'error',
      provider: 'none',
      publicUrl: null,
      startedAt: null,
      error: 'Otomatik tünel başlatılamadı (SSH ve cloudflared bağlantısı kullanılamıyor).',
      hint: 'PowerShell ile tek satırda kur: winget install Cloudflare.cloudflared',
    };
    return this.getStatus();
  }

  private trySpawn(
    cmd: string,
    args: string[],
    provider: 'cloudflared' | 'ssh',
    timeoutMs: number,
  ): Promise<TunnelStatus | null> {
    return new Promise((resolve) => {
      let settled = false;
      let proc: ChildProcess;
      try {
        proc = spawn(cmd, args, { stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true });
      } catch {
        resolve(null);
        return;
      }

      const timer = setTimeout(() => {
        if (settled) return;
        settled = true;
        try {
          proc.kill('SIGTERM');
        } catch {
          // ignore
        }
        resolve(null);
      }, timeoutMs);

      const handleOutput = (buf: Buffer) => {
        const text = buf.toString('utf8');
        const url = extractTunnelUrl(text);
        if (url && !settled) {
          settled = true;
          clearTimeout(timer);
          this.proc = proc;
          waitForDnsReady(url, 8_000).then((dnsOk) => {
            if (this.proc !== proc) {
              resolve(null);
              return;
            }
            this.status = {
              phase: 'running',
              provider,
              publicUrl: url,
              startedAt: Date.now(),
              error: null,
              hint: dnsOk
                ? null
                : 'Uyarı: Bilgisayarının DNS sunucusu bu linki henüz çözemiyor. SSH (lhr.life) sağlayıcısını veya HTTPS üzerinden DNS (Cloudflare/Google) deneyebilirsin.',
            };
            resolve(this.getStatus());
          });
        }
      };

      proc.stdout?.on('data', handleOutput);
      proc.stderr?.on('data', handleOutput);

      proc.on('error', () => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        resolve(null);
      });

      proc.on('exit', () => {
        if (this.proc === proc) {
          this.proc = null;
          this.status = {
            phase: 'stopped',
            provider: 'none',
            publicUrl: null,
            startedAt: null,
            error: null,
            hint: null,
          };
        }
        if (!settled) {
          settled = true;
          clearTimeout(timer);
          resolve(null);
        }
      });
    });
  }
}

export const tunnelManager = new TunnelManager();
