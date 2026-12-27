import React, { useCallback, useEffect, useRef, useState } from 'react';
import { amongAudio } from '../audio';
import type { ActiveSabotage, TaskInstance } from '../types';
import {
  AlignEngineTask,
  ChartCourseTask,
  ClearAsteroidsTask,
  EmptyChuteTask,
} from './tasks/CanvasTasks';
import { ConsoleShell, type ConsoleTheme } from './tasks/ConsoleShell';
import {
  DistributorTask,
  DownloadDataTask,
  FixWiringTask,
  MedbayScanTask,
  PrimeShieldsTask,
  StartReactorTask,
  SwipeCardTask,
  UnlockManifoldsTask,
} from './tasks/CoreTasks';
import {
  CommsSabotagePanel,
  LightsSabotagePanel,
  O2SabotagePanel,
  ReactorSabotagePanel,
} from './tasks/SabotageTasks';

export interface TaskModalProps {
  task?: TaskInstance | null;
  sabotage?: ActiveSabotage | null;
  sabotagePanelId?: string | null;
  playerColorId?: string;
  playerName?: string;
  onCompleteTask: (taskId: string) => void;
  onStartMedbayScan: () => void;
  onTriggerVisualTask?: (
    kind: 'medbay_scan' | 'clear_asteroids' | 'prime_shields' | 'empty_chute',
  ) => void;
  onToggleLightSwitch: (idx: number) => void;
  onFixSabotagePanel: (panelId: string) => void;
  onHoldReactorPanel?: (panelId: string, holding: boolean) => void;
  aliveCount?: number;
  onClose: () => void;
}

function getConsoleMeta(
  task?: TaskInstance | null,
  sabotage?: ActiveSabotage | null,
): { title: string; theme: ConsoleTheme; hazardTop?: boolean } {
  if (sabotage) {
    if (sabotage.kind === 'lights') return { title: 'IŞIKLARI ONAR', theme: 'alarm', hazardTop: true };
    if (sabotage.kind === 'comms') return { title: 'İLETİŞİMİ ONAR', theme: 'steel' };
    if (sabotage.kind === 'reactor') return { title: 'REAKTÖR SABOTAJI', theme: 'alarm', hazardTop: true };
    return { title: 'O₂ ACİL ŞİFRE PANELİ', theme: 'alarm' };
  }
  switch (task?.kind) {
    case 'fix_wiring':
      return { title: 'KABLOLARI BAĞLA', theme: 'steel' };
    case 'swipe_card':
      return { title: 'KART OKUT', theme: 'beige' };
    case 'empty_chute':
      return { title: 'ÇÖPÜ BOŞALT', theme: 'steel', hazardTop: true };
    case 'calibrate_distributor':
      return { title: 'DİSTRİBÜTÖRÜ KALİBRE ET', theme: 'steel' };
    case 'clear_asteroids':
      return { title: 'ASTEROİDLERİ TEMİZLE', theme: 'steel' };
    case 'start_reactor':
      return { title: 'REAKTÖRÜ BAŞLAT', theme: 'steel' };
    case 'download_data':
      return {
        title: task.title.toLowerCase().includes('yükle') ? 'VERİ YÜKLE' : 'VERİ İNDİR',
        theme: 'steel',
      };
    case 'medbay_scan':
      return { title: 'REVİR TARAMASI', theme: 'teal' };
    case 'prime_shields':
      return { title: 'KALKANLARI HAZIRLA', theme: 'gold' };
    case 'unlock_manifolds':
      return { title: 'MANİFOLDLARI AÇ', theme: 'steel' };
    case 'stabilize_steering':
      return { title: 'ROTAYI DENGELE', theme: 'steel' };
    case 'align_engine_output':
      return { title: 'MOTORU HİZALA', theme: 'steel' };
    default:
      return { title: task?.title ?? 'GÖREV KONSOLU', theme: 'steel' };
  }
}

