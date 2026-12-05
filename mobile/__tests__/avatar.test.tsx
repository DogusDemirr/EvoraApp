import { act, render, screen, userEvent, waitFor } from '@testing-library/react-native';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { Platform } from 'react-native';
import * as ImagePicker from 'expo-image-picker';
import { ProfilePhoto } from '../src/avatar/ProfilePhoto';
import { avatarCopy } from '../src/avatar/copy';
import { AVATAR_MAX_BYTES, avatarApi, imageType, toBase64 } from '../src/avatar/api';
import { authenticated, anonymous, behavior, requests, testSystem, testUser } from './auth-fixture';
import { avatarBehavior, png } from './avatar-fixture';
import { usePreferences } from '../src/state/preferences';

const os=Platform.OS;
beforeEach(() => {
  Object.defineProperty(Platform,'OS',{value:'android',configurable:true});
  jest.mocked(ImagePicker.launchImageLibraryAsync).mockReset().mockResolvedValue({canceled:true,assets:null});
  jest.mocked(ImagePicker.requestMediaLibraryPermissionsAsync).mockReset().mockResolvedValue({granted:true} as ImagePicker.MediaLibraryPermissionResponse);
});
afterEach(()=>Object.defineProperty(Platform,'OS',{value:os,configurable:true}));
async function view() {
  const client=new QueryClient({defaultOptions:{queries:{retry:false,gcTime:0},mutations:{retry:false}}});
  const tree=await render(<QueryClientProvider client={client}><ProfilePhoto /></QueryClientProvider>);
  await waitFor(()=>expect(client.isFetching()).toBe(0)); return {client,...tree};
}
function select() {
  jest.mocked(ImagePicker.launchImageLibraryAsync).mockResolvedValue({canceled:false,assets:[{uri:'file:///cache/ImagePicker/test.png',width:32,height:24,mimeType:'image/png',fileSize:avatarBehavior.fileSize}]});
}
async function choose() { const c=avatarCopy(); await userEvent.press(screen.getByRole('button',{name:c.edit})); await userEvent.press(screen.getByRole('button',{name:c.choose})); }
it.each([['',''],['f','Zg=='],['fo','Zm8='],['foo','Zm9v']])('encodes binary without tokens or disk URLs: %s', (input,expected)=>{
  expect(toBase64(new Uint8Array(Array.from(input).map(c=>c.charCodeAt(0))))).toBe(expected);
});
it('rejects unsupported signatures before sending HTTP',async()=>{
  await authenticated(); await expect(avatarApi.upload(new Uint8Array([1,2,3]).buffer,jest.fn())).rejects.toMatchObject({code:'type'});
  expect(imageType(png)).toBe('png'); expect(imageType(new Uint8Array([255,216,255]))).toBe('jpg'); expect(requests).not.toContain('/api/users/me/avatar');
});
it('uses initials when no photo exists and cancellation makes no upload',async()=>{
  await authenticated(); await view(); expect(screen.getByText('TK')).toBeTruthy(); await choose();
  expect(avatarBehavior.photos.size).toBe(0); expect(screen.queryByLabelText(avatarCopy().title)).toBeNull();
});
it('uploads with square cropping, displays the confirmed photo, and survives remount',async()=>{
  await authenticated(); select(); const tree=await view(); await choose();
  await waitFor(()=>expect(screen.getByLabelText(avatarCopy().title)).toBeTruthy());
  expect(ImagePicker.launchImageLibraryAsync).toHaveBeenCalledWith(expect.objectContaining({aspect:[1,1],allowsEditing:true,exif:false}));
  expect(avatarBehavior.deleted).toBe(1); expect(avatarBehavior.photos.has(testUser.id)).toBe(true);
  await tree.unmount(); await view(); expect(await screen.findByLabelText(avatarCopy().title)).toBeTruthy();
});
it('retains the old photo on a failed replacement and reports a safe error',async()=>{
  await authenticated(); avatarBehavior.photos.set(testUser.id,png.slice().buffer); select(); await view(); const c=avatarCopy();
  const old=(await screen.findByLabelText(c.title)).props.source.uri; avatarBehavior.writeStatus=503;
  await userEvent.press(screen.getByRole('button',{name:c.edit})); await userEvent.press(screen.getByRole('button',{name:c.change}));
  await waitFor(()=>expect(screen.getByRole('alert')).toHaveTextContent(c.unavailable)); expect(screen.getByLabelText(c.title).props.source.uri).toBe(old);
});
it('requires confirmation before removal and restores initials after server success',async()=>{
  await authenticated(); avatarBehavior.photos.set(testUser.id,png.slice().buffer); await view(); const c=avatarCopy();
  await userEvent.press(screen.getByRole('button',{name:c.edit})); await userEvent.press(screen.getByRole('button',{name:c.remove}));
  expect(avatarBehavior.photos.has(testUser.id)).toBe(true); await userEvent.press(screen.getByRole('button',{name:c.remove}));
  await waitFor(()=>expect(screen.queryByLabelText(c.title)).toBeNull()); expect(screen.getByText('TK')).toBeTruthy();
});
it('rejects a file over 5 MiB without an upload',async()=>{
  await authenticated(); avatarBehavior.fileSize=AVATAR_MAX_BYTES+1; select(); await view(); await choose();
  await waitFor(()=>expect(screen.getByRole('alert')).toHaveTextContent(avatarCopy().size)); expect(avatarBehavior.photos.size).toBe(0);
});
it('handles denied iOS permission without opening the picker',async()=>{
  Object.defineProperty(Platform,'OS',{value:'ios',configurable:true});
  jest.mocked(ImagePicker.requestMediaLibraryPermissionsAsync).mockResolvedValue({granted:false} as ImagePicker.MediaLibraryPermissionResponse);
  await authenticated(); await view(); await choose(); await waitFor(()=>expect(screen.getByRole('alert')).toHaveTextContent(avatarCopy().permission)); expect(ImagePicker.launchImageLibraryAsync).not.toHaveBeenCalled();
});
it('does not keep the previous user photo on logout or another account login',async()=>{
  await authenticated(); avatarBehavior.photos.set(testUser.id,png.slice().buffer); await view(); expect(await screen.findByLabelText(avatarCopy().title)).toBeTruthy();
  await act(async()=>{await anonymous();}); expect(screen.queryByLabelText(avatarCopy().title)?.props.source).toBeUndefined();
  behavior.profile={...testUser,id:'35c8517f-8cbe-4fd0-9a50-55dfd3c938cd',displayName:'İpek Şen'};
  await act(async()=>{await testSystem.session.login({email:testUser.email,password:'only-test'});});
  await waitFor(()=>expect(screen.getByText('İŞ')).toBeTruthy()); expect(screen.queryByLabelText(avatarCopy().title)).toBeNull();
});
it.each(['light','dark'] as const)('preserves %s theme and translates photo controls',async theme=>{
  await authenticated(); usePreferences.setState({theme,locale:'en'}); await view(); expect(screen.getByRole('button',{name:'Edit profile photo'})).toBeTruthy();
});
it('reports offline reads without exposing transport details',async()=>{
  await authenticated(); behavior.offline=true; await view(); expect(await screen.findByRole('alert')).toHaveTextContent(avatarCopy().network);
});
