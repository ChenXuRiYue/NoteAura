import { useState } from "react";
import { BrandIcon } from "../src/shared/components/BrandIcon";
import { NavigationIcon, type NavigationIconName } from "../src/shared/icons/navigation";
import { applyDocumentTheme } from "../src/shared/theme";
import { iconLabels } from "./fixtures/iconLabels";
import "./navigation-icons.css";

function IconGroup({ title, names, small }: { title: string; names: NavigationIconName[]; small?: boolean }) {
  return (
    <section aria-label={title}>
      <div className="icon-preview-column">
        <h2>{title}</h2>
        <span>未选中</span>
        <span>已选中</span>
      </div>
      {names.map((name) => (
        <div className="icon-preview-column" key={name}>
          <span>{small && name === "image" ? "图片" : iconLabels[name]}</span>
          <NavigationIcon name={name} className={small ? "small" : undefined} />
          <NavigationIcon name={name} active className={small ? "small" : undefined} />
        </div>
      ))}
    </section>
  );
}

export function NavigationIconPreview() {
  const query = new URLSearchParams(location.search);
  const [large, setLarge] = useState(query.get("scale") === "2");
  const [extras, setExtras] = useState(query.get("set") === "plugins");
  const [dark, setDark] = useState(document.documentElement.classList.contains("dark"));
  const platform = query.get("platform") === "mac" ? "mac" : "windows";
  return (
    <main className="icon-preview" data-large={large}>
      <div>
        <header>
          <BrandIcon />
          <h1>侧栏图标</h1>
          <div role="group" aria-label="图标分组">
            <button aria-pressed={!extras} onClick={() => setExtras(false)}>两级导航</button>
            <button aria-pressed={extras} onClick={() => setExtras(true)}>分类与扩展</button>
          </div>
          <div role="group" aria-label="显示尺寸">
            <button aria-pressed={!large} onClick={() => setLarge(false)}>原尺寸</button>
            <button aria-pressed={large} onClick={() => setLarge(true)}>2 倍</button>
          </div>
          <button onClick={() => { setDark(!dark); applyDocumentTheme(!dark); }}>{dark ? "浅色模式" : "深色模式"}</button>
          <a href={`?platform=${platform}&theme=${dark ? "dark" : "light"}`}>查看工作台</a>
        </header>
        {extras ? <>
          <IconGroup title="附件分类" names={["inbox", "image", "audio", "link", "orphan"]} small />
          <IconGroup title="扩展" names={["package", "bot", "chart", "code", "database", "search", "shield", "terminal", "wand", "workflow"]} />
        </> : <>
          <IconGroup title="主导航" names={["book", "attachment", "send", "palace", "plugins", "settings", "more"]} />
          <IconGroup title="二级导航" names={["changes", "history", "scan", "globe", "image", "upload", "tasks", "archive", "confirm"]} />
        </>}
      </div>
    </main>
  );
}
