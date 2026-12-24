import { StrikeBotController } from './botAi.ts';
import { DUST2, getBombsiteAt, getWalkableFloorY } from './dust2Data.ts';
import {
  getEyeHeight,
  getLookDirection,
  hasLineOfSight,
  stepGrenadePhysics,
  stepPlayerPhysics,
  traceBullet,
} from './physics.ts';
import type {
  EquippedSlot,
  GrenadeId,
  SkinId,
  StrikeGameState,
  StrikeMatchConfig,
  StrikePlayer,
  StrikePlayerInput,
  TeamId,
  WeaponId,
} from './types';
import {
  ALL_GRENADE_IDS,
  computeBulletDamage,
  ECONOMY,
  GEAR_PRICES,
  getRecoilOffset,
  getWeaponFireIntervalSec,
  GRENADES,
  WEAPONS,
} from './weapons.ts';

const CT_BOT_NAMES = ['SAS-Kaya', 'SAS-Mert', 'SAS-Emre', 'SAS-Arda', 'SAS-Demir'];
const T_BOT_NAMES = ['PHX-Kaan', 'PHX-Bora', 'PHX-Yusuf', 'PHX-Tuna', 'PHX-Sarp'];

export const RADIO_MESSAGES: Record<string, string> = {
  z1: 'Beni takip edin!',
  z2: 'A Bölgesine gidelim!',
  z3: 'B Bölgesine gidelim!',
  x1: 'Düşman görüldü!',
  x2: 'Destek lazım, buraya gelin!',
  x3: 'Bölge temiz.',
  c1: 'Anlaşıldı!',
  c2: 'Güzel atış!',
};

const FREEZE_TIME_SEC = 7.0;
const ROUND_TIME_SEC = 115.0;
const BOMB_TIMER_SEC = 40.0;
const ROUND_END_SEC = 4.5;
const PLANT_DURATION_SEC = 3.2;
const DEFUSE_NO_KIT_SEC = 10.0;
const DEFUSE_WITH_KIT_SEC = 5.0;
const SMOKE_DURATION_SEC = 18.0;
const FIRE_DURATION_SEC = 7.0;
const DM_MATCH_SEC = 360.0;
const DM_KILL_LIMIT = 30;

export class StrikeSimulation {
  state: StrikeGameState;
  config: StrikeMatchConfig;
  private bots: StrikeBotController;
  private inputs = new Map<string, StrikePlayerInput>();
  private prevFire = new Map<string, boolean>();
  private prevAltFire = new Map<string, boolean>();
  private prevDrop = new Map<string, boolean>();
  private prevInspect = new Map<string, boolean>();
  private prevQuickSwitch = new Map<string, boolean>();
  private burstQueue = new Map<string, { shotsLeft: number; nextAt: number }>();
  private roundDamage = new Map<string, Map<string, { dmg: number; hits: number }>>();
  private roundPlanterId: string | null = null;
  private roundDefuserId: string | null = null;
  private nextEventId = 1;
  private nextKillId = 1;
  private nextEntityId = 1;
  private footstepAccum = new Map<string, number>();
  private lastFireTickAt = 0;

  constructor(
    config: StrikeMatchConfig,
    humanRoster?: Array<{ id: string; name: string; team: TeamId; equippedSkins?: Partial<Record<WeaponId, SkinId>> }>,
  ) {
    this.config = { ...config };
    this.bots = new StrikeBotController(config.botDifficulty);
    const players = this.createRoster(config, humanRoster);
    this.state = {
      simTime: 0,
      mode: config.mode,
      phase: config.mode === 'deathmatch' ? 'live' : 'freeze',
      phaseEndsAt: config.mode === 'deathmatch' ? DM_MATCH_SEC : FREEZE_TIME_SEC,
      roundNumber: 1,
      maxRounds: config.mode === 'wingman' ? Math.min(config.maxRounds, 16) : config.maxRounds,
      overtime: false,
      ctScore: 0,
      tScore: 0,
      ctLossStreak: 0,
      tLossStreak: 0,
      roundWinner: null,
      roundEndReason: '',
      roundMvp: null,
      roundHistory: [],
      matchWinner: null,
      players,
      droppedWeapons: [],
      grenades: [],
      smokes: [],
      fires: [],
      c4: null,
      killFeed: [],
      events: [],
      radioBanner: null,
    };
    this.setupRoundSpawns(true);
  }

  private createRoster(
    config: StrikeMatchConfig,
    humanRoster?: Array<{ id: string; name: string; team: TeamId; equippedSkins?: Partial<Record<WeaponId, SkinId>> }>,
  ): StrikePlayer[] {
    const humans =
      humanRoster && humanRoster.length > 0
        ? humanRoster
        : [{ id: config.localPlayerId, name: config.localPlayerName, team: config.playerTeam }];

    const players: StrikePlayer[] = humans.map((h) =>
      this.makePlayer(h.id, h.name, h.team, false, h.id === config.localPlayerId, h.equippedSkins),
    );

    const perTeamTarget =
      config.botCount <= 0
        ? 0
        : config.mode === 'wingman'
          ? Math.max(1, Math.min(2, Math.ceil(config.botCount / 2)))
          : Math.max(1, Math.min(5, Math.ceil(config.botCount / 2)));

    let ctIdx = 0;
    let tIdx = 0;
    while (players.filter((p) => p.team === 'ct').length < perTeamTarget) {
      const name = CT_BOT_NAMES[ctIdx % CT_BOT_NAMES.length];
      players.push(this.makePlayer(`bot_ct_${ctIdx++}`, name, 'ct', true, false));
    }
    while (players.filter((p) => p.team === 't').length < perTeamTarget) {
      const name = T_BOT_NAMES[tIdx % T_BOT_NAMES.length];
      players.push(this.makePlayer(`bot_t_${tIdx++}`, name, 't', true, false));
    }
    return players;
  }

  private makePlayer(
    id: string,
    name: string,
    team: TeamId,
    isBot: boolean,
    isLocal: boolean,
    equippedSkins?: Partial<Record<WeaponId, SkinId>>,
  ): StrikePlayer {
    const startPistol: WeaponId = team === 'ct' ? 'usps' : 'glock18';
    const startPrimary: WeaponId | null =
      this.config.mode === 'deathmatch' ? (team === 'ct' ? 'm4a1s' : 'ak47') : null;
    const p: StrikePlayer = {
      id,
      name,
      team,
      isBot,
      isLocal,
      x: 0,
      y: 0,
      z: 0,
      vx: 0,
      vy: 0,
      vz: 0,
      yaw: 0,
      pitch: 0,
      hp: 100,
      maxHp: 100,
      armor: this.config.mode === 'deathmatch' ? 100 : 0,
      hasHelmet: this.config.mode === 'deathmatch',
      hasDefuseKit: false,
      hasC4: false,
      alive: true,
      crouching: false,
      walking: false,
      grounded: true,
      money: this.config.mode === 'deathmatch' ? 16000 : ECONOMY.startMoney,
      kills: 0,
      deaths: 0,
      assists: 0,
      damageDealt: 0,
      mvps: 0,
      primary: startPrimary,
      secondary: startPistol,
      activeSlot: startPrimary ? 'primary' : 'secondary',
      activeGrenade: 'he',
      grenades: { he: 0, flash: 0, smoke: 0, molotov: 0 },
      ammoInMag: {
        [startPistol]: WEAPONS[startPistol].magSize,
        ...(startPrimary ? { [startPrimary]: WEAPONS[startPrimary].magSize } : {}),
      },
      ammoReserve: {
        [startPistol]: WEAPONS[startPistol].reserveMax,
        ...(startPrimary ? { [startPrimary]: WEAPONS[startPrimary].reserveMax } : {}),
      },
      reloadingUntil: 0,
      nextFireAt: 0,
      sprayIndex: 0,
      lastShotAt: 0,
      switchedAt: 0,
      lastSlot: startPrimary ? 'secondary' : 'knife',
      aimPunchPitch: 0,
      aimPunchYaw: 0,
      scopeLevel: 0,
      burstMode: false,
      silencerAttached: true,
      silencerToggleUntil: 0,
      lastAltActionAt: 0,
      roundKills: 0,
      inspectUntil: 0,
      flashBlindUntil: 0,
      flashStrength: 0,
      spawnProtectUntil: 0,
      plantingProgress: 0,
      defusingProgress: 0,
      deathAt: 0,
      respawnAt: 0,
      equippedSkins: equippedSkins ? { ...equippedSkins } : {},
      lastAnim: 'Idle',
      lastHitAt: 0,
      roundPurchases: [],
    };
    return p;
  }

