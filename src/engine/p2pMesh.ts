export type P2PSignalPayload =
  | { kind: 'offer'; sdp: string }
  | { kind: 'answer'; sdp: string }
  | { kind: 'ice'; candidate: RTCIceCandidateInit };

export type P2PIcePath = 'none' | 'host' | 'srflx' | 'prflx' | 'relay';

export type NatTypeLabel =
  | 'Bilinmiyor'
  | 'Açık / Yerel Ağ (LAN)'
  | 'Normal NAT (P2P Uygun)'
  | 'Katı / Symmetric NAT (WS Yedek)'
  | 'WebRTC Desteklenmiyor';

export interface P2PLiveStatus {
  active: boolean;
  peerCount: number;
  icePath: P2PIcePath;
  natLabel: NatTypeLabel;
  probing: boolean;
  updatedAt: number;
}

export interface P2PMeshCallbacks {
  sendSignal: (toId: string, signal: P2PSignalPayload) => void;
  onData: (fromId: string, raw: string) => void;
  onStatusChange?: (activeP2PPeers: number, icePath?: P2PIcePath) => void;
}

const RTC_CONFIG: RTCConfiguration = {
  iceServers: [
    { urls: 'stun:stun.l.google.com:19302' },
    { urls: 'stun:stun1.l.google.com:19302' },
  ],
};

// Shared global status store so any HUD/Modal can display live WebRTC & NAT badges
let globalStatus: P2PLiveStatus = {
  active: false,
  peerCount: 0,
  icePath: 'none',
  natLabel: 'Bilinmiyor',
  probing: false,
  updatedAt: Date.now(),
};
const statusListeners = new Set<(st: P2PLiveStatus) => void>();

function emitGlobalStatus(patch: Partial<P2PLiveStatus>): void {
  globalStatus = { ...globalStatus, ...patch, updatedAt: Date.now() };
  for (const fn of statusListeners) {
    try {
      fn(globalStatus);
    } catch {
      // ignore
    }
  }
}

export function getP2PLiveStatus(): P2PLiveStatus {
  return globalStatus;
}

export function subscribeP2PLiveStatus(fn: (st: P2PLiveStatus) => void): () => void {
  statusListeners.add(fn);
  fn(globalStatus);
  return () => {
    statusListeners.delete(fn);
  };
}

export interface WebRTCDiagnosticReport {
  testedAt: number;
  loopback: {
    ok: boolean;
    rttMs: number | null;
    summary: string;
    detail: string;
  };
  stun: {
    ok: boolean;
    rttMs: number | null;
    candidateTypes: string[];
    srflxFound: boolean;
    summary: string;
    detail: string;
  };
  nat: {
    tone: 'good' | 'warn' | 'bad';
    natLabel: NatTypeLabel;
    summary: string;
    detail: string;
  };
}

/**
 * 1) Real browser-internal loopback test: creates two RTCPeerConnections,
 * opens an RTCDataChannel, exchanges a ping/pong packet, and measures RTT.
 */
