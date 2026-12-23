import React, { useEffect, useRef, useState } from 'react';
import {
  Download,
  Paintbrush,
  Play,
  Plus,
  Save,
  Search,
  Upload,
  X,
} from 'lucide-react';
import { clamp } from '../../../engine/math';
import { createNewCampaign } from '../engine';
import { IDEOLOGIES } from '../scenarios';
import type {
  CustomScenarioDef,
  CustomScenarioNation,
  IdeologyId,
  ScenarioId,
} from '../types';
import { getWorldMap, hitTestProvince, MAP_H, MAP_W } from '../worldMap';

interface ScenarioEditorModalProps {
  initialScenario?: CustomScenarioDef | null;
  onSave: (def: CustomScenarioDef, playNow: boolean) => void;
  onClose: () => void;
}

function buildFromTemplate(tplId: Exclude<ScenarioId, 'custom'>): {
  nations: Record<string, CustomScenarioNation>;
  provinceOwners: Record<string, string>;
  year: number;
} {
  const st = createNewCampaign(tplId);
  const nations: Record<string, CustomScenarioNation> = {};
  for (const n of Object.values(st.nations)) {
    nations[n.id] = {
      id: n.id,
      name: n.name,
      color: n.color,
      ideologyId: n.ideologyId ?? 'republic',
      capitalId: n.capitalId,
      leaderName: n.leaderName,
    };
  }
  const provinceOwners: Record<string, string> = {};
  for (const p of Object.values(st.provinces)) {
    if (!p.isSea) provinceOwners[p.id] = p.ownerId;
  }
  return { nations, provinceOwners, year: st.year };
}

