import { ALL_ITEM_IDS, CLASSIC_ITEM_IDS, CLASSIC_STAGE_CONFIG, DEALER_QUIPS, ITEMS } from './data.ts';
import type {
  BuckshotMatchState,
  BuckshotMode,
  BuckshotPlayerAction,
  ItemId,
  PlayerSeatState,
  PublicBuckshotView,
  SeatIndex,
  ShellType,
} from './types';

function randInt(min: number, max: number): number {
  return Math.floor(Math.random() * (max - min + 1)) + min;
}

function shuffle<T>(arr: T[]): T[] {
  const copy = [...arr];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

export class BuckshotEngine {
  public state: BuckshotMatchState;
  private nextSeq = 1;
  // Dealer AI private memory of shells learned via Magnifying Glass / Burner Phone / Inverter
  private aiKnownShells = new Map<number, ShellType>();
  private aiUsedPhoneThisTurn = false;
  public statsTracker = {
    selfBlanksThisMatch: 0,
    consecutiveSelfBlanks: 0,
    maxConsecutiveSelfBlanks: 0,
    liveHitsThisMatch: 0,
    sawedDoubleHit: false,
    usedAdrenalineSteal: false,
    doctorRevived: false,
    expiredMedicineHealed: false,
    inverterArmedForShot: false,
    saboteurHit: false,
  };
  private pvpBestOf3 = true;
  private stageWins: number[] = [0, 0];

  constructor(opts: {
    mode: BuckshotMode;
    player0Name: string;
    player1Name?: string;
    playerNames?: string[];
    pvpBestOf3?: boolean;
  }) {
    this.pvpBestOf3 = opts.pvpBestOf3 ?? true;
    const isPvp = opts.mode === 'pvp_lan';
    const names =
      isPvp && opts.playerNames && opts.playerNames.length >= 2
        ? opts.playerNames.slice(0, 4)
        : [
            opts.player0Name.trim() || 'OYUNCU',
            isPvp ? opts.player1Name?.trim() || 'RAKİP' : 'KRUVPİYE',
          ];
    this.stageWins = names.map(() => 0);
    const seats: PlayerSeatState[] = names.map((nm, idx) => ({
      seat: idx as SeatIndex,
      name: nm.trim() || `OYUNCU ${idx + 1}`,
      isAi: !isPvp && idx === 1,
      hp: 5,
      maxHp: 5,
      lifeSupportCut: false,
      handcuffed: false,
      cuffedImmunity: false,
      items: [],
    }));

    this.state = {
      mode: opts.mode,
      stage: 1,
      subRoundIndex: 0,
      revivalCount: 0,
      setNumber: 1,
      cashPot: 0,
      awaitingCashOutChoice: false,
      finished: false,
      winnerSeat: null,
      cashedOut: false,
      seats,
      turnSeat: 0,
      awaitingStealTarget: false,
      chamber: [],
      revealedLoadout: { live: 1, blank: 1 },
      showRackReveal: true,
      sawedOff: false,
      aimTarget: null,
      anim: 'rack_reveal',
      animSeq: 1,
      lastShotOutcome: null,
      ejectedHistory: [],
      lastItemFx: null,
      privateIntel: null,
      statusHeadline: 'I. TUR BAŞLADI',
      statusSubline: DEALER_QUIPS.welcome,
      dealerMood: 'calm',
      actionLog: [],
    };

    this.setupStage(1, true);
  }

  private bumpAnim(anim: BuckshotMatchState['anim']) {
    this.state.anim = anim;
    this.state.animSeq = ++this.nextSeq;
  }

  private pushLog(
    text: string,
    tone: BuckshotMatchState['actionLog'][number]['tone'] = 'neutral',
  ) {
    this.state.actionLog.unshift({ id: ++this.nextSeq, text, tone });
    if (this.state.actionLog.length > 18) {
      this.state.actionLog.length = 18;
    }
  }

  private getStageParams() {
    if (this.state.mode === 'double_or_nothing') {
      const maxHp = 5;
      const itemsPerReload = randInt(2, 4);
      return {
        title: `SET ${this.state.setNumber} • TUR ${this.state.stage}/3`,
        subtitle: 'Ya Hep Ya Hiç — Ölürsen her şeyi kaybedersin!',
        maxHp,
        itemsPerReload,
        minShells: 4,
        maxShells: 8,
        suddenDeathAtHp: 0,
      };
    }
    if (this.state.mode === 'pvp_lan') {
      const scoreText = this.stageWins.join('-');
      const isMulti = this.state.seats.length > 2;
      return {
        title: this.pvpBestOf3
          ? `${isMulti ? `${this.state.seats.length} KİŞİLİK MASA` : 'DÜELLO'} TUR ${this.state.stage} (${scoreText})`
          : isMulti
            ? `${this.state.seats.length} KİŞİLİK ÖLÜM MASASI`
            : 'TEK TUR ÖLÜM DÜELLOSU',
        subtitle: '9 taktik eşya aktif. Fişekleri say ve rakiplerini alt et!',
        maxHp: isMulti ? 4 : 5,
        itemsPerReload: isMulti ? 2 : 3,
        minShells: isMulti ? 5 : 4,
        maxShells: 8,
        suddenDeathAtHp: 0,
      };
    }
    return CLASSIC_STAGE_CONFIG[this.state.stage] ?? CLASSIC_STAGE_CONFIG[3];
  }

  public setupStage(stageNum: number, wipeItems: boolean) {
    this.state.stage = stageNum;
    this.state.subRoundIndex = 0;
    const cfg = this.getStageParams();
    for (const s of this.state.seats) {
      s.maxHp = cfg.maxHp;
      s.hp = cfg.maxHp;
      s.lifeSupportCut = false;
      s.handcuffed = false;
      s.cuffedImmunity = false;
      if (wipeItems) s.items = [];
    }
    this.state.turnSeat = 0;
    this.state.awaitingStealTarget = false;
    this.state.sawedOff = false;
    this.state.aimTarget = null;
    this.state.lastShotOutcome = null;
    this.state.lastItemFx = null;
    this.state.dealerMood = stageNum === 3 ? 'grin' : 'calm';
    this.aiUsedPhoneThisTurn = false;
    this.statsTracker.consecutiveSelfBlanks = 0;
    this.statsTracker.inverterArmedForShot = false;
    this.pushLog(`${cfg.title} başladı (${cfg.maxHp} Şarj).`, 'warn');
    this.loadNewRack(cfg.itemsPerReload, cfg.minShells, cfg.maxShells, cfg.title, cfg.subtitle);
  }

  public loadNewRack(
    itemsCount?: number,
    minShells?: number,
    maxShells?: number,
    headlineOverride?: string,
    sublineOverride?: string,
  ) {
    const cfg = this.getStageParams();
    const minS = minShells ?? cfg.minShells;
    const maxS = maxShells ?? cfg.maxShells;
    const dealCount = itemsCount ?? cfg.itemsPerReload;
    const subIdx = this.state.subRoundIndex;
    this.state.subRoundIndex += 1;

    // Authentic Buckshot Roulette predetermined initial Classic shell setups!
    let live: number;
    let blank: number;
    if (this.state.mode === 'classic' && this.state.stage === 1 && subIdx === 0) {
      live = 1;
      blank = 2;
    } else if (this.state.mode === 'classic' && this.state.stage === 1 && subIdx === 1) {
      live = 3;
      blank = 2;
    } else if (this.state.mode === 'classic' && this.state.stage === 2 && subIdx === 0) {
      live = 1;
      blank = 1;
    } else {
      const total = randInt(minS, maxS);
      live = clampInt(
        Math.round(total * (0.38 + Math.random() * 0.28)),
        1,
        Math.max(1, total - 1),
      );
      blank = total - live;
    }

    const shells: ShellType[] = [];
    for (let i = 0; i < live; i++) shells.push('live');
    for (let i = 0; i < blank; i++) shells.push('blank');

    this.state.chamber = shuffle(shells);
    this.state.revealedLoadout = { live, blank };
    this.state.showRackReveal = true;
    this.state.ejectedHistory = [];
    this.state.sawedOff = false;
    this.state.aimTarget = null;
    this.state.privateIntel = null;
    this.state.awaitingStealTarget = false;
    this.aiKnownShells.clear();
    this.aiUsedPhoneThisTurn = false;
    this.statsTracker.consecutiveSelfBlanks = 0;
    this.statsTracker.inverterArmedForShot = false;

    // Deal new tactical items into 8-slot table trays (Classic: 5 iconic items; DoN/LAN: all 9 items!)
    const itemPool = this.state.mode === 'classic' ? CLASSIC_ITEM_IDS : ALL_ITEM_IDS;
    if (dealCount > 0) {
      for (const seat of this.state.seats) {
        let added = 0;
        for (let i = 0; i < dealCount && seat.items.length < 8; i++) {
          const candidates = itemPool.filter(
            (id) => seat.items.filter((x) => x === id).length < 2,
          );
          const pool = candidates.length > 0 ? candidates : itemPool;
          const pick = pool[Math.floor(Math.random() * pool.length)];
          seat.items.push(pick);
          added++;
        }
        if (added > 0) {
          this.pushLog(`${seat.name} tepsisine +${added} eşya bırakıldı.`, 'item');
        }
      }
    }

    this.state.statusHeadline =
      headlineOverride ?? `YENİ ŞARJÖR: ${live} DOLU • ${blank} BOŞ`;
    this.state.statusSubline =
      sublineOverride ?? `${live} Kırmızı (Dolu) ve ${blank} Mavi (Boş) fişek rastgele sırayla yüklendi!`;
    this.bumpAnim('rack_reveal');
    this.pushLog(`Pompalıya ${live} DOLU, ${blank} BOŞ fişek sürüldü.`, 'neutral');
  }

  public dismissRackReveal() {
    if (!this.state.showRackReveal) return;
    this.state.showRackReveal = false;
    const turnOwner = this.state.seats[this.state.turnSeat];
    this.state.statusHeadline = `SIRA: ${turnOwner.name}`;
    this.state.statusSubline =
      this.state.turnSeat === 0 ? DEALER_QUIPS.yourTurn : DEALER_QUIPS.dealerTurn;
    this.bumpAnim('loading_shells');
  }

  private getNextAliveSeat(fromSeat: SeatIndex): SeatIndex {
    const n = this.state.seats.length;
    for (let step = 1; step <= n; step++) {
      const idx = ((fromSeat + step) % n) as SeatIndex;
      if (this.state.seats[idx] && this.state.seats[idx].hp > 0) return idx;
    }
    return fromSeat;
  }

  /**
   * Advances turn clockwise from `fromSeat` to the next living uncuffed seat,
   * safely handling 3-4P consecutive handcuff chains and consistently resetting cuffedImmunity.
   */
  private advanceTurnFrom(
    fromSeat: SeatIndex,
    fallbackHeadline?: string,
  ): { nextSeat: SeatIndex; skippedNames: string[] } {
    const st = this.state;
    const fromPlayer = st.seats[fromSeat];
    if (fromPlayer) fromPlayer.cuffedImmunity = false;
    this.aiUsedPhoneThisTurn = false;

    const skippedNames: string[] = [];
    const maxChecks = st.seats.length;
    let cursor = fromSeat;
    let chosenSeat: SeatIndex | null = null;

    for (let i = 0; i < maxChecks; i++) {
      const candidate = this.getNextAliveSeat(cursor);
      const candState = st.seats[candidate];
      if (!candState || candState.hp <= 0) break;

      if (candState.handcuffed) {
        candState.handcuffed = false;
        candState.cuffedImmunity = true;
        skippedNames.push(candState.name);
        this.pushLog(`⛓ ${candState.name} kelepçeli olduğu için sırasını kaybetti!`, 'warn');
        cursor = candidate;
        continue;
      }

      chosenSeat = candidate;
      break;
    }

    if (chosenSeat === null) {
      chosenSeat = this.getNextAliveSeat(fromSeat);
    }

    st.turnSeat = chosenSeat;
    const nextOwner = st.seats[chosenSeat];
    if (skippedNames.length > 0) {
      st.statusHeadline = `KELEPÇE KİLİDİ! ${skippedNames.join(', ')} PAS GEÇTİ!`;
      st.statusSubline = `Sıra ${nextOwner.name} oyuncusuna geçti!`;
    } else if (fallbackHeadline) {
      st.statusHeadline = `${fallbackHeadline} SIRA: ${nextOwner.name}`;
      st.statusSubline =
        st.turnSeat === 0 ? DEALER_QUIPS.yourTurn : DEALER_QUIPS.dealerTurn;
    }
    return { nextSeat: chosenSeat, skippedNames };
  }

  private resolveOpponentSeat(actorSeat: SeatIndex, preferred?: SeatIndex): SeatIndex {
    if (
      preferred !== undefined &&
      preferred !== actorSeat &&
      this.state.seats[preferred] &&
      this.state.seats[preferred].hp > 0
    ) {
      return preferred;
    }
    return this.getNextAliveSeat(actorSeat);
  }

  public applyAction(actorSeat: SeatIndex, action: BuckshotPlayerAction): {
    ok: boolean;
    msg?: string;
    reloaded?: boolean;
  } {
    const st = this.state;
    if (st.finished) return { ok: false, msg: 'Oyun sona erdi.' };

    // Cash Out / Double Down choice in Double or Nothing mode (Seat 0 decides)
    if (st.awaitingCashOutChoice) {
      if (actorSeat !== 0) return { ok: false };
      if (action.type === 'cash_out') {
        st.awaitingCashOutChoice = false;
        st.finished = true;
        st.cashedOut = true;
        st.winnerSeat = 0;
        st.statusHeadline = `$${st.cashPot.toLocaleString('tr-TR')} İLE MASADAN ÇEKİLDİN!`;
        st.statusSubline = 'Çantayı aldın ve yeraltı kulübünden sağ çıktın.';
        this.pushLog(`$${st.cashPot.toLocaleString('tr-TR')} nakitle masadan ayrıldın!`, 'item');
        return { ok: true };
      }
      if (action.type === 'double_down') {
        st.awaitingCashOutChoice = false;
        st.setNumber += 1;
        this.pushLog(`YA HEP YA HİÇ! Set ${st.setNumber} başlıyor — ödül ikiye katlanacak!`, 'warn');
        this.setupStage(1, true);
        return { ok: true, reloaded: true };
      }
      return { ok: false };
    }

    if (st.turnSeat !== actorSeat) {
      return { ok: false, msg: 'Şu an senin sıran değil!' };
    }

    if (st.showRackReveal) {
      st.showRackReveal = false;
    }

    if (action.type === 'cancel_steal') {
      st.awaitingStealTarget = false;
      return { ok: true };
    }

    if (action.type === 'steal_item') {
      if (!st.awaitingStealTarget) return { ok: false };
      const oppSeat = this.resolveOpponentSeat(actorSeat, action.targetSeat ?? st.stealTargetSeat);
      const opp = st.seats[oppSeat];
      const stolenId = opp.items[action.opponentItemIndex];
      if (!stolenId) return { ok: false, msg: 'Geçersiz eşya seçimi.' };
      if (stolenId === 'adrenaline') {
        return { ok: false, msg: 'Adrenalin ile başka bir Adrenalin çalınamaz!' };
      }
      opp.items.splice(action.opponentItemIndex, 1);
      st.awaitingStealTarget = false;
      st.stealTargetSeat = undefined;
      if (actorSeat === 0) this.statsTracker.usedAdrenalineSteal = true;
      this.pushLog(
        `${st.seats[actorSeat].name}, ${opp.name} tepsisinden ${ITEMS[stolenId].name} çaldı!`,
        'item',
      );
      return this.executeSingleItemEffect(actorSeat, stolenId, oppSeat, oppSeat);
    }

    if (st.awaitingStealTarget) {
      return { ok: false, msg: 'Önce rakibin tepsisinden çalacağın eşyayı seç!' };
    }

    if (action.type === 'use_item') {
      const me = st.seats[actorSeat];
      const itemId = me.items[action.itemIndex];
      if (!itemId) return { ok: false, msg: 'Eşya bulunamadı.' };

      const oppSeat = this.resolveOpponentSeat(actorSeat, action.targetSeat);
      const opp = st.seats[oppSeat];
      if (itemId === 'hand_saw' && st.sawedOff) {
        return { ok: false, msg: 'Namlu bu atış için zaten kesilmiş!' };
      }
      if (itemId === 'handcuffs' && (opp.handcuffed || opp.cuffedImmunity)) {
        return { ok: false, msg: `${opp.name} şu an tekrar kelepçelenemez!` };
      }
      if (itemId === 'medkit' && me.hp >= me.maxHp && !me.lifeSupportCut) {
        return { ok: false, msg: 'Şarjın (Canın) zaten maksimum seviyede!' };
      }
      if (itemId === 'adrenaline') {
        const stealable = opp.items.some((id) => id !== 'adrenaline');
        if (!stealable) {
          return { ok: false, msg: `${opp.name} tepsisinde çalınabilir eşya yok!` };
        }
      }

      me.items.splice(action.itemIndex, 1);
      if (itemId === 'adrenaline') {
        st.awaitingStealTarget = true;
        st.stealTargetSeat = oppSeat;
        st.lastItemFx = {
          seq: ++this.nextSeq,
          actorSeat,
          itemId: 'adrenaline',
        };
        st.statusHeadline = 'ADRENALİN AKTİF!';
        st.statusSubline = `${opp.name} tepsisinden çalmak istediğin eşyaya tıkla!`;
        this.bumpAnim('use_item');
        this.pushLog(`${me.name} Adrenalin sapladı — ${opp.name} tepsisine uzanıyor!`, 'item');
        return { ok: true };
      }

      return this.executeSingleItemEffect(actorSeat, itemId, oppSeat);
    }

    if (action.type === 'shoot') {
      return this.executeShot(actorSeat, action.targetSeat);
    }

    return { ok: false };
  }

  private shiftAiMemoryOnPop() {
    const nextMap = new Map<number, ShellType>();
    for (const [idx, s] of this.aiKnownShells.entries()) {
      if (idx > 0) nextMap.set(idx - 1, s);
    }
    this.aiKnownShells = nextMap;
  }

  private executeSingleItemEffect(
    actorSeat: SeatIndex,
    itemId: ItemId,
    preferredOppSeat?: SeatIndex,
    stolenFromSeat?: SeatIndex,
  ): { ok: boolean; msg?: string; reloaded?: boolean } {
    const st = this.state;
    const me = st.seats[actorSeat];
    const oppSeat = this.resolveOpponentSeat(actorSeat, preferredOppSeat);
    const opp = st.seats[oppSeat];
    const setItemFx = (outcome?: 'heal' | 'poison' | 'live' | 'blank') => {
      st.lastItemFx = {
        seq: ++this.nextSeq,
        actorSeat,
        itemId,
        stolenFromSeat,
        outcome,
      };
    };

    if (itemId === 'magnifying_glass') {
      const cur = st.chamber[0];
      if (!cur) return { ok: false };
      if (me.isAi) {
        this.aiKnownShells.set(0, cur);
        st.dealerMood = cur === 'live' ? 'grin' : 'calm';
      }
      st.privateIntel = {
        seat: actorSeat,
        id: ++this.nextSeq,
        title: 'BÜYÜTEÇ İNCELEMESİ',
        detail:
          cur === 'live'
            ? 'Namludaki mevcut fişek: 🔴 DOLU (KIRMIZI)!'
            : 'Namludaki mevcut fişek: 🔵 BOŞ (MAVİ)!',
        shellType: cur,
        shellOffset: 0,
      };
      setItemFx(cur);
      st.statusHeadline = `${me.name} BÜYÜTEÇ KULLANDI`;
      st.statusSubline = me.isAi
        ? 'Kruvpiye namlunun içine baktı ve büyüteci masaya çarptı...'
        : st.privateIntel.detail;
      this.bumpAnim('use_item');
      this.pushLog(`${me.name} Büyüteç ile namluyu kontrol etti.`, 'item');
      return { ok: true };
    }

    if (itemId === 'hand_saw') {
      st.sawedOff = true;
      setItemFx();
      if (me.isAi) st.dealerMood = 'grin';
      st.statusHeadline = 'NAMLU KESİLDİ (2X HASAR)!';
      st.statusSubline = 'Sıradaki Dolu atış 2 şarj birden silecek!';
      this.bumpAnim('saw_barrel');
      this.pushLog(`${me.name} El Testeresi ile namluyu kesti (2x Hasar)!`, 'warn');
      return { ok: true };
    }

    if (itemId === 'drink') {
      const popped = st.chamber.shift();
      if (!popped) return { ok: false };
      this.shiftAiMemoryOnPop();
      st.ejectedHistory.push({
        id: ++this.nextSeq,
        shell: popped,
        reason: 'ejected_drink',
        at: Date.now(),
      });
      if (st.privateIntel?.shellOffset === 0) st.privateIntel = null;
      setItemFx(popped);

      const label = popped === 'live' ? '🔴 DOLU' : '🔵 BOŞ';
      st.statusHeadline = `FİŞEK DIŞARI ATILDI: ${label}`;
      st.statusSubline = `${me.name} biradan bir yudum alıp pompayı çekti — masaya ${label} fişek düştü!`;
      this.bumpAnim('eject_shell');
      this.pushLog(`${me.name} Bira içip namludan ${label} fişek fırlattı.`, 'item');

      if (st.chamber.length === 0) {
        this.loadNewRack(undefined, undefined, undefined, `ŞARJÖR BİTTİ (${label} ATILDI) — YENİ YÜKLEME`);
        return { ok: true, reloaded: true };
      }
      return { ok: true };
    }

    if (itemId === 'medkit') {
      if (me.lifeSupportCut) {
        setItemFx('poison');
        st.statusHeadline = 'KABLOLAR KOPUK — İYİLEŞME YOK!';
        st.statusSubline = 'Yaşam desteği kesildiği için sigara şarj yenileyemedi!';
        this.bumpAnim('use_item');
        this.pushLog(`${me.name} sigara yaktı fakat defibrilatör kabloları kopuk!`, 'warn');
        return { ok: true };
      }
      me.hp = Math.min(me.maxHp, me.hp + 1);
      setItemFx('heal');
      st.statusHeadline = `${me.name}: SİGARA (+1 ŞARJ)`;
      st.statusSubline = `Duman tavan ışığına yükseldi — şarj ${me.hp}/${me.maxHp} oldu.`;
      this.bumpAnim('use_item');
      this.pushLog(`${me.name} Sigara Paketi ile +1 Şarj yeniledi.`, 'item');
      return { ok: true };
    }

    if (itemId === 'handcuffs') {
      opp.handcuffed = true;
      setItemFx();
      if (!opp.isAi) st.dealerMood = 'grin';
      else st.dealerMood = 'angry';
      st.statusHeadline = `${opp.name} KELEPÇELENDİ!`;
      st.statusSubline = `${opp.name} sıradaki 1 turunu pas geçecek!`;
      this.bumpAnim('cuff_target');
      this.pushLog(`${me.name}, ${opp.name} bileklerine Çelik Kelepçe taktı!`, 'warn');
      return { ok: true };
    }

    if (itemId === 'inverter') {
      if (st.chamber.length === 0) return { ok: false };
      const flipped: ShellType = st.chamber[0] === 'live' ? 'blank' : 'live';
      st.chamber[0] = flipped;
      setItemFx();
      if (me.isAi && this.aiKnownShells.has(0)) {
        this.aiKnownShells.set(0, flipped);
      }
      if (actorSeat === 0) {
        this.statsTracker.inverterArmedForShot = true;
      }
      if (st.privateIntel && st.privateIntel.seat === actorSeat && st.privateIntel.shellOffset === 0) {
        st.privateIntel = {
          seat: actorSeat,
          id: ++this.nextSeq,
          title: 'POLARİTE ÇEVRİLDİ',
          detail:
            flipped === 'live'
              ? 'Çevirici sonrası mevcut fişek: 🔴 DOLU!'
              : 'Çevirici sonrası mevcut fişek: 🔵 BOŞ!',
          shellType: flipped,
          shellOffset: 0,
        };
      }
      st.statusHeadline = `${me.name} POLARİTE ÇEVİRİCİ KULLANDI`;
      st.statusSubline = 'Namludaki mevcut fişeğin kutbu sessizce tersine çevrildi (Dolu ⇄ Boş)!';
      this.bumpAnim('use_item');
      this.pushLog(`${me.name} Çevirici ile namludaki fişeği tersine çevirdi!`, 'item');
      return { ok: true };
    }

    if (itemId === 'burner_phone') {
      if (me.isAi) this.aiUsedPhoneThisTurn = true;
      if (st.chamber.length <= 1) {
        setItemFx();
        st.privateIntel = {
          seat: actorSeat,
          id: ++this.nextSeq,
          title: 'ESKİ TELEFON',
          detail: '"Ne yazık ki... gelecekte başka fişek kalmadı."',
        };
      } else {
        const futureIdx = randInt(1, st.chamber.length - 1);
        const s = st.chamber[futureIdx];
        if (me.isAi) {
          this.aiKnownShells.set(futureIdx, s);
        }
        setItemFx(s);
        const ordText =
          futureIdx === 1
            ? 'Sıradaki 2. fişek (şu ankinden hemen sonraki)'
            : `Şu andan itibaren ${futureIdx + 1}. sıradaki fişek`;
        st.privateIntel = {
          seat: actorSeat,
          id: ++this.nextSeq,
          title: 'ESKİ TELEFON İSTİHBARATI',
          detail: `"${ordText}... ${s === 'live' ? '🔴 DOLU!' : '🔵 BOŞ!'}"`,
          shellType: s,
          shellOffset: futureIdx,
        };
      }
      st.statusHeadline = `${me.name} ESKİ TELEFONU DİNLEDİ`;
      st.statusSubline = me.isAi
        ? 'Telefondan boğuk bir fısıltı duyuldu...'
        : st.privateIntel.detail;
      this.bumpAnim('use_item');
      this.pushLog(`${me.name} Eski Telefon ile gelecek fişek istihbaratı aldı.`, 'item');
      return { ok: true };
    }

    if (itemId === 'expired_medicine') {
      // Authentic Buckshot Roulette odds: 40% +2 HP / 60% -1 HP!
      const lucky = Math.random() < 0.40;
      if (lucky) {
        setItemFx('heal');
        if (me.lifeSupportCut) {
          st.statusHeadline = 'KABLOLAR KOPUK — İLAÇ ETKİSİZ!';
          st.statusSubline = 'Yaşam desteği kesildiği için şarj yüklenemedi.';
          this.pushLog(`${me.name} ilaç yuttu fakat kablolar kopuk!`, 'warn');
        } else {
          const prev = me.hp;
          me.hp = Math.min(me.maxHp, me.hp + 2);
          if (actorSeat === 0 && me.hp - prev >= 2) {
            this.statsTracker.expiredMedicineHealed = true;
          }
          st.statusHeadline = `ŞANSLI HAP! +${me.hp - prev} ŞARJ!`;
          st.statusSubline = `${me.name} Süresi Geçmiş İlaçtan sağ çıktı (${me.hp}/${me.maxHp}).`;
          this.pushLog(`${me.name} Süresi Geçmiş İlaç ile +${me.hp - prev} Şarj kazandı!`, 'item');
        }
        this.bumpAnim('use_item');
        return { ok: true };
      } else {
        setItemFx('poison');
        me.hp = Math.max(0, me.hp - 1);
        st.statusHeadline = 'ZEHİRLİ İLAÇ! -1 ŞARJ!';
        st.statusSubline = `${me.name} sarsıldı ve 1 şarj kaybetti!`;
        this.pushLog(`${me.name} Süresi Geçmiş İlaçtan zehirlendi (-1 Şarj)!`, 'live');
        this.checkSuddenDeathWires();
        if (me.hp <= 0) {
          const stageEnded = this.handleSeatZeroHp(actorSeat);
          if (!stageEnded) {
            // 3-4P LAN: dead player eliminated by poison -> pass turn cleanly to next living uncuffed seat!
            this.advanceTurnFrom(actorSeat, `${me.name} ZEHİRDEN ELENDİ!`);
            if (st.chamber.length === 0) {
              this.loadNewRack();
              return { ok: true, reloaded: true };
            }
            this.bumpAnim('use_item');
          }
          return { ok: true };
        }
        this.bumpAnim('use_item');
        return { ok: true };
      }
    }

    return { ok: true };
  }

  private checkSuddenDeathWires() {
    const cfg = this.getStageParams();
    if (cfg.suddenDeathAtHp <= 0) return;
    for (const s of this.state.seats) {
      if (s.hp > 0 && s.hp <= cfg.suddenDeathAtHp && !s.lifeSupportCut) {
        s.lifeSupportCut = true;
        this.pushLog(`⚡ ${s.name} için YAŞAM DESTEĞİ KESİLDİ! Artık iyileşemez!`, 'warn');
        this.state.statusSubline = DEALER_QUIPS.cutWires;
      }
    }
  }

  private executeShot(
    shooterSeat: SeatIndex,
    targetSeat: SeatIndex,
  ): { ok: boolean; msg?: string; reloaded?: boolean } {
    const st = this.state;
    const shell = st.chamber.shift();
    if (!shell) return { ok: false };
    this.shiftAiMemoryOnPop();
    st.privateIntel = null;
    st.aimTarget = targetSeat;

    const shooter = st.seats[shooterSeat];
    const target = st.seats[targetSeat];
    const isSelf = shooterSeat === targetSeat;
    const damage = shell === 'live' ? (st.sawedOff ? 2 : 1) : 0;
    const wasSawed = st.sawedOff;
    st.sawedOff = false;

    st.ejectedHistory.push({
      id: ++this.nextSeq,
      shell,
      reason: shell === 'live' ? 'fired_live' : 'fired_blank',
      at: Date.now(),
    });

    if (shell === 'live') {
      target.hp = Math.max(0, target.hp - damage);
      if (shooterSeat === 0) {
        this.statsTracker.consecutiveSelfBlanks = 0;
        if (targetSeat !== 0) {
          this.statsTracker.liveHitsThisMatch += 1;
          if (wasSawed && damage >= 2) this.statsTracker.sawedDoubleHit = true;
          if (this.statsTracker.inverterArmedForShot) this.statsTracker.saboteurHit = true;
        }
        this.statsTracker.inverterArmedForShot = false;
      }
      st.dealerMood = targetSeat === 1 ? 'hurt' : 'grin';
      this.bumpAnim('fire_live');
      this.pushLog(
        `💥 GÜM! ${shooter.name} ➔ ${isSelf ? 'KENDİNE' : target.name} ateş etti: DOLU (-${damage} Şarj)!`,
        'live',
      );
      this.checkSuddenDeathWires();
    } else {
      if (shooterSeat === 0) {
        this.statsTracker.inverterArmedForShot = false;
        if (isSelf) {
          this.statsTracker.selfBlanksThisMatch += 1;
          this.statsTracker.consecutiveSelfBlanks += 1;
          this.statsTracker.maxConsecutiveSelfBlanks = Math.max(
            this.statsTracker.maxConsecutiveSelfBlanks,
            this.statsTracker.consecutiveSelfBlanks,
          );
        } else {
          this.statsTracker.consecutiveSelfBlanks = 0;
        }
      }
      st.dealerMood = isSelf && shooterSeat === 0 ? 'angry' : 'calm';
      this.bumpAnim('fire_blank');
      this.pushLog(
        `🔘 TIK... ${shooter.name} ➔ ${isSelf ? 'KENDİNE' : target.name} sıktı: BOŞ FİŞEK!${
          isSelf ? ' (Ekstra Tur!)' : ''
        }`,
        'blank',
      );
    }

    const keptTurnOnSelfBlank = isSelf && shell === 'blank';
    st.lastShotOutcome = {
      shooter: shooterSeat,
      target: targetSeat,
      shell,
      damage,
      keptTurn: keptTurnOnSelfBlank,
    };

    // Check if someone hit 0 HP!
    if (target.hp <= 0) {
      const stageEnded = this.handleSeatZeroHp(targetSeat);
      if (stageEnded) return { ok: true };
      // 3-4 player table continues with remaining survivors!
    }

    // Determine next living turn seat clockwise (handling Self-Blank & 3-4P Handcuff chains cleanly!)
    if (keptTurnOnSelfBlank && shooter.hp > 0) {
      shooter.cuffedImmunity = false;
      this.aiUsedPhoneThisTurn = false;
      st.turnSeat = shooterSeat;
      st.statusHeadline = `BOŞ FİŞEK! ${shooter.name} DEVAM EDİYOR!`;
      st.statusSubline = 'Kendine boş sıktığın için sıra hala sende!';
    } else {
      const headlinePrefix =
        shell === 'live' ? `DOLU VURUŞ (-${damage})!` : 'BOŞ FİŞEK!';
      this.advanceTurnFrom(shooterSeat, headlinePrefix);
    }

    // Reload if chamber is now empty!
    if (st.chamber.length === 0) {
      this.loadNewRack();
      return { ok: true, reloaded: true };
    }

    return { ok: true };
  }

  private handleSeatZeroHp(fallenSeat: SeatIndex): boolean {
    const st = this.state;

    // 1. LAN PvP Mode (2, 3, or 4 Players!)
    if (st.mode === 'pvp_lan') {
      const aliveSeats = st.seats.filter((s) => s.hp > 0);
      if (aliveSeats.length > 1) {
        this.pushLog(`☠ ${st.seats[fallenSeat].name} bu turdan elendi! (${aliveSeats.length} kişi kaldı)`, 'live');
        return false;
      }
      const victorSeat: SeatIndex = aliveSeats[0]?.seat ?? (fallenSeat === 0 ? 1 : 0);
      this.stageWins[victorSeat] = (this.stageWins[victorSeat] ?? 0) + 1;
      const needed = this.pvpBestOf3 ? 2 : 1;
      if (this.stageWins[victorSeat] >= needed) {
        st.finished = true;
        st.winnerSeat = victorSeat;
        st.statusHeadline = `${st.seats[victorSeat].name} MASADAN SAĞ ÇIKTI!`;
        st.statusSubline = `Masa Skoru: ${this.stageWins.join(' - ')}`;
        this.pushLog(`🏆 ${st.seats[victorSeat].name} masayı kazandı!`, 'item');
        return true;
      }
      this.pushLog(
        `${st.seats[victorSeat].name} bu turu aldı! (Skor: ${this.stageWins.join('-')})`,
        'warn',
      );
      this.setupStage(st.stage + 1, true);
      return true;
    }

    // 2. Double or Nothing Mode (Permanent death if Seat 0 falls!)
    if (st.mode === 'double_or_nothing') {
      if (fallenSeat === 0) {
        st.finished = true;
        st.winnerSeat = 1;
        st.cashPot = 0;
        st.dealerMood = 'grin';
        st.statusHeadline = 'KARANLIĞA GÖMÜLDÜN — $0';
        st.statusSubline = 'Ya Hep Ya Hiç masasında doktor yok. Biriken tüm parayı kaybettin!';
        this.pushLog('Şarjın sıfırlandı — Ya Hep Ya Hiç serisi sona erdi!', 'live');
        return true;
      }
      if (st.stage < 3) {
        this.pushLog(`Kruvpiye düştü! Set ${st.setNumber} • Tur ${st.stage + 1} başlıyor...`, 'item');
        this.setupStage(st.stage + 1, true);
        return true;
      }
      const hpBonus = st.seats[0].hp * 3500;
      st.cashPot = st.cashPot === 0 ? 70_000 + hpBonus : st.cashPot * 2 + hpBonus;
      st.awaitingCashOutChoice = true;
      st.dealerMood = 'shocked';
      st.statusHeadline = `SET ${st.setNumber} TAMAMLANDI — $${st.cashPot.toLocaleString('tr-TR')}!`;
      st.statusSubline = DEALER_QUIPS.doubleOffer;
      this.bumpAnim('stage_clear');
      this.pushLog(`💰 Kasada $${st.cashPot.toLocaleString('tr-TR')} birikti! Çekil ya da 2'ye katla!`, 'item');
      return true;
    }

    // 3. Classic 3-Stage Story Mode
    // Authentic Buckshot Roulette: Dying in Round 1 or Round 2 triggers Doctor defibrillator revival (retry stage),
    // while Round 3 (after cables are cut) is PERMANENT DEATH!
    if (fallenSeat === 0) {
      if (st.stage < 3) {
        st.revivalCount += 1;
        this.statsTracker.doctorRevived = true;
        this.pushLog(`⚡ ${st.stage}. Turda düştün — Doktor seni defibrilatörle canlandırdı!`, 'warn');
        this.setupStage(st.stage, true);
        st.statusHeadline = 'DOKTOR SENİ GERİ GETİRDİ!';
        st.statusSubline = DEALER_QUIPS.doctorRevive;
        this.bumpAnim('doctor_revive');
        return true;
      }
      st.finished = true;
      st.winnerSeat = 1;
      st.dealerMood = 'grin';
      st.statusHeadline = 'DEFİBRİLATÖR SUSTU — ÖLDÜN';
      st.statusSubline = 'Kablolar kopuktu — bu kez seni geri getirecek doktor yok.';
      this.pushLog('3. Turda şarjın sıfırlandı. Kalıcı ölüm.', 'live');
      return true;
    }

    if (st.stage < 3) {
      this.pushLog(`Kruvpiye sarsıldı! ${st.stage + 1}. Tur başlıyor...`, 'item');
      this.setupStage(st.stage + 1, true);
    } else {
      st.finished = true;
      st.winnerSeat = 0;
      st.cashPot = 70_000 + st.seats[0].hp * 4000;
      st.dealerMood = 'shocked';
      st.statusHeadline = 'KRUVPİYE KARANLIĞA GÖMÜLDÜ — KAZANDIN!';
      st.statusSubline = `$${st.cashPot.toLocaleString('tr-TR')} ödül çantasıyla kulüpten sağ çıktın!`;
      this.bumpAnim('stage_clear');
      this.pushLog(`🏆 Kruvpiye'yi 3. Turda devirdin! Ödül: $${st.cashPot.toLocaleString('tr-TR')}!`, 'item');
    }
    return true;
  }

  /**
   * Smart Probability-Tracking Dealer AI (Seat 1):
   * Counts remaining Live vs Blank shells, remembers Magnifier & Burner Phone intel,
   * chains Saw + Live, flips known Blank with Inverter, steals key player items,
   * and shoots himself when Blanks statistically dominate!
   */
  public chooseNextDealerAction(): BuckshotPlayerAction | null {
    const st = this.state;
    if (st.finished || st.awaitingCashOutChoice || st.turnSeat !== 1 || !st.seats[1].isAi) {
      return null;
    }

    const dealer = st.seats[1];
    const player = st.seats[0];
    const totalLeft = st.chamber.length;
    if (totalLeft === 0) return null;

    const liveLeft = st.chamber.filter((s) => s === 'live').length;
    const blankLeft = totalLeft - liveLeft;

    // Deduce chamber[0] if all remaining shells are identical OR remembered via Magnifier/Phone!
    let knownCurrent: ShellType | null = this.aiKnownShells.get(0) ?? null;
    if (liveLeft === 0) knownCurrent = 'blank';
    else if (blankLeft === 0) knownCurrent = 'live';

    // 0. If Dealer just used Adrenaline, steal the highest-priority item from Player!
    if (st.awaitingStealTarget) {
      const priority: ItemId[] = [
        'hand_saw',
        'magnifying_glass',
        'handcuffs',
        'medkit',
        'inverter',
        'burner_phone',
        'drink',
        'expired_medicine',
      ];
      for (const wanted of priority) {
        if (wanted === 'hand_saw' && st.sawedOff) continue;
        if (wanted === 'handcuffs' && (player.handcuffed || player.cuffedImmunity)) continue;
        if (wanted === 'medkit' && (dealer.hp >= dealer.maxHp || dealer.lifeSupportCut)) continue;
        const idx = player.items.indexOf(wanted);
        if (idx >= 0) return { type: 'steal_item', opponentItemIndex: idx };
      }
      const anyIdx = player.items.findIndex((x) => x !== 'adrenaline');
      if (anyIdx >= 0) return { type: 'steal_item', opponentItemIndex: anyIdx };
      return { type: 'cancel_steal' };
    }

    const findItem = (id: ItemId) => dealer.items.indexOf(id);

    // 1. Heal first if hurt and life support is intact!
    if (dealer.hp < dealer.maxHp && !dealer.lifeSupportCut) {
      const medIdx = findItem('medkit');
      if (medIdx >= 0) return { type: 'use_item', itemIndex: medIdx };
      const expIdx = findItem('expired_medicine');
      if (expIdx >= 0 && dealer.hp >= 2 && dealer.hp <= dealer.maxHp - 2) {
        return { type: 'use_item', itemIndex: expIdx };
      }
    }

    // 2. Use Burner Phone at most ONCE per turn if >= 2 shells remain and future unknown (never waste 2 phones in one turn!)
    if (!knownCurrent && totalLeft >= 2 && !this.aiUsedPhoneThisTurn) {
      const phoneIdx = findItem('burner_phone');
      if (phoneIdx >= 0) return { type: 'use_item', itemIndex: phoneIdx };
    }

    // 3. Inspect unknown chamber[0] with Magnifying Glass!
    if (!knownCurrent) {
      const magIdx = findItem('magnifying_glass');
      if (magIdx >= 0) return { type: 'use_item', itemIndex: magIdx };
    }

    // 4. Consider Adrenaline to swipe a high-impact item from Player!
    const adrIdx = findItem('adrenaline');
    if (adrIdx >= 0) {
      const canStealUseful = player.items.some(
        (id) =>
          (id === 'medkit' && dealer.hp < dealer.maxHp && !dealer.lifeSupportCut) ||
          (id === 'magnifying_glass' && !knownCurrent) ||
          (id === 'hand_saw' && !st.sawedOff && (knownCurrent === 'live' || liveLeft >= blankLeft)) ||
          (id === 'handcuffs' && !player.handcuffed && !player.cuffedImmunity && totalLeft >= 2),
      );
      if (canStealUseful) return { type: 'use_item', itemIndex: adrIdx };
    }

    // 5. Slap Handcuffs on Player when >= 2 shells remain so Dealer gets two turns!
    if (totalLeft >= 2 && !player.handcuffed && !player.cuffedImmunity) {
      const cuffIdx = findItem('handcuffs');
      if (cuffIdx >= 0) return { type: 'use_item', itemIndex: cuffIdx };
    }

    // 6. Known BLANK in chamber[0]: either Invert into a surprise LIVE kill, or shoot SELF for free turn!
    if (knownCurrent === 'blank') {
      const invIdx = findItem('inverter');
      if (invIdx >= 0 && (st.sawedOff || findItem('hand_saw') >= 0 || player.hp === 1)) {
        return { type: 'use_item', itemIndex: invIdx };
      }
      return { type: 'shoot', targetSeat: 1 }; // Shoot SELF with known Blank!
    }

    // 7. Known LIVE in chamber[0]: pair with Hand Saw if available, then blast Player!
    if (knownCurrent === 'live') {
      if (!st.sawedOff) {
        const sawIdx = findItem('hand_saw');
        if (sawIdx >= 0) return { type: 'use_item', itemIndex: sawIdx };
      }
      return { type: 'shoot', targetSeat: 0 };
    }

    // 8. Uncertain chamber[0] — calculate exact live probability!
    const pLive = liveLeft / totalLeft;

    // Crack a Cold Drink to cycle uncertain 50/50 chamber
    const drinkIdx = findItem('drink');
    if (drinkIdx >= 0 && totalLeft > 2 && pLive >= 0.4 && pLive <= 0.6) {
      return { type: 'use_item', itemIndex: drinkIdx };
    }

    // High live odds -> consider Hand Saw & shoot Player
    if (pLive >= 0.65 && !st.sawedOff) {
      const sawIdx = findItem('hand_saw');
      if (sawIdx >= 0) return { type: 'use_item', itemIndex: sawIdx };
    }

    if (pLive > 0.52) {
      return { type: 'shoot', targetSeat: 0 };
    }
    if (pLive < 0.44) {
      // Blanks outnumber Lives — Dealer gambles by aiming at himself for an extra turn!
      return { type: 'shoot', targetSeat: 1 };
    }

    return { type: 'shoot', targetSeat: Math.random() < 0.6 ? 0 : 1 };
  }

  /** Produces a player-specific view that NEVER leaks secret chamber order or opponent/spectator private intel! */
  public toPublicView(forSeat: SeatIndex, isSpectator = false): PublicBuckshotView {
    const st = this.state;
    const maskedItemFx = st.lastItemFx
      ? {
          ...st.lastItemFx,
          outcome:
            (st.lastItemFx.itemId === 'magnifying_glass' ||
              st.lastItemFx.itemId === 'burner_phone') &&
            (isSpectator || st.lastItemFx.actorSeat !== forSeat)
              ? undefined
              : st.lastItemFx.outcome,
        }
      : null;

    return {
      mode: st.mode,
      stage: st.stage,
      revivalCount: st.revivalCount,
      setNumber: st.setNumber,
      cashPot: st.cashPot,
      awaitingCashOutChoice: st.awaitingCashOutChoice,
      finished: st.finished,
      winnerSeat: st.winnerSeat,
      cashedOut: st.cashedOut,
      mySeat: forSeat,
      isSpectator,
      stageWins: [...this.stageWins],
      seats: st.seats.map((s) => ({ ...s, items: [...s.items] })),
      turnSeat: st.turnSeat,
      awaitingStealTarget: st.awaitingStealTarget,
      stealTargetSeat: st.stealTargetSeat,
      chamberCount: st.chamber.length,
      revealedLoadout: { ...st.revealedLoadout },
      showRackReveal: st.showRackReveal,
      sawedOff: st.sawedOff,
      aimTarget: st.aimTarget,
      anim: st.anim,
      animSeq: st.animSeq,
      lastShotOutcome: st.lastShotOutcome ? { ...st.lastShotOutcome } : null,
      ejectedHistory: [...st.ejectedHistory],
      lastItemFx: maskedItemFx,
      myIntel:
        !isSpectator && st.privateIntel && st.privateIntel.seat === forSeat
          ? { ...st.privateIntel }
          : null,
      statusHeadline: st.statusHeadline,
      statusSubline: st.statusSubline,
      dealerMood: st.dealerMood,
      actionLog: [...st.actionLog],
    };
  }
}

function clampInt(val: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, val));
}
