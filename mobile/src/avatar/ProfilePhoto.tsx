import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Image, Platform, Pressable, View } from 'react-native';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import * as ImagePicker from 'expo-image-picker';
import { File, Paths } from 'expo-file-system';
import { useAuthStore } from '../auth/store';
import { session } from '../lib/http';
import { EvoraAvatar, EvoraButton, EvoraModal, EvoraText } from '../components/ui';
import { useAppTheme } from '../theme/useAppTheme';
import { useLocale } from '../i18n/runtime';
import { AVATAR_MAX_BYTES, AvatarError, avatarApi } from './api';
import { avatarCopy } from './copy';

export function ProfilePhoto() {
  const identity=useAuthStore(s=>s.user?.id); const epoch=session.epoch();
  return <OwnedProfilePhoto key={`${identity ?? 'anonymous'}:${epoch}`} />;
}
function OwnedProfilePhoto() {
  const locale=useLocale(); const c=avatarCopy(); const {colors}=useAppTheme(); const client=useQueryClient();
  const user=useAuthStore(s=>s.status==='authenticated'?s.user:null); const epoch=session.epoch(); const key=['avatar',user?.id,epoch];
  const photo=useQuery({queryKey:key,enabled:!!user,queryFn:({signal})=>avatarApi.read(signal),retry:false,gcTime:0,staleTime:30_000});
  const [menu,setMenu]=useState(false),[confirm,setConfirm]=useState(false),[busy,setBusy]=useState<'upload'|'remove'|null>(null),[progress,setProgress]=useState(0),[error,setError]=useState<AvatarError|null>(null),[failedUri,setFailedUri]=useState<string|null>(null);
  const mounted=useRef(true), working=useRef(false), upload=useRef<AbortController|null>(null);
  useEffect(()=>{mounted.current=true;return()=>{mounted.current=false;upload.current?.abort();};},[user?.id,epoch]);
  const active=()=>mounted.current && useAuthStore.getState().user?.id===user?.id && session.epoch()===epoch;
  const uri=user && photo.data?.uri!==failedUri ? photo.data?.uri : undefined;
  const parts=user?.displayName.trim().split(/\s+/) ?? []; const initials=[parts[0],parts.length>1?parts.at(-1):undefined].filter(Boolean).map(x=>Array.from(x!)[0]).join('').toLocaleUpperCase(locale==='tr'?'tr-TR':'en-US') || '?';
  async function choose() {
    if(working.current || !user) return; working.current=true; setMenu(false); setError(null); let ownedUri: string|undefined;
    try {
      if(Platform.OS==='ios') { const permission=await ImagePicker.requestMediaLibraryPermissionsAsync(); if(!permission.granted) throw new AvatarError('permission'); }
      const selected=await ImagePicker.launchImageLibraryAsync({mediaTypes:['images'],allowsEditing:true,aspect:[1,1],quality:0.85,exif:false});
      if(!active() || selected.canceled) return;
      const asset=selected.assets[0]; ownedUri=asset.uri;
      if(asset.mimeType && !['image/png','image/jpeg'].includes(asset.mimeType)) throw new AvatarError('type');
      const file=new File(asset.uri); if((asset.fileSize ?? file.size)>AVATAR_MAX_BYTES || file.size>AVATAR_MAX_BYTES) throw new AvatarError('size');
      const content=await file.arrayBuffer(); if(!active()) return;
      setBusy('upload'); setProgress(0);
      upload.current=new AbortController();
      await avatarApi.upload(content,p=>{if(active())setProgress(p);},upload.current.signal); if(!active()) return;
      const result=await avatarApi.read(upload.current.signal); if(!active()) return; if(!result) throw new AvatarError();
      client.setQueryData(key,result); setFailedUri(null);
    } catch(e) { if(active()) setError(e instanceof AvatarError?e:new AvatarError()); }
    finally { if(ownedUri?.startsWith(Paths.cache.uri+'ImagePicker/')) { try { new File(ownedUri).delete(); } catch { /* OS may already have cleaned its picker cache. */ } } working.current=false; if(active())setBusy(null); }
  }
  async function remove() {
    if(working.current || !user) return; working.current=true; setConfirm(false);setMenu(false);setBusy('remove');setError(null);
    try { await avatarApi.remove(); if(active()){client.setQueryData(key,null);setFailedUri(null);} }
    catch(e){if(active())setError(e instanceof AvatarError?e:new AvatarError());}
    finally {working.current=false;if(active())setBusy(null);}
  }
  return <View style={{gap:8,maxWidth:260}}>
    <Pressable accessibilityRole="button" accessibilityLabel={c.edit} accessibilityState={{disabled:!!busy,busy:!!busy}} disabled={!!busy || !user} onPress={()=>setMenu(true)} style={{alignSelf:'flex-start',minWidth:64,minHeight:64}}>
      {uri ? <Image accessibilityLabel={c.title} source={{uri}} onError={()=>setFailedUri(uri)} style={{width:64,height:64,borderRadius:32,backgroundColor:colors.raised}} /> : <EvoraAvatar name={user?.displayName ?? c.title} initials={initials} size={64} />}
      {busy ? <ActivityIndicator color={colors.accent} style={{position:'absolute',inset:0}} /> : null}
    </Pressable>
    {busy ? <View accessibilityRole="progressbar" accessibilityLabel={busy==='upload'?c.uploading:c.removing} accessibilityValue={busy==='upload'?{min:0,max:100,now:progress}:undefined}><EvoraText accessibilityLiveRegion="polite" variant="caption">{busy==='upload'?`${c.uploading} · ${progress}%`:c.removing}</EvoraText></View> : null}
    {error || photo.isError ? <><EvoraText accessibilityRole="alert" variant="caption">{c[(error ?? (photo.error instanceof AvatarError?photo.error:new AvatarError())).code]}</EvoraText><EvoraButton label={c.retry} variant="ghost" onPress={()=>{setError(null);void photo.refetch();}} /></> : null}
    <EvoraModal visible={menu} title={c.title} closeLabel={c.cancel} onClose={()=>setMenu(false)}><EvoraText>{c.note}</EvoraText><EvoraButton label={photo.data?c.change:c.choose} onPress={()=>{void choose();}} />{photo.data?<EvoraButton label={c.remove} variant="danger" onPress={()=>{setMenu(false);setConfirm(true);}} />:null}</EvoraModal>
    <EvoraModal visible={confirm} title={c.confirm} closeLabel={c.cancel} onClose={()=>setConfirm(false)}><EvoraButton label={c.remove} variant="danger" onPress={()=>{void remove();}} /></EvoraModal>
  </View>;
}