async function runLoopbackDataChannelTest(timeoutMs = 4000): Promise<WebRTCDiagnosticReport['loopback']> {
  if (typeof RTCPeerConnection === 'undefined') {
    return {
      ok: false,
      rttMs: null,
      summary: 'Tarayıcı/Ağ Engelledi',
      detail: 'Bu tarayıcı WebRTC RTCPeerConnection API desteklemiyor.',
    };
  }
  return new Promise((resolve) => {
    let settled = false;
    let pcA: RTCPeerConnection | null = null;
    let pcB: RTCPeerConnection | null = null;

    const finish = (result: WebRTCDiagnosticReport['loopback']) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      try {
        pcA?.close();
        pcB?.close();
      } catch {
        // ignore
      }
      resolve(result);
    };

    const timer = setTimeout(() => {
      finish({
        ok: false,
        rttMs: null,
        summary: 'Tarayıcı/Ağ Engelledi',
        detail: 'Yerel DataChannel bağlantısı zaman aşımına uğradı.',
      });
    }, timeoutMs);

    try {
      pcA = new RTCPeerConnection({ iceServers: [] });
      pcB = new RTCPeerConnection({ iceServers: [] });

      pcA.onicecandidate = (e) => {
        if (e.candidate) void pcB?.addIceCandidate(e.candidate).catch(() => {});
      };
      pcB.onicecandidate = (e) => {
        if (e.candidate) void pcA?.addIceCandidate(e.candidate).catch(() => {});
      };

      pcB.ondatachannel = (ev) => {
        const dcB = ev.channel;
        dcB.onmessage = (msgEv) => {
          if (typeof msgEv.data === 'string' && msgEv.data.startsWith('ping:')) {
            dcB.send(`pong:${msgEv.data.slice(5)}`);
          }
        };
      };

      const dcA = pcA.createDataChannel('diag-loopback', { ordered: false, maxRetransmits: 0 });
      dcA.onopen = () => {
        dcA.send(`ping:${performance.now()}`);
      };
      dcA.onmessage = (msgEv) => {
        if (typeof msgEv.data === 'string' && msgEv.data.startsWith('pong:')) {
          const sentAt = Number(msgEv.data.slice(5));
          const rttMs = Math.max(1, Math.round(performance.now() - sentAt));
          finish({
            ok: true,
            rttMs,
            summary: `WebRTC Çalışıyor (${rttMs} ms)`,
            detail: 'İki yerel eş arasında gerçek RTCDataChannel ping/pong paketi doğrulandı.',
          });
        }
      };

      void pcA
        .createOffer()
        .then(async (offer) => {
          await pcA?.setLocalDescription(offer);
          await pcB?.setRemoteDescription(offer);
          const answer = await pcB?.createAnswer();
          if (!answer) return;
          await pcB?.setLocalDescription(answer);
          await pcA?.setRemoteDescription(answer);
        })
        .catch(() => {
          finish({
            ok: false,
            rttMs: null,
            summary: 'Tarayıcı/Ağ Engelledi',
            detail: 'Yerel SDP el sıkışması tamamlanamadı.',
          });
        });
    } catch {
      finish({
        ok: false,
        rttMs: null,
        summary: 'Tarayıcı/Ağ Engelledi',
        detail: 'RTCPeerConnection başlatılamadı.',
      });
    }
  });
}

/**
 * 2) Real STUN server reachability probe against stun.l.google.com:19302.
 * Collects actual ICE candidate types (host / srflx) and measures STUN response ms.
 */
async function runStunReachabilityTest(timeoutMs = 4500): Promise<WebRTCDiagnosticReport['stun']> {
  if (typeof RTCPeerConnection === 'undefined') {
    return {
      ok: false,
      rttMs: null,
      candidateTypes: [],
      srflxFound: false,
      summary: 'UDP Engelli',
      detail: 'WebRTC desteklenmediği için STUN testi yapılamadı.',
    };
  }
  return new Promise((resolve) => {
    let settled = false;
    let pc: RTCPeerConnection | null = null;
    const types = new Set<string>();
    let srflxRttMs: number | null = null;
    const startedAt = performance.now();

    const finish = () => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      try {
        pc?.close();
      } catch {
        // ignore
      }
      const candidateTypes = Array.from(types);
      const srflxFound = types.has('srflx');
      resolve({
        ok: srflxFound,
        rttMs: srflxRttMs,
        candidateTypes,
        srflxFound,
        summary: srflxFound
          ? `STUN Erişilebilir (${srflxRttMs ?? 1} ms)`
          : 'UDP Engelli',
        detail: srflxFound
          ? 'stun.l.google.com:19302 üzerinden dış IP/port (srflx) adayı başarıyla alındı.'
          : 'STUN sunucusundan dış srflx adayı alınamadı (güvenlik duvarı veya UDP kısıtı olabilir).',
      });
    };

    const timer = setTimeout(finish, timeoutMs);
    try {
      pc = new RTCPeerConnection({
        iceServers: [{ urls: 'stun:stun.l.google.com:19302' }],
      });
      pc.createDataChannel('stun-diag');
      pc.onicecandidate = (ev) => {
        if (!ev.candidate) {
          finish();
          return;
        }
        const cand = ev.candidate.candidate || '';
        const match = cand.match(/\styp\s([a-z]+)/i);
        if (match?.[1]) {
          const t = match[1].toLowerCase();
          types.add(t);
          if (t === 'srflx' && srflxRttMs === null) {
            srflxRttMs = Math.max(1, Math.round(performance.now() - startedAt));
          }
        }
      };
      void pc
        .createOffer()
        .then((offer) => pc?.setLocalDescription(offer))
        .catch(() => finish());
    } catch {
      finish();
    }
  });
}

