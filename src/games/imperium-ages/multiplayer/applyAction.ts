import { clamp } from '../../../engine/math';
import {
  allocateTechBulk,
  allocateTechPoint,
  assimilateProvince,
  buildMegaProject,
  buildNuclearBomb,
  buildStructure,
  bulkAssimilateAllProvinces,
  bulkInvestAllProvinces,
  callAllyToWar,
  cancelAllRoutes,
  cancelArmyRoute,
  cancelMarchOrder,
  createOrJoinAllianceBloc,
  declareWar,
  disbandTroops,
  distributeArmiesToBorder,
  enactLaw,
  executePeaceTreaty,
  formNation,
  hostNationalFestival,
  investInProvince,
  launchNuke,
  massRecruitFrontline,
  nationalDevelopmentCampaign,
  performDiplomacyAction,
  plunderProvince,
  promoteGeneral,
  proposeTradePact,
  queueMarchOrder,
  rallyAllArmiesToCapital,
  rallyAllArmiesToFront,
  rallyAllArmiesToProvince,
  recruitOnBorder,
  recruitTroops,
  releaseVassalFromProvince,
  repayLoan,
  respondToIncomingOffer,
  scorchedEarthProvince,
  sendEconomicAid,
  sendUltimatum,
  setArmyDoctrine,
  startGoldenAge,
  takeLoan,
  toggleEmbargo,
  toggleSpyNetwork,
  unlockLegacyPerk,
  upgradeAdvisor,
  upgradeArmyModernization,
} from '../engine';
import {
  bulkBuildStructure,
  bulkRebuildAllProvinces,
  changeNationIdeology,
  convertVassalToPuppet,
  executeSpyOperation,
  issueWarBond,
  proposeResourceTrade,
  purchaseProvince,
  rebuildProvince,
  setCitySpecialization,
  toggleAutoInvestSurplus,
  toggleNavalBlockade,
  tradeGlobalMarket,
  unlockNationalFocus,
  upgradeCounterIntel,
  voteGlobalCouncil,
} from '../expansionEngine';
import type { ImperiumSoundKind } from '../audio';
import { unlockImperiumAchievement } from '../save';
import type { ImperiumGameState } from '../types';
import { getWorldMap } from '../worldMap';
import type { ImperiumClientAction } from './protocol';

export interface ActionExecutionResult {
  ok: boolean;
  message?: string;
  tone: 'ok' | 'err' | 'war';
  sound?: ImperiumSoundKind;
  annexed?: number;
  formed?: boolean;
  allied?: boolean;
}

/**
 * Authoritative Host action executor for any human nationId.
 * Guarantees a client can ONLY act on behalf of their own assigned nationId!
 */
