import { AxiosError, type InternalAxiosRequestConfig } from 'axios';
// Synthetic signature bytes for the transport boundary mock. Actual decoding is
// exercised with real PNG/JPEG pixels in the backend SQL/codec tests.
export const png = new Uint8Array([137,80,78,71,13,10,26,10,0]);
export const avatarBehavior = { fileBytes: png, fileSize: png.length, deleted: 0, writeStatus: 204, photos: new Map<string, ArrayBuffer>() };
export function resetAvatar() { avatarBehavior.fileBytes=png; avatarBehavior.fileSize=png.length; avatarBehavior.deleted=0; avatarBehavior.writeStatus=204; avatarBehavior.photos.clear(); }
export async function avatarResponse(config: InternalAxiosRequestConfig, user: string) {
  let status=204; let data: unknown; const headers: Record<string,string>={};
  if(config.method==='get') { status=avatarBehavior.photos.has(user)?200:404; data=avatarBehavior.photos.get(user); headers['content-type']='image/png'; }
  else if(config.method==='post') { status=avatarBehavior.writeStatus; if(status===204) avatarBehavior.photos.set(user,png.slice().buffer); }
  else if(config.method==='delete') { status=avatarBehavior.writeStatus; if(status===204) avatarBehavior.photos.delete(user); }
  const response={config,status,statusText:'',data,headers};
  if(status>=400) throw new AxiosError('synthetic avatar failure','ERR_BAD_RESPONSE',config,undefined,response);
  return response;
}
