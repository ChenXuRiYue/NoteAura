import { ArrowRight, ArrowUpRight, Orbit } from "lucide-react";
import { lazy, Suspense, useEffect, useRef, useState } from "react";

import { markReady } from "./host";
import { palaceMaps, type PalaceMap } from "./maps";

const Library = lazy(() => import("./Library"));

export function Palace() {
  const [activeMap, setActiveMap] = useState<PalaceMap | null>(null);
  const [preview, setPreview] = useState<PalaceMap>(palaceMaps[0]);
  const lastMap = useRef<PalaceMap["id"] | null>(null);
  const mapList = useRef<HTMLDivElement>(null);

  useEffect(markReady, []);
  useEffect(() => {
    if (!activeMap && lastMap.current) {
      mapList.current?.querySelector<HTMLButtonElement>(`[data-map="${lastMap.current}"]`)?.focus();
    }
  }, [activeMap]);

  function enter(map: PalaceMap) {
    lastMap.current = map.id;
    setPreview(map);
    setActiveMap(map);
  }

  if (activeMap) {
    return (
      <Suspense fallback={<main className="map-loading" data-view={activeMap.id}><p role="status">正在进入{activeMap.name}…</p></main>}>
        <Library map={activeMap} onChooseMap={() => setActiveMap(null)} />
      </Suspense>
    );
  }

  return (
    <main className="map-picker" aria-labelledby="map-picker-title">
      {palaceMaps.map((map) => (
        <div className="map-backdrop" key={map.id} data-view={map.id} data-active={preview === map} aria-hidden="true" />
      ))}
      <header className="map-picker-header">
        <Orbit size={31} strokeWidth={1.3} aria-hidden="true" />
        <h1 id="map-picker-title">笔记记忆宫殿</h1>
      </header>
      <section className="map-feature">
        <h2>{preview.name}</h2>
        <p>{preview.description}</p>
        <button type="button" onClick={() => enter(preview)}>进入空间 <ArrowRight size={18} aria-hidden="true" /></button>
      </section>
      <div className="map-grid" ref={mapList}>
        {palaceMaps.map((map) => (
          <button type="button" className="map-card" key={map.id} data-map={map.id} data-active={preview === map}
            aria-labelledby={`map-name-${map.id}`} aria-describedby={`map-description-${map.id}`}
            onPointerEnter={() => setPreview(map)} onFocus={() => setPreview(map)} onClick={() => enter(map)}>
            <span className="map-image" data-view={map.id} />
            <span className="map-card-title" id={`map-name-${map.id}`}>{map.name}</span>
            <span className="map-card-description" id={`map-description-${map.id}`}>{map.description}</span>
            <ArrowUpRight size={18} aria-hidden="true" />
          </button>
        ))}
      </div>
    </main>
  );
}
