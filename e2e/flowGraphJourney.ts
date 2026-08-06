import { expect, type Page } from "@playwright/test";

type TauriCalls = {
  callsFor: (command: string) => Promise<Array<{
    cmd: string;
    args: Record<string, unknown>;
  }>>;
};

export async function createSavedTwoNodeFlow(page: Page) {
  await page.getByRole("complementary", { name: "Flow 列表" }).getByRole("button", { name: "新建 Flow" }).click();
  await page.getByRole("button", { name: "修改 Flow 名称" }).click();
  await page.getByRole("textbox", { name: "Flow 名称" }).fill("同步笔记数据");
  await page.getByRole("button", { name: "添加节点", exact: true }).click();
  const nodeLibrary = page.getByRole("dialog", { name: "添加节点" });
  await expect(nodeLibrary).toBeVisible();
  await nodeLibrary.getByRole("option", { name: /同步数据中心/ }).click();
  await page.getByRole("button", { name: "添加节点", exact: true }).click();
  await page.getByRole("dialog", { name: "添加节点" }).getByRole("option", { name: /同步数据中心/ }).click();
  await page.getByRole("button", { name: "发布", exact: true }).click();
}

export async function expectFlowGraphOpticallyPlaced(page: Page) {
  const triggerNode = page.getByRole("group", { name: "触发 手动运行" });
  const alignment = await triggerNode.evaluate((element) => {
    const flowCanvas = element.closest('[aria-label="工作流画布"]');
    const canvas = flowCanvas?.getBoundingClientRect();
    const nodes = Array.from(flowCanvas?.querySelectorAll<HTMLElement>(".react-flow__node") ?? [])
      .map((node) => node.getBoundingClientRect());
    if (!canvas || nodes.length === 0) return null;
    const left = Math.min(...nodes.map((node) => node.left));
    const right = Math.max(...nodes.map((node) => node.right));
    const top = Math.min(...nodes.map((node) => node.top));
    const bottom = Math.max(...nodes.map((node) => node.bottom));
    const expectedLeft = canvas.left + 28 + Math.max(0, canvas.width - 56 - (right - left)) * 0.44;
    const expectedTop = canvas.top + 36 + Math.max(0, canvas.height - 108 - (bottom - top)) * 0.32;
    return {
      horizontal: Math.abs(left - expectedLeft),
      vertical: Math.abs(top - expectedTop),
    };
  });
  expect(alignment?.horizontal).toBeLessThanOrEqual(3);
  expect(alignment?.vertical).toBeLessThanOrEqual(3);
}

export async function expectFlowGraphCleanlyLaidOut(page: Page) {
  const canvas = page.getByRole("region", { name: "工作流画布" });
  await expect(canvas.locator(".react-flow__node").first()).toBeVisible();
  await expect.poll(async () => canvas.evaluate((element) => {
    const viewport = element.querySelector<HTMLElement>(".react-flow__viewport");
    const zoom = viewport ? new DOMMatrix(getComputedStyle(viewport).transform).a : 1;
    const nodes = Array.from(element.querySelectorAll<HTMLElement>(".react-flow__node"))
      .filter((node) => node.offsetWidth > 0 && node.offsetHeight > 0)
      .map((node) => ({
        id: node.getAttribute("data-id") ?? node.getAttribute("aria-label") ?? "unknown",
        rect: node.getBoundingClientRect(),
      }));
    const overlaps: string[] = [];
    nodes.forEach((node, index) => {
      nodes.slice(index + 1).forEach((other) => {
        const overlapWidth = Math.min(node.rect.right, other.rect.right) - Math.max(node.rect.left, other.rect.left);
        const overlapHeight = Math.min(node.rect.bottom, other.rect.bottom) - Math.max(node.rect.top, other.rect.top);
        if (overlapWidth > 1 && overlapHeight > 1) overlaps.push(`${node.id}:${other.id}`);
      });
    });
    const invalidPaths = Array.from(element.querySelectorAll<SVGPathElement>(".react-flow__edge-path"))
      .map((path) => path.getAttribute("d") ?? "")
      .filter((path) => !path || /NaN|Infinity|undefined/.test(path));
    const branched = Boolean(element.querySelector(
      '[data-flow-kind="choice"], [data-flow-kind="parallel-split"], [data-flow-kind="branch"]',
    ));
    const centerSpread = branched || nodes.length < 2
      ? 0
      : (Math.max(...nodes.map((node) => node.rect.left + node.rect.width / 2))
        - Math.min(...nodes.map((node) => node.rect.left + node.rect.width / 2))) / Math.max(zoom, 0.01);
    return {
      overlapCount: overlaps.length,
      invalidPathCount: invalidPaths.length,
      serialCentersAligned: branched || centerSpread <= 4,
    };
  })).toEqual({ overlapCount: 0, invalidPathCount: 0, serialCentersAligned: true });
}

