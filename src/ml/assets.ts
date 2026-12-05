/** URL absoluta de un recurso empaquetado (funciona en web y dentro del APK). */
export function assetUrl(path: string): string {
  return new URL(path, document.baseURI).href;
}
