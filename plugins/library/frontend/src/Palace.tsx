import { ArrowUpRight } from "lucide-react";
import { lazy, Suspense, useEffect, useRef, useState } from "react";

import { markReady } from "./host";
import { palaceMaps, type PalaceMap } from "./maps";

const Library = lazy(() => import("./Library"));

export function Palace() {
  const [activeMap, setActiveMap] = useState<PalaceMap | null>(null);
  const lastMap = useRef<PalaceMap["id"] | null>(null);
  const mapList = useRef<HTMLDivElement>(null);

  useEffect(markReady, []);
  useEffect(() => {
    if (!activeMap && lastMap.current) {
      mapList.current?.querySelector<HTMLButtonElement>(`[data-map="${lastMap.current}"]`)?.focus();
    }
  }, [activeMap]);

  if (activeMap) {
    return (
      <Suspense fallback={<main className="map-picker"><p className="map-picker-content" role="status">正在进入{activeMap.name}…</p></main>}>
        <Library map={activeMap} onChooseMap={() => setActiveMap(null)} />
      </Suspense>
    );
  }

  return (
    <main className="map-picker" aria-labelledby="map-picker-title">
      <div className="map-picker-content">
        <header className="map-picker-header">
          <h1 id="map-picker-title">笔记记忆宫殿</h1>
          <p>选一张地图，进入你的笔记库。</p>
        </header>
        <div className="map-grid" ref={mapList}>
          {palaceMaps.map((map) => (
            <button type="button" className="map-card" key={map.id} data-map={map.id}
              aria-labelledby={`map-name-${map.id}`} aria-describedby={`map-description-${map.id}`}
              onClick={() => {
                lastMap.current = map.id;
                setActiveMap(map);
              }}>
              <span className="map-image" />
              <span className="map-card-body">
                <span className="map-card-title" id={`map-name-${map.id}`}>{map.name}</span>
                <span className="map-card-description" id={`map-description-${map.id}`}>{map.description}</span>
                <span className="map-card-action" aria-hidden="true"><ArrowUpRight size={18} /></span>
              </span>
            </button>
          ))}
        </div>
      </div>
    </main>
  );
}
