import parserUrl from "app-info-parser/dist/app-info-parser.min.js?url";
import { PACKAGE_RE } from "@/lib/format";

type ParsedApk = { package?: unknown; versionName?: unknown; versionCode?: unknown; icon?: unknown; application?: { icon?: unknown } };
type Parser = { parse(): Promise<ParsedApk>; parser: { getEntry(path: string): Promise<{ toString(encoding: string): string } | undefined> } };
type ParserConstructor = new (file: File) => Parser;
declare global { interface Window { AppInfoParser?: ParserConstructor } }

let loading: Promise<ParserConstructor> | undefined;
function loadParser(): Promise<ParserConstructor> {
  if (window.AppInfoParser) return Promise.resolve(window.AppInfoParser);
  if (!loading) loading = new Promise<ParserConstructor>((resolve, reject) => {
    const script = document.createElement("script");
    script.src = parserUrl;
    script.onload = () => {
      if (window.AppInfoParser) resolve(window.AppInfoParser);
      else { loading = undefined; script.remove(); reject(new Error("APK reader nahi khula. Dobara file chunein.")); }
    };
    script.onerror = () => { loading = undefined; script.remove(); reject(new Error("APK reader nahi khula. Internet check karke dobara chunein.")); };
    document.head.append(script);
  });
  return loading;
}

export function apkFields(info: ParsedApk) {
  const packageName = typeof info.package === "string" ? info.package.trim() : "";
  const versionName = typeof info.versionName === "string" || typeof info.versionName === "number" ? String(info.versionName) : "";
  const versionCode = Number(info.versionCode);
  if (!PACKAGE_RE.test(packageName) || !versionName || versionName.startsWith("resourceId:") || !Number.isSafeInteger(versionCode) || versionCode <= 0) {
    throw new Error("APK ki package/version details nahi padh paye. Details manually bharein ya doosri APK chunein.");
  }
  return { packageName, versionName, versionCode: String(versionCode) };
}

async function rasterIcon(data: unknown): Promise<File | null> {
  if (typeof data !== "string" || !data.startsWith("data:image/") || data.length > 7 * 1024 * 1024) return null;
  try {
    const blob = await (await fetch(data)).blob();
    const bytes = new Uint8Array(await blob.slice(0, 12).arrayBuffer());
    const png = bytes[0] === 137 && bytes[1] === 80 && bytes[2] === 78 && bytes[3] === 71;
    const jpg = bytes[0] === 255 && bytes[1] === 216 && bytes[2] === 255;
    const webp = String.fromCharCode(...bytes.slice(0, 4)) === "RIFF" && String.fromCharCode(...bytes.slice(8, 12)) === "WEBP";
    if ((!png && !jpg && !webp) || blob.size > 5 * 1024 * 1024) return null;
    const url = URL.createObjectURL(blob);
    try {
      await new Promise<void>((resolve, reject) => { const image = new Image(); image.onload = () => resolve(); image.onerror = reject; image.src = url; });
    } finally { URL.revokeObjectURL(url); }
    return new File([blob], `apk-icon.${png ? "png" : jpg ? "jpg" : "webp"}`, { type: png ? "image/png" : jpg ? "image/jpeg" : "image/webp" });
  } catch { return null; }
}

/** Runs only on an owned browser File, never during SSR or before file preparation. */
export async function readApk(file: File) {
  const AppInfoParser = await loadParser();
  const parser = new AppInfoParser(file);
  let info: ParsedApk;
  try { info = await parser.parse(); }
  catch { throw new Error("APK ki details nahi padh paye. Package aur version manually bharein; icon alag se chunein."); }
  const fields = apkFields(info);
  let icon = await rasterIcon(info.icon);
  // Adaptive XML icons often also ship raster alternatives in the same resource entry.
  if (!icon && Array.isArray(info.application?.icon)) {
    const paths = info.application.icon.filter((path): path is string => typeof path === "string" && /\.(png|jpe?g|webp)$/i.test(path)).reverse();
    for (const path of paths) {
      try { const bytes = await parser.parser.getEntry(path); icon = await rasterIcon(bytes ? `data:image/png;base64,${bytes.toString("base64")}` : null); } catch { /* Try the next actual icon variant. */ }
      if (icon) break;
    }
  }
  return { ...fields, icon };
}