export function applyHumanAction(
  state: ImperiumGameState,
  nationId: string,
  action: ImperiumClientAction,
): ActionExecutionResult {
  const { byId } = getWorldMap();

  switch (action.kind) {
    case 'recruit': {
      const r = recruitTroops(state, nationId, action.provId, action.amount);
      return r.ok
        ? { ok: true, message: `${r.recruited.toLocaleString('tr-TR')} asker silah altına alındı!`, tone: 'ok', sound: 'recruit' }
        : { ok: false, message: r.error ?? 'Asker alınamadı.', tone: 'err' };
    }
    case 'disband': {
      const r = disbandTroops(state, nationId, action.provId, action.amount);
      return r.ok
        ? { ok: true, message: `${r.disbanded.toLocaleString('tr-TR')} asker terhis edildi (+${r.manpowerRefunded.toLocaleString('tr-TR')} İnsan Gücü).`, tone: 'ok', sound: 'march' }
        : { ok: false, message: r.error ?? 'Terhis başarısız.', tone: 'err' };
    }
    case 'build': {
      const r = buildStructure(state, nationId, action.provId, action.buildingId);
      return r.ok
        ? { ok: true, message: 'Bina inşa edildi / geliştirildi!', tone: 'ok', sound: 'build' }
        : { ok: false, message: r.error ?? 'İnşaat başarısız.', tone: 'err' };
    }
    case 'assimilate': {
      const r = assimilateProvince(state, nationId, action.provId);
      return r.ok
        ? { ok: true, message: 'Asimilasyon kampanyası başlatıldı!', tone: 'ok', sound: 'coin' }
        : { ok: false, message: r.error ?? 'Asimilasyon yapılamadı.', tone: 'err' };
    }
    case 'invest': {
      const r = investInProvince(state, nationId, action.provId, action.customCost);
      return r.ok
        ? { ok: true, message: 'Şehir ekonomisine yatırım yapıldı!', tone: 'ok', sound: 'coin' }
        : { ok: false, message: r.error ?? 'Yatırım yapılamadı.', tone: 'err' };
    }
    case 'bulk_invest': {
      const r = bulkInvestAllProvinces(state, nationId, action.budgetFraction);
      return { ok: r.ok, message: r.message, tone: r.ok ? 'ok' : 'err', sound: r.ok ? 'coin' : undefined };
    }
    case 'bulk_assimilate': {
      const r = bulkAssimilateAllProvinces(state, nationId);
      return { ok: r.ok, message: r.message, tone: r.ok ? 'ok' : 'err', sound: r.ok ? 'coin' : undefined };
    }
    case 'festival': {
      const r = hostNationalFestival(state, nationId);
      return { ok: r.ok, message: r.message, tone: r.ok ? 'ok' : 'err', sound: r.ok ? 'fanfare' : undefined };
    }
    case 'unlock_legacy': {
      const r = unlockLegacyPerk(state, nationId, action.perkId);
      return { ok: r.ok, message: r.message, tone: r.ok ? 'ok' : 'err', sound: r.ok ? 'fanfare' : undefined };
    }
    case 'golden_age': {
      const r = startGoldenAge(state, nationId);
      return { ok: r.ok, message: r.message, tone: r.ok ? 'ok' : 'err', sound: r.ok ? 'fanfare' : undefined };
    }
    case 'trade_pact': {
      const r = proposeTradePact(state, nationId, action.targetId);
      return { ok: r.ok, message: r.message, tone: r.ok ? 'ok' : 'err', sound: r.ok ? 'peace' : undefined };
    }
    case 'toggle_embargo': {
      const r = toggleEmbargo(state, nationId, action.targetId);
      return { ok: r.ok, message: r.message, tone: r.ok ? 'ok' : 'err', sound: r.ok ? 'drum' : undefined };
    }
    case 'ultimatum_demand': {
      const r = sendUltimatum(state, nationId, action.targetId, action.demandKind);
      return {
        ok: r.ok,
        message: r.message,
        tone: !r.ok ? 'err' : r.accepted ? 'ok' : 'war',
        sound: r.ok ? (r.accepted ? 'fanfare' : 'horn') : undefined,
      };
    }
    case 'march': {
      const r = queueMarchOrder(state, nationId, action.fromId, action.toId, action.troops);
      return r.ok
        ? {
            ok: true,
            message:
              (r.hops ?? 1) > 1
                ? `${action.troops.toLocaleString('tr-TR')} asker → ${byId[action.toId]?.nameTr ?? action.toId} (${r.hops} turluk otomatik rota)!`
                : `${action.troops.toLocaleString('tr-TR')} asker → ${byId[action.toId]?.nameTr ?? action.toId} yürüyüş emri verildi.`,
            tone: 'ok',
            sound: 'march',
          }
        : { ok: false, message: r.error ?? 'Yürüyüş emri verilemedi.', tone: 'err' };
    }
    case 'cancel_march': {
      const ord = state.pendingOrders.find((o) => o.id === action.orderId && o.nationId === nationId);
      if (!ord) return { ok: false, tone: 'err' };
      cancelMarchOrder(state, action.orderId);
      return { ok: true, tone: 'ok' };
    }
    case 'cancel_route': {
      const ok = cancelArmyRoute(state, nationId, action.routeId);
      return { ok, message: ok ? 'Otomatik yürüyüş rotası iptal edildi.' : undefined, tone: 'ok' };
    }
    case 'cancel_all_routes': {
      const n = cancelAllRoutes(state, nationId);
      return {
        ok: true,
        message: n > 0 ? `${n} otomatik yürüyüş rotası iptal edildi.` : 'Aktif otomatik rota yok.',
        tone: 'ok',
      };
    }
    case 'rally_front': {
      const r = rallyAllArmiesToFront(state, nationId);
      return { ok: r.ok, message: r.message, tone: r.ok ? 'ok' : 'err', sound: r.ok ? 'march' : undefined };
    }
    case 'rally_capital': {
      const r = rallyAllArmiesToCapital(state, nationId);
      return { ok: r.ok, message: r.message, tone: r.ok ? 'ok' : 'err', sound: r.ok ? 'march' : undefined };
    }
    case 'rally_province': {
      const r = rallyAllArmiesToProvince(state, nationId, action.targetProvId);
      return { ok: r.ok, message: r.message, tone: r.ok ? 'ok' : 'err', sound: r.ok ? 'march' : undefined };
    }
    case 'recruit_border': {
      const r = recruitOnBorder(state, nationId, action.targetNationId, action.amountPerCity);
      return { ok: r.ok, message: r.message, tone: r.ok ? 'ok' : 'err', sound: r.ok ? 'recruit' : undefined };
    }
    case 'mass_recruit': {
      const r = massRecruitFrontline(state, nationId);
      return { ok: r.ok, message: r.message, tone: r.ok ? 'ok' : 'err', sound: r.ok ? 'recruit' : undefined };
    }
    case 'doctrine': {
      const r = setArmyDoctrine(state, nationId, action.doctrine);
      return { ok: r.ok, message: r.message, tone: r.ok ? 'ok' : 'err', sound: r.ok ? 'fanfare' : undefined };
    }
    case 'sliders': {
      const n = state.nations[nationId];
      if (!n) return { ok: false, tone: 'err' };
      n.taxRate = clamp(action.taxRate, 0.1, 0.45);
      n.researchRate = clamp(action.researchRate, 0, 0.35);
      n.investRate = clamp(action.investRate, 0, 0.35);
      n.antiInflationRate = clamp(action.antiInflationRate, 0, 0.25);
      return { ok: true, tone: 'ok' };
    }
    case 'take_loan': {
      const r = takeLoan(state, nationId);
      return { ok: r.ok, message: r.message, tone: r.ok ? 'ok' : 'err', sound: r.ok ? 'coin' : undefined };
    }
    case 'repay_loan': {
      const r = repayLoan(state, nationId);
      return { ok: r.ok, message: r.message, tone: r.ok ? 'ok' : 'err', sound: r.ok ? 'coin' : undefined };
    }
    case 'tech': {
      const ok = allocateTechPoint(state, nationId, action.branch, action.amount ?? 1);
      return { ok, tone: ok ? 'ok' : 'err', sound: ok ? 'coin' : undefined };
    }
    case 'tech_bulk': {
      const r = allocateTechBulk(state, nationId, action.mode, action.count);
      return { ok: r.ok, message: r.message, tone: r.ok ? 'ok' : 'err', sound: r.ok ? 'coin' : undefined };
    }
    case 'law': {
      const r = enactLaw(state, nationId, action.lawId);
      return r.ok
        ? { ok: true, message: 'Yeni yasa yürürlüğe girdi!', tone: 'ok', sound: 'peace' }
        : { ok: false, message: r.error ?? 'Yasa çıkarılamadı.', tone: 'err' };
    }
    case 'advisor': {
      const r = upgradeAdvisor(state, nationId, action.role);
      return r.ok
        ? { ok: true, message: 'Konsey danışmanı terfi ettirildi!', tone: 'ok', sound: 'coin' }
        : { ok: false, message: r.error ?? 'Terfi başarısız.', tone: 'err' };
    }
    case 'general': {
      const r = promoteGeneral(state, nationId);
      return r.ok
        ? { ok: true, message: 'Başkomutan yeni rütbeye yükseldi!', tone: 'ok', sound: 'fanfare' }
        : { ok: false, message: r.error ?? 'Terfi başarısız.', tone: 'err' };
    }
    case 'form': {
      const r = formNation(state, nationId, action.formableId);
      return {
        ok: r.ok,
        message: r.message,
        tone: r.ok ? 'ok' : 'err',
        sound: r.ok ? 'fanfare' : undefined,
        formed: r.ok,
      };
    }
    case 'diplomacy': {
      const r = performDiplomacyAction(state, nationId, action.targetId, action.action);
      return {
        ok: r.ok,
        message: r.message,
        tone: r.ok ? 'ok' : 'err',
        sound: r.ok
          ? action.action === 'alliance'
            ? 'fanfare'
            : action.action === 'ultimatum'
              ? 'horn'
              : 'peace'
          : undefined,
        allied: r.ok && action.action === 'alliance',
      };
    }
    case 'declare_war': {
      const r = declareWar(state, nationId, action.targetId);
      return r.ok
        ? {
            ok: true,
            message: `${state.nations[action.targetId]?.name ?? action.targetId} devletine SAVAŞ İLAN EDİLDİ!`,
            tone: 'war',
            sound: 'horn',
          }
        : { ok: false, message: r.error ?? 'Savaş ilan edilemedi.', tone: 'err' };
    }
    case 'call_ally': {
      const r = callAllyToWar(state, nationId, action.allyId, action.enemyId, false);
      return {
        ok: r.ok,
        message: r.message,
        tone: r.ok && r.accepted ? 'war' : 'err',
        sound: r.ok && r.accepted ? 'horn' : undefined,
      };
    }
    case 'peace': {
      const r = executePeaceTreaty(state, nationId, action.proposal);
      return {
        ok: r.ok,
        message: r.message,
        tone: r.ok ? 'ok' : 'err',
        sound: r.ok ? 'peace' : undefined,
        annexed: r.provincesAnnexed,
      };
    }
    case 'respond_offer': {
      const r = respondToIncomingOffer(state, action.offerId, action.accept, nationId);
      return {
        ok: r.ok,
        message: r.message,
        tone: r.ok ? 'ok' : 'err',
        sound: r.ok ? (action.accept ? 'peace' : 'drum') : undefined,
        annexed: r.provincesAnnexed,
      };
    }
    case 'build_nuke': {
      const r = buildNuclearBomb(state, nationId);
      if (r.ok && nationId === state.playerNationId) unlockImperiumAchievement('nuclear_age');
      return { ok: r.ok, message: r.message, tone: r.ok ? 'ok' : 'err', sound: r.ok ? 'build' : undefined };
    }
    case 'launch_nuke': {
      const r = launchNuke(state, nationId, action.targetProvId);
      return { ok: r.ok, message: r.message, tone: r.ok ? 'war' : 'err', sound: r.ok ? 'nuke' : undefined };
    }
    case 'plunder': {
      const r = plunderProvince(state, nationId, action.provId);
      return { ok: r.ok, message: r.message, tone: r.ok ? 'ok' : 'err', sound: r.ok ? 'coin' : undefined };
    }
    case 'scorched_earth': {
      const r = scorchedEarthProvince(state, nationId, action.provId);
      return { ok: r.ok, message: r.message, tone: r.ok ? 'war' : 'err', sound: r.ok ? 'drum' : undefined };
    }
    case 'release_vassal': {
      const r = releaseVassalFromProvince(state, nationId, action.provId);
      return { ok: r.ok, message: r.message, tone: r.ok ? 'ok' : 'err', sound: r.ok ? 'fanfare' : undefined };
    }
    case 'toggle_spy': {
      const r = toggleSpyNetwork(state, nationId, action.targetId);
      return { ok: r.ok, message: r.message, tone: r.ok ? 'ok' : 'err', sound: r.ok ? 'drum' : undefined };
    }
    case 'join_bloc': {
      const r = createOrJoinAllianceBloc(state, nationId, action.partnerId);
      return { ok: r.ok, message: r.message, tone: r.ok ? 'ok' : 'err', sound: r.ok ? 'fanfare' : undefined };
    }
    case 'distribute_border': {
      const r = distributeArmiesToBorder(state, nationId, action.targetNationId);
      return { ok: r.ok, message: r.message, tone: r.ok ? 'ok' : 'err', sound: r.ok ? 'march' : undefined };
    }
    case 'mega_project': {
      const r = buildMegaProject(state, nationId, action.projectId);
      if (r.ok && nationId === state.playerNationId) unlockImperiumAchievement('mega_builder');
      return { ok: r.ok, message: r.message, tone: r.ok ? 'ok' : 'err', sound: r.ok ? 'build' : undefined };
    }
    case 'modernize_army': {
      const r = upgradeArmyModernization(state, nationId);
      return { ok: r.ok, message: r.message, tone: r.ok ? 'ok' : 'err', sound: r.ok ? 'fanfare' : undefined };
    }
    case 'national_dev': {
      const r = nationalDevelopmentCampaign(state, nationId);
      return { ok: r.ok, message: r.message, tone: r.ok ? 'ok' : 'err', sound: r.ok ? 'coin' : undefined };
    }
    case 'economic_aid': {
      const r = sendEconomicAid(state, nationId, action.targetId);
      return { ok: r.ok, message: r.message, tone: r.ok ? 'ok' : 'err', sound: r.ok ? 'coin' : undefined };
    }
    case 'change_ideology': {
      const r = changeNationIdeology(state, nationId, action.ideologyId);
      if (r.ok && nationId === state.playerNationId) unlockImperiumAchievement('ideology_shift');
      return { ok: r.ok, message: r.message, tone: r.ok ? 'ok' : 'err', sound: r.ok ? 'fanfare' : undefined };
    }
    case 'unlock_focus': {
      const r = unlockNationalFocus(state, nationId, action.focusId);
      if (r.ok && nationId === state.playerNationId && (state.nations[nationId]?.unlockedFocuses?.length ?? 0) >= 4) {
        unlockImperiumAchievement('focus_master');
      }
      return { ok: r.ok, message: r.message, tone: r.ok ? 'ok' : 'err', sound: r.ok ? 'fanfare' : undefined };
    }
    case 'resource_trade': {
      const r = proposeResourceTrade(state, nationId, action.sellerId, action.resource);
      if (r.ok && nationId === state.playerNationId) unlockImperiumAchievement('resource_baron');
      return { ok: r.ok, message: r.message, tone: r.ok ? 'ok' : 'err', sound: r.ok ? 'coin' : undefined };
    }
    case 'toggle_blockade': {
      const r = toggleNavalBlockade(state, nationId, action.targetId);
      if (r.ok && r.active && nationId === state.playerNationId) unlockImperiumAchievement('sea_blockader');
      return { ok: r.ok, message: r.message, tone: r.ok ? (r.active ? 'war' : 'ok') : 'err', sound: r.ok ? 'horn' : undefined };
    }
    case 'purchase_province': {
      const r = purchaseProvince(state, nationId, action.sellerId, action.provId);
      if (r.ok && nationId === state.playerNationId) unlockImperiumAchievement('alaska_buyer');
      return { ok: r.ok, message: r.message, tone: r.ok ? 'ok' : 'err', sound: r.ok ? 'fanfare' : undefined };
    }
    case 'make_puppet': {
      const r = convertVassalToPuppet(state, nationId, action.targetId);
      if (r.ok && nationId === state.playerNationId) unlockImperiumAchievement('puppet_master');
      return { ok: r.ok, message: r.message, tone: r.ok ? 'ok' : 'err', sound: r.ok ? 'fanfare' : undefined };
    }
    case 'upgrade_counter_intel': {
      const r = upgradeCounterIntel(state, nationId);
      return { ok: r.ok, message: r.message, tone: r.ok ? 'ok' : 'err', sound: r.ok ? 'coin' : undefined };
    }
    case 'spy_op': {
      const r = executeSpyOperation(state, nationId, action.targetId, action.opKind);
      if (r.ok && r.succeeded && nationId === state.playerNationId) unlockImperiumAchievement('shadow_agent');
      return { ok: r.ok, message: r.message, tone: r.ok ? (r.succeeded ? 'ok' : 'war') : 'err', sound: r.ok ? 'drum' : undefined };
    }
    case 'vote_council': {
      const r = voteGlobalCouncil(state, nationId, action.vote);
      if (r.ok && nationId === state.playerNationId) unlockImperiumAchievement('council_voice');
      return { ok: r.ok, message: r.message, tone: r.ok ? 'ok' : 'err', sound: r.ok ? 'fanfare' : undefined };
    }
    case 'bulk_build': {
      const r = bulkBuildStructure(
        state,
        nationId,
        action.buildingId,
        action.scope,
        action.budgetFraction,
        action.targetNationId,
      );
      return { ok: r.ok, message: r.message, tone: r.ok ? 'ok' : 'err', sound: r.ok ? 'build' : undefined };
    }
    case 'set_specialization': {
      const r = setCitySpecialization(state, nationId, action.provId, action.spec);
      return { ok: r.ok, message: r.message, tone: r.ok ? 'ok' : 'err', sound: r.ok ? 'build' : undefined };
    }
    case 'rebuild_province': {
      const r = rebuildProvince(state, nationId, action.provId);
      return { ok: r.ok, message: r.message, tone: r.ok ? 'ok' : 'err', sound: r.ok ? 'build' : undefined };
    }
    case 'bulk_rebuild': {
      const r = bulkRebuildAllProvinces(state, nationId);
      return { ok: r.ok, message: r.message, tone: r.ok ? 'ok' : 'err', sound: r.ok ? 'build' : undefined };
    }
    case 'trade_market': {
      const r = tradeGlobalMarket(state, nationId, action.resource, action.side);
      if (r.ok && nationId === state.playerNationId) unlockImperiumAchievement('resource_baron');
      return { ok: r.ok, message: r.message, tone: r.ok ? 'ok' : 'err', sound: r.ok ? 'coin' : undefined };
    }
    case 'issue_war_bond': {
      const r = issueWarBond(state, nationId);
      return { ok: r.ok, message: r.message, tone: r.ok ? 'ok' : 'err', sound: r.ok ? 'coin' : undefined };
    }
    case 'toggle_auto_invest': {
      const r = toggleAutoInvestSurplus(state, nationId);
      return { ok: r.ok, message: r.message, tone: 'ok', sound: 'coin' };
    }
    default:
      return { ok: false, tone: 'err' };
  }
}
