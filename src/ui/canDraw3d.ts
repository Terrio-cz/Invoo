let answer: boolean | undefined;

/**
 * Whether the browser draws 3D fast enough for the sheet: WebGL2 that is not drawn in software. Known at once, so the
 * landing page does not have to load the scene to find out.
 */
export function canDraw3d(): boolean {
  if (answer === undefined) {
    const context = document.createElement('canvas').getContext('webgl2', { failIfMajorPerformanceCaveat: true });
    context?.getExtension('WEBGL_lose_context')?.loseContext();
    answer = Boolean(context);
  }
  return answer;
}