  private setupRoundSpawns(resetInventory: boolean): void {
    const isWingman = this.state.mode === 'wingman';
    const isDm = this.state.mode === 'deathmatch';
    const ctSpawns = isWingman ? DUST2.spawns.wingman_ct : DUST2.spawns.ct;
    const tSpawns = isWingman ? DUST2.spawns.wingman_t : DUST2.spawns.t;
    let ctI = 0;
    let tI = 0;
    let dmI = 0;

    this.state.droppedWeapons = [];
    this.state.grenades = [];
    this.state.smokes = [];
    this.state.fires = [];
    this.state.c4 = null;
    this.state.roundMvp = null;
    this.roundDamage.clear();
    this.burstQueue.clear();
    this.roundPlanterId = null;
    this.roundDefuserId = null;

    for (const p of this.state.players) {
      const sp = isDm
        ? DUST2.spawns.dm[dmI++ % DUST2.spawns.dm.length]
        : p.team === 'ct'
          ? ctSpawns[ctI++ % ctSpawns.length]
          : tSpawns[tI++ % tSpawns.length];

      const keptAlive = p.alive && !resetInventory && !isDm;
      p.x = sp.x;
      p.y = sp.y;
      p.z = sp.z;
      p.vx = 0;
      p.vy = 0;
      p.vz = 0;
      p.yaw = sp.yaw;
      p.pitch = 0;
      p.hp = 100;
      p.alive = true;
      p.crouching = false;
      p.walking = false;
      p.grounded = true;
      p.hasC4 = false;
      p.reloadingUntil = 0;
      p.sprayIndex = 0;
      p.switchedAt = this.state.simTime;
      p.aimPunchPitch = 0;
      p.aimPunchYaw = 0;
      p.scopeLevel = 0;
      p.silencerToggleUntil = 0;
      p.roundKills = 0;
      p.deathImpulse = undefined;
      p.flashedById = undefined;
      p.flashedByAt = undefined;
      p.flashBlindUntil = 0;
      p.flashStrength = 0;
      p.plantingProgress = 0;
      p.defusingProgress = 0;
      p.lastAnim = 'Idle';
      p.roundPurchases = [];
      p.spawnProtectUntil = isDm ? this.state.simTime + 2.5 : 0;

      if (!keptAlive) {
        const startPistol: WeaponId = p.team === 'ct' ? 'usps' : 'glock18';
        p.primary = isDm ? (p.team === 'ct' ? 'm4a1s' : 'ak47') : null;
        p.secondary = startPistol;
        p.activeSlot = p.primary ? 'primary' : 'secondary';
        p.armor = isDm ? 100 : 0;
        p.hasHelmet = isDm;
        p.hasDefuseKit = false;
        p.grenades = { he: 0, flash: 0, smoke: 0, molotov: 0 };
      }
      // Refill mags for carried weapons at round start
      if (p.primary) {
        p.ammoInMag[p.primary] = WEAPONS[p.primary].magSize;
        p.ammoReserve[p.primary] = WEAPONS[p.primary].reserveMax;
      }
      if (p.secondary) {
        p.ammoInMag[p.secondary] = WEAPONS[p.secondary].magSize;
        p.ammoReserve[p.secondary] = WEAPONS[p.secondary].reserveMax;
      }
    }

    // Assign C4 to a Terrorist (prefer human T player on round 1, then rotate)
    if (!isDm) {
      const ts = this.state.players.filter((p) => p.team === 't');
      if (ts.length > 0) {
        const carrier = ts[(this.state.roundNumber - 1) % ts.length];
        carrier.hasC4 = true;
      }
    }
  }

  setPlayerInput(playerId: string, input: StrikePlayerInput): void {
    this.inputs.set(playerId, input);
  }

  setBotDifficulty(diff: StrikeMatchConfig['botDifficulty']): void {
    this.config.botDifficulty = diff;
    this.bots.setDifficulty(diff);
  }

  getActiveWeaponId(p: StrikePlayer): WeaponId {
    if (p.activeSlot === 'primary' && p.primary) return p.primary;
    if (p.activeSlot === 'secondary' && p.secondary) return p.secondary;
    return 'knife';
  }

  canBuy(p: StrikePlayer): boolean {
    if (!p.alive) return false;
    if (this.state.mode === 'deathmatch') return true;
    if (this.state.phase === 'freeze') return true;
    if (this.state.phase === 'live' && this.state.phaseEndsAt - this.state.simTime >= ROUND_TIME_SEC - 20) {
      // Allow buying within first 20s near spawn zone
      const spawnZ = p.team === 'ct' ? -30 : 34;
      return Math.abs(p.z - spawnZ) < 14;
    }
    return false;
  }

  buyItem(p: StrikePlayer, kind: 'weapon' | 'armor' | 'helmet' | 'kit' | 'grenade' | 'refund', id: string): boolean {
    if (!this.canBuy(p)) return false;
    const isDm = this.state.mode === 'deathmatch';

    if (kind === 'refund') {
      const idx = p.roundPurchases.findIndex((r) => r.id === id);
      if (idx < 0) return false;
      const rec = p.roundPurchases[idx];
      p.roundPurchases.splice(idx, 1);
      p.money = Math.min(ECONOMY.maxMoney, p.money + rec.price);
      if (rec.kind === 'weapon') {
        const wid = rec.id as WeaponId;
        if (p.primary === wid) {
          p.primary = null;
          p.activeSlot = p.secondary ? 'secondary' : 'knife';
        } else if (p.secondary === wid) {
          p.secondary = p.team === 'ct' ? 'usps' : 'glock18';
        }
      } else if (rec.kind === 'armor') {
        p.armor = 0;
        p.hasHelmet = false;
      } else if (rec.kind === 'helmet') {
        p.hasHelmet = false;
      } else if (rec.kind === 'kit') {
        p.hasDefuseKit = false;
      } else if (rec.kind === 'grenade') {
        const gid = rec.id as GrenadeId;
        p.grenades[gid] = Math.max(0, p.grenades[gid] - 1);
      }
      return true;
    }

    if (kind === 'weapon') {
      const def = WEAPONS[id as WeaponId];
      if (!def || def.id === 'knife') return false;
      if (!isDm && def.teamOnly && def.teamOnly !== p.team) return false;
      const cost = isDm ? 0 : def.price;
      if (p.money < cost) return false;

      if (def.slot === 'primary') {
        if (p.primary === def.id) return false;
        if (p.primary && !isDm) this.dropWeaponFromPlayer(p, 'primary');
        p.primary = def.id;
        p.activeSlot = 'primary';
      } else if (def.slot === 'secondary') {
        if (p.secondary === def.id) return false;
        p.secondary = def.id;
        p.activeSlot = 'secondary';
      }
      p.ammoInMag[def.id] = def.magSize;
      p.ammoReserve[def.id] = def.reserveMax;
      p.reloadingUntil = 0;
      p.scopeLevel = 0;
      p.money -= cost;
      if (!isDm) p.roundPurchases.push({ kind: 'weapon', id: def.id, price: cost });
      return true;
    }

    if (kind === 'armor') {
      if (p.armor >= 100) return false;
      const cost = isDm ? 0 : GEAR_PRICES.kevlar;
      if (p.money < cost) return false;
      p.money -= cost;
      p.armor = 100;
      if (!isDm) p.roundPurchases.push({ kind: 'armor', id: 'kevlar', price: cost });
      return true;
    }

    if (kind === 'helmet') {
      if (p.armor >= 100 && p.hasHelmet) return false;
      const cost = isDm ? 0 : p.armor >= 100 ? GEAR_PRICES.helmetUpgrade : GEAR_PRICES.kevlarHelmet;
      if (p.money < cost) return false;
      p.money -= cost;
      p.armor = 100;
      p.hasHelmet = true;
      if (!isDm) p.roundPurchases.push({ kind: 'helmet', id: 'kevlarHelmet', price: cost });
      return true;
    }

    if (kind === 'kit') {
      if (p.team !== 'ct' || p.hasDefuseKit) return false;
      const cost = isDm ? 0 : GEAR_PRICES.defuseKit;
      if (p.money < cost) return false;
      p.money -= cost;
      p.hasDefuseKit = true;
      if (!isDm) p.roundPurchases.push({ kind: 'kit', id: 'defuseKit', price: cost });
      return true;
    }

    if (kind === 'grenade') {
      const gdef = GRENADES[id as GrenadeId];
      if (!gdef) return false;
      const totalG = ALL_GRENADE_IDS.reduce((acc, g) => acc + p.grenades[g], 0);
      if (totalG >= 4 || p.grenades[gdef.id] >= gdef.maxCarry) return false;
      const cost = isDm ? 0 : gdef.price;
      if (p.money < cost) return false;
      p.money -= cost;
      p.grenades[gdef.id] += 1;
      p.activeGrenade = gdef.id;
      if (!isDm) p.roundPurchases.push({ kind: 'grenade', id: gdef.id, price: cost });
      return true;
    }

    return false;
  }

