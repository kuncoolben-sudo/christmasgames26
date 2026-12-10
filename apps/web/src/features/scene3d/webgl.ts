/**
 * True if the browser can create a WebGL context. School PCs with blocked GPU drivers, remote desktops and privacy
 * modes exist, so the projector screen must keep working (with a static illustration) when this is `false`.
 */
export function isWebGLAvailable(doc: Document = document): boolean {
  try {
    const canvas = doc.createElement('canvas');
    const gl = canvas.getContext('webgl2') ?? canvas.getContext('webgl');
    if (!gl) return false;
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return true;
  } catch {
    return false;
  }
}