export const TaskModal: React.FC<TaskModalProps> = ({
  task,
  sabotage,
  sabotagePanelId,
  playerColorId = 'cyan',
  playerName = 'Astronot',
  onCompleteTask,
  onStartMedbayScan,
  onTriggerVisualTask,
  onToggleLightSwitch,
  onFixSabotagePanel,
  onHoldReactorPanel,
  aliveCount = 6,
  onClose,
}) => {
  const [doneBanner, setDoneBanner] = useState(false);
  const doneRef = useRef(false);
  const finishTimerRef = useRef<number | null>(null);
  const cbRef = useRef({ onCompleteTask, onFixSabotagePanel, onClose });
  cbRef.current = { onCompleteTask, onFixSabotagePanel, onClose };

  useEffect(() => {
    return () => {
      if (finishTimerRef.current !== null) {
        window.clearTimeout(finishTimerRef.current);
        finishTimerRef.current = null;
      }
    };
  }, []);

  const taskId = task?.id;

  const finishTask = useCallback(() => {
    if (!taskId || doneRef.current) return;
    doneRef.current = true;
    setDoneBanner(true);
    amongAudio.playTaskComplete();
    if (finishTimerRef.current !== null) window.clearTimeout(finishTimerRef.current);
    finishTimerRef.current = window.setTimeout(() => {
      finishTimerRef.current = null;
      cbRef.current.onCompleteTask(taskId);
      cbRef.current.onClose();
    }, 650);
  }, [taskId]);

  const finishSabotagePanel = useCallback(() => {
    if (!sabotagePanelId || doneRef.current) return;
    doneRef.current = true;
    setDoneBanner(true);
    amongAudio.playTaskComplete();
    if (finishTimerRef.current !== null) window.clearTimeout(finishTimerRef.current);
    finishTimerRef.current = window.setTimeout(() => {
      finishTimerRef.current = null;
      cbRef.current.onFixSabotagePanel(sabotagePanelId);
      cbRef.current.onClose();
    }, 650);
  }, [sabotagePanelId]);

  const meta = getConsoleMeta(task, sabotage);

  return (
    <ConsoleShell
      title={meta.title}
      theme={meta.theme}
      isSabotage={Boolean(sabotage)}
      done={doneBanner}
      hazardTop={meta.hazardTop}
      onClose={onClose}
    >
      {/* === 4 PHYSICAL SABOTAGE REPAIR CONSOLES === */}
      {sabotage?.kind === 'lights' && (
        <LightsSabotagePanel
          switches={sabotage.lightSwitches}
          onToggle={onToggleLightSwitch}
        />
      )}

      {sabotage?.kind === 'comms' && sabotagePanelId && (
        <CommsSabotagePanel
          targetFreq={sabotage.commsTargetFreq ?? 52}
          onFixed={finishSabotagePanel}
        />
      )}

      {sabotage?.kind === 'reactor' && sabotagePanelId && (
        <ReactorSabotagePanel
          sabotage={sabotage}
          panelId={sabotagePanelId}
          aliveCount={aliveCount}
          onHoldReactorPanel={onHoldReactorPanel}
          onFixSolo={finishSabotagePanel}
        />
      )}

      {sabotage?.kind === 'o2' && sabotagePanelId && (
        <O2SabotagePanel panelId={sabotagePanelId} onFixed={finishSabotagePanel} />
      )}

      {/* === 12 PHYSICAL SPACESHIP TASK MACHINES === */}
      {!sabotage && task?.kind === 'fix_wiring' && (
        <FixWiringTask taskId={task.id} onDone={finishTask} />
      )}

      {!sabotage && task?.kind === 'swipe_card' && (
        <SwipeCardTask
          playerColorId={playerColorId}
          playerName={playerName}
          onDone={finishTask}
        />
      )}

      {!sabotage && task?.kind === 'empty_chute' && (
        <EmptyChuteTask
          visual={task.visual}
          onTriggerVisual={() => onTriggerVisualTask?.('empty_chute')}
          onDone={finishTask}
        />
      )}

      {!sabotage && task?.kind === 'calibrate_distributor' && (
        <DistributorTask onDone={finishTask} />
      )}

      {!sabotage && task?.kind === 'clear_asteroids' && (
        <ClearAsteroidsTask
          visual={task.visual}
          onTriggerVisual={() => onTriggerVisualTask?.('clear_asteroids')}
          onDone={finishTask}
        />
      )}

      {!sabotage && task?.kind === 'start_reactor' && (
        <StartReactorTask taskId={task.id} onDone={finishTask} />
      )}

      {!sabotage && task?.kind === 'download_data' && (
        <DownloadDataTask
          title={task.title}
          playerColorId={playerColorId}
          onDone={finishTask}
        />
      )}

      {!sabotage && task?.kind === 'medbay_scan' && (
        <MedbayScanTask
          playerColorId={playerColorId}
          playerName={playerName}
          onStartScan={onStartMedbayScan}
          onDone={finishTask}
        />
      )}

      {!sabotage && task?.kind === 'prime_shields' && (
        <PrimeShieldsTask
          visual={task.visual}
          onTriggerVisual={() => onTriggerVisualTask?.('prime_shields')}
          onDone={finishTask}
        />
      )}

      {!sabotage && task?.kind === 'unlock_manifolds' && (
        <UnlockManifoldsTask taskId={task.id} onDone={finishTask} />
      )}

      {!sabotage && task?.kind === 'stabilize_steering' && (
        <ChartCourseTask taskId={task.id} onDone={finishTask} />
      )}

      {!sabotage && task?.kind === 'align_engine_output' && (
        <AlignEngineTask onDone={finishTask} />
      )}
    </ConsoleShell>
  );
};
