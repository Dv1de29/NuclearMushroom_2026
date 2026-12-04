import { createMMKV } from 'react-native-mmkv';
import type { Storage } from 'redux-persist';

/** The app's single on-device key-value store. Reads are synchronous. */
export const storage = createMMKV();

/** redux-persist adapter: redux-persist expects promises, MMKV answers synchronously. */
export const reduxPersistStorage: Storage = {
  setItem: (key: string, value: string) => {
    storage.set(key, value);
    return Promise.resolve(true);
  },
  getItem: (key: string) => Promise.resolve(storage.getString(key) ?? null),
  removeItem: (key: string) => {
    storage.remove(key);
    return Promise.resolve();
  },
};
