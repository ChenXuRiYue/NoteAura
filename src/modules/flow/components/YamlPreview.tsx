import { useEffect, useRef, useState } from "react";
import { Check, Copy } from "lucide-react";

import { Button } from "@/shared/ui/button";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/shared/ui/tooltip";

async function copyText(value: string) {
  try {
    await navigator.clipboard.writeText(value);
    return true;
  } catch {
    const textarea = document.createElement("textarea");
    textarea.value = value;
    textarea.style.position = "fixed";
    textarea.style.opacity = "0";
    document.body.appendChild(textarea);
    textarea.select();
    const copied = document.execCommand?.("copy") ?? false;
    textarea.remove();
    return copied;
  }
}

export function YamlPreview({ yaml }: { yaml: string }) {
  const [copied, setCopied] = useState(false);
  const resetTimerRef = useRef<number | null>(null);

  useEffect(() => () => {
    if (resetTimerRef.current !== null) window.clearTimeout(resetTimerRef.current);
  }, []);

  const handleCopy = async () => {
    if (!await copyText(yaml)) return;
    setCopied(true);
    if (resetTimerRef.current !== null) window.clearTimeout(resetTimerRef.current);
    resetTimerRef.current = window.setTimeout(() => setCopied(false), 1500);
  };

  return (
    <section aria-label="Flow YAML" className="flex h-full min-h-0 flex-col overflow-hidden bg-background">
      <div className="flex h-9 shrink-0 items-center justify-end border-b px-3">
        <Tooltip>
          <TooltipTrigger asChild>
            <Button type="button" variant="ghost" size="icon" className="size-7 text-muted-foreground" aria-label={copied ? "已复制 YAML" : "复制 YAML"} onClick={() => void handleCopy()}>
              {copied ? <Check className="size-3.5 text-green-600" /> : <Copy className="size-3.5" />}
            </Button>
          </TooltipTrigger>
          <TooltipContent>{copied ? "已复制" : "复制 YAML"}</TooltipContent>
        </Tooltip>
      </div>
      <div className="na-thin-scroll min-h-0 flex-1 overflow-auto py-3">
        <pre className="na-code m-0 w-max min-w-full">
          <code>
            {yaml.split("\n").map((line, index) => (
              <span key={`${index}-${line}`} className="grid min-h-[1.125rem] grid-cols-[3.25rem_minmax(max-content,1fr)]">
                <span aria-hidden="true" className="select-none border-r pr-3 text-right text-muted-foreground/55">{index + 1}</span>
                <span className="whitespace-pre px-4">{line || " "}</span>
              </span>
            ))}
          </code>
        </pre>
      </div>
    </section>
  );
}