  private dropWeaponFromPlayer(p: StrikePlayer, slot: 'primary' | 'secondary' | 'c4', onDeath = false): void {
    const dir = getLookDirection(p.yaw, onDeath ? 0.15 : 0.22);
    const launchSpd = onDeath ? 2.4 : 6.4;
    const startY = p.y + (onDeath ? 1.15 : getEyeHeight(p.crouching) - 0.2);

    if (slot === 'c4' && p.hasC4) {
      p.hasC4 = false;
      this.state.droppedWeapons.push({
        id: `dw_${this.nextEntityId++}`,
        weaponId: 'c4',
        x: p.x + dir.x * 0.4,
        y: startY,
        z: p.z + dir.z * 0.4,
        vx: dir.x * launchSpd + p.vx * 0.4,
        vy: onDeath ? 2.6 : 2.8,
        vz: dir.z * launchSpd + p.vz * 0.4,
        yaw: p.yaw,
        settled: false,
        ammoInMag: 0,
        ammoReserve: 0,
      });
      if (p.activeSlot === 'c4') p.activeSlot = p.primary ? 'primary' : 'secondary';
      return;
    }
    const wid = slot === 'primary' ? p.primary : p.secondary;
    if (!wid) return;
    this.state.droppedWeapons.push({
      id: `dw_${this.nextEntityId++}`,
      weaponId: wid,
      x: p.x + dir.x * 0.45,
      y: startY,
      z: p.z + dir.z * 0.45,
      vx: dir.x * launchSpd + p.vx * 0.4,
      vy: onDeath ? 3.0 : 2.9,
      vz: dir.z * launchSpd + p.vz * 0.4,
      yaw: p.yaw,
      settled: false,
      ammoInMag: p.ammoInMag[wid] ?? WEAPONS[wid].magSize,
      ammoReserve: p.ammoReserve[wid] ?? WEAPONS[wid].reserveMax,
      skinId: p.equippedSkins[wid],
    });
    if (slot === 'primary') {
      p.primary = null;
      if (p.activeSlot === 'primary') p.activeSlot = p.secondary ? 'secondary' : 'knife';
    } else {
      p.secondary = null;
      if (p.activeSlot === 'secondary') p.activeSlot = p.primary ? 'primary' : 'knife';
    }
  }

  private emitEvent(ev: Omit<StrikeGameState['events'][number], 'id'>): void {
    this.state.events.push({ ...ev, id: this.nextEventId++ });
    if (this.state.events.length > 48) {
      this.state.events.splice(0, this.state.events.length - 48);
    }
  }