/**
 * Runs all 3 real diagnostic checks sequentially:
 * 1) Loopback RTCDataChannel ping/pong
 * 2) Google STUN srflx reachability + RTT
 * 3) NAT Type classification via probeLocalNatType()
 */
export async function runWebRTCDiagnostics(): Promise<WebRTCDiagnosticReport> {
  const loopback = await runLoopbackDataChannelTest();
  const stun = await runStunReachabilityTest();
  const natRes = await probeLocalNatType();

  let nat: WebRTCDiagnosticReport['nat'];
  if (natRes.natLabel === 'WebRTC Desteklenmiyor' || (!loopback.ok && !stun.ok)) {
    nat = {
      tone: 'bad',
      natLabel: natRes.natLabel,
      summary: 'P2P Kullanılamıyor — Yalnızca WebSocket Modu',
      detail: 'Tarayıcı veya ağ politikası P2P bağlantıyı engelliyor; oyunlar otomatik WebSocket üzerinden çalışır.',
    };
  } else if (natRes.natLabel === 'Katı / Symmetric NAT (WS Yedek)' || !stun.ok) {
    nat = {
      tone: 'warn',
      natLabel: natRes.natLabel,
      summary: 'Katı NAT — Otomatik WebSocket Sunucu Yedeği Kullanılır',
      detail: 'Doğrudan P2P açılamayan ağlarda bağlantın kesintisiz olarak aktif oyun sunucusu üzerinden aktarılır.',
    };
  } else {
    nat = {
      tone: 'good',
      natLabel: natRes.natLabel,
      summary: 'Doğrudan P2P Hazır (Düşük Gecikme)',
      detail: 'Ağın doğrudan UDP P2P bağlantısını destekliyor; maç içinde oyuncular arası düşük gecikmeli bağlantı kurulur.',
    };
  }

  return {
    testedAt: Date.now(),
    loopback,
    stun,
    nat,
  };
}

/**
 * Probes the current device's NAT / WebRTC readiness using Google STUN servers.
 * Detects whether the player's network supports direct LAN/P2P, standard NAT hole-punching,
 * or strict Symmetric NAT (which automatically falls back to Render WebSocket).
 */
export async function probeLocalNatType(timeoutMs = 3500): Promise<P2PLiveStatus> {
  if (typeof RTCPeerConnection === 'undefined') {
    emitGlobalStatus({ natLabel: 'WebRTC Desteklenmiyor', probing: false });
    return globalStatus;
  }
  emitGlobalStatus({ probing: true });
  return new Promise((resolve) => {
    let settled = false;
    const ports = new Set<string>();
    let hasHost = false;
    let hasSrflx = false;
    let pc: RTCPeerConnection | null = null;

    const finish = () => {
      if (settled) return;
      settled = true;
      try {
        pc?.close();
      } catch {
        // ignore
      }
      let natLabel: NatTypeLabel = 'Katı / Symmetric NAT (WS Yedek)';
      if (ports.size > 1) {
        natLabel = 'Katı / Symmetric NAT (WS Yedek)';
      } else if (hasSrflx) {
        natLabel = 'Normal NAT (P2P Uygun)';
      } else if (hasHost) {
        natLabel = 'Açık / Yerel Ağ (LAN)';
      }
      emitGlobalStatus({ natLabel, probing: false });
      resolve(globalStatus);
    };

    const timer = setTimeout(finish, timeoutMs);
    try {
      pc = new RTCPeerConnection(RTC_CONFIG);
      pc.createDataChannel('probe');
      pc.onicecandidate = (ev) => {
        if (!ev.candidate) {
          clearTimeout(timer);
          finish();
          return;
        }
        const cand = ev.candidate.candidate || '';
        if (cand.includes(' typ host ')) hasHost = true;
        if (cand.includes(' typ srflx ')) {
          hasSrflx = true;
          const parts = cand.split(' ');
          const port = parts[5];
          if (port) ports.add(port);
        }
      };
      void pc
        .createOffer()
        .then((offer) => pc?.setLocalDescription(offer))
        .catch(() => {
          clearTimeout(timer);
          finish();
        });
    } catch {
      clearTimeout(timer);
      finish();
    }
  });
}

