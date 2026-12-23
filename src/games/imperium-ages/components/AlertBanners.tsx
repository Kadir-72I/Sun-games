import React from 'react';
import { AlertTriangle, Flame, FlaskConical, Handshake, ShieldAlert, Swords } from 'lucide-react';
import { getNationProvinces } from '../engine';
import type { ImperiumGameState } from '../types';

interface AlertBannersProps {
  state: ImperiumGameState;
  onOpenEmpire: (tab?: 'economy' | 'bulk' | 'legacy' | 'tech' | 'laws' | 'formables') => void;
  onOpenDiplomacy: () => void;
  onFocusProvince: (provId: string) => void;
}

export const AlertBanners: React.FC<AlertBannersProps> = ({
  state,
  onOpenEmpire,
  onOpenDiplomacy,
  onFocusProvince,
}) => {
  const player = state.nations[state.playerNationId];
  if (!player) return null;

  const owned = getNationProvinces(state, player.id);
  const myWars = state.wars.filter((w) => w.attackerId === player.id || w.defenderId === player.id);
  const myOffers = state.incomingOffers.filter(
    (o) => (o.toNationId ?? state.playerNationId) === player.id,
  );
  const rebelHotspot = owned.find((p) => p.unrest >= 65);

  const alerts: {
    id: string;
    label: string;
    tone: string;
    icon: React.ReactNode;
    onClick: () => void;
  }[] = [];

  if (myWars.length > 0) {
    alerts.push({
      id: 'wars',
      label: `${myWars.length} Aktif Savaş`,
      tone: 'border-rose-400/70 bg-rose-950/90 text-rose-100 hover:bg-rose-900',
      icon: <Swords className="h-3.5 w-3.5 text-rose-300" />,
      onClick: onOpenDiplomacy,
    });
  }
  if (myOffers.length > 0) {
    alerts.push({
      id: 'offers',
      label: `${myOffers.length} Diplomatik Teklif`,
      tone: 'border-sky-400/70 bg-sky-950/90 text-sky-100 hover:bg-sky-900',
      icon: <Handshake className="h-3.5 w-3.5 text-sky-300" />,
      onClick: onOpenDiplomacy,
    });
  }
  if (player.techPoints > 0) {
    alerts.push({
      id: 'tech',
      label: `${player.techPoints} Teknoloji Puanı`,
      tone: 'border-violet-400/70 bg-violet-950/90 text-violet-100 hover:bg-violet-900',
      icon: <FlaskConical className="h-3.5 w-3.5 text-violet-300" />,
      onClick: () => onOpenEmpire('tech'),
    });
  }
  if (rebelHotspot) {
    alerts.push({
      id: 'rebel',
      label: `İsyan Riski (%${Math.round(rebelHotspot.unrest)})`,
      tone: 'border-orange-400/75 bg-orange-950/90 text-orange-100 hover:bg-orange-900',
      icon: <Flame className="h-3.5 w-3.5 text-orange-300" />,
      onClick: () => onFocusProvince(rebelHotspot.id),
    });
  }
  if (player.stability < 50) {
    alerts.push({
      id: 'stab',
      label: `Düşük İstikrar (%${Math.round(player.stability)})`,
      tone: 'border-amber-400/75 bg-amber-950/90 text-amber-100 hover:bg-amber-900',
      icon: <AlertTriangle className="h-3.5 w-3.5 text-amber-300" />,
      onClick: () => onOpenEmpire('laws'),
    });
  }
  if (player.treasury < 0) {
    alerts.push({
      id: 'debt',
      label: 'Hazine Açığı!',
      tone: 'border-red-400/80 bg-red-950/90 text-red-100 hover:bg-red-900',
      icon: <ShieldAlert className="h-3.5 w-3.5 text-red-300" />,
      onClick: () => onOpenEmpire('economy'),
    });
  }

  if (alerts.length === 0) return null;

  return (
    <div className="pointer-events-none absolute left-1/2 top-14 z-20 flex -translate-x-1/2 flex-wrap items-center justify-center gap-1.5 px-2">
      {alerts.map((a) => (
        <button
          key={a.id}
          type="button"
          onClick={a.onClick}
          className={`pointer-events-auto flex items-center gap-1.5 rounded-b-xl rounded-t-md border px-2.5 py-1 text-[11px] font-bold shadow-lg backdrop-blur-sm transition ${a.tone}`}
        >
          {a.icon}
          <span>{a.label}</span>
        </button>
      ))}
    </div>
  );
};