  tick(dt: number): void {
    const step = Math.min(0.05, Math.max(0.001, dt));
    this.state.simTime += step;
    const now = this.state.simTime;
    const wingman = this.state.mode === 'wingman';

    // Trim expired smokes & fires
    this.state.smokes = this.state.smokes.filter((s) => s.expiresAt > now);
    this.state.fires = this.state.fires.filter((f) => f.expiresAt > now);
    if (this.state.radioBanner && this.state.radioBanner.until <= now) {
      this.state.radioBanner = null;
    }

    // Smoke extinguishes overlapping Molotov fire (authentic CS2 mechanic!)
    if (this.state.smokes.length > 0 && this.state.fires.length > 0) {
      this.state.fires = this.state.fires.filter(
        (fire) =>
          !this.state.smokes.some(
            (sm) => Math.hypot(sm.x - fire.x, sm.z - fire.z) < sm.radius + fire.radius * 0.65,
          ),
      );
    }

    // Phase timers
    if (this.state.phase === 'match_end') return;

    if (this.state.phase === 'freeze' && now >= this.state.phaseEndsAt) {
      this.state.phase = 'live';
      this.state.phaseEndsAt = now + ROUND_TIME_SEC;
    } else if (this.state.phase === 'round_end' && now >= this.state.phaseEndsAt) {
      this.advanceToNextRound();
      return;
    } else if (this.state.phase === 'halftime' && now >= this.state.phaseEndsAt) {
      this.swapTeamsForSecondHalf();
      return;
    } else if (this.state.phase === 'live' && now >= this.state.phaseEndsAt) {
      if (this.state.mode === 'deathmatch') {
        this.finishDeathmatch();
        return;
      }
      this.endRound('ct', 'Süre doldu — CT kazandı!', false, 'time');
    } else if (this.state.phase === 'bomb_planted' && this.state.c4 && now >= this.state.c4.explodeAt) {
      this.detonateC4();
    }

    // Step players & bots
    for (const p of this.state.players) {
      // Deathmatch respawn
      if (!p.alive) {
        if (this.state.mode === 'deathmatch' && now >= p.respawnAt) {
          this.respawnDeathmatchPlayer(p);
        }
        continue;
      }

      // Flash decay
      if (now < p.flashBlindUntil) {
        p.flashStrength = Math.min(1, (p.flashBlindUntil - now) / 2.2);
      } else {
        p.flashStrength = 0;
      }

      // Complete reload if timer reached
      const wepId = this.getActiveWeaponId(p);
      const wep = WEAPONS[wepId];
      if (p.reloadingUntil > 0 && now >= p.reloadingUntil) {
        p.reloadingUntil = 0;
        const cur = p.ammoInMag[wepId] ?? 0;
        const res = p.ammoReserve[wepId] ?? 0;
        const need = Math.max(0, wep.magSize - cur);
        const take = Math.min(need, res);
        p.ammoInMag[wepId] = cur + take;
        p.ammoReserve[wepId] = res - take;
      }

      // Gather input
      const inp = p.isBot ? this.bots.computeInput(p, this.state) : this.inputs.get(p.id);
      if (!inp) continue;

      // Consume one-shot commands
      if (inp.buyItem) {
        this.buyItem(p, inp.buyItem.kind, inp.buyItem.id);
        inp.buyItem = undefined;
      }
      if (inp.radioCode && RADIO_MESSAGES[inp.radioCode]) {
        const text = RADIO_MESSAGES[inp.radioCode];
        this.state.radioBanner = { text, from: p.name, until: now + 3.2 };
        this.emitEvent({ kind: 'radio', x: p.x, y: p.y + 1.5, z: p.z, actorId: p.id, text });
        inp.radioCode = undefined;
      }
      if (inp.selectSlot) {
        this.switchSlot(p, inp.selectSlot, inp.selectGrenade);
        inp.selectSlot = undefined;
      }

      // CS2 Quick-Switch (`Q`) — swaps instantly between activeSlot and lastSlot!
      const prevQs = this.prevQuickSwitch.get(p.id) ?? false;
      if (inp.quickSwitch && !prevQs) {
        this.switchSlot(p, p.lastSlot);
      }
      this.prevQuickSwitch.set(p.id, Boolean(inp.quickSwitch));

      // Update look angles
      p.yaw = inp.yaw;
      p.pitch = Math.max(-1.46, Math.min(1.46, inp.pitch));
      p.crouching = inp.crouch;
      p.walking = inp.walk;

      // Movement (frozen during freeze-time or while planting/defusing)
      const isBusyC4 = p.plantingProgress > 0 || p.defusingProgress > 0;
      if (this.state.phase !== 'freeze' && !isBusyC4) {
        const fwdX = -Math.sin(p.yaw);
        const fwdZ = -Math.cos(p.yaw);
        const rightX = Math.cos(p.yaw);
        const rightZ = -Math.sin(p.yaw);
        const wishX = fwdX * inp.forward + rightX * inp.right;
        const wishZ = fwdZ * inp.forward + rightZ * inp.right;
        const maxSpd = p.scopeLevel > 0 ? wep.moveSpeed * 0.55 : wep.moveSpeed;
        stepPlayerPhysics(p, wishX, wishZ, maxSpd, inp.jump, step, wingman);

        // Footstep audio events when running
        const horizSpeed = Math.hypot(p.vx, p.vz);
        if (p.grounded && horizSpeed > 2.8 && !p.walking && !p.crouching) {
          const acc = (this.footstepAccum.get(p.id) ?? 0) + horizSpeed * step;
          if (acc >= 2.15) {
            this.footstepAccum.set(p.id, 0);
            this.emitEvent({ kind: 'footstep', x: p.x, y: p.y, z: p.z, actorId: p.id });
          } else {
            this.footstepAccum.set(p.id, acc);
          }
        }
      } else {
        p.vx = 0;
        p.vz = 0;
      }

      // Ground weapon / C4 pickup
      this.checkGroundPickups(p, inp.use);

      // Edge-detected Drop (`G`)
      const prevD = this.prevDrop.get(p.id) ?? false;
      if (inp.drop && !prevD && this.state.mode !== 'deathmatch') {
        if (p.activeSlot === 'primary' && p.primary) this.dropWeaponFromPlayer(p, 'primary');
        else if (p.activeSlot === 'c4' && p.hasC4) this.dropWeaponFromPlayer(p, 'c4');
        else if (p.activeSlot === 'secondary' && p.secondary) this.dropWeaponFromPlayer(p, 'secondary');
      }
      this.prevDrop.set(p.id, inp.drop);

      // Edge-detected Inspect (`F`)
      const prevIns = this.prevInspect.get(p.id) ?? false;
      if (inp.inspect && !prevIns) {
        p.inspectUntil = now + 2.6;
      }
      this.prevInspect.set(p.id, inp.inspect);

      // Reload (`R`)
      if (
        inp.reload &&
        p.reloadingUntil === 0 &&
        (p.activeSlot === 'primary' || p.activeSlot === 'secondary') &&
        wep.magSize > 0 &&
        (p.ammoInMag[wepId] ?? 0) < wep.magSize &&
        (p.ammoReserve[wepId] ?? 0) > 0
      ) {
        p.reloadingUntil = now + wep.reloadSec;
        p.scopeLevel = 0;
        p.inspectUntil = 0;
        this.emitEvent({ kind: 'reload', x: p.x, y: p.y + 1.3, z: p.z, actorId: p.id, weaponId: wepId });
      }

      // Alt-Fire CS2 Mechanics: AWP Zoom, Glock Burst, M4/USP Silencer, Karambit Backstab, Grenade Underhand Lob!
      const prevAlt = this.prevAltFire.get(p.id) ?? false;
      const altEdge = inp.altFire && !prevAlt;
      if (altEdge && p.reloadingUntil === 0 && now >= p.silencerToggleUntil) {
        if (wep.hasScope) {
          p.scopeLevel = ((p.scopeLevel + 1) % 3) as 0 | 1 | 2;
        } else if (wepId === 'glock18' && p.activeSlot === 'secondary') {
          p.burstMode = !p.burstMode;
          this.emitEvent({ kind: 'burst_toggle', x: p.x, y: p.y + 1.3, z: p.z, actorId: p.id, weaponId: 'glock18' });
          this.state.radioBanner = {
            text: p.burstMode ? "GLOCK-18: 3'LÜ SERİ ATIŞ MODU" : 'GLOCK-18: YARI OTOMATİK MOD',
            from: p.name,
            until: now + 1.8,
          };
        } else if ((wepId === 'm4a1s' || wepId === 'usps') && (p.activeSlot === 'primary' || p.activeSlot === 'secondary')) {
          p.silencerAttached = !p.silencerAttached;
          p.silencerToggleUntil = now + 0.85;
          p.nextFireAt = Math.max(p.nextFireAt, now + 0.85);
          this.emitEvent({ kind: 'silencer_toggle', x: p.x, y: p.y + 1.3, z: p.z, actorId: p.id, weaponId: wepId });
          this.state.radioBanner = {
            text: p.silencerAttached ? `${wep.shortName}: SUSTURUCU TAKILDI` : `${wep.shortName}: SUSTURUCU ÇIKARILDI`,
            from: p.name,
            until: now + 1.8,
          };
        } else if (
          wepId === 'knife' &&
          p.activeSlot === 'knife' &&
          this.state.phase !== 'freeze' &&
          now >= p.nextFireAt &&
          p.plantingProgress === 0 &&
          p.defusingProgress === 0
        ) {
          this.fireKnifeAttack(p, true, now, wingman);
        } else if (p.activeSlot === 'grenade' && this.state.phase !== 'freeze' && now >= p.nextFireAt) {
          this.throwActiveGrenade(p, inp.fire ? 'medium' : 'underhand');
        }
      }
      this.prevAltFire.set(p.id, inp.altFire);

      // Process queued Glock-18 3-round burst shots!
      const bq = this.burstQueue.get(p.id);
      if (bq && bq.shotsLeft > 0 && now >= bq.nextAt && wepId === 'glock18' && p.reloadingUntil === 0) {
        bq.shotsLeft -= 1;
        bq.nextAt = now + 0.065;
        this.fireEquippedWeapon(p, 'glock18', now, wingman, true);
        if (bq.shotsLeft <= 0) this.burstQueue.delete(p.id);
      }

      // C4 Planting & Defusing (`E` or fire while holding C4)
      this.stepC4Interactions(p, inp, step, now, wingman);

      // Firing / Knife / Grenade throw
      const prevF = this.prevFire.get(p.id) ?? false;
      const fireTrigger = inp.fire && (wep.automatic || !prevF);
      if (
        this.state.phase !== 'freeze' &&
        fireTrigger &&
        p.reloadingUntil === 0 &&
        now >= p.silencerToggleUntil &&
        now >= p.nextFireAt &&
        p.plantingProgress === 0 &&
        p.defusingProgress === 0
      ) {
        if (p.activeSlot === 'grenade') {
          this.throwActiveGrenade(p, inp.altFire ? 'medium' : 'overhand');
        } else if (p.activeSlot === 'knife') {
          this.fireKnifeAttack(p, false, now, wingman);
        } else if (p.activeSlot !== 'c4') {
          this.fireEquippedWeapon(p, wepId, now, wingman, false);
          if (wepId === 'glock18' && p.burstMode && (p.ammoInMag.glock18 ?? 0) > 0) {
            this.burstQueue.set(p.id, { shotsLeft: 2, nextAt: now + 0.065 });
            p.nextFireAt = now + 0.42;
          }
        }
      }
      this.prevFire.set(p.id, inp.fire);

      // Decay spray index & CS2 spring-damped aimPunch recovery!
      if (now - p.lastShotAt > 0.34) {
        p.sprayIndex = 0;
      }
      const punchDecayRate = now - p.lastShotAt < 0.14 ? 4.2 : 9.6;
      const punchFactor = Math.exp(-punchDecayRate * step);
      p.aimPunchPitch *= punchFactor;
      p.aimPunchYaw *= punchFactor;
      if (Math.abs(p.aimPunchPitch) < 0.0004) p.aimPunchPitch = 0;
      if (Math.abs(p.aimPunchYaw) < 0.0004) p.aimPunchYaw = 0;

      // Update animation state for Three.js AnimationMixer
      const hSpd = Math.hypot(p.vx, p.vz);
      if (now - p.lastShotAt < 0.16) p.lastAnim = 'Shoot';
      else if (p.reloadingUntil > now) p.lastAnim = 'Reload';
      else if (p.crouching) p.lastAnim = hSpd > 0.4 ? 'CrouchWalk' : 'CrouchIdle';
      else p.lastAnim = hSpd > 0.6 ? 'Run' : 'Idle';
    }

    // Step grenades & physical dropped weapons!
    this.stepGrenades(step, now, wingman);
    this.stepDroppedWeapons(step, wingman);

    // Step Molotov fire burn damage (5 ticks/sec)
    if (now - this.lastFireTickAt >= 0.2) {
      this.lastFireTickAt = now;
      for (const fire of this.state.fires) {
        for (const p of this.state.players) {
          if (!p.alive || now < p.spawnProtectUntil) continue;
          if (Math.hypot(p.x - fire.x, p.z - fire.z) <= fire.radius && Math.abs(p.y - fire.y) < 1.4) {
            const owner = this.state.players.find((o) => o.id === fire.ownerId);
            this.applyDamage(p, owner ?? null, 9, 0, 'molotov', false, false, false);
          }
        }
      }
    }

    // Check round elimination victory conditions
    if (this.state.mode !== 'deathmatch' && (this.state.phase === 'live' || this.state.phase === 'bomb_planted')) {
      const aliveCT = this.state.players.filter((p) => p.team === 'ct' && p.alive).length;
      const aliveT = this.state.players.filter((p) => p.team === 't' && p.alive).length;
      if (aliveCT === 0) {
        this.endRound('t', 'Tüm CT operatörleri elendi — Teröristler kazandı!');
      } else if (aliveT === 0 && !this.state.c4) {
        this.endRound('ct', 'Tüm Teröristler elendi — CT kazandı!');
      }
    }
  }

