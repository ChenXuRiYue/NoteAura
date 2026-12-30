import { useEffect, useRef, useState } from "react";
import { ArrowRight, BookOpen, Check, ChevronRight, Eye, Lightbulb, MapPin, Pencil, Trash2, X } from "lucide-react";
import { places, route, type Place } from "../../plugins/library/frontend/src/places";
import { Garden } from "./Garden";
import { ChooseNote, Compose } from "./Compose";
import { cueDetail, notes, objects, readStudy, spots, suggest, writeStudy, type Memories, type Memory } from "./experience";

type Result = "独立想起" | "看过物件" | "看过联想" | "再走一次";
type Scores = Partial<Record<Place, Result>>;
type Step =
  | { mode: "home" }
  | { mode: "choose"; place: Place; previous?: Memory }
  | { mode: "compose"; place: Place; draft: Memory }
  | { mode: "saved" | "remove"; place: Place }
  | { mode: "recall"; place: Place; trail: Place[]; level: number; open: boolean; scores: Scores; thought: string }
  | { mode: "finish"; place: Place; scores: Scores };

function Source({ memory }: { memory: Memory }) {
  const note = notes.find(({ path }) => path === memory.path)!;
  const [before, after] = note.content.split(memory.quote);
  return <details className="study-source">
    <summary><BookOpen size={16} />查看原文 · {note.title}</summary>
    <div>{before}<mark>{memory.quote}</mark>{after}</div>
  </details>;
}

