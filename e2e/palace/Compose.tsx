import { ArrowLeft, ArrowRight, Check, ChevronRight, RotateCcw } from "lucide-react";
import { useRef, useState } from "react";
import { type Place } from "../../plugins/library/frontend/src/places";
import { notes, objects, spots, suggest, tokens, type Memory } from "./experience";

export function ChooseNote({ onChoose }: { onChoose: (note: typeof notes[number]) => void }) {
  return <>
    <h2>想在这里记住什么？</h2>
    <p>选一篇示例笔记，再挑一句话。原文会留在笔记里。</p>
    <div className="study-notes">
      {notes.map((note) => {
        const first = note.excerpts[0];
        const Icon = objects[first.token].icon;
        return <button key={note.path} onClick={() => onChoose(note)}>
          <span className="study-note-icon"><Icon size={20} /></span>
          <span><strong>{note.title}</strong><small>{first.quote.replaceAll("\n- ", " · ")}</small></span>
          <ChevronRight size={16} />
        </button>;
      })}
    </div>
  </>;
}

export function Compose({ place, draft, original, change, save, back }: {
  place: Place;
  draft: Memory;
  original?: Memory;
  change: (next: Memory) => void;
  save: () => void;
  back: () => void;
}) {
  const [confirm, setConfirm] = useState(false);
  const drafts = useRef(new Map<string, Memory>());
  const note = notes.find(({ path }) => path === draft.path)!;
  const current = note.excerpts.find(({ quote }) => quote === draft.quote)!;
  const placeholder = spots[place].action + objects[draft.token].name + "，接着发生了什么？";
  const replacing = original && (original.path !== draft.path || original.quote !== draft.quote);
  if (confirm && original) return <>
    <h2>替换这里的记忆？</h2>
    <p>这里只保留一段记忆，笔记原文不受影响。</p>
    <h3>原来的内容</h3><blockquote>{original.quote}</blockquote>
    <h3>换成</h3><blockquote>{draft.quote}</blockquote>
    <div className="study-actions">
      <button className="secondary" onClick={() => setConfirm(false)}>返回</button>
      <button className="primary" onClick={save}>确认替换</button>
    </div>
  </>;
  return <>
    <button className="study-link" onClick={back}><ArrowLeft size={14} />换一篇</button>
    <h2>{note.title}</h2>
    <h3>选一句想记住的话</h3>
    <div className="study-quotes">
      {note.excerpts.map((excerpt) => <button key={excerpt.quote} aria-pressed={excerpt === current}
        onClick={() => {
          if (excerpt === current) return;
          drafts.current.set(draft.quote, draft);
          change(drafts.current.get(excerpt.quote) ?? suggest(place, draft.path, excerpt));
        }}>
        <span>{excerpt.quote.replaceAll("\n- ", " · ")}</span>
        {excerpt === current && <Check size={16} />}
      </button>)}
    </div>
    <h3>给它配个物件</h3>
    <div className="study-tokens">
      {tokens.map((token) => {
        const { icon: Icon, name } = objects[token];
        return <button key={token} aria-pressed={draft.token === token} onClick={() => {
          if (token === draft.token) return;
          const usingExample = draft.cue === suggest(place, draft.path, current, draft.token).cue;
          change(usingExample ? suggest(place, draft.path, current, token) : { ...draft, token });
        }}><Icon size={19} />{name}</button>;
      })}
    </div>
    <div className="study-line">
      <h3><label htmlFor="study-cue">想象一个能提醒你的画面</label></h3>
      <button className="study-link" onClick={() => change(suggest(place, draft.path, current, draft.token))}><RotateCcw size={13} />示例</button>
    </div>
    <textarea id="study-cue" rows={3} maxLength={96} value={draft.cue} placeholder={placeholder}
      onChange={(e) => change({ ...draft, cue: e.currentTarget.value })} />
    <div className="study-actions study-save">
      <button className="primary" disabled={!draft.cue.trim()} onClick={() => replacing ? setConfirm(true) : save()}>
        {replacing ? "替换这里的记忆" : original ? "保存修改" : "放在" + spots[place].at}<ArrowRight size={17} />
      </button>
    </div>
    <small>联想句可改写，仅在本浏览器保存。</small>
  </>;
}