  private switchSlot(p: StrikePlayer, slot: EquippedSlot, specificGrenade?: GrenadeId): void {
    if (slot === 'primary' && !p.primary) return;
    if (slot === 'secondary' && !p.secondary) return;
    if (slot === 'c4' && !p.hasC4) return;
    if (slot === 'grenade') {
      if (specificGrenade && p.grenades[specificGrenade] > 0) {
        p.activeGrenade = specificGrenade;
      } else {
        const owned = ALL_GRENADE_IDS.filter((g) => p.grenades[g] > 0);
        if (owned.length === 0) return;
        const curIdx = owned.indexOf(p.activeGrenade);
        p.activeGrenade = p.activeSlot === 'grenade' ? owned[(curIdx + 1) % owned.length] : owned[0];
      }
    }
    if (p.activeSlot !== slot) {
      p.lastSlot = p.activeSlot;
      p.activeSlot = slot;
      p.reloadingUntil = 0;
      p.scopeLevel = 0;
      p.inspectUntil = 0;
      p.switchedAt = this.state.simTime;
      p.aimPunchPitch *= 0.3;
      p.aimPunchYaw *= 0.3;
      p.nextFireAt = Math.max(p.nextFireAt, this.state.simTime + 0.24);
    }
  }

  private checkGroundPickups(p: StrikePlayer, usePressed: boolean): void {
    for (let i = this.state.droppedWeapons.length - 1; i >= 0; i--) {
      const dw = this.state.droppedWeapons[i];
      const d = Math.hypot(dw.x - p.x, dw.z - p.z);
      if (d > 1.35 || Math.abs(dw.y - p.y) > 1.4) continue;
      if (dw.weaponId === 'c4') {
        if (p.team === 't' && !p.hasC4) {
          p.hasC4 = true;
          this.state.droppedWeapons.splice(i, 1);
        }
        continue;
      }
      const def = WEAPONS[dw.weaponId];
      if (def.slot === 'primary' && (!p.primary || usePressed)) {
        if (p.primary) this.dropWeaponFromPlayer(p, 'primary');
        p.primary = def.id;
        p.ammoInMag[def.id] = dw.ammoInMag;
        p.ammoReserve[def.id] = dw.ammoReserve;
        if (dw.skinId) p.equippedSkins[def.id] = dw.skinId;
        p.activeSlot = 'primary';
        this.state.droppedWeapons.splice(i, 1);
        break;
      }
    }
  }

  private stepC4Interactions(
    p: StrikePlayer,
    inp: StrikePlayerInput,
    dt: number,
    now: number,
    wingman: boolean,
  ): void {
    if (this.state.mode === 'deathmatch') return;

    // T planting C4
    const wantsPlant =
      p.team === 't' &&
      p.hasC4 &&
      !this.state.c4 &&
      this.state.phase === 'live' &&
      p.grounded &&
      (inp.use || (p.activeSlot === 'c4' && inp.fire));
    const site = wantsPlant ? getBombsiteAt(p.x, p.y, p.z) : null;
    if (wantsPlant && site && (!wingman || site === 'A')) {
      p.activeSlot = 'c4';
      p.plantingProgress = Math.min(1, p.plantingProgress + dt / PLANT_DURATION_SEC);
      if (p.plantingProgress >= 1) {
        p.plantingProgress = 0;
        p.hasC4 = false;
        p.activeSlot = p.primary ? 'primary' : 'secondary';
        p.money = Math.min(ECONOMY.maxMoney, p.money + ECONOMY.plantBonus);
        this.state.c4 = {
          site,
          x: p.x,
          y: p.y + 0.04,
          z: p.z,
          plantedAt: now,
          explodeAt: now + BOMB_TIMER_SEC,
          planterId: p.id,
          defuserId: null,
          defuseStartedAt: 0,
          defuseDuration: DEFUSE_NO_KIT_SEC,
        };
        this.roundPlanterId = p.id;
        this.state.phase = 'bomb_planted';
        this.state.phaseEndsAt = now + BOMB_TIMER_SEC;
        this.emitEvent({ kind: 'bomb_plant', x: p.x, y: p.y + 0.2, z: p.z, actorId: p.id });
        this.state.radioBanner = { text: `BOMBA ${site} BÖLGESİNE KURULDU! (40s)`, from: 'SİSTEM', until: now + 4.0 };
      }
      return;
    } else {
      p.plantingProgress = 0;
    }

    // CT defusing C4
    const c4 = this.state.c4;
    if (
      p.team === 'ct' &&
      c4 &&
      this.state.phase === 'bomb_planted' &&
      inp.use &&
      Math.hypot(c4.x - p.x, c4.z - p.z) < 2.4 &&
      Math.abs(c4.y - p.y) < 1.6 &&
      (!c4.defuserId || c4.defuserId === p.id)
    ) {
      const dur = p.hasDefuseKit ? DEFUSE_WITH_KIT_SEC : DEFUSE_NO_KIT_SEC;
      if (c4.defuserId !== p.id) {
        c4.defuserId = p.id;
        c4.defuseStartedAt = now;
        c4.defuseDuration = dur;
      }
      p.defusingProgress = Math.min(1, (now - c4.defuseStartedAt) / dur);
      if (p.defusingProgress >= 1) {
        p.defusingProgress = 0;
        this.roundDefuserId = p.id;
        this.emitEvent({ kind: 'bomb_defuse', x: c4.x, y: c4.y + 0.2, z: c4.z, actorId: p.id });
        this.state.c4 = null;
        this.endRound('ct', `${p.name} C4'ü imha etti — CT kazandı!`, true, 'defuse');
      }
    } else {
      p.defusingProgress = 0;
      if (c4 && c4.defuserId === p.id) {
        c4.defuserId = null;
      }
    }
  }

  private fireKnifeAttack(p: StrikePlayer, heavyStab: boolean, now: number, wingman: boolean): void {
    p.inspectUntil = 0;
    p.nextFireAt = now + (heavyStab ? 0.95 : 0.40);
    p.lastShotAt = now;
    if (heavyStab) p.lastAltActionAt = now;
    const eye = { x: p.x, y: p.y + getEyeHeight(p.crouching), z: p.z };
    const dir = getLookDirection(p.yaw, p.pitch);
    const res = traceBullet({
      origin: eye,
      dir,
      shooterId: p.id,
      shooterTeam: p.team,
      players: this.state.players,
      smokes: this.state.smokes,
      maxDist: heavyStab ? 2.15 : 2.45,
      wingman,
      friendlyFire: this.state.mode === 'deathmatch',
    });
    this.emitEvent({
      kind: heavyStab ? 'knife_stab' : 'shot',
      x: eye.x,
      y: eye.y,
      z: eye.z,
      tx: res.endPos.x,
      ty: res.endPos.y,
      tz: res.endPos.z,
      actorId: p.id,
      weaponId: 'knife',
    });
    if (res.hitPlayerId) {
      const target = this.state.players.find((o) => o.id === res.hitPlayerId);
      if (target && now >= target.spawnProtectUntil) {
        const victimFwdX = -Math.sin(target.yaw);
        const victimFwdZ = -Math.cos(target.yaw);
        const backDot = dir.x * victimFwdX + dir.z * victimFwdZ;
        const isBackstab = backDot > 0.35;
        const rawDmg = heavyStab ? (isBackstab ? 185 : 65) : isBackstab ? 90 : 40;
        const hpDmg = target.armor > 0 && !isBackstab ? Math.round(rawDmg * 0.85) : rawDmg;
        this.emitEvent({
          kind: 'hit',
          x: res.endPos.x,
          y: res.endPos.y,
          z: res.endPos.z,
          actorId: p.id,
          hitZone: isBackstab ? 'head' : res.hitZone ?? 'chest',
          surface: 'flesh',
        });
        this.applyDamage(
          target,
          p,
          hpDmg,
          5,
          'knife',
          false,
          false,
          false,
          { x: dir.x * 5.2, y: 2.2, z: dir.z * 5.2 },
          res.hitZone ?? 'chest',
        );
      }
    }
  }

