import { useLayoutEffect, useRef, useState } from "react";
import { Check, Plus, RotateCcw } from "lucide-react";
import { places, route, type Place } from "../../plugins/library/frontend/src/places";
import { createLibraryScene, type LibraryScene } from "../../plugins/library/frontend/src/scene";
import { closeViews, createLayer } from "./objects";
import { objects, spots, type Memories, type Token } from "./experience";

const noop = () => {};

export function Garden({ place, token, memories, onVisit }: {
  place?: Place;
  token?: Token;
  memories: Memories;
  onVisit: (place: Place) => void;
}) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const scene = useRef<LibraryScene>(undefined);
  const markers = useRef(new Map<Place, HTMLButtonElement>());
  const layer = useRef<ReturnType<typeof createLayer>>(undefined);
  const visit = useRef(onVisit);
  const [fallback, setFallback] = useState(false);
  const [hover, setHover] = useState("");
  useLayoutEffect(() => { visit.current = onVisit; }, [onVisit]);
  useLayoutEffect(() => {
    const surface = canvas.current!;
    function loseContext() {
      scene.current?.dispose();
      scene.current = undefined;
      setFallback(true);
    }
    try {
      layer.current = createLayer(markers.current);
      scene.current = createLibraryScene(surface, setHover, (id) => visit.current(id), noop, noop, layer.current);
    } catch {
      loseContext();
    }
    surface.addEventListener("webglcontextlost", loseContext);
    return () => {
      surface.removeEventListener("webglcontextlost", loseContext);
      scene.current?.dispose();
      scene.current = undefined;
    };
  }, []);
  useLayoutEffect(() => {
    layer.current?.show(place, token);
    scene.current?.setReading(!!place);
  }, [place, token]);
  useLayoutEffect(() => {
    scene.current?.visit(place ?? "crane", place ? closeViews[place] : undefined);
  }, [place]);

  const Icon = token && objects[token].icon;
  return <div className="study-garden" data-fallback={fallback}>
    <canvas ref={canvas} aria-label="水榭庭院" tabIndex={-1} hidden={fallback} inert={!!place} />
    <div className="vignette" />
    {fallback && <div className="study-fallback" role="status">
      {Icon && <Icon size={42} />}
      <strong>{place ? spots[place].label : "浮灯水榭"}</strong>
      <span>{token ? objects[token].name : "当前为平面模式，仍可放置和回想"}</span>
    </div>}
    <div className="markers" hidden={!!place || fallback}>
      {route.map((id) => <button key={id}
        ref={(el) => { if (el) markers.current.set(id, el); else markers.current.delete(id); }}
        className="spot-marker" data-lit={!!memories[id]} data-hover={hover === places[id].name}
        onClick={() => onVisit(id)} aria-label={places[id].name + (memories[id] ? "，开始回想" : "，放置记忆")}>
        {memories[id] ? <Check size={15} /> : <Plus size={15} />}{places[id].name}
      </button>)}
    </div>
    {!place && !fallback && <button className="study-camera" onClick={() => scene.current?.visit("crane")}>
      <RotateCcw size={15} />回到入口
    </button>}
  </div>;
}