interface PeerEntry {
  pc: RTCPeerConnection;
  fastDc: RTCDataChannel | null;
  open: boolean;
  icePath: P2PIcePath;
  pendingIce: RTCIceCandidateInit[];
}

/**
 * Browser-to-Browser WebRTC DataChannel Mesh (Minecraft Essential Mod style!).
 * - On the same school Wi-Fi / LAN / Ethernet, ICE picks the local host candidate (1–3 ms!).
 * - Across different neighborhoods, ICE connects peer-to-peer over UDP (srflx NAT hole-punch).
 * - If a strict firewall blocks direct UDP, callers seamlessly fall back to WebSocket!
 */
export class P2PRoomMesh {
  private peers = new Map<string, PeerEntry>();
  private cb: P2PMeshCallbacks;

  constructor(cb: P2PMeshCallbacks) {
    this.cb = cb;
  }

  getOpenPeerCount(): number {
    let n = 0;
    for (const p of this.peers.values()) {
      if (p.open && p.fastDc?.readyState === 'open') n += 1;
    }
    return n;
  }

  isPeerOpen(peerId: string): boolean {
    const p = this.peers.get(peerId);
    return Boolean(p && p.open && p.fastDc?.readyState === 'open');
  }

  private getDominantIcePath(): P2PIcePath {
    let path: P2PIcePath = 'none';
    for (const p of this.peers.values()) {
      if (!p.open) continue;
      if (p.icePath === 'host') return 'host';
      if (p.icePath === 'srflx' || p.icePath === 'prflx') path = p.icePath;
      else if (path === 'none' && p.icePath !== 'none') path = p.icePath;
    }
    return path;
  }

  private notify(): void {
    const count = this.getOpenPeerCount();
    const icePath = this.getDominantIcePath();
    this.cb.onStatusChange?.(count, icePath);
    emitGlobalStatus({
      active: count > 0,
      peerCount: count,
      icePath,
    });
  }

  private async inspectCandidatePair(entry: PeerEntry): Promise<void> {
    try {
      const stats = await entry.pc.getStats();
      stats.forEach((report) => {
        if (report.type === 'candidate-pair' && report.state === 'succeeded' && report.localCandidateId) {
          const localCand = stats.get(report.localCandidateId) as { candidateType?: string } | undefined;
          const ct = localCand?.candidateType;
          if (ct === 'host' || ct === 'srflx' || ct === 'prflx' || ct === 'relay') {
            entry.icePath = ct;
            this.notify();
          }
        }
      });
    } catch {
      // ignore stats error
    }
  }

  private ensurePeer(peerId: string): PeerEntry | null {
    if (typeof RTCPeerConnection === 'undefined') return null;
    const existing = this.peers.get(peerId);
    if (existing) return existing;

    const pc = new RTCPeerConnection(RTC_CONFIG);
    const entry: PeerEntry = { pc, fastDc: null, open: false, icePath: 'none', pendingIce: [] };
    this.peers.set(peerId, entry);

    pc.onicecandidate = (ev) => {
      if (ev.candidate) {
        this.cb.sendSignal(peerId, { kind: 'ice', candidate: ev.candidate.toJSON() });
      }
    };

    pc.onconnectionstatechange = () => {
      if (pc.connectionState === 'connected') {
        void this.inspectCandidatePair(entry);
      } else if (pc.connectionState === 'failed' || pc.connectionState === 'closed') {
        entry.open = false;
        entry.icePath = 'none';
        this.notify();
        this.closePeer(peerId);
      } else if (pc.connectionState === 'disconnected') {
        entry.open = false;
        this.notify();
      }
    };

    pc.ondatachannel = (ev) => {
      this.attachChannel(peerId, entry, ev.channel);
    };

    return entry;
  }