  private fireEquippedWeapon(p: StrikePlayer, wepId: WeaponId, now: number, wingman: boolean, isBurstFollowup = false): void {
    const wep = WEAPONS[wepId];
    p.inspectUntil = 0;

    if (wepId === 'knife') {
      this.fireKnifeAttack(p, false, now, wingman);
      return;
    }

    const ammo = p.ammoInMag[wepId] ?? 0;
    if (ammo <= 0) {
      if ((p.ammoReserve[wepId] ?? 0) > 0) {
        p.reloadingUntil = now + wep.reloadSec;
        p.scopeLevel = 0;
        this.emitEvent({ kind: 'reload', x: p.x, y: p.y + 1.3, z: p.z, actorId: p.id, weaponId: wepId });
      }
      return;
    }

    p.ammoInMag[wepId] = ammo - 1;
    if (!isBurstFollowup) {
      p.nextFireAt = now + getWeaponFireIntervalSec(wep);
    }
    p.lastShotAt = now;

    const isActivelySuppressed = Boolean(wep.suppressed && p.silencerAttached);

    const recoil = getRecoilOffset(wep, p.sprayIndex);
    p.sprayIndex += 1;
    const targetPitchRad = (recoil.pitchDeg * Math.PI) / 180;
    const targetYawRad = (recoil.yawDeg * Math.PI) / 180;
    const firstShot = p.sprayIndex === 1;
    const shotPitchRad = firstShot ? targetPitchRad * 0.22 : targetPitchRad;
    const shotYawRad = firstShot ? targetYawRad * 0.25 : targetYawRad;

    const horizSpeed = Math.hypot(p.vx, p.vz);
    const effectiveMove = Math.max(0, horizSpeed - 0.55);
    const moveFactor = Math.min(1.55, effectiveMove / 3.8);
    let spread = wep.baseSpread + wep.moveSpread * moveFactor;
    if (wep.suppressed && !p.silencerAttached) spread *= 1.35;
    if (isBurstFollowup) spread += 0.018;
    if (p.crouching) spread *= wep.crouchFactor;
    if (!p.grounded) spread += 0.085;
    if (wep.hasScope && p.scopeLevel === 0) spread += 0.055;

    const eye = { x: p.x, y: p.y + getEyeHeight(p.crouching), z: p.z };
    const impulseForce =
      wepId === 'awp' ? 11.5 : wepId === 'nova' ? 9.5 : wepId === 'deagle' ? 7.4 : wepId === 'ak47' ? 6.0 : 4.8;

    for (let pel = 0; pel < wep.pellets; pel++) {
      const randPitch = (Math.random() - 0.5) * 2 * spread;
      const randYaw = (Math.random() - 0.5) * 2 * spread;
      const dir = getLookDirection(p.yaw + shotYawRad + randYaw, p.pitch + shotPitchRad + randPitch);
      const res = traceBullet({
        origin: eye,
        dir,
        shooterId: p.id,
        shooterTeam: p.team,
        players: this.state.players,
        smokes: this.state.smokes,
        maxDist: 115,
        wingman,
        friendlyFire: this.state.mode === 'deathmatch',
      });

      this.emitEvent({
        kind: 'shot',
        x: eye.x,
        y: eye.y,
        z: eye.z,
        tx: res.endPos.x,
        ty: res.endPos.y,
        tz: res.endPos.z,
        actorId: p.id,
        weaponId: wepId,
        suppressed: isActivelySuppressed,
        wallbang: res.wallbang,
        surface: res.hitSurface ?? undefined,
      });

      if (res.hitPlayerId && res.hitZone) {
        const target = this.state.players.find((o) => o.id === res.hitPlayerId);
        if (target && now >= target.spawnProtectUntil) {
          const dmg = computeBulletDamage({
            weapon: wep,
            hitZone: res.hitZone,
            distanceM: res.distance,
            wallbangFactor: res.wallbangFactor,
            targetArmor: target.armor,
            targetHelmet: target.hasHelmet,
          });
          this.emitEvent({
            kind: 'hit',
            x: res.endPos.x,
            y: res.endPos.y,
            z: res.endPos.z,
            actorId: p.id,
            hitZone: res.hitZone,
            surface: 'flesh',
          });
          this.applyDamage(
            target,
            p,
            dmg.hpDamage,
            dmg.armorDamage,
            wepId,
            res.hitZone === 'head',
            res.wallbang,
            res.throughSmoke,
            {
              x: dir.x * impulseForce,
              y: res.hitZone === 'head' ? 2.9 : 2.1,
              z: dir.z * impulseForce,
            },
            res.hitZone,
          );
        }
      }
    }

    const kickScale =
      wepId === 'awp'
        ? 1.55
        : wepId === 'deagle'
          ? 1.25
          : wepId === 'nova'
            ? 1.45
            : isActivelySuppressed
              ? 0.78
              : 1.05;
    p.aimPunchPitch = Math.min(0.145, Math.max(p.aimPunchPitch * 0.45, targetPitchRad * 0.92 * kickScale) + 0.011 * kickScale);
    p.aimPunchYaw = p.aimPunchYaw * 0.35 + targetYawRad * 0.85;

    if (wep.hasScope) {
      p.scopeLevel = 0;
    }
  }

  private throwActiveGrenade(p: StrikePlayer, mode: 'overhand' | 'medium' | 'underhand'): void {
    const kind = p.activeGrenade;
    if (p.grenades[kind] <= 0) return;
    p.grenades[kind] -= 1;
    const eye = { x: p.x, y: p.y + getEyeHeight(p.crouching) - 0.1, z: p.z };
    const dir = getLookDirection(p.yaw, p.pitch + (mode === 'underhand' ? 0.05 : 0.12));
    const speed = mode === 'underhand' ? 8.8 : mode === 'medium' ? 13.6 : 18.5;

    this.state.grenades.push({
      id: `gr_${this.nextEntityId++}`,
      kind,
      ownerId: p.id,
      team: p.team,
      x: eye.x + dir.x * 0.45,
      y: eye.y + dir.y * 0.45,
      z: eye.z + dir.z * 0.45,
      vx: dir.x * speed + p.vx * 0.3,
      vy: dir.y * speed + (mode === 'underhand' ? 1.6 : 2.4),
      vz: dir.z * speed + p.vz * 0.3,
      detonateAt: this.state.simTime + (kind === 'flash' ? 1.45 : kind === 'he' ? 1.75 : 1.65),
      bounces: 0,
    });

    p.nextFireAt = this.state.simTime + 0.55;
    const nextG = ALL_GRENADE_IDS.find((g) => p.grenades[g] > 0);
    if (nextG) p.activeGrenade = nextG;
    else p.activeSlot = p.primary ? 'primary' : p.secondary ? 'secondary' : 'knife';
  }

  private stepDroppedWeapons(dt: number, wingman: boolean): void {
    for (const dw of this.state.droppedWeapons) {
      if (dw.settled) continue;
      dw.vy -= 19.5 * dt;
      dw.x += dw.vx * dt;
      dw.y += dw.vy * dt;
      dw.z += dw.vz * dt;
      dw.x = Math.max(DUST2.bounds.minX + 1.5, Math.min(DUST2.bounds.maxX - 1.5, dw.x));
      dw.z = Math.max(DUST2.bounds.minZ + 1.5, Math.min(DUST2.bounds.maxZ - 1.5, dw.z));
      dw.yaw += Math.hypot(dw.vx, dw.vz) * dt * 1.4;
      const floorY = getWalkableFloorY(dw.x, dw.z, dw.y, wingman) + 0.08;
      if (dw.y <= floorY) {
        dw.y = floorY;
        if (Math.abs(dw.vy) > 1.2) {
          dw.vy = -dw.vy * 0.32;
          dw.vx *= 0.58;
          dw.vz *= 0.58;
        } else {
          dw.vy = 0;
          dw.vx *= Math.max(0, 1 - 12 * dt);
          dw.vz *= Math.max(0, 1 - 12 * dt);
          if (Math.hypot(dw.vx, dw.vz) < 0.12) {
            dw.vx = 0;
            dw.vz = 0;
            dw.settled = true;
          }
        }
      }
    }
  }

  private stepGrenades(dt: number, now: number, wingman: boolean): void {
    for (let i = this.state.grenades.length - 1; i >= 0; i--) {
      const g = this.state.grenades[i];
      stepGrenadePhysics(g, dt, wingman);
      const molotovLanded = g.kind === 'molotov' && g.bounces > 0 && Math.abs(g.vy) < 1.0;
      if (now >= g.detonateAt || molotovLanded) {
        this.detonateGrenade(g, now, wingman);
        this.state.grenades.splice(i, 1);
      }
    }
  }

