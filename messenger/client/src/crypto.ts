import type { MessageData, ProfileData, SignedProfile, StoredMessage, Vault } from './protocol';
let worker: Worker | undefined;
let sequence = 0;
const pending = new Map<
  number,
  { resolve: (result: unknown) => void; reject: (error: Error) => void }
>();
function call<T>(method: string, ...args: unknown[]): Promise<T> {
  if (!worker) {
    worker = new Worker(new URL('./crypto.worker.ts', import.meta.url), { type: 'module' });
    worker.onmessage = ({ data }) => {
      const task = pending.get(data.id);
      pending.delete(data.id);
      if (data.error) task?.reject(new Error(data.error));
      else task?.resolve(data.result);
    };
    worker.onerror = () => {
      lockCrypto();
    };
  }
  const id = ++sequence;
  return new Promise((resolve, reject) => {
    pending.set(id, { resolve: resolve as (result: unknown) => void, reject });
    worker!.postMessage({ id, method, args });
  });
}
export function lockCrypto() {
  worker?.terminate();
  worker = undefined;
  for (const task of pending.values()) task.reject(new Error('Identity locked'));
  pending.clear();
}
export const crypt = {
  importKey: (armored: string, pass: string, secret: string) =>
    call<Vault>('importKey', armored, pass, secret),
  rewrap: (pass: string) => call<string>('rewrap', pass),
  generate: (pass: string) => call<Vault>('generate', pass),
  unlock: (vault: Vault, pass: string) => call<boolean>('unlock', vault, pass),
  sign: (document: string) => call<string>('sign', document),
  profile: (profile: SignedProfile) => call<ProfileData>('profile', profile),
  verifyBackup: (document: string, signature: string, vault: Vault) =>
    call<boolean>('verifyBackup', document, signature, vault),
  encrypt: (data: MessageData, recipient: SignedProfile) =>
    call<string>('encrypt', data, recipient),
  decrypt: (row: StoredMessage, sender: SignedProfile) => call<MessageData>('decrypt', row, sender),
};