  private attachChannel(peerId: string, entry: PeerEntry, dc: RTCDataChannel): void {
    entry.fastDc = dc;
    dc.onopen = () => {
      entry.open = true;
      void this.inspectCandidatePair(entry);
      this.notify();
    };
    dc.onclose = () => {
      entry.open = false;
      this.notify();
    };
    dc.onerror = () => {
      entry.open = false;
      this.notify();
    };
    dc.onmessage = (ev) => {
      if (typeof ev.data === 'string') {
        this.cb.onData(peerId, ev.data);
      }
    };
  }

  /** Host calls this for each human guest in the room to initiate direct P2P */
  async connectToPeer(peerId: string): Promise<void> {
    if (this.peers.has(peerId)) return;
    const entry = this.ensurePeer(peerId);
    if (!entry) return;
    try {
      const dc = entry.pc.createDataChannel('fast', {
        ordered: false,
        maxRetransmits: 0,
      });
      this.attachChannel(peerId, entry, dc);
      const offer = await entry.pc.createOffer();
      await entry.pc.setLocalDescription(offer);
      if (offer.sdp) {
        this.cb.sendSignal(peerId, { kind: 'offer', sdp: offer.sdp });
      }
    } catch {
      this.closePeer(peerId);
    }
  }

  async handleSignal(fromId: string, signal: P2PSignalPayload): Promise<void> {
    const entry = this.ensurePeer(fromId);
    if (!entry) return;
    try {
      if (signal.kind === 'offer') {
        await entry.pc.setRemoteDescription({ type: 'offer', sdp: signal.sdp });
        for (const c of entry.pendingIce) {
          await entry.pc.addIceCandidate(c).catch(() => {});
        }
        entry.pendingIce = [];
        const answer = await entry.pc.createAnswer();
        await entry.pc.setLocalDescription(answer);
        if (answer.sdp) {
          this.cb.sendSignal(fromId, { kind: 'answer', sdp: answer.sdp });
        }
      } else if (signal.kind === 'answer') {
        await entry.pc.setRemoteDescription({ type: 'answer', sdp: signal.sdp });
        for (const c of entry.pendingIce) {
          await entry.pc.addIceCandidate(c).catch(() => {});
        }
        entry.pendingIce = [];
      } else if (signal.kind === 'ice') {
        if (entry.pc.remoteDescription) {
          await entry.pc.addIceCandidate(signal.candidate).catch(() => {});
        } else {
          entry.pendingIce.push(signal.candidate);
        }
      }
    } catch {
      // ignore transient ICE errors; WebSocket remains as seamless fallback
    }
  }

  sendToPeer(peerId: string, raw: string, maxBuffered = 16 * 1024): boolean {
    const p = this.peers.get(peerId);
    if (!p || !p.open || !p.fastDc || p.fastDc.readyState !== 'open') return false;
    if (p.fastDc.bufferedAmount > maxBuffered) return true; // drop frame instead of bloating
    try {
      p.fastDc.send(raw);
      return true;
    } catch {
      return false;
    }
  }

  broadcast(raw: string, maxBuffered = 16 * 1024): number {
    let sent = 0;
    for (const [id] of this.peers) {
      if (this.sendToPeer(id, raw, maxBuffered)) sent += 1;
    }
    return sent;
  }

  closePeer(peerId: string): void {
    const p = this.peers.get(peerId);
    if (!p) return;
    this.peers.delete(peerId);
    try {
      p.fastDc?.close();
    } catch {
      // ignore
    }
    try {
      p.pc.close();
    } catch {
      // ignore
    }
    this.notify();
  }

  closeAll(): void {
    for (const id of Array.from(this.peers.keys())) {
      this.closePeer(id);
    }
  }
}