  private detonateGrenade(g: StrikeGameState['grenades'][number], now: number, wingman: boolean): void {
    const owner = this.state.players.find((o) => o.id === g.ownerId) ?? null;
    if (g.kind === 'he') {
      this.emitEvent({ kind: 'explosion', x: g.x, y: g.y, z: g.z });
      for (const p of this.state.players) {
        if (!p.alive || now < p.spawnProtectUntil) continue;
        const dist = Math.hypot(p.x - g.x, p.y + 0.9 - g.y, p.z - g.z);
        if (dist < 7.2) {
          const raw = Math.round(92 * (1 - dist / 7.2));
          const hpDmg = p.armor > 0 ? Math.round(raw * 0.65) : raw;
          const nx = (p.x - g.x) / Math.max(0.3, dist);
          const nz = (p.z - g.z) / Math.max(0.3, dist);
          this.applyDamage(
            p,
            owner,
            Math.max(4, hpDmg),
            Math.round(raw * 0.25),
            'he',
            false,
            false,
            false,
            { x: nx * 11.5, y: 6.2, z: nz * 11.5 },
            'chest',
          );
        }
      }
    } else if (g.kind === 'flash') {
      this.emitEvent({ kind: 'flash_pop', x: g.x, y: g.y, z: g.z });
      for (const p of this.state.players) {
        if (!p.alive) continue;
        const eye = { x: p.x, y: p.y + getEyeHeight(p.crouching), z: p.z };
        const dist = Math.hypot(g.x - eye.x, g.y - eye.y, g.z - eye.z);
        if (dist > 28) continue;
        if (!hasLineOfSight(eye, { x: g.x, y: g.y + 0.15, z: g.z }, [], wingman)) continue;
        const look = getLookDirection(p.yaw, p.pitch);
        const toFlashX = (g.x - eye.x) / Math.max(0.1, dist);
        const toFlashY = (g.y - eye.y) / Math.max(0.1, dist);
        const toFlashZ = (g.z - eye.z) / Math.max(0.1, dist);
        const dot = look.x * toFlashX + look.y * toFlashY + look.z * toFlashZ;
        const dur = dot > 0.35 ? 3.2 : dot > -0.1 ? 1.5 : 0.7;
        p.flashBlindUntil = Math.max(p.flashBlindUntil, now + dur * Math.max(0.35, 1 - dist / 30));
        p.flashStrength = 1;
        if (owner && owner.id !== p.id && (this.state.mode === 'deathmatch' || owner.team !== p.team)) {
          p.flashedById = owner.id;
          p.flashedByAt = now;
        }
      }
    } else if (g.kind === 'smoke') {
      this.emitEvent({ kind: 'smoke_bloom', x: g.x, y: g.y, z: g.z });
      this.state.smokes.push({
        id: `sm_${this.nextEntityId++}`,
        x: g.x,
        y: g.y,
        z: g.z,
        createdAt: now,
        expiresAt: now + SMOKE_DURATION_SEC,
        radius: 3.4,
      });
    } else if (g.kind === 'molotov') {
      this.emitEvent({ kind: 'molotov_break', x: g.x, y: g.y, z: g.z });
      this.state.fires.push({
        id: `fi_${this.nextEntityId++}`,
        ownerId: g.ownerId,
        team: g.team,
        x: g.x,
        y: g.y,
        z: g.z,
        createdAt: now,
        expiresAt: now + FIRE_DURATION_SEC,
        radius: 2.9,
      });
    }
  }

  private detonateC4(): void {
    const c4 = this.state.c4;
    if (!c4) return;
    this.emitEvent({ kind: 'c4_explode', x: c4.x, y: c4.y, z: c4.z });
    for (const p of this.state.players) {
      if (!p.alive) continue;
      const dist = Math.hypot(p.x - c4.x, p.z - c4.z);
      if (dist < 24) {
        const dmg = Math.round(280 * (1 - dist / 24));
        const nx = (p.x - c4.x) / Math.max(0.4, dist);
        const nz = (p.z - c4.z) / Math.max(0.4, dist);
        this.applyDamage(
          p,
          null,
          dmg,
          0,
          'c4',
          false,
          false,
          false,
          { x: nx * 14.5, y: 8.5, z: nz * 14.5 },
          'chest',
        );
      }
    }
    this.state.c4 = null;
    this.endRound('t', 'C4 PATLADI! Teröristler raundu kazandı!', true, 'bomb');
  }

  private applyDamage(
    victim: StrikePlayer,
    attacker: StrikePlayer | null,
    hpDamage: number,
    armorDamage: number,
    weapon: WeaponId | GrenadeId | 'c4',
    headshot: boolean,
    wallbang: boolean,
    throughSmoke: boolean,
    ragdollImpulse?: { x: number; y: number; z: number },
    hitZone: 'head' | 'chest' | 'stomach' | 'limb' = 'chest',
  ): void {
    if (!victim.alive) return;
    victim.hp = Math.max(0, victim.hp - hpDamage);
    victim.armor = Math.max(0, victim.armor - armorDamage);
    victim.lastHitAt = this.state.simTime;
    const flinch = victim.armor > 0 ? 0.012 : 0.055;
    victim.aimPunchPitch = Math.min(0.14, victim.aimPunchPitch + flinch);
    victim.aimPunchYaw += (Math.random() - 0.5) * flinch * 0.9;
    victim.vx *= 0.62;
    victim.vz *= 0.62;

    if (attacker && attacker.id !== victim.id) {
      attacker.damageDealt += hpDamage;
      let vMap = this.roundDamage.get(victim.id);
      if (!vMap) {
        vMap = new Map();
        this.roundDamage.set(victim.id, vMap);
      }
      const rec = vMap.get(attacker.id) ?? { dmg: 0, hits: 0 };
      rec.dmg += hpDamage;
      rec.hits += 1;
      vMap.set(attacker.id, rec);
    }

    if (victim.hp <= 0) {
      victim.alive = false;
      victim.deaths += 1;
      victim.deathAt = this.state.simTime;
      victim.respawnAt = this.state.simTime + 3.2;
      victim.lastAnim = 'Death';
      victim.scopeLevel = 0;
      victim.plantingProgress = 0;
      victim.defusingProgress = 0;
      if (this.state.c4 && this.state.c4.defuserId === victim.id) {
        this.state.c4.defuserId = null;
      }

      let assister: StrikePlayer | null = null;
      let flashAssist = false;
      const vMap = this.roundDamage.get(victim.id);
      if (attacker && vMap) {
        let bestDmg = 39;
        for (const [aid, rec] of vMap.entries()) {
          if (aid === attacker.id) continue;
          const cand = this.state.players.find((o) => o.id === aid);
          if (cand && (this.state.mode === 'deathmatch' || cand.team === attacker.team) && rec.dmg > bestDmg) {
            bestDmg = rec.dmg;
            assister = cand;
          }
        }
      }
      if (
        !assister &&
        attacker &&
        victim.flashedById &&
        victim.flashedById !== attacker.id &&
        victim.flashedByAt &&
        this.state.simTime - victim.flashedByAt < 3.5
      ) {
        const flasher = this.state.players.find((o) => o.id === victim.flashedById);
        if (flasher && (this.state.mode === 'deathmatch' || flasher.team === attacker.team)) {
          assister = flasher;
          flashAssist = true;
        }
      }
      if (assister) {
        assister.assists += 1;
      }

      const killerRec = attacker && vMap ? vMap.get(attacker.id) : undefined;
      const imp = ragdollImpulse ?? {
        x: (Math.random() - 0.5) * 3.5,
        y: 2.2,
        z: (Math.random() - 0.5) * 3.5,
      };
      victim.deathImpulse = {
        x: imp.x,
        y: imp.y,
        z: imp.z,
        hitZone: headshot ? 'head' : hitZone,
        weapon,
        killerId: attacker?.id ?? 'world',
        killerName: attacker?.name ?? 'C4 PATLAYICI',
        killerTeam: attacker?.team ?? 't',
        killerDmg: killerRec?.dmg ?? hpDamage,
        killerHits: killerRec?.hits ?? 1,
      };

      if (this.state.mode !== 'deathmatch') {
        if (victim.hasC4) this.dropWeaponFromPlayer(victim, 'c4', true);
        if (victim.primary) this.dropWeaponFromPlayer(victim, 'primary', true);
      }

      if (attacker && attacker.id !== victim.id) {
        attacker.kills += 1;
        attacker.roundKills += 1;
        this.emitEvent({
          kind: 'kill',
          x: victim.x,
          y: victim.y + 1.4,
          z: victim.z,
          actorId: attacker.id,
          headshot,
          killStreak: attacker.roundKills,
        });
        const reward = weapon in WEAPONS ? WEAPONS[weapon as WeaponId].killReward : 300;
        if (this.state.mode !== 'deathmatch') {
          attacker.money = Math.min(ECONOMY.maxMoney, attacker.money + reward);
        }
      }

      this.state.killFeed.unshift({
        id: this.nextKillId++,
        ts: this.state.simTime,
        killerId: attacker?.id ?? 'world',
        killerName: attacker?.name ?? 'C4',
        killerTeam: attacker?.team ?? 't',
        assisterName: assister?.name,
        assisterTeam: assister?.team,
        flashAssist,
        victimId: victim.id,
        victimName: victim.name,
        victimTeam: victim.team,
        weapon,
        headshot,
        wallbang,
        throughSmoke,
        blindKill: Boolean(attacker && this.state.simTime < attacker.flashBlindUntil),
      });
      if (this.state.killFeed.length > 6) this.state.killFeed.length = 6;

      if (this.state.mode === 'deathmatch' && attacker && attacker.kills >= DM_KILL_LIMIT) {
        this.finishDeathmatch();
      }
    }
  }

