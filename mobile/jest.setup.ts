jest.mock('react-native-safe-area-context', () => require('react-native-safe-area-context/jest/mock').default);
jest.mock('expo-localization', () => ({ getLocales: jest.fn(() => [{ languageCode: 'tr', languageTag: 'tr-TR' }]) }));
jest.mock('expo-image-picker', () => ({
  launchImageLibraryAsync: jest.fn(async () => ({ canceled: true, assets: null })),
  requestMediaLibraryPermissionsAsync: jest.fn(async () => ({ granted: true })),
}));
jest.mock('expo-file-system', () => {
  const fixture = jest.requireActual('./__tests__/avatar-fixture');
  return { Paths: { cache: { uri: 'file:///cache/' } }, File: class {
    get size() { return fixture.avatarBehavior.fileSize; }
    async arrayBuffer() { return fixture.avatarBehavior.fileBytes.slice().buffer; }
    delete() { fixture.avatarBehavior.deleted++; }
  } };
});
jest.mock('@react-native-community/datetimepicker', () => ({
  __esModule: true,
  default: (props: Record<string, unknown>) => require('react').createElement(require('react-native').View, { ...props, testID: 'native-ios-picker' }),
  DateTimePickerAndroid: { open: jest.fn(), dismiss: jest.fn(async () => true) },
}));
jest.mock('expo-secure-store', () => ({
  WHEN_UNLOCKED_THIS_DEVICE_ONLY: 'device-only',
  getItemAsync: jest.fn(async () => null), setItemAsync: jest.fn(async () => undefined), deleteItemAsync: jest.fn(async () => undefined),
}));
jest.mock('./src/lib/http', () => {
  const { testSystem } = jest.requireActual('./__tests__/auth-fixture');
  return { session: testSystem.session, authApi: testSystem.api, http: testSystem.http };
});
beforeEach(async () => {
  jest.requireActual('./src/state/preferences').usePreferences.setState({ locale: 'tr', languagePreference: null, languageError: false });
  const fixture = jest.requireActual('./__tests__/auth-fixture');
  fixture.resetBehavior(); await fixture.testSystem.session.restore(); await fixture.anonymous();
  jest.requireActual('./src/households/store').useHouseholdStore.getState().reset();
  jest.requireActual('./src/households/invitation').clearInvitation();
});
