import axios from 'axios';
import { AVATAR_MAX_BYTES, avatarApi, createAvatarApi } from '../src/avatar/api';
import { authenticated, anonymous, behavior, requests, testSystem, testUser } from './auth-fixture';
import { avatarBehavior, png } from './avatar-fixture';

it('sends binary photo bytes with explicit type, never a signed URL or token in the URI',async()=>{
  let observed: unknown; let address: string|undefined; let extension: unknown; let mime: unknown;
  const http=axios.create({adapter:async config=>{observed=config.data;address=config.url;extension=config.headers.get('X-Avatar-Extension');mime=config.headers.get('Content-Type');return {config,status:204,statusText:'',headers:{},data:null};}});
  await createAvatarApi(http,()=>0).upload(png.slice().buffer,jest.fn());
  expect(observed).toBeInstanceOf(ArrayBuffer); expect(address).toBe('/api/users/me/avatar'); expect(extension).toBe('png'); expect(mime).toBe('image/png');
});
it('rejects a delayed photo response after the session generation changes',async()=>{
  let generation=0; let release: (()=>void)|undefined; const gate=new Promise<void>(resolve=>{release=resolve;});
  const http=axios.create({adapter:async config=>{await gate;return {config,status:200,statusText:'',headers:{'content-type':'image/png'},data:png.slice().buffer};}});
  const request=createAvatarApi(http,()=>generation).read();
  const assertion=expect(request).rejects.toMatchObject({code:'network'}); generation++; release!(); await assertion;
});
it('rejects a delayed upload acknowledgement after logout',async()=>{
  let generation=0; let release: (()=>void)|undefined; const gate=new Promise<void>(resolve=>{release=resolve;});
  const http=axios.create({adapter:async config=>{await gate;return {config,status:204,statusText:'',headers:{},data:null};}});
  const request=createAvatarApi(http,()=>generation).upload(png.slice().buffer,jest.fn());
  const assertion=expect(request).rejects.toMatchObject({code:'network'}); generation++; release!(); await assertion;
});
it('enforces the 5 MiB client limit before transport',async()=>{
  const send=jest.fn(); const http=axios.create({adapter:send});
  await expect(createAvatarApi(http,()=>0).upload(new ArrayBuffer(AVATAR_MAX_BYTES+1),jest.fn())).rejects.toMatchObject({code:'size'}); expect(send).not.toHaveBeenCalled();
});
it('loads the persisted photo after a later login but never loads another account photo',async()=>{
  await authenticated();
  avatarBehavior.photos.set(testUser.id,png.slice().buffer); const first=await avatarApi.read(); expect(first?.uri).toMatch(/^data:image\/png;base64,/);
  await anonymous(); await authenticated(); expect(await avatarApi.read()).toEqual(first);
  await anonymous(); behavior.profile={...testUser,id:'c37302bf-6393-4dfe-bf98-86b94a48f74a'};
  await testSystem.session.login({email:testUser.email,password:'only-test'}); expect(await avatarApi.read()).toBeNull();
  expect(requests.filter(x=>x.includes('avatar')).every(x=>x==='/api/users/me/avatar')).toBe(true);
});
it('rejects a non-PNG download and does not convert arbitrary server content to an image',async()=>{
  const http=axios.create({adapter:async config=>({config,status:200,statusText:'',headers:{'content-type':'text/html'},data:new Uint8Array([60,104,49,62]).buffer})});
  await expect(createAvatarApi(http,()=>0).read()).rejects.toMatchObject({code:'network'});
});