  private respawnDeathmatchPlayer(p: StrikePlayer): void {
    // Pick DM spawn farthest from alive enemies
    let best = DUST2.spawns.dm[0];
    let bestMinDist = -1;
    for (const sp of DUST2.spawns.dm) {
      let minD = 999;
      for (const o of this.state.players) {
        if (!o.alive || o.id === p.id) continue;
        minD = Math.min(minD, Math.hypot(o.x - sp.x, o.z - sp.z));
      }
      if (minD > bestMinDist) {
        bestMinDist = minD;
        best = sp;
      }
    }
    p.x = best.x;
    p.y = best.y;
    p.z = best.z;
    p.vx = 0;
    p.vy = 0;
    p.vz = 0;
    p.yaw = best.yaw;
    p.pitch = 0;
    p.hp = 100;
    p.armor = 100;
    p.hasHelmet = true;
    p.alive = true;
    p.deathImpulse = undefined;
    p.lastAnim = 'Idle';
    p.spawnProtectUntil = this.state.simTime + 2.5;
    if (p.primary) {
      p.ammoInMag[p.primary] = WEAPONS[p.primary].magSize;
      p.ammoReserve[p.primary] = WEAPONS[p.primary].reserveMax;
    }
    if (p.secondary) {
      p.ammoInMag[p.secondary] = WEAPONS[p.secondary].magSize;
      p.ammoReserve[p.secondary] = WEAPONS[p.secondary].reserveMax;
    }
  }

  private endRound(
    winner: TeamId,
    reason: string,
    objectiveWin = false,
    winType: 'elim' | 'bomb' | 'defuse' | 'time' = 'elim',
  ): void {
    if (this.state.phase === 'round_end' || this.state.phase === 'match_end') return;
    this.state.phase = 'round_end';
    this.state.phaseEndsAt = this.state.simTime + ROUND_END_SEC;
    this.state.roundWinner = winner;
    this.state.roundEndReason = reason;

    if (winner === 'ct') {
      this.state.ctScore += 1;
      this.state.ctLossStreak = Math.max(0, this.state.ctLossStreak - 1);
      this.state.tLossStreak = Math.min(4, this.state.tLossStreak + 1);
    } else {
      this.state.tScore += 1;
      this.state.tLossStreak = Math.max(0, this.state.tLossStreak - 1);
      this.state.ctLossStreak = Math.min(4, this.state.ctLossStreak + 1);
    }

    const winTeamPlayers = this.state.players.filter((p) => p.team === winner);
    let mvpPlayer: StrikePlayer | undefined;
    let mvpReason = 'Raund zaferine en büyük katkı';
    if (winType === 'defuse' && this.roundDefuserId) {
      mvpPlayer = winTeamPlayers.find((p) => p.id === this.roundDefuserId);
      mvpReason = 'C4 patlayıcısını imha ettiği için';
    } else if (winType === 'bomb' && this.roundPlanterId) {
      mvpPlayer = winTeamPlayers.find((p) => p.id === this.roundPlanterId);
      mvpReason = 'C4 patlayıcısını başarıyla patlattığı için';
    }
    if (!mvpPlayer) {
      mvpPlayer = [...winTeamPlayers].sort((a, b) => b.roundKills - a.roundKills || b.damageDealt - a.damageDealt)[0];
      if (mvpPlayer) {
        mvpReason =
          mvpPlayer.roundKills >= 5
            ? 'ACE! (5/5 Eleme)'
            : mvpPlayer.roundKills > 0
              ? `En çok eleme (${mvpPlayer.roundKills} öldürme)`
              : 'Raund savunması';
      }
    }
    if (mvpPlayer) {
      mvpPlayer.mvps += 1;
      this.state.roundMvp = {
        playerId: mvpPlayer.id,
        playerName: mvpPlayer.name,
        team: mvpPlayer.team,
        reason: mvpReason,
      };
    }

    this.state.roundHistory.push({
      round: this.state.roundNumber,
      winner,
      winType,
      mvpName: mvpPlayer?.name,
    });

    const winCash = objectiveWin ? ECONOMY.winBombOrDefuse : ECONOMY.winElimination;
    const ctLoseCash = Math.min(ECONOMY.lossMax, ECONOMY.lossBase + this.state.ctLossStreak * ECONOMY.lossStep);
    const tLoseCash = Math.min(ECONOMY.lossMax, ECONOMY.lossBase + this.state.tLossStreak * ECONOMY.lossStep);

    for (const p of this.state.players) {
      const award = p.team === winner ? winCash : p.team === 'ct' ? ctLoseCash : tLoseCash;
      p.money = Math.min(ECONOMY.maxMoney, p.money + award);
    }

    const winTarget = Math.floor(this.state.maxRounds / 2) + 1;
    if (this.state.ctScore >= winTarget || this.state.tScore >= winTarget) {
      this.state.phase = 'match_end';
      this.state.matchWinner = this.state.ctScore >= winTarget ? 'ct' : 't';
    } else if (this.state.ctScore + this.state.tScore >= this.state.maxRounds) {
      if (this.state.ctScore === this.state.tScore && !this.state.overtime) {
        this.state.overtime = true;
        this.state.maxRounds += 6;
        this.state.roundEndReason = 'BERABERLİK! CS2 UZATMA (MR3 — $10.000) BAŞLIYOR!';
        for (const p of this.state.players) {
          p.money = 10000;
          p.primary = null;
          p.secondary = p.team === 'ct' ? 'usps' : 'glock18';
          p.activeSlot = 'secondary';
        }
      } else {
        this.state.phase = 'match_end';
        this.state.matchWinner =
          this.state.ctScore > this.state.tScore
            ? 'ct'
            : this.state.tScore > this.state.ctScore
              ? 't'
              : 'draw';
      }
    }
  }

  private advanceToNextRound(): void {
    const half = this.state.overtime ? this.state.maxRounds - 3 : Math.floor(this.state.maxRounds / 2);
    if (this.state.roundNumber === half) {
      this.state.phase = 'halftime';
      this.state.phaseEndsAt = this.state.simTime + 3.5;
      this.state.roundEndReason = this.state.overtime
        ? 'UZATMA DEVRE ARASI — Takımlar yer değiştiriyor ($10.000)!'
        : 'DEVRE ARASI — Takımlar yer değiştiriyor!';
      return;
    }
    this.state.roundNumber += 1;
    this.state.phase = 'freeze';
    this.state.phaseEndsAt = this.state.simTime + FREEZE_TIME_SEC;
    this.state.roundWinner = null;
    this.state.roundEndReason = '';
    this.setupRoundSpawns(false);
  }

  private swapTeamsForSecondHalf(): void {
    const oldCt = this.state.ctScore;
    this.state.ctScore = this.state.tScore;
    this.state.tScore = oldCt;
    this.state.ctLossStreak = 0;
    this.state.tLossStreak = 0;
    const resetMoney = this.state.overtime ? 10000 : ECONOMY.startMoney;
    for (const p of this.state.players) {
      p.team = p.team === 'ct' ? 't' : 'ct';
      p.money = resetMoney;
      p.primary = null;
      p.secondary = p.team === 'ct' ? 'usps' : 'glock18';
      p.activeSlot = 'secondary';
    }
    this.state.roundNumber += 1;
    this.state.phase = 'freeze';
    this.state.phaseEndsAt = this.state.simTime + FREEZE_TIME_SEC;
    this.state.roundWinner = null;
    this.state.roundEndReason = '';
    this.setupRoundSpawns(true);
  }

  private finishDeathmatch(): void {
    this.state.phase = 'match_end';
    const sorted = [...this.state.players].sort((a, b) => b.kills - a.kills);
    this.state.matchWinner = sorted[0]?.team ?? 'draw';
    this.state.roundEndReason = `${sorted[0]?.name ?? 'Oyuncu'} Ölüm Maçını kazandı!`;
  }
}