export async function editSavedFlowGraph(page: Page, tauri: TauriCalls) {
  await page.getByRole("button", { name: "编辑", exact: true }).click();
  const firstNode = page.getByRole("group", { name: "编辑动作 sync-now" });
  const secondNode = page.getByRole("group", { name: "编辑动作 sync-now-2" });
  const editableEdges = page.locator(".react-flow__edge.selectable");
  await expect(editableEdges).toHaveCount(2);
  const connectionEdge = editableEdges.nth(1);
  const connectionHitArea = connectionEdge.locator(".react-flow__edge-interaction");
  const connectionBounds = await connectionHitArea.boundingBox();
  expect(connectionBounds).not.toBeNull();
  await page.mouse.click(
    connectionBounds!.x + connectionBounds!.width / 2,
    connectionBounds!.y + connectionBounds!.height * 0.2,
  );
  await expect(connectionEdge).toHaveClass(/selected/);
  await page.keyboard.press("Delete");
  await expect(editableEdges).toHaveCount(1);

  const sourceHandle = firstNode.locator(".react-flow__handle.source").first();
  const targetHandle = secondNode.locator(".react-flow__handle.target");
  const sourceBounds = await sourceHandle.boundingBox();
  const targetBounds = await targetHandle.boundingBox();
  expect(sourceBounds).not.toBeNull();
  expect(targetBounds).not.toBeNull();
  await page.mouse.move(sourceBounds!.x + sourceBounds!.width / 2, sourceBounds!.y + sourceBounds!.height / 2);
  await page.mouse.down();
  await page.mouse.move(targetBounds!.x + targetBounds!.width / 2, targetBounds!.y + targetBounds!.height / 2, { steps: 8 });
  await page.mouse.up();
  await expect(editableEdges).toHaveCount(2);

  const beforeMove = await secondNode.boundingBox();
  expect(beforeMove).not.toBeNull();
  const beforeGraphPosition = await secondNode.evaluate((element) => {
    const node = element.closest<HTMLElement>(".react-flow__node");
    const transform = new DOMMatrix(node ? getComputedStyle(node).transform : undefined);
    return { x: transform.e, y: transform.f };
  });
  await page.mouse.move(beforeMove!.x + beforeMove!.width / 2, beforeMove!.y + beforeMove!.height / 2);
  await page.mouse.down();
  await page.mouse.move(beforeMove!.x + beforeMove!.width / 2 + 120, beforeMove!.y + beforeMove!.height / 2 + 48, { steps: 8 });
  await page.mouse.up();
  const afterMove = await secondNode.boundingBox();
  const afterGraphPosition = await secondNode.evaluate((element) => {
    const node = element.closest<HTMLElement>(".react-flow__node");
    const transform = new DOMMatrix(node ? getComputedStyle(node).transform : undefined);
    return { x: transform.e, y: transform.f };
  });
  expect(afterMove!.x - beforeMove!.x).toBeGreaterThan(40);
  expect(afterGraphPosition.x - beforeGraphPosition.x).toBeGreaterThan(80);
  expect(afterGraphPosition.y - beforeGraphPosition.y).toBeGreaterThan(24);
  await page.getByRole("button", { name: "发布", exact: true }).click();
  await expect(page.getByText("预览模式")).toBeVisible();

  const saveCalls = await tauri.callsFor("flow_save");
  const movedLayout = (saveCalls[saveCalls.length - 1]!.args.request as Record<string, any>).graph_layout;
  expect(movedLayout.machines[0].states["sync-now-2"]).toEqual(expect.objectContaining({
    x: expect.any(Number),
    y: expect.any(Number),
  }));
  const buildCalls = await tauri.callsFor("flow_build_draft");
  const movedMachine = (buildCalls[buildCalls.length - 1]!.args.request as Record<string, any>).machine;
  expect(movedMachine.states.find((state: Record<string, any>) => state.id === "sync-now").next).toBe("sync-now-2");
}