export function PalaceStudy() {
  const [{ entries, temporary }, setStudy] = useState(readStudy);
  const [step, setStep] = useState<Step>({ mode: "home" });
  const panel = useRef<HTMLElement>(null);
  const gardenButton = useRef<HTMLButtonElement>(null);
  const place = step.mode === "home" ? undefined : step.place;
  const memory = place && entries[place];
  const filled = route.filter((id) => entries[id]);
  const vacant = route.find((id) => !entries[id]);
  const atHome = step.mode === "home";
  const reveal = step.mode === "saved" || step.mode === "remove"
    || (step.mode === "recall" && (step.open || step.level > 0));
  const token = step.mode === "compose" ? step.draft.token : reveal ? memory?.token : undefined;
  function persist(next: Memories) {
    setStudy({ entries: next, temporary: !writeStudy(next) });
  }
  function home() {
    setStep({ mode: "home" });
    requestAnimationFrame(() => gardenButton.current?.focus({ preventScroll: true }));
  }
  function recall(trail: Place[], scores: Scores = {}) {
    setStep({ mode: "recall", place: trail[0], level: 0, open: false, trail, scores, thought: "" });
  }
  function visit(id: Place) {
    if (entries[id]) recall([id]);
    else setStep({ mode: "choose", place: id });
  }

  useEffect(() => {
    const current = panel.current;
    if (!current) return;
    current.scrollTop = 0;
    current.focus({ preventScroll: true });
  }, [step.mode, place, step.mode === "recall" && step.open]);

  function renderPanel() {
    if (step.mode === "home") return null;
    const { place } = step;
    const item = entries[place]!;
    if (step.mode === "choose") return <ChooseNote onChoose={(note) =>
      setStep({ mode: "compose", place, draft: step.previous?.path === note.path
        ? step.previous : suggest(place, note.path, note.excerpts[0]) })} />;
    if (step.mode === "compose") return <Compose place={place} draft={step.draft} original={item}
      change={(draft) => setStep({ ...step, draft })} back={() => setStep({ mode: "choose", place, previous: step.draft })}
      save={() => {
        persist({ ...entries, [place]: { ...step.draft, cue: step.draft.cue.trim() } });
        setStep({ mode: "saved", place });
      }} />;
    if (step.mode === "saved") return <>
      <div className="study-kicker"><Check size={15} />已放在{spots[place].at}</div>
      <h2>看一眼，想象这个画面</h2>
      <blockquote>{item.cue}</blockquote>
      <p>{cueDetail(place, item)}</p>
      <div className="study-answer">{item.quote.replaceAll("\n- ", " · ")}</div>
      <div className="study-actions">
        <button className="primary" onClick={() => recall([place])}>合上试一遍<ArrowRight size={17} /></button>
      </div>
      {vacant && <button className="study-link center" onClick={() => visit(vacant)}>继续去{places[vacant].name}放置<ChevronRight size={15} /></button>}
    </>;
    if (step.mode === "remove") return <>
      <h2>从{places[place].name}移走这段记忆？</h2>
      <blockquote>{item.cue}</blockquote>
      <p>这个地点会重新空出来，示例笔记不变。</p>
      <div className="study-actions">
        <button className="secondary" onClick={() => setStep({ mode: "saved", place })}>保留</button>
        <button className="primary" onClick={() => {
          const next = { ...entries };
          delete next[place];
          persist(next);
          home();
        }}>确认移走</button>
      </div>
    </>;
    if (step.mode === "finish") {
      const reviewed = route.filter((id) => step.scores[id]);
      const repeat = reviewed.filter((id) => step.scores[id] !== "独立想起");
      return <>
        <h2>这一趟走完了</h2>
        <p>{repeat.length ? "哪一处想不起来？可以换个更容易记住的画面，再试一遍。" : "下次回来，先看地点，试试看还记得多少。"}</p>
        <div className="study-notes">
          {reviewed.map((id) => <div className="study-result" key={id}>
            <button onClick={() => visit(id)}>
              <strong>{places[id].name}</strong><span>{step.scores[id]}</span><ChevronRight size={16} />
            </button>
            {repeat.includes(id) && <button className="study-link" aria-label={"修改" + places[id].name + "的联想"}
              onClick={() => setStep({ mode: "compose", place: id, draft: entries[id]! })}><Pencil size={14} />改联想</button>}
          </div>)}
        </div>
        <div className="study-actions">
          {repeat.length ? <button className="primary" onClick={() => recall(repeat)}>重走需要练习的 {repeat.length} 处</button>
            : <button className="primary" onClick={home}>完成回想</button>}
        </div>
        {vacant && <button className="study-link center" onClick={() => visit(vacant)}>到{places[vacant].name}放一条新的记忆<ChevronRight size={15} /></button>}
      </>;
    }
    if (step.mode !== "recall") return null;
    const { open, level, trail, scores } = step;
    function mark(remembered: boolean) {
      const result: Result = !remembered ? "再走一次" : level === 2 ? "看过联想" : level === 1 ? "看过物件" : "独立想起";
      const next = { ...scores, [place]: result };
      if (trail.length === 1) setStep({ mode: "finish", place, scores: next });
      else recall(trail.slice(1), next);
    }
    const Icon = objects[item.token].icon;
    const count = Object.keys(scores).length;
    return <>
      <div className="study-kicker">回想 · {count + 1} / {trail.length + count}</div>
      {open ? <>
        <h2>和你想的一样吗？</h2>
        {step.thought.trim() && <div className="study-thought"><small>刚才想到的</small>{step.thought}</div>}
        <div className="study-answer">{item.quote.replaceAll("\n- ", " · ")}</div>
        <Source memory={item} />
        <blockquote>{item.cue}</blockquote>
        <div className="study-actions">
          <button className="secondary" onClick={() => mark(false)}>没想起来</button>
          <button className="primary" onClick={() => mark(true)}><Check size={16} />想起了</button>
        </div>
        <div className="study-tools">
          <button className="study-link" onClick={() => setStep({ mode: "compose", place, draft: item })}><Pencil size={14} />修改联想</button>
          <button className="study-link" onClick={() => setStep({ mode: "remove", place })}><Trash2 size={14} />移走记忆</button>
        </div>
      </> : <>
        <h2>看到{places[place].name}，你想起了什么？</h2>
        <p>先在心里说一遍。想不起来时，看看当时放在这里的物件。</p>
        <textarea className="study-draft" aria-label="回想关键词" placeholder="也可以写几个关键词，核对后不保存"
          rows={2} maxLength={120} value={step.thought} onChange={(e) => setStep({ ...step, thought: e.currentTarget.value })} />
        {level >= 1 && <div className="study-object-hint" role="status"><Icon size={23} />{objects[item.token].name}</div>}
        {level === 2 && <blockquote>{item.cue}</blockquote>}
        <div className="study-actions">
          {level < 2 && <button className="secondary" onClick={() => setStep({ ...step, level: level + 1 })}>
            <Lightbulb size={16} />{level === 0 ? "看物件" : "看联想"}
          </button>}
          <button className="primary" onClick={() => setStep({ ...step, open: true })}><Eye size={16} />核对原文</button>
        </div>
      </>}
    </>;
  }

  return <main className="palace-study" data-home={atHome} onKeyDown={(e) => {
    if (e.key === "Escape" && !atHome && !e.nativeEvent.isComposing) home();
  }}>
    <section className="study-stage" aria-label="浮灯水榭">
      <Garden place={place} token={token} memories={entries} onVisit={visit} />
      <header>
        <span className="study-brand"><MapPin size={19} />浮灯水榭</span>
        <span>示例笔记</span>
      </header>
      {atHome ? <div className="study-welcome">
        <div className="study-intro">
          <span>已放置 {filled.length} / {route.length}</span>
          <h1>{filled.length ? "再走一遍，试着回想" : "选一个地点，放下第一条记忆"}</h1>
          <p>{filled.length ? "先看地点，想不起来再看提示。" : "点纸鹤、银杏或宫灯，把笔记里的一句话留在这里。"}</p>
          <button className="primary" ref={gardenButton} onClick={() => filled.length ? recall(filled) : visit("crane")}>
            {filled.length ? "沿路回想" : "从纸鹤开始"}<ArrowRight size={17} />
          </button>
        </div>
        <nav aria-label="庭院路线">
          {route.map((id, i) => <button key={id} onClick={() => visit(id)}>
            <span>0{i + 1}</span><strong>{places[id].name}</strong>
            <small>{entries[id] ? "回想" : "放置"}</small>
          </button>)}
        </nav>
      </div> : null}
    </section>
    {place && <aside className="study-panel" ref={panel} tabIndex={-1} aria-label={spots[place].label}>
      <div className="study-panel-head">
        <span><MapPin size={16} />{spots[place].label}</span>
        <button aria-label="回到庭院" onClick={home}><X size={17} /></button>
      </div>
      {temporary && <p className="study-warning" role="status">浏览器存储不可用，这次放置仅在本页保留。</p>}
      {renderPanel()}
    </aside>}
  </main>;
}
