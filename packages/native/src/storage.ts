import { Platform } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as SecureStore from 'expo-secure-store';

export const prefs = {
  get: (key: string) => AsyncStorage.getItem(`ft.${key}`).catch(() => null),
  set: (key: string, value: string) => AsyncStorage.setItem(`ft.${key}`, value).catch(() => {}),
};

/** Tokeni ruhet te Keychain/Keystore. Në web, që përdoret vetëm për prova, te localStorage. */
export const secrets = {
  get: (key: string) => (Platform.OS === 'web' ? prefs.get(key) : SecureStore.getItemAsync(`ft.${key}`).catch(() => null)),
  set: (key: string, value: string | null): Promise<void> => {
    if (Platform.OS === 'web') return value === null ? AsyncStorage.removeItem(`ft.${key}`) : prefs.set(key, value);
    return value === null ? SecureStore.deleteItemAsync(`ft.${key}`) : SecureStore.setItemAsync(`ft.${key}`, value);
  },
};
