export type P2PSignalPayload =
  | { kind: 'offer'; sdp: string }
  | { kind: 'answer'; sdp: string }
  | { kind: 'ice'; candidate: RTCIceCandidateInit };

export interface P2PMeshCallbacks {
  sendSignal: (toId: string, signal: P2PSignalPayload) => void;
  onData: (fromId: string, raw: string) => void;
  onStatusChange?: (activeP2PPeers: number) => void;
}

const RTC_CONFIG: RTCConfiguration = {
  iceServers: [
    { urls: 'stun:stun.l.google.com:19302' },
    { urls: 'stun:stun1.l.google.com:19302' },
  ],
};

interface PeerEntry {
  pc: RTCPeerConnection;
  fastDc: RTCDataChannel | null;
  open: boolean;
  pendingIce: RTCIceCandidateInit[];
}

/**
 * Browser-to-Browser WebRTC DataChannel Mesh (Minecraft Essential Mod style!).
 * - On the same school Wi-Fi / LAN, ICE automatically picks the direct local host candidate (1–3 ms!).
 * - Across different neighborhoods, ICE connects peer-to-peer over UDP (~20–35 ms!) with zero relay hop.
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

  private notify(): void {
    this.cb.onStatusChange?.(this.getOpenPeerCount());
  }

  private ensurePeer(peerId: string): PeerEntry | null {
    if (typeof RTCPeerConnection === 'undefined') return null;
    const existing = this.peers.get(peerId);
    if (existing) return existing;

    const pc = new RTCPeerConnection(RTC_CONFIG);
    const entry: PeerEntry = { pc, fastDc: null, open: false, pendingIce: [] };
    this.peers.set(peerId, entry);

    pc.onicecandidate = (ev) => {
      if (ev.candidate) {
        this.cb.sendSignal(peerId, { kind: 'ice', candidate: ev.candidate.toJSON() });
      }
    };

    pc.onconnectionstatechange = () => {
      if (pc.connectionState === 'failed' || pc.connectionState === 'closed') {
        entry.open = false;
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
