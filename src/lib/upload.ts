/** Detach a selection from Android's temporary file-provider handle immediately. */
export async function prepareUploadFile(file: File): Promise<File> {
  const chunks: ArrayBuffer[] = [];
  const chunkSize = 4 * 1024 * 1024;
  try {
    for (let offset = 0; offset < file.size; offset += chunkSize) {
      chunks.push(await file.slice(offset, offset + chunkSize).arrayBuffer());
    }
    if (!file.size) throw new Error("Empty file");
    return new File(chunks, file.name, { type: file.type, lastModified: file.lastModified });
  } catch {
    throw new Error(`${file.name} padhi nahi ja saki. File phone ke Downloads folder mein save karke dobara chunein.`);
  }
}

export function uploadWithProgress(bucket: string, path: string, file: File, token: string, onProgress: (p: number) => void) {
  return new Promise<void>((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open("POST", `${import.meta.env['VITE_SUPABASE_URL']}/storage/v1/object/${bucket}/${path}`);
    xhr.setRequestHeader("Authorization", `Bearer ${token}`);
    xhr.setRequestHeader("apikey", import.meta.env['VITE_SUPABASE_PUBLISHABLE_KEY']);
    xhr.setRequestHeader("x-upsert", "false");
    xhr.setRequestHeader("Content-Type", file.type || "application/octet-stream");
    xhr.upload.onprogress = (e) => { if (e.lengthComputable && e.total > 0) onProgress(e.loaded / e.total); };
    xhr.onload = () => {
      if (xhr.status >= 200 && xhr.status < 300) resolve();
      else if (xhr.status === 401) reject(new Error("Session khatam, dobara login karein."));
      else if (xhr.status === 413) reject(new Error("File upload ki size limit se badi hai."));
      else reject(new Error(`Upload nahi hua (${xhr.status}). Dobara try karein.`));
    };
    xhr.onerror = () => reject(new Error("Upload ruk gaya. Internet check karein aur file Downloads folder se dobara chunein."));
    xhr.onabort = () => reject(new Error("Upload cancel ho gaya. Dobara try karein."));
    try { xhr.send(file); }
    catch { reject(new Error(`${file.name} padhi nahi ja saki. Downloads folder se dobara chunein.`)); }
  });
}