export const ScenarioEditorModal: React.FC<ScenarioEditorModalProps> = ({
  initialScenario,
  onSave,
  onClose,
}) => {
  const [name, setName] = useState(initialScenario?.name ?? 'Benim Özel Senaryom');
  const [year, setYear] = useState(initialScenario?.year ?? 2026);
  const [monthsPerTurn, setMonthsPerTurn] = useState(initialScenario?.monthsPerTurn ?? 1);
  const [description, setDescription] = useState(
    initialScenario?.description ?? 'Senaryo Editörü ile tasarlanan özel dünya haritası.',
  );

  const initData = useRef(
    initialScenario
      ? {
          nations: structuredClone(initialScenario.nations),
          provinceOwners: { ...initialScenario.provinceOwners },
        }
      : buildFromTemplate('2026'),
  );

  const [nations, setNations] = useState<Record<string, CustomScenarioNation>>(initData.current.nations);
  const [provinceOwners, setProvinceOwners] = useState<Record<string, string>>(initData.current.provinceOwners);
  const [activeNationId, setActiveNationId] = useState<string>(
    Object.keys(initData.current.nations)[0] ?? '792',
  );
  const [nationSearch, setNationSearch] = useState('');
  const [brushMode, setBrushMode] = useState<'paint' | 'pan'>('paint');
  const [hoveredCity, setHoveredCity] = useState<string>('');

  // Create New Custom Nation Form
  const [newName, setNewName] = useState('');
  const [newColor, setNewColor] = useState('#f59e0b');
  const [newIdeology, setNewIdeology] = useState<IdeologyId>('monarchy');
  const [newLeader, setNewLeader] = useState('');

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const camRef = useRef({ x: MAP_W * 0.54, y: MAP_H * 0.36, zoom: 0.42 });
  const dragRef = useRef({ active: false, sx: 0, sy: 0, cx: 0, cy: 0 });
  const paintingRef = useRef(false);
  const pathsCacheRef = useRef<{ id: string; path: Path2D }[] | null>(null);
  const [renderTick, setRenderTick] = useState(0);

  const getPaths = () => {
    if (pathsCacheRef.current) return pathsCacheRef.current;
    const { provinces } = getWorldMap();
    const list: { id: string; path: Path2D }[] = [];
    for (const g of provinces) {
      if (g.isSea) continue;
      const p = new Path2D();
      for (const ring of g.rings) {
        if (ring.length < 3) continue;
        let ok = true;
        for (let i = 1; i < ring.length; i++) {
          if (Math.abs(ring[i][0] - ring[i - 1][0]) > MAP_W * 0.45) {
            ok = false;
            break;
          }
        }
        if (!ok) continue;
        for (let i = 0; i < ring.length; i++) {
          if (i === 0) p.moveTo(ring[i][0], ring[i][1]);
          else p.lineTo(ring[i][0], ring[i][1]);
        }
        p.closePath();
      }
      list.push({ id: g.id, path: p });
    }
    pathsCacheRef.current = list;
    return list;
  };

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    const w = Math.max(300, Math.floor(rect.width));
    const h = Math.max(200, Math.floor(rect.height));
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w;
      canvas.height = h;
    }
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.fillStyle = '#061226';
    ctx.fillRect(0, 0, w, h);

    const cam = camRef.current;
    ctx.save();
    ctx.translate(w / 2, h / 2);
    ctx.scale(cam.zoom, cam.zoom);
    ctx.translate(-cam.x, -cam.y);

    const paths = getPaths();
    for (let i = 0; i < paths.length; i++) {
      const { id, path } = paths[i];
      const oid = provinceOwners[id];
      const nat = oid ? nations[oid] : undefined;
      ctx.fillStyle = nat?.color ?? '#334155';
      ctx.fill(path);
      ctx.strokeStyle = oid === activeNationId ? 'rgba(254, 240, 138, 0.5)' : 'rgba(2, 6, 23, 0.4)';
      ctx.lineWidth = (oid === activeNationId ? 1.4 : 0.7) / cam.zoom;
      ctx.stroke(path);
    }
    ctx.restore();
  }, [provinceOwners, nations, activeNationId, renderTick]);

  const toWorld = (clientX: number, clientY: number): [number, number] => {
    const canvas = canvasRef.current;
    if (!canvas) return [0, 0];
    const rect = canvas.getBoundingClientRect();
    const sx = clientX - rect.left;
    const sy = clientY - rect.top;
    const cam = camRef.current;
    return [
      (sx - rect.width / 2) / cam.zoom + cam.x,
      (sy - rect.height / 2) / cam.zoom + cam.y,
    ];
  };

  const paintAt = (clientX: number, clientY: number) => {
    const [wx, wy] = toWorld(clientX, clientY);
    const hit = hitTestProvince(wx, wy);
    if (!hit || hit.isSea) return;
    if (provinceOwners[hit.id] === activeNationId) return;
    setProvinceOwners((prev) => ({ ...prev, [hit.id]: activeNationId }));
    setNations((prev) => {
      const n = prev[activeNationId];
      if (!n || n.capitalId) return prev;
      return { ...prev, [activeNationId]: { ...n, capitalId: hit.id } };
    });
  };

  const handleLoadTemplate = (tplId: Exclude<ScenarioId, 'custom'>) => {
    const built = buildFromTemplate(tplId);
    setNations(built.nations);
    setProvinceOwners(built.provinceOwners);
    setYear(built.year);
    setActiveNationId(Object.keys(built.nations)[0] ?? '792');
    setRenderTick((t) => t + 1);
  };

  const handleCreateCustomNation = () => {
    const trimmed = newName.trim();
    if (!trimmed) return;
    const id = `CUST_${Date.now().toString(36).toUpperCase()}`;
    const created: CustomScenarioNation = {
      id,
      name: trimmed,
      color: newColor,
      ideologyId: newIdeology,
      capitalId: '',
      leaderName: newLeader.trim() || undefined,
    };
    setNations((prev) => ({ [id]: created, ...prev }));
    setActiveNationId(id);
    setBrushMode('paint');
    setNewName('');
    setNewLeader('');
  };

  const buildDef = (): CustomScenarioDef => {
    // Ensure every nation with at least 1 painted city has a valid capital
    const cleanedNations: Record<string, CustomScenarioNation> = {};
    const firstCityByNation: Record<string, string> = {};
    for (const [pid, nid] of Object.entries(provinceOwners)) {
      if (!firstCityByNation[nid]) firstCityByNation[nid] = pid;
    }
    for (const [nid, n] of Object.entries(nations)) {
      const first = firstCityByNation[nid];
      if (!first) continue;
      cleanedNations[nid] = {
        ...n,
        capitalId: provinceOwners[n.capitalId] === nid ? n.capitalId : first,
      };
    }
    return {
      id: initialScenario?.id ?? `custom_${Date.now()}`,
      name: name.trim() || 'Özel Senaryo',
      year: clamp(Math.round(year), 1000, 3000),
      monthsPerTurn: clamp(Math.round(monthsPerTurn), 1, 12),
      description: description.trim() || 'Özel Senaryo Editörü haritası',
      createdAt: new Date().toISOString(),
      nations: cleanedNations,
      provinceOwners,
    };
  };

  const handleExportJson = () => {
    const def = buildDef();
    const blob = new Blob([JSON.stringify(def)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${def.name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}.imperium.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleImportJson = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = JSON.parse(String(reader.result)) as CustomScenarioDef;
        if (parsed && parsed.nations && parsed.provinceOwners) {
          setName(parsed.name ?? 'İçe Aktarılan Senaryo');
          setYear(parsed.year ?? 2026);
          setDescription(parsed.description ?? '');
          setNations(parsed.nations);
          setProvinceOwners(parsed.provinceOwners);
          setActiveNationId(Object.keys(parsed.nations)[0] ?? '792');
          setRenderTick((t) => t + 1);
        }
      } catch {
        // ignore invalid json
      }
    };
    reader.readAsText(file);
  };

  const filteredNations = Object.values(nations).filter((n) =>
    !nationSearch.trim() || n.name.toLowerCase().includes(nationSearch.toLowerCase()),
  );
  const activeNation = nations[activeNationId];

  return (
    <div className="fixed inset-0 z-[60] flex flex-col bg-[#060b18] text-slate-100">
      {/* Top Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-amber-400/25 bg-[#091228] px-4 py-2.5">
        <div className="flex flex-wrap items-center gap-3">
          <div className="flex items-center gap-2 font-serif text-base font-bold text-amber-200">
            <Paintbrush className="h-4 w-4 text-amber-400" />
            Senaryo & Harita Editörü
          </div>
          <input
            type="text"
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Senaryo Adı"
            className="w-48 rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1 text-xs font-bold text-white"
          />
          <input
            type="number"
            value={year}
            onChange={(e) => setYear(Number(e.target.value))}
            className="w-20 rounded-lg border border-slate-700 bg-slate-950 px-2 py-1 font-mono text-xs text-amber-200"
            title="Başlangıç Yılı"
          />
          <select
            defaultValue="2026"
            onChange={(e) => handleLoadTemplate(e.target.value as Exclude<ScenarioId, 'custom'>)}
            className="rounded-lg border border-slate-700 bg-slate-950 px-2 py-1 text-xs text-slate-200"
            title="Şablon Yükle"
          >
            <option value="2026">Şablon: 2026 Modern</option>
            <option value="2026_alt">Şablon: 2026 Alternatif</option>
            <option value="1936">Şablon: 1936</option>
            <option value="1914">Şablon: 1914</option>
            <option value="1444">Şablon: 1444</option>
            <option value="shattered">Şablon: Parçalanmış Dünya</option>
          </select>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={handleExportJson}
            className="flex items-center gap-1 rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-[11px] font-bold text-slate-200 hover:bg-slate-800"
          >
            <Download className="h-3.5 w-3.5" /> Dışa Aktar
          </button>
          <label className="flex cursor-pointer items-center gap-1 rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-[11px] font-bold text-slate-200 hover:bg-slate-800">
            <Upload className="h-3.5 w-3.5" /> İçe Aktar
            <input type="file" accept=".json" onChange={handleImportJson} className="hidden" />
          </label>
          <button
            type="button"
            onClick={() => onSave(buildDef(), false)}
            className="flex items-center gap-1 rounded-lg border border-emerald-400/50 bg-emerald-500/20 px-3 py-1.5 text-xs font-bold text-emerald-100 hover:bg-emerald-500/35"
          >
            <Save className="h-3.5 w-3.5" /> Kaydet
          </button>
          <button
            type="button"
            onClick={() => onSave(buildDef(), true)}
            className="flex items-center gap-1 rounded-lg bg-amber-400 px-3.5 py-1.5 text-xs font-black text-slate-950 hover:bg-amber-300"
          >
            <Play className="h-3.5 w-3.5" /> Kaydet & Oyna
          </button>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-800 hover:text-white"
          >
            <X className="h-5 w-5" />
          </button>
        </div>
      </div>

      {/* Main Editor Workspace */}
      <div className="grid min-h-0 flex-1 grid-cols-1 md:grid-cols-[310px_1fr]">
        {/* Left Sidebar: Create Nation + Nation Palette */}
        <div className="flex min-h-0 flex-col border-r border-slate-800 bg-[#081022] p-3">
          {/* Brush vs Pan Toggle */}
          <div className="grid grid-cols-2 gap-1.5">
            <button
              type="button"
              onClick={() => setBrushMode('paint')}
              className={`rounded-lg py-1.5 text-xs font-bold ${
                brushMode === 'paint'
                  ? 'bg-amber-400 text-slate-950'
                  : 'border border-slate-700 bg-slate-900 text-slate-300'
              }`}
            >
              🖌️ Şehir Boya
            </button>
            <button
              type="button"
              onClick={() => setBrushMode('pan')}
              className={`rounded-lg py-1.5 text-xs font-bold ${
                brushMode === 'pan'
                  ? 'bg-sky-400 text-slate-950'
                  : 'border border-slate-700 bg-slate-900 text-slate-300'
              }`}
            >
              ✋ Haritayı Kaydır
            </button>
          </div>

          {activeNation && (
            <div className="mt-2.5 flex items-center gap-2 rounded-xl border border-amber-400/45 bg-amber-400/10 px-3 py-2 text-xs">
              <span
                className="h-5 w-5 shrink-0 rounded-md border border-white/40"
                style={{ backgroundColor: activeNation.color }}
              />
              <div className="min-w-0 flex-1">
                <div className="truncate font-bold text-amber-100">Fırça: {activeNation.name}</div>
                <div className="text-[10px] text-slate-400">
                  {IDEOLOGIES[activeNation.ideologyId]?.name ?? 'Cumhuriyet'}
                </div>
              </div>
            </div>
          )}

          {/* Create Brand New Nation */}
          <div className="mt-3 space-y-1.5 rounded-xl border border-slate-800 bg-slate-950/70 p-2.5">
            <div className="text-[10px] font-extrabold uppercase tracking-wider text-amber-300">
              + Sıfırdan Özel Devlet Ekle
            </div>
            <div className="flex gap-1.5">
              <input
                type="text"
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
                placeholder="Ülke Adı (ör. Yeni Roma)"
                className="min-w-0 flex-1 rounded-lg border border-slate-700 bg-slate-900 px-2 py-1 text-xs text-white"
              />
              <input
                type="color"
                value={newColor}
                onChange={(e) => setNewColor(e.target.value)}
                className="h-7 w-9 cursor-pointer rounded border border-slate-700 bg-slate-900"
              />
            </div>
            <div className="grid grid-cols-2 gap-1.5">
              <select
                value={newIdeology}
                onChange={(e) => setNewIdeology(e.target.value as IdeologyId)}
                className="rounded-lg border border-slate-700 bg-slate-900 px-2 py-1 text-[11px] text-slate-200"
              >
                {(Object.keys(IDEOLOGIES) as IdeologyId[]).map((ik) => (
                  <option key={ik} value={ik}>{IDEOLOGIES[ik].name}</option>
                ))}
              </select>
              <input
                type="text"
                value={newLeader}
                onChange={(e) => setNewLeader(e.target.value)}
                placeholder="Lider Adı"
                className="rounded-lg border border-slate-700 bg-slate-900 px-2 py-1 text-[11px] text-white"
              />
            </div>
            <button
              type="button"
              onClick={handleCreateCustomNation}
              disabled={!newName.trim()}
              className="flex w-full items-center justify-center gap-1 rounded-lg bg-emerald-500/25 py-1.5 text-[11px] font-bold text-emerald-200 hover:bg-emerald-500/40 disabled:opacity-40"
            >
              <Plus className="h-3.5 w-3.5" /> Devleti Oluştur ve Seç
            </button>
          </div>

          {/* Search & List Nations */}
          <div className="relative mt-3">
            <Search className="pointer-events-none absolute left-2.5 top-2 h-3.5 w-3.5 text-slate-500" />
            <input
              type="text"
              value={nationSearch}
              onChange={(e) => setNationSearch(e.target.value)}
              placeholder="Devlet ara..."
              className="w-full rounded-lg border border-slate-800 bg-slate-950 py-1.5 pl-8 pr-2 text-xs text-white"
            />
          </div>

          <div className="mt-2 min-h-0 flex-1 space-y-1 overflow-y-auto pr-1">
            {filteredNations.slice(0, 120).map((n) => (
              <button
                key={n.id}
                type="button"
                onClick={() => {
                  setActiveNationId(n.id);
                  setBrushMode('paint');
                }}
                className={`flex w-full items-center gap-2 rounded-lg border px-2 py-1.5 text-left text-xs transition ${
                  n.id === activeNationId
                    ? 'border-amber-400 bg-amber-400/15 text-amber-100'
                    : 'border-transparent bg-slate-900/60 text-slate-300 hover:bg-slate-800'
                }`}
              >
                <span className="h-3.5 w-3.5 shrink-0 rounded-sm border border-white/30" style={{ backgroundColor: n.color }} />
                <span className="truncate font-semibold">{n.name}</span>
              </button>
            ))}
          </div>
        </div>

        {/* Interactive Paintable World Map Canvas */}
        <div className="relative min-h-0 flex-1 bg-[#061226]">
          <canvas
            ref={canvasRef}
            onMouseDown={(e) => {
              if (e.button === 2 || brushMode === 'pan') {
                dragRef.current = { active: true, sx: e.clientX, sy: e.clientY, cx: camRef.current.x, cy: camRef.current.y };
              } else {
                paintingRef.current = true;
                paintAt(e.clientX, e.clientY);
              }
            }}
            onMouseMove={(e) => {
              if (dragRef.current.active) {
                camRef.current.x = clamp(dragRef.current.cx - (e.clientX - dragRef.current.sx) / camRef.current.zoom, 50, MAP_W - 50);
                camRef.current.y = clamp(dragRef.current.cy - (e.clientY - dragRef.current.sy) / camRef.current.zoom, 50, MAP_H - 50);
                setRenderTick((t) => t + 1);
                return;
              }
              if (paintingRef.current && brushMode === 'paint') {
                paintAt(e.clientX, e.clientY);
              }
              const [wx, wy] = toWorld(e.clientX, e.clientY);
              const hit = hitTestProvince(wx, wy);
              if (hit && !hit.isSea) {
                const owner = nations[provinceOwners[hit.id]]?.name ?? '';
                setHoveredCity(`${hit.nameTr} (${owner})`);
              } else {
                setHoveredCity('');
              }
            }}
            onMouseUp={() => {
              dragRef.current.active = false;
              paintingRef.current = false;
            }}
            onMouseLeave={() => {
              dragRef.current.active = false;
              paintingRef.current = false;
            }}
            onContextMenu={(e) => e.preventDefault()}
            onWheel={(e) => {
              const factor = e.deltaY < 0 ? 1.18 : 0.85;
              camRef.current.zoom = clamp(camRef.current.zoom * factor, 0.2, 6.0);
              setRenderTick((t) => t + 1);
            }}
            className={`block h-full w-full ${brushMode === 'paint' ? 'cursor-crosshair' : 'cursor-grab'}`}
          />

          <div className="pointer-events-none absolute left-3 top-3 rounded-lg border border-slate-700/80 bg-slate-950/85 px-3 py-1.5 text-[11px] text-slate-300 backdrop-blur-sm">
            Sol tık/sürükle: <strong className="text-amber-300">Şehir Boya</strong> • Sağ tık sürükle: <strong className="text-sky-300">Haritayı Kaydır</strong> • Tekerlek: <strong className="text-emerald-300">Yakınlaştır</strong>
            {hoveredCity && <span className="ml-3 font-bold text-white">• {hoveredCity}</span>}
          </div>
        </div>
      </div>
    </div>
  );
};
