import { http, session } from '../lib/http';
import type { AxiosInstance } from 'axios';
import { AuthError } from '../auth/errors';
export const AVATAR_MAX_BYTES = 5 * 1024 * 1024;
export class AvatarError extends Error { constructor(public readonly code: 'permission' | 'size' | 'type' | 'network' | 'unavailable' = 'network') { super('Profile photo operation failed'); } }
export type AvatarPhoto = { uri: string };
export function toBase64(bytes: Uint8Array) {
  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/'; let out = '';
  for (let i=0;i<bytes.length;i+=3) { const a=bytes[i], b=bytes[i+1] ?? 0, c=bytes[i+2] ?? 0;
    out += alphabet[a>>2]+alphabet[((a&3)<<4)|(b>>4)]+(i+1<bytes.length ? alphabet[((b&15)<<2)|(c>>6)] : '=')+(i+2<bytes.length ? alphabet[c&63] : '='); }
  return out;
}
export function imageType(bytes: Uint8Array): 'png' | 'jpg' {
  if ([137,80,78,71,13,10,26,10].every((b,i) => bytes[i]===b)) return 'png';
  if (bytes[0]===255 && bytes[1]===216 && bytes[2]===255) return 'jpg';
  throw new AvatarError('type');
}
export function createAvatarApi(client: AxiosInstance, epoch: () => number) {
  const path = '/api/users/me/avatar';
  function guard(start: number) { if(start!==epoch()) throw new AvatarError(); }
  function failure(error: unknown) { if(error instanceof AvatarError) return error; const status=error instanceof AuthError ? error.status : undefined; return new AvatarError(status===413 ? 'size' : status===415 || status===400 ? 'type' : status===503 ? 'unavailable' : 'network'); }
  return {
    async read(signal?: AbortSignal): Promise<AvatarPhoto | null> {
      const start=epoch();
      try { const r=await client.get<ArrayBuffer>(path,{responseType:'arraybuffer',signal}); guard(start);
        const bytes=new Uint8Array(r.data);
        if(r.status!==200 || String(r.headers['content-type']).split(';')[0] !== 'image/png' || bytes.length>2*1024*1024 || imageType(bytes)!=='png') throw new AvatarError();
        return {uri:'data:image/png;base64,'+toBase64(bytes)};
      } catch(error) { guard(start); if(error instanceof AuthError && error.status===404) return null; throw failure(error); }
    },
    async upload(data: ArrayBuffer, progress: (percent: number) => void, signal?: AbortSignal) {
      if(data.byteLength>AVATAR_MAX_BYTES) throw new AvatarError('size');
      const extension=imageType(new Uint8Array(data)); const start=epoch();
      try { const r=await client.post(path,data,{signal,headers:{'Content-Type':extension==='png'?'image/png':'image/jpeg','X-Avatar-Extension':extension},onUploadProgress:e=>progress(Math.max(0,Math.min(100,Math.round(e.loaded/(e.total||data.byteLength)*100))))}); guard(start); if(r.status!==204) throw new AvatarError(); }
      catch(error) { throw failure(error); }
    },
    async remove() { const start=epoch(); try { const r=await client.delete(path); guard(start); if(r.status!==204) throw new AvatarError(); } catch(error) { throw failure(error); } },
  };
}
export const avatarApi = createAvatarApi(http, () => session.epoch());
