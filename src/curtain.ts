const slide = (element: HTMLElement, from: number, duration: number): Animation =>
  element.animate(
    [{ transform: `translateX(${from}%)` }, { transform: "translateX(0%)" }],
    { duration },
  );

export const drawCurtain = (
  canvas: HTMLElement,
  duration: number,
  start: number,
): (() => void) => {
  const frame = document.createElement("div");
  frame.className = "curtain";
  canvas.replaceWith(frame);
  frame.append(canvas);
  const covered = 100 * (1 - start);
  const moves = [slide(frame, -covered, duration), slide(canvas, covered, duration)];
  let open = false;
  const finish = () => {
    if (open) return;
    open = true;
    for (const move of moves) move.cancel();
    if (canvas.parentNode === frame) frame.replaceWith(canvas);
  };
  for (const move of moves) move.onfinish = finish;
  return finish;
};
