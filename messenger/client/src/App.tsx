import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import type { FormEvent, ReactNode } from 'react';
import { Socket } from 'phoenix';
import {
  ArrowDownToLine,
  ArrowLeft,
  ArrowUpRight,
  Check,
  UserRound,
  MessageCircle,
  QrCode,
  Copy,
  Upload,
  LogOut,
  SquarePen,
  ShieldOff,
  ShieldCheck,
  Search,
  Send,
  ChevronDown,
  Camera,
  X,
  Zap,
} from 'lucide-react';
import { Identicon } from './Identicon';
import { QRCodeCanvas } from 'qrcode.react';
import { contactLink, contactTarget, profileMatchesSearch } from './contacts';
import { api, setToken } from './api';
import { crypt, lockCrypto } from './crypto';
import * as store from './storage';
import * as grid from './gridlink';
import type { GridPolicy, InitMessage, Session as GridSession } from './gridlink';
import { canonical, conversationId, parseProfile, sha256, validateSyncPage } from './protocol';
import type {
  Contact,
  MessageData,
  OpenMessage,
  ProfileData,
  SignedProfile,
  Vault,
} from './protocol';
import './App.css';

const dataOf = (p: SignedProfile) => parseProfile(p.document, p.fingerprint);

type GridView =
  | { kind: 'system'; text: string }
  | { kind: 'data'; body: string; session: GridSession }
  | { kind: 'locked'; text: string };
// Grid Link bodies are sealed inside the 8000-character signed body, so plaintext gets less room.
const gridBodyLimit = 5600;
function describeLink(session: GridSession) {
  if (session.status === 'pending') return 'Grid Link requested, waiting for the answer';
  if (session.status === 'down') return 'Grid Link DOWN: not enough independent key families';
  const names = session.families.map((f) => grid.familyLabel[f]).join(' + ');
  return `Grid Link ${session.status.toUpperCase()}: ${names} · key ${session.keyFingerprint}`;
}
function GridBody({ view, body }: { view?: GridView; body: string }) {
  if (!view) return <p>{body}</p>;
  if (view.kind === 'locked') return <p className="grid-locked">{view.text}</p>;
  if (view.kind === 'system') return <p>{view.text}</p>;
  return (
    <>
      <p>{view.body}</p>
      <small className={`grid-badge status-${view.session.status}`}>
        <Zap size={10} /> {view.session.families.map((f) => grid.familyLabel[f]).join(' + ')}
      </small>
    </>
  );
}
function shortFingerprint(fingerprint: string) {
  return `${fingerprint.slice(0, 8)}…${fingerprint.slice(-8)}`.toLowerCase();
}
function contactNames(profile: SignedProfile) {
  const { displayName, username } = dataOf(profile);
  if (!username) return { name: shortFingerprint(profile.fingerprint), detail: displayName };
  return { name: displayName || '@' + username, detail: displayName ? '@' + username : null };
}
const newSecret = () =>
  Array.from(crypto.getRandomValues(new Uint8Array(32)), (b) =>
    b.toString(16).padStart(2, '0'),
  ).join('');
function Avatar({ profile, large = false }: { profile: SignedProfile; large?: boolean }) {
  const avatar = dataOf(profile).avatar;
  return (
    <span className={`avatar ${large ? 'large' : ''}`}>
      {avatar ? <img src={avatar} alt="" /> : <Identicon fingerprint={profile.fingerprint} />}
    </span>
  );
}
function ContactPublicKey({ profile }: { profile: SignedProfile }) {
  const [copyState, setCopyState] = useState<'ready' | 'copied' | 'failed'>('ready');
  async function copy() {
    try {
      await navigator.clipboard.writeText(profile.public_key);
      setCopyState('copied');
    } catch {
      setCopyState('failed');
    }
  }
  return (
    <section className="contact-profile-section" aria-label="Public key">
      <div className="profile-section-heading">
        <div>
          <h3>Public key</h3>
          <code className="contact-fingerprint" aria-label="Public key fingerprint">
            {shortFingerprint(profile.fingerprint)}
          </code>
        </div>
        <button
          type="button"
          className="icon"
          aria-label="Copy public key"
          title={copyState === 'copied' ? 'Copied' : 'Copy public key'}
          onClick={copy}
        >
          {copyState === 'copied' ? <Check size={17} /> : <Copy size={17} />}
        </button>
      </div>
      {copyState === 'failed' && (
        <p role="alert">Couldn’t copy the public key. Check clipboard access and try again.</p>
      )}
    </section>
  );
}
function ContactVerification({
  identityPair,
  verified,
  busy,
  onChange,
}: {
  identityPair: string;
  verified: boolean;
  busy: boolean;
  onChange: () => void;
}) {
  const [expanded, setExpanded] = useState(false);
  const [number, setNumber] = useState('');
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    if (!expanded) return;
    let cancelled = false;
    sha256('messenger.safety-number.v1:' + identityPair).then(
      (digest) => {
        // Encode the first 192 bits as twelve fixed-width decimal groups.
        const groups = digest.slice(0, 48).match(/.{4}/g)!;
        if (!cancelled)
          setNumber(groups.map((hex) => parseInt(hex, 16).toString().padStart(5, '0')).join(' '));
      },
      () => {
        if (!cancelled) setFailed(true);
      },
    );
    return () => {
      cancelled = true;
    };
  }, [identityPair, expanded]);
  const toggleLabel = expanded ? 'Hide safety number' : 'Show safety number';
  const confirmLabel = verified ? 'Remove verification' : 'The numbers match';
  return (
    <section className="contact-profile-section" aria-label="Contact verification">
      <div className="profile-section-heading">
        <div>
          <h3>Safety number</h3>
          <small>{verified ? 'Verified' : 'Unverified'}</small>
        </div>
        <button
          type="button"
          className="icon disclosure-toggle"
          aria-expanded={expanded}
          aria-controls="safety-panel"
          aria-label={toggleLabel}
          title={toggleLabel}
          onClick={() => {
            setFailed(false);
            setExpanded(!expanded);
          }}
        >
          <ChevronDown size={18} />
        </button>
      </div>
      <div className="contact-verification" id="safety-panel" hidden={!expanded}>
        <p>Compare every group with your contact in person or on a call you trust.</p>
        {number && <code aria-label="Safety number">{number}</code>}
        {failed && (
          <p role="alert">
            Couldn’t load the safety number. Close and reopen this section to retry.
          </p>
        )}
        <div className="verification-action">
          <button
            type="button"
            className="icon"
            aria-label={confirmLabel}
            title={confirmLabel}
            disabled={busy || (!verified && !number)}
            onClick={onChange}
          >
            {verified ? <ShieldOff size={20} /> : <ShieldCheck size={20} />}
          </button>
        </div>
      </div>
    </section>
  );
}

function Modal({
  title,
  children,
  close,
}: {
  title: string;
  children: ReactNode;
  close: () => void;
}) {
  return (
    <div className="scrim" onClick={close}>
      <section
        className="modal"
        role="dialog"
        aria-modal="true"
        aria-label={title}
        onClick={(e) => e.stopPropagation()}
      >
        <header>
          <h2>{title}</h2>
          <button className="icon" aria-label="Close" onClick={close}>
            <X size={20} />
          </button>
        </header>
        {children}
      </section>
    </div>
  );
}

export default function App() {
  const [vault, setVault] = useState<Vault>();
  const [ready, setReady] = useState(false);
  const [startupFailed, setStartupFailed] = useState(false);
  const storageStatus = useSyncExternalStore(store.subscribeStorage, store.getStorageStatus);
  const [unlocked, setUnlocked] = useState(false);
  const [own, setOwn] = useState<SignedProfile>();
  const [contacts, setContacts] = useState<Contact[]>([]);
  const [messages, setMessages] = useState<OpenMessage[]>([]);
  const [selected, setSelected] = useState<string>();
  const [modal, setModal] = useState<
    'contact' | 'profile' | 'contact-identity' | 'rejected' | 'export' | 'gridlink' | null
  >(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [rejected, setRejected] = useState<store.RejectedMessage[]>([]);
  const [draft, setDraft] = useState('');
  const [filter, setFilter] = useState('');
  const [pass, setPass] = useState('');
  const [username, setUsername] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [status, setStatus] = useState('');
  const [avatar, setAvatar] = useState<string | null>(null);
  const [lookup, setLookup] = useState('');
  const [candidate, setCandidate] = useState<SignedProfile>();
  const [searchResults, setSearchResults] = useState<SignedProfile[]>([]);
  const [searched, setSearched] = useState(false);
  const [accountMenuOpen, setAccountMenuOpen] = useState(false);
  const [contactTab, setContactTab] = useState<'find' | 'share'>('find');
  const [copied, setCopied] = useState(false);
  const incomingContact = useRef(new URLSearchParams(window.location.search).get('contact'));
  const [authMode, setAuthMode] = useState<'choose' | 'import' | 'unlock'>('choose');
  const [localSecret, setLocalSecret] = useState<string>();
  const [savedKeys, setSavedKeys] = useState<store.SavedIdentity[]>([]);
  const [importText, setImportText] = useState('');
  const [importFilename, setImportFilename] = useState('');
  const [exportPass, setExportPass] = useState('');
  const [exportFormat, setExportFormat] = useState<'backup' | 'key' | 'public'>('backup');
  const [pendingSend, setPendingSend] = useState<{ data: MessageData; ciphertext: string }>();
  const [gridViews, setGridViews] = useState(new Map<string, GridView>());
  const [, setGridTick] = useState(0);
  const [gridPolicyDraft, setGridPolicyDraft] = useState<GridPolicy>(grid.defaultPolicy);
  const [fiber, setFiber] = useState<{ spy: number; noise: number } | null>(null);
  const gridSessions = useRef(new Map<string, GridSession>());
  const gridRequests = useRef(new Map<string, InitMessage>());
  const [requestPeers, setRequestPeers] = useState<string[]>([]);
  const syncRequests = () => setRequestPeers([...gridRequests.current.keys()]);
  const known = useRef(new Map<string, Contact>());
  const ownRef = useRef<SignedProfile | undefined>(undefined);
  const vaultRef = useRef<Vault | undefined>(undefined);
  const socketRef = useRef<Socket | undefined>(undefined);
  const syncingRef = useRef(false);
  const generation = useRef(0);
  const syncAgain = useRef(false);
  const bottom = useRef<HTMLDivElement>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const photoInput = useRef<HTMLInputElement>(null);
  const accountMenu = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let cancelled = false;
    const timeout = window.setTimeout(() => {
      if (!cancelled && store.getStorageStatus() === 'opening') {
        setStartupFailed(true);
        setError('Local storage did not respond.');
      }
    }, 8000);
    Promise.all([store.getVault(), store.deviceSecret(), store.savedIdentities()])
      .then(([value, secret, saved]) => {
        if (cancelled) return;
        clearTimeout(timeout);
        setStartupFailed(false);
        setUnlocked(false);
        setError('');
        setSavedKeys(saved);
        setVault(value);
        vaultRef.current = value;
        setLocalSecret(secret);
        setAuthMode(value ? 'unlock' : 'choose');
        setReady(true);
      })
      .catch((error) => {
        if (!cancelled) {
          clearTimeout(timeout);
          setStartupFailed(true);
          setError(error instanceof Error ? error.message : 'Local storage is unavailable.');
        }
      });
    return () => {
      cancelled = true;
      clearTimeout(timeout);
      socketRef.current?.disconnect();
      lockCrypto();
    };
  }, []);
  useEffect(() => {
    if (storageStatus === 'closed' || storageStatus === 'error') lock();
  }, [storageStatus]);
  useEffect(() => {
    if (!accountMenuOpen) return;
    const dismiss = (event: PointerEvent) => {
      if (!accountMenu.current?.contains(event.target as Node)) setAccountMenuOpen(false);
    };
    const keyboard = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setAccountMenuOpen(false);
        accountMenu.current?.querySelector<HTMLButtonElement>('.account-trigger')?.focus();
      }
      if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
        const items = Array.from(
          accountMenu.current?.querySelectorAll<HTMLButtonElement>('[role="menuitem"]') || [],
        );
        if (!items.length) return;
        const index = items.indexOf(document.activeElement as HTMLButtonElement);
        event.preventDefault();
        const next =
          index < 0
            ? event.key === 'ArrowDown'
              ? 0
              : items.length - 1
            : (index + (event.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length;
        items[next].focus();
      }
    };
    document.addEventListener('pointerdown', dismiss);
    document.addEventListener('keydown', keyboard);
    return () => {
      document.removeEventListener('pointerdown', dismiss);
      document.removeEventListener('keydown', keyboard);
    };
  }, [accountMenuOpen]);
  useEffect(() => {
    bottom.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, selected]);
  useEffect(() => {
    if (!unlocked) return;
    let idleTimer = window.setTimeout(lock, 15 * 60_000);
    const active = () => {
      clearTimeout(idleTimer);
      idleTimer = window.setTimeout(lock, 15 * 60_000);
    };
    window.addEventListener('pointerdown', active);
    window.addEventListener('keydown', active);
    return () => {
      clearTimeout(idleTimer);
      window.removeEventListener('pointerdown', active);
      window.removeEventListener('keydown', active);
    };
  }, [unlocked]);
  useEffect(() => {
    if (!unlocked) return;
    const interval = window.setInterval(() => {
      void sync();
    }, 15_000);
    const refresh = window.setInterval(() => {
      void authenticate(vaultRef.current!).catch((e) => setError(e.message));
    }, 50 * 60_000);
    return () => {
      clearInterval(interval);
      clearInterval(refresh);
    };
  }, [unlocked]);

  function lock() {
    generation.current++;
    socketRef.current?.disconnect();
    socketRef.current = undefined;
    lockCrypto();
    setToken();
    known.current.clear();
    ownRef.current = undefined;
    setUnlocked(false);
    setAuthMode('unlock');
    setOwn(undefined);
    setContacts([]);
    setMessages([]);
    setRejected([]);
    setDraft('');
    setPass('');
    setImportText('');
    setExportPass('');
    setModal(null);
    setAccountMenuOpen(false);
    setError('');
    setPendingSend(undefined);
    gridSessions.current.clear();
    gridRequests.current.clear();
    setGridViews(new Map());
    syncingRef.current = false;
  }
  async function run(action: () => Promise<void>) {
    setError('');
    setBusy(true);
    try {
      await action();
    } catch (e) {
      if (!unlocked) {
        lockCrypto();
        setToken();
        socketRef.current?.disconnect();
        ownRef.current = undefined;
      }
      const message = e instanceof Error ? e.message : 'Something went wrong';
      setError(
        /incorrect.*passphrase|decrypting.*private key/i.test(message)
          ? 'Could not open the account. Check its password.'
          : /public key|private key|fingerprint mismatch|openpgp|rsa-4096/i.test(message)
            ? 'The account details could not be verified.'
            : message,
      );
    } finally {
      setBusy(false);
    }
  }
  async function verifyProfile(profile: SignedProfile) {
    const data = await crypt.profile(profile);
    const prior = known.current.get(profile.fingerprint);
    if (prior) {
      const before = dataOf(prior.profile),
        after = dataOf(profile);
      if (
        after.revision < before.revision ||
        (after.revision === before.revision && profile.document !== prior.profile.document)
      )
        throw new Error('Profile rollback or conflicting revision detected');
      if (
        after.revision === before.revision + 1 &&
        after.previousProfileHash !== (await sha256(prior.profile.document))
      )
        throw new Error('Profile update chain is invalid');
    }
    return data;
  }
  async function remember(profile: SignedProfile, verified?: boolean) {
    await verifyProfile(profile);
    const prior = known.current.get(profile.fingerprint);
    const contact = { profile, verified: verified ?? prior?.verified ?? false };
    known.current.set(profile.fingerprint, contact);
    await store.putContact(contact);
    setContacts([...known.current.values()]);
    return profile;
  }
  async function profileFor(fp: string) {
    if (fp === ownRef.current?.fingerprint) return ownRef.current;
    if (known.current.has(fp)) return known.current.get(fp)!.profile;
    const profile = await api<SignedProfile>('/profiles/' + encodeURIComponent(fp));
    if (profile.fingerprint !== fp) throw new Error('Directory returned an unexpected identity');
    return remember(profile);
  }
  async function authenticate(identity: Vault) {
    const gen = generation.current;
    const challenge = await api<{ id: string; document: string }>('/auth/challenge', 'POST', {
      fingerprint: identity.fingerprint,
    });
    const p = JSON.parse(challenge.document);
    const now = Date.now() / 1000;
    if (
      p.type !== 'messenger.auth' ||
      p.version !== 1 ||
      p.fingerprint !== identity.fingerprint ||
      p.nonce !== challenge.id ||
      !Number.isInteger(p.expiresAt) ||
      p.expiresAt < now ||
      p.expiresAt > now + 330
    )
      throw new Error('Invalid login challenge');
    const signature = await crypt.sign(challenge.document);
    const { token } = await api<{ token: string }>('/auth/session', 'POST', {
      id: challenge.id,
      signature,
    });
    if (gen !== generation.current) throw new Error('Identity locked');
    setToken(token);
    socketRef.current?.disconnect();
    const socket = new Socket('/socket', { params: { token } });
    socketRef.current = socket;
    socket.connect();
    const channel = socket.channel('mailbox:' + identity.fingerprint, {});
    channel.on('sync', () => {
      void sync();
    });
    channel.join().receive('ok', () => {
      void sync();
    });
  }
  async function enter(identity: Vault, passphrase: string) {
    await crypt.unlock(identity, passphrase);
    known.current.clear();
    for (const contact of await store.contacts()) {
      await crypt.profile(contact.profile);
      known.current.set(contact.profile.fingerprint, contact);
    }
    const profile = await api<SignedProfile>('/profiles/' + identity.fingerprint);
    if (profile.fingerprint !== identity.fingerprint) throw new Error('Identity mismatch');
    await remember(profile);
    ownRef.current = profile;
    setOwn(profile);
    vaultRef.current = identity;
    const local: OpenMessage[] = [];
    for (const row of await store.storedMessages())
      local.push({ ...row, data: await crypt.decrypt(row, await profileFor(row.sender)) });
    gridSessions.current = new Map(
      (await store.gridSessions(identity.fingerprint)).map((s) => [s.sid, s]),
    );
    gridRequests.current.clear();
    setGridViews(new Map());
    await processGrid(local, false);
    setMessages(local);
    setRejected(await store.rejectedMessages());
    await authenticate(identity);
    setUnlocked(true);
    setPass('');
    await sync();
    if (incomingContact.current) {
      const target = incomingContact.current;
      incomingContact.current = null;
      const url = new URL(window.location.href);
      url.searchParams.delete('contact');
      window.history.replaceState(null, '', url.pathname + url.search + url.hash);
      setContactTab('find');
      setLookup(target);
      setCopied(false);
      try {
        const profile = await lookupContact(contactLink(target, window.location.origin));
        if (known.current.has(profile.fingerprint)) {
          await remember(profile);
          setSelected(profile.fingerprint);
        } else {
          setCandidate(profile);
          setModal('contact');
        }
      } catch (error) {
        setError(error instanceof Error ? error.message : 'Could not open this contact.');
        setModal('contact');
      }
    }
  }
  async function sync() {
    if (!ownRef.current) return;
    if (syncingRef.current) {
      syncAgain.current = true;
      return;
    }
    const gen = generation.current;
    syncingRef.current = true;
    try {
      do {
        syncAgain.current = false;
        let more = true;
        while (more && gen === generation.current) {
          const after = await store.cursor();
          const page = validateSyncPage(await api<unknown>('/messages?after=' + after), after);
          const opened: OpenMessage[] = [];
          const rejectedPage: store.RejectedMessage[] = [];
          for (const row of page.messages) {
            const sender = await profileFor(row.sender);
            let data: MessageData;
            try {
              data = await crypt.decrypt(row, sender);
            } catch (error) {
              if (gen !== generation.current) return;
              rejectedPage.push({
                row,
                reason: error instanceof Error ? error.message : 'Verification failed',
              });
              continue;
            }
            const other = row.sender === ownRef.current!.fingerprint ? row.recipient : row.sender;
            await profileFor(other);
            opened.push({ ...row, data });
          }
          if (gen !== generation.current) return;
          // The transport cursor is not an authenticity claim. Retain rejected ciphertext
          // separately so a malicious sender cannot block unrelated, valid conversations.
          await store.savePage(
            opened.map(({ data: _data, ...row }) => row),
            page.next_cursor,
            rejectedPage,
          );
          if (rejectedPage.length) setRejected(await store.rejectedMessages());
          await processGrid(opened, true);
          if (opened.length)
            setMessages((before) => {
              const map = new Map(before.map((m) => [m.sender + ':' + m.message_id, m]));
              for (const m of opened) map.set(m.sender + ':' + m.message_id, m);
              return [...map.values()].sort((a, b) =>
                BigInt(a.cursor) < BigInt(b.cursor) ? -1 : 1,
              );
            });
          more = page.has_more;
        }
      } while (syncAgain.current && gen === generation.current);
    } catch (e) {
      if (gen === generation.current)
        setError('Sync stopped: ' + (e instanceof Error ? e.message : 'Verification failed'));
    } finally {
      if (gen === generation.current) {
        syncingRef.current = false;
      }
    }
  }
  async function registerIdentity(identity: Vault) {
    const data: ProfileData = {
      type: 'messenger.profile',
      version: 1,
      identityFingerprint: identity.fingerprint,
      revision: 1,
      previousProfileHash: null,
      username: null,
      displayName: null,
      status: null,
      avatar: null,
    };
    const document = canonical(data);
    try {
      await api('/profiles', 'POST', {
        public_key: identity.publicKey,
        document,
        signature: await crypt.sign(document),
      });
    } catch (error) {
      const existing = await api<SignedProfile>('/profiles/' + identity.fingerprint).catch(
        () => undefined,
      );
      if (!existing || existing.fingerprint !== identity.fingerprint) throw error;
      await crypt.profile(existing);
    }
    const registered = { ...identity, registered: true };
    await store.setVault(registered);
    setVault(registered);
    vaultRef.current = registered;
    return registered;
  }
  async function createNew() {
    await run(async () => {
      const secret = newSecret();
      let identity = await crypt.generate(secret);
      await crypt.unlock(identity, secret);
      await store.saveIdentity(identity, secret);
      setSavedKeys(await store.savedIdentities());
      setVault(identity);
      vaultRef.current = identity;
      setLocalSecret(secret);
      setAuthMode('unlock');
      identity = await registerIdentity(identity);
      await enter(identity, secret);
    });
  }
  async function unlock(event: FormEvent) {
    event.preventDefault();
    await run(async () => {
      const secret = localSecret || pass;
      let identity = vault!;
      await crypt.unlock(identity, secret);
      if (!identity.registered) identity = await registerIdentity(identity);
      await enter(identity, secret);
    });
  }
  async function loadImportFile(file: File) {
    await run(async () => {
      if (file.size > 5_000_000) throw new Error('Key file is too large');
      setImportText(await file.text());
      setImportFilename(file.name);
    });
  }
  async function importIdentity(event: FormEvent) {
    event.preventDefault();
    await run(async () => {
      const text = importText.trim();
      if (text.length > 5_000_000) throw new Error('Key file is too large');
      if (text.startsWith('-----BEGIN PGP PUBLIC KEY BLOCK-----'))
        throw new Error('Import a complete account export.');
      const secret = newSecret();
      let identity: Vault;
      let importedContacts: Contact[] = [];
      if (text.startsWith('-----BEGIN PGP PRIVATE KEY BLOCK-----')) {
        identity = await crypt.importKey(text, pass, secret);
      } else {
        const backup = JSON.parse(text),
          data = JSON.parse(backup.document);
        if (data.type !== 'messenger.backup' || data.version !== 1 || !Array.isArray(data.contacts))
          throw new Error('Invalid backup');
        await crypt.verifyBackup(backup.document, backup.signature, data.vault);
        await crypt.unlock(data.vault, pass);
        for (const contact of data.contacts) {
          if (typeof contact.verified !== 'boolean')
            throw new Error('Invalid contact trust record');
          await crypt.profile(contact.profile);
        }
        importedContacts = data.contacts;
        identity = { ...data.vault, privateKey: await crypt.rewrap(secret) };
      }
      const profile = await api<SignedProfile>('/profiles/' + identity.fingerprint).catch(
        (error) => {
          if (error.message === 'not found') return undefined;
          throw error;
        },
      );
      if (profile) {
        await crypt.profile(profile);
        if (profile.fingerprint !== identity.fingerprint) throw new Error('Identity mismatch');
        identity = { ...identity, publicKey: profile.public_key, registered: true };
      }
      await store.saveIdentity(identity, secret, importedContacts);
      setSavedKeys(await store.savedIdentities());
      setVault(identity);
      vaultRef.current = identity;
      setLocalSecret(secret);
      setAuthMode('unlock');
      if (!profile) identity = await registerIdentity(identity);
      await enter(identity, secret);
      setImportText('');
      setImportFilename('');
    });
  }
  function openExport(format: 'backup' | 'key' | 'public') {
    setError('');
    setAccountMenuOpen(false);
    setExportPass('');
    setExportFormat(format);
    setModal('export');
  }
  async function exportIdentity(event: FormEvent) {
    event.preventDefault();
    await run(async () => {
      const privateKey = exportFormat === 'public' ? '' : await crypt.rewrap(exportPass);
      let contents = exportFormat === 'public' ? vault!.publicKey : privateKey;
      if (exportFormat === 'backup') {
        const document = canonical({
          type: 'messenger.backup',
          version: 1,
          vault: { ...vault, privateKey },
          contacts: await store.contacts(),
        });
        contents = JSON.stringify({ document, signature: await crypt.sign(document) });
      }
      const url = URL.createObjectURL(
        new Blob([contents], {
          type: exportFormat === 'backup' ? 'application/json' : 'text/plain',
        }),
      );
      const a = document.createElement('a');
      a.href = url;
      a.download = `messenger-${vault!.fingerprint.slice(-8)}.${exportFormat === 'backup' ? 'json' : exportFormat === 'public' ? 'public.asc' : 'private.asc'}`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      setExportPass('');
      setModal(null);
    });
  }
  async function activateSavedKey(saved: store.SavedIdentity) {
    await run(async () => {
      await store.saveIdentity(saved.vault, saved.secret, saved.contacts);
      setSavedKeys(await store.savedIdentities());
      setVault(saved.vault);
      vaultRef.current = saved.vault;
      setLocalSecret(saved.secret);
      setAuthMode('unlock');
      setPass('');
      if (saved.secret) {
        await crypt.unlock(saved.vault, saved.secret);
        const identity = saved.vault.registered ? saved.vault : await registerIdentity(saved.vault);
        await enter(identity, saved.secret);
      }
    });
  }
  async function lookupContact(input: string) {
    const target = contactTarget(input, window.location.origin);
    if (!('fingerprint' in target)) throw new Error('This contact link is invalid.');
    const profile = await api<SignedProfile>('/profiles/' + target.fingerprint);
    await verifyProfile(profile);
    if (profile.fingerprint === vaultRef.current!.fingerprint)
      throw new Error('This is your own contact link.');
    if (profile.fingerprint !== target.fingerprint)
      throw new Error('The contact details do not match.');
    return profile;
  }
  async function findContact(event: FormEvent) {
    event.preventDefault();
    setCandidate(undefined);
    setSearchResults([]);
    setSearched(false);
    await run(async () => {
      const target = contactTarget(lookup, window.location.origin);
      if ('fingerprint' in target) {
        setCandidate(await lookupContact(lookup));
        return;
      }
      const result = await api<{ profiles: SignedProfile[] }>(
        '/profiles/search?q=' + encodeURIComponent(target.query),
      );
      if (!Array.isArray(result.profiles) || result.profiles.length > 20)
        throw new Error('Could not load search results.');
      const verified = await Promise.all(
        result.profiles.map(async (profile) => {
          const data = await verifyProfile(profile);
          if (!profileMatchesSearch(data, target.query))
            throw new Error('The search results could not be verified.');
          return profile;
        }),
      );
      setSearchResults(
        verified.filter((profile) => profile.fingerprint !== vaultRef.current!.fingerprint),
      );
      setSearched(true);
    });
  }
  async function startConversation(profile: SignedProfile, fromLink = false) {
    await run(async () => {
      const username = dataOf(profile).username;
      const existing =
        username &&
        [...known.current.values()].find((c) => dataOf(c.profile).username === username);
      if (!fromLink && existing && existing.profile.fingerprint !== profile.fingerprint)
        throw new Error('This username has changed accounts. Ask them for a new contact link.');
      await remember(profile);
      setSelected(profile.fingerprint);
      setModal(null);
    });
  }
  function shareContact() {
    setAccountMenuOpen(false);
    setCopied(false);
    setError('');
    setContactTab('share');
    setModal('contact');
  }
  async function changePhoto(file: File) {
    await run(async () => {
      if (file.size > 250000 || !['image/png', 'image/jpeg', 'image/webp'].includes(file.type))
        throw new Error('Choose a PNG, JPEG, or WebP under 250 KB');
      const reader = new FileReader();
      const image = await new Promise<string>((resolve, reject) => {
        reader.onload = () => resolve(String(reader.result));
        reader.onerror = reject;
        reader.readAsDataURL(file);
      });
      setAvatar(image);
    });
  }
  async function copyContactLink() {
    await run(async () => {
      await navigator.clipboard.writeText(contactLink(vault!.fingerprint, window.location.origin));
      setCopied(true);
    });
  }
  async function send(event: FormEvent) {
    event.preventDefault();
    if (!selected || (!draft.trim() && !pendingSend)) return;
    await run(async () => {
      const contact = known.current.get(selected)!;
      const messageId = crypto.randomUUID();
      let body = draft.trim();
      const current = currentLink(selected);
      if (!pendingSend && current) {
        if (!current.key)
          throw new Error('Grid Link is down for this contact. Re-establish it in Grid Link.');
        if (body.length > gridBodyLimit)
          throw new Error(`Grid Link messages are limited to ${gridBodyLimit} characters`);
        body = await grid.seal(
          current,
          { messageId, sender: vault!.fingerprint, recipient: selected },
          body,
        );
      }
      const data: MessageData = pendingSend?.data ?? {
        type: 'messenger.message',
        version: 1,
        messageId,
        conversationId: conversationId(vault!.fingerprint, selected),
        sender: vault!.fingerprint,
        recipient: selected,
        createdAt: new Date().toISOString(),
        body,
      };
      if (data.recipient !== selected)
        throw new Error('Return to the original conversation to retry this message');
      const ciphertext = pendingSend?.ciphertext ?? (await crypt.encrypt(data, contact.profile));
      setPendingSend({ data, ciphertext });
      await api('/messages', 'POST', {
        recipient: selected,
        message_id: data.messageId,
        ciphertext,
      });
      setPendingSend(undefined);
      setDraft('');
      await sync();
    });
  }
  // ---- Grid Link: hybrid ML-KEM + pre-shared key + QKD sessions carried in signed messages ----
  function currentLink(peer: string) {
    return [...gridSessions.current.values()]
      .filter((s) => s.peer === peer && s.status !== 'pending')
      .sort((x, y) => (x.createdAt < y.createdAt ? 1 : -1))[0];
  }
  function latestLink(peer: string) {
    return [...gridSessions.current.values()]
      .filter((s) => s.peer === peer)
      .sort((x, y) => (x.createdAt < y.createdAt ? 1 : -1))[0];
  }
  async function saveGridSession(session: GridSession) {
    gridSessions.current.set(session.sid, session);
    await store.putGridSession(vaultRef.current!.fingerprint, session);
    setGridTick((n) => n + 1);
  }
  const gridQkd = () => grid.httpQkd(vaultRef.current!.fingerprint);
  async function postBody(peer: string, body: string) {
    const self = vaultRef.current!.fingerprint;
    const data: MessageData = {
      type: 'messenger.message',
      version: 1,
      messageId: crypto.randomUUID(),
      conversationId: conversationId(self, peer),
      sender: self,
      recipient: peer,
      createdAt: new Date().toISOString(),
      body,
    };
    const ciphertext = await crypt.encrypt(data, await profileFor(peer));
    await api('/messages', 'POST', { recipient: peer, message_id: data.messageId, ciphertext });
  }
  async function acceptGrid(init: InitMessage, policy: GridPolicy) {
    const self = vaultRef.current!.fingerprint;
    const { session, message } = await grid.respond(
      self,
      init,
      policy,
      policy.qkd ? gridQkd() : undefined,
    );
    await saveGridSession(session);
    gridRequests.current.delete(session.peer);
    syncRequests();
    await postBody(session.peer, grid.encode(message));
    void sync();
    return session;
  }
  async function processGrid(list: OpenMessage[], live: boolean) {
    const self = vaultRef.current?.fingerprint;
    if (!self) return;
    const views = new Map<string, GridView>();
    for (const m of list) {
      const key = m.sender + ':' + m.message_id;
      const peer = m.sender === self ? m.recipient : m.sender;
      try {
        const msg = grid.decode(m.data.body);
        if (!msg) continue;
        if (msg.t !== 'data' && (msg.from !== m.sender || msg.to !== m.recipient))
          throw new Error('identities do not match the signed envelope');
        if (msg.t === 'init') {
          if (m.sender === self) {
            views.set(key, { kind: 'system', text: 'You requested a Grid Link session' });
            continue;
          }
          let session = gridSessions.current.get(msg.sid);
          const fresh = Date.now() - Date.parse(m.data.createdAt) < 3600_000;
          if (!session && live && fresh) {
            // Answer automatically once this contact has a saved Grid Link policy.
            const policy = await store.gridPolicy(self, peer);
            if (policy) session = await acceptGrid(msg, policy);
            else {
              gridRequests.current.set(peer, msg);
              syncRequests();
            }
          }
          views.set(key, {
            kind: 'system',
            text: session
              ? 'Contact requested a Grid Link session; answered'
              : 'Contact requested a Grid Link session. Open Grid Link to accept.',
          });
        } else if (msg.t === 'resp') {
          let session = gridSessions.current.get(msg.sid);
          if (m.recipient === self && session?.status === 'pending') {
            const policy = (await store.gridPolicy(self, peer)) ?? grid.defaultPolicy;
            session = await grid.complete(session, msg, policy);
            await saveGridSession(session);
          }
          views.set(key, {
            kind: 'system',
            text: session ? describeLink(session) : 'Grid Link answer (session not on this device)',
          });
        } else {
          const session = gridSessions.current.get(msg.sid);
          if (!session?.key) {
            views.set(key, {
              kind: 'locked',
              text: 'Grid Link message: the session key is not on this device',
            });
            continue;
          }
          const context = { messageId: m.message_id, sender: m.sender, recipient: m.recipient };
          views.set(key, { kind: 'data', body: await grid.open(session, context, msg), session });
        }
      } catch (error) {
        views.set(key, {
          kind: 'locked',
          text: 'Grid Link: ' + (error instanceof Error ? error.message : 'could not open'),
        });
      }
    }
    if (views.size) setGridViews((before) => new Map([...before, ...views]));
  }
  async function openGridLink() {
    setError('');
    const self = vaultRef.current!.fingerprint;
    setGridPolicyDraft((await store.gridPolicy(self, selected!)) ?? grid.defaultPolicy);
    setModal('gridlink');
    fetch('/qkd/sim/fiber')
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => setFiber(data?.fiber ?? null))
      .catch(() => setFiber(null));
  }
  function checkPolicy(policy: GridPolicy) {
    if (policy.psk) grid.parsePsk(policy.psk);
    return { ...policy, psk: policy.psk ? policy.psk.trim().toLowerCase() : null };
  }
  async function saveGridPolicy() {
    await run(async () => {
      const policy = checkPolicy(gridPolicyDraft);
      await store.putGridPolicy(vaultRef.current!.fingerprint, selected!, policy);
      setGridPolicyDraft(policy);
    });
  }
  async function startGrid() {
    await run(async () => {
      const self = vaultRef.current!.fingerprint;
      const policy = checkPolicy(gridPolicyDraft);
      await store.putGridPolicy(self, selected!, policy);
      const { session, message } = await grid.initiate(
        self,
        selected!,
        policy,
        policy.qkd ? gridQkd() : undefined,
      );
      await saveGridSession(session);
      await postBody(selected!, grid.encode(message));
      setModal(null);
      await sync();
    });
  }
  async function acceptGridRequest() {
    await run(async () => {
      const request = gridRequests.current.get(selected!);
      if (!request) throw new Error('No pending Grid Link request');
      const policy = checkPolicy(gridPolicyDraft);
      await store.putGridPolicy(vaultRef.current!.fingerprint, selected!, policy);
      await acceptGrid(request, policy);
      setModal(null);
    });
  }
  async function tapFiber(spy: number) {
    const response = await fetch('/qkd/sim/fiber', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ spy }),
    }).catch(() => null);
    if (response?.ok) setFiber((await response.json()).fiber);
  }
  function editProfile() {
    setAccountMenuOpen(false);
    setError('');
    const data = dataOf(own!);
    setUsername(data.username || '');
    setDisplayName(data.displayName || '');
    setStatus(data.status || '');
    setAvatar(data.avatar);
    setModal('profile');
  }
  async function saveProfile(event: FormEvent) {
    event.preventDefault();
    await run(async () => {
      const before = dataOf(own!);
      const document = canonical({
        ...before,
        username: username.trim() || null,
        displayName: displayName.trim() || null,
        status: status.trim() || null,
        avatar,
        revision: before.revision + 1,
        previousProfileHash: await sha256(own!.document),
      });
      const updated = await api<SignedProfile>('/profile', 'PUT', {
        public_key: vault!.publicKey,
        document,
        signature: await crypt.sign(document),
      });
      await remember(updated);
      ownRef.current = updated;
      setOwn(updated);
      setModal(null);
    });
  }
  async function refreshContact(fp: string) {
    await run(async () => {
      const profile = await api<SignedProfile>('/profiles/' + fp);
      if (profile.fingerprint !== fp) throw new Error('Identity mismatch');
      await remember(profile);
    });
  }
  const contactList = contacts.filter((c) => c.profile.fingerprint !== vault?.fingerprint);
  const active = contactList.find((c) => c.profile.fingerprint === selected);
  const activeNames = active && contactNames(active.profile);
  const candidateNames = candidate && contactNames(candidate);
  const thread = messages.filter((m) => m.sender === selected || m.recipient === selected);
  const titles = {
    contact: 'New conversation',
    profile: 'Edit profile',
    'contact-identity': 'Contact details',
    rejected: 'Rejected messages',
    export: 'Export keys',
    gridlink: 'Grid Link',
  };
  const link = selected ? latestLink(selected) : undefined;
  function previewOf(m: OpenMessage) {
    const view = gridViews.get(m.sender + ':' + m.message_id);
    if (!view) return m.data.body.startsWith(grid.prefix) ? 'Grid Link' : m.data.body;
    return view.kind === 'data' ? view.body : view.text;
  }
  function switchAuth(mode: 'choose' | 'import' | 'unlock') {
    setError('');
    setPass('');
    setAuthMode(mode);
  }
  function newConversation() {
    setError('');
    setLookup('');
    setCandidate(undefined);
    setSearchResults([]);
    setSearched(false);
    setContactTab('find');
    setCopied(false);
    setModal('contact');
  }

  if (startupFailed || ['blocked', 'closed', 'error'].includes(storageStatus))
    return (
      <div className="auth-shell">
        <main className="auth-main">
          <span className="section-label">LOCAL STORAGE</span>
          <h1>{storageStatus === 'closed' ? 'Update ready.' : 'Account unavailable.'}</h1>
          <div role="alert" className="storage-message">
            {storageStatus === 'blocked'
              ? 'Another Messenger tab is blocking an update. Reload your other Messenger tabs, then retry here.'
              : storageStatus === 'closed'
                ? 'Messenger was updated in another tab. Reload to continue.'
                : error ||
                  'Browser storage is unavailable. Check site storage permissions and retry.'}
          </div>
          <button className="primary full" onClick={() => window.location.reload()}>
            Reload
          </button>
        </main>
      </div>
    );
  if (!ready) return <div className="loading">Loading…</div>;
  if (!unlocked)
    return (
      <div className="auth-shell">
        <main className="auth-main">
          {authMode !== 'choose' && (
            <button className="back-button" disabled={busy} onClick={() => switchAuth('choose')}>
              <ArrowLeft size={15} /> Back
            </button>
          )}
          <h1>
            {authMode === 'choose'
              ? 'Get started'
              : authMode === 'import'
                ? 'Import account'
                : 'Welcome back'}
          </h1>
          {error && (
            <div className="error" role="alert">
              {error}
            </div>
          )}
          {authMode === 'choose' ? (
            <div className="auth-choices">
              <button className="auth-choice" disabled={busy} onClick={createNew}>
                <span className="choice-icon" aria-hidden="true">
                  <UserRound size={22} />
                </span>
                <span>{busy ? 'Creating account…' : 'Create account'}</span>
                <ArrowUpRight size={23} />
              </button>
              <button className="auth-choice" disabled={busy} onClick={() => switchAuth('import')}>
                <span className="choice-icon" aria-hidden="true">
                  <Upload size={22} />
                </span>
                <span>Import account</span>
                <ArrowUpRight size={23} />
              </button>
              {vault && (
                <button
                  className="text-button saved-key"
                  disabled={busy}
                  onClick={() => switchAuth('unlock')}
                >
                  Use saved account
                </button>
              )}
              {savedKeys.length > 0 && (
                <div className="saved-keys">
                  <span className="section-label">Saved accounts</span>
                  {savedKeys.map((saved, index) => (
                    <button
                      className="saved-key-row"
                      key={saved.vault.fingerprint}
                      aria-label={`Use saved account ${index + 1}`}
                      disabled={busy}
                      onClick={() => activateSavedKey(saved)}
                    >
                      <span className="avatar">
                        <Identicon fingerprint={saved.vault.fingerprint} />
                      </span>
                      <span>Saved account {index + 1}</span>
                      <ArrowUpRight size={15} />
                    </button>
                  ))}
                </div>
              )}
            </div>
          ) : authMode === 'import' ? (
            <form onSubmit={importIdentity}>
              <label className="file-field">
                Account file
                <button
                  type="button"
                  className="secondary full"
                  disabled={busy}
                  onClick={() => fileInput.current?.click()}
                >
                  <ArrowDownToLine size={16} />
                  {importFilename || 'Choose a file'}
                </button>
              </label>
              <input
                hidden
                ref={fileInput}
                type="file"
                accept=".asc,.txt,.json"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (file) void loadImportFile(file);
                  e.target.value = '';
                }}
              />
              <details className="import-paste">
                <summary>Paste account data instead</summary>{' '}
                <label>
                  Account data
                  <textarea
                    className="key-input"
                    value={importText}
                    onChange={(e) => {
                      setImportText(e.target.value);
                      setImportFilename('');
                    }}
                    placeholder="Paste your exported account data"
                    spellCheck={false}
                    autoComplete="off"
                  />
                </label>
              </details>
              <label>
                File password
                <input
                  type="password"
                  value={pass}
                  onChange={(e) => setPass(e.target.value)}
                  autoComplete="current-password"
                  placeholder="If your file has one"
                />
              </label>
              <button className="primary full" disabled={busy || !importText.trim()}>
                {busy ? 'Importing…' : 'Import account'}
                <ArrowUpRight size={17} />
              </button>
            </form>
          ) : (
            <form onSubmit={unlock}>
              <div className="saved-identity">
                <div className="avatar large">
                  <Identicon fingerprint={vault!.fingerprint} />
                </div>
                <div>
                  <span className="section-label">Saved account</span>
                </div>
              </div>
              {!localSecret && (
                <label>
                  Password
                  <input
                    type="password"
                    required
                    value={pass}
                    onChange={(e) => setPass(e.target.value)}
                    autoComplete="current-password"
                    autoFocus
                  />
                </label>
              )}
              <button className="primary full" disabled={busy}>
                {busy ? 'Signing in…' : 'Login'}
                <ArrowUpRight size={17} />
              </button>
              <button
                type="button"
                className="text-button full other-key"
                disabled={busy}
                onClick={() => switchAuth('choose')}
              >
                Use another account
              </button>
            </form>
          )}
        </main>
      </div>
    );

  return (
    <div className={`app-shell ${active ? 'has-thread' : ''}`}>
      <div className="app-main">
        <aside className="sidebar" aria-label="Conversations">
          <div className="sidebar-heading">
            <div className="account-control" ref={accountMenu}>
              <button
                className="account-trigger"
                aria-label="Account menu"
                aria-haspopup="menu"
                aria-expanded={accountMenuOpen}
                aria-controls="account-menu"
                data-fingerprint={vault!.fingerprint}
                onClick={() => setAccountMenuOpen((open) => !open)}
              >
                {own && <Avatar profile={own} />}
                <span>
                  {own &&
                    (dataOf(own).displayName ||
                      (dataOf(own).username ? '@' + dataOf(own).username : 'You'))}
                </span>
                <ChevronDown size={14} />
              </button>
              {accountMenuOpen && (
                <div
                  className="account-dropdown"
                  id="account-menu"
                  role="menu"
                  aria-label="Account"
                >
                  <button role="menuitem" onClick={editProfile}>
                    <UserRound size={17} /> Edit profile
                  </button>
                  <button role="menuitem" onClick={shareContact}>
                    <QrCode size={17} /> Share contact
                  </button>
                  <button role="menuitem" onClick={() => openExport('backup')}>
                    <ArrowDownToLine size={17} /> Export account
                  </button>
                  <div className="menu-divider" role="separator" />
                  <button role="menuitem" onClick={lock}>
                    <LogOut size={17} /> Logout
                  </button>
                </div>
              )}
            </div>
            <button className="icon square" aria-label="New conversation" onClick={newConversation}>
              <SquarePen size={18} />
            </button>
          </div>
          <div className="search-box">
            <Search size={15} />
            <input
              aria-label="Filter conversations"
              placeholder="Search"
              value={filter}
              onChange={(e) => setFilter(e.target.value)}
            />
          </div>
          <nav className="contact-list">
            {contactList
              .filter((c) => {
                const { name, detail } = contactNames(c.profile);
                return `${name} ${detail || ''} ${c.profile.fingerprint}`
                  .toLowerCase()
                  .includes(filter.toLowerCase());
              })
              .map((c) => {
                const fp = c.profile.fingerprint,
                  last = messages.filter((m) => m.sender === fp || m.recipient === fp).at(-1);
                return (
                  <button
                    className={`contact ${selected === fp ? 'selected' : ''}`}
                    key={fp}
                    onClick={() => {
                      setSelected(fp);
                      void refreshContact(fp);
                    }}
                  >
                    <Avatar profile={c.profile} />
                    <div>
                      <div className="contact-summary">
                        <strong>{contactNames(c.profile).name}</strong>
                        {last && (
                          <time dateTime={last.data.createdAt}>
                            {new Date(last.data.createdAt).toLocaleDateString() ===
                            new Date().toLocaleDateString()
                              ? new Date(last.data.createdAt).toLocaleTimeString([], {
                                  hour: '2-digit',
                                  minute: '2-digit',
                                })
                              : new Date(last.data.createdAt).toLocaleDateString([], {
                                  month: 'short',
                                  day: 'numeric',
                                })}
                          </time>
                        )}
                      </div>
                      <p className="message-preview">{last ? previewOf(last) : ''}</p>
                    </div>
                  </button>
                );
              })}
          </nav>
        </aside>
        <main className="workspace">
          {error && !modal && (
            <div className="error app-error" role="alert">
              <span>{error}</span>
              <button
                className="text-button"
                onClick={() => {
                  setError('');
                  void sync();
                }}
              >
                Retry
              </button>
            </div>
          )}
          {rejected.length > 0 && (
            <div className="notice">
              <span>
                {rejected.length} rejected message{rejected.length === 1 ? '' : 's'}
              </span>
              <button className="text-button" onClick={() => setModal('rejected')}>
                Review
              </button>
            </div>
          )}
          {active ? (
            <section className="conversation">
              <header className="conversation-header">
                <button
                  className="icon mobile-back"
                  aria-label="Back to conversations"
                  onClick={() => setSelected(undefined)}
                >
                  <ArrowLeft size={18} />
                </button>
                <h2 className="conversation-heading">
                  <button
                    type="button"
                    className="conversation-profile"
                    title="Contact details"
                    aria-label={`Contact details for ${activeNames?.name}`}
                    aria-haspopup="dialog"
                    onClick={() => {
                      setError('');
                      setModal('contact-identity');
                    }}
                  >
                    <Avatar profile={active.profile} />
                    <span className="conversation-title">
                      <strong>{activeNames?.name}</strong>
                      {activeNames?.detail && <small>{activeNames.detail}</small>}
                    </span>
                  </button>
                </h2>
                <button
                  type="button"
                  className={`gridlink-chip ${link ? 'status-' + link.status : ''}`}
                  title="Hybrid ML-KEM + pre-shared key + QKD session"
                  onClick={openGridLink}
                >
                  <Zap size={14} />
                  {link
                    ? link.status === 'pending'
                      ? 'Grid Link: pending'
                      : `Grid Link: ${link.status} · ${link.families.length}`
                    : 'Grid Link'}
                </button>
              </header>
              <div className="message-list">
                {thread.map((m, index) => (
                  <div className="message-group" key={m.sender + m.message_id}>
                    {(index === 0 ||
                      new Date(thread[index - 1].data.createdAt).toDateString() !==
                        new Date(m.data.createdAt).toDateString()) && (
                      <div className="date-divider">
                        <span>
                          {new Date(m.data.createdAt).toLocaleDateString([], {
                            month: 'long',
                            day: 'numeric',
                            year: 'numeric',
                          })}
                        </span>
                      </div>
                    )}
                    {gridViews.get(m.sender + ':' + m.message_id)?.kind === 'system' ? (
                      <div className="grid-system">
                        <Zap size={12} />
                        <GridBody view={gridViews.get(m.sender + ':' + m.message_id)} body="" />
                      </div>
                    ) : (
                      <div
                        className={`message-row ${m.sender === vault!.fingerprint ? 'outgoing' : 'incoming'}`}
                      >
                        <div className="bubble">
                          <GridBody
                            view={gridViews.get(m.sender + ':' + m.message_id)}
                            body={m.data.body}
                          />
                          <span>
                            {new Date(m.data.createdAt).toLocaleTimeString([], {
                              hour: '2-digit',
                              minute: '2-digit',
                            })}
                            <Check size={12} aria-label="Signature verified">
                              <title>Signature verified</title>
                            </Check>
                          </span>
                        </div>
                      </div>
                    )}
                  </div>
                ))}
                <div ref={bottom} />
              </div>
              <form className="composer" onSubmit={send}>
                <textarea
                  aria-label="Message"
                  placeholder="Write a message…"
                  maxLength={8000}
                  value={draft}
                  disabled={!!pendingSend}
                  onChange={(e) => setDraft(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
                      e.preventDefault();
                      e.currentTarget.form?.requestSubmit();
                    }
                  }}
                />
                <button
                  className="primary send-button"
                  type="submit"
                  aria-label={pendingSend ? 'Retry message' : 'Send message'}
                  disabled={busy || (!draft.trim() && !pendingSend)}
                >
                  <Send size={17} />
                </button>
              </form>
              {pendingSend && <div className="send-status">Upload pending. Retry to resend.</div>}
            </section>
          ) : (
            <section className="empty-workspace" aria-label="Messages" />
          )}
        </main>
      </div>
      {modal && (
        <Modal
          title={titles[modal]}
          close={() => {
            if (!busy) {
              setModal(null);
              setError('');
              setExportPass('');
            }
          }}
        >
          {error && (
            <div className="error" role="alert">
              {error}
            </div>
          )}
          {modal === 'contact' && (
            <>
              <div className="dialog-tabs">
                <button
                  className={contactTab === 'find' ? 'active' : ''}
                  onClick={() => {
                    setContactTab('find');
                    setError('');
                  }}
                >
                  Find someone
                </button>
                <button
                  className={contactTab === 'share' ? 'active' : ''}
                  onClick={() => {
                    setContactTab('share');
                    setError('');
                  }}
                >
                  Share my contact
                </button>
              </div>
              {contactTab === 'find' ? (
                <>
                  <form onSubmit={findContact}>
                    <label>
                      Search people
                      <div className="input-action">
                        <input
                          required
                          value={lookup}
                          onChange={(e) => {
                            setLookup(e.target.value);
                            setCandidate(undefined);
                            setSearchResults([]);
                            setSearched(false);
                          }}
                          autoFocus
                          placeholder="Username or display name"
                        />
                        <button className="primary" disabled={busy}>
                          Find
                        </button>
                      </div>
                    </label>
                  </form>
                  {candidate && (
                    <div className="candidate">
                      <div className="candidate-heading">
                        <Avatar profile={candidate} />
                        <div>
                          <h3>{candidateNames?.name}</h3>
                          {candidateNames?.detail && (
                            <span className="muted">{candidateNames.detail}</span>
                          )}
                        </div>
                      </div>
                      <button
                        className="primary full"
                        disabled={busy}
                        onClick={() => startConversation(candidate, true)}
                      >
                        <MessageCircle size={17} /> Start conversation
                      </button>
                    </div>
                  )}
                  {searchResults.length > 0 && (
                    <div className="people-results" role="list" aria-label="People">
                      {searchResults.map((profile) => {
                        const { name, detail } = contactNames(profile);
                        return (
                          <button
                            className="person-result"
                            key={profile.fingerprint}
                            aria-label={`Message ${name}${detail ? ' ' + detail : ''}`}
                            onClick={() => startConversation(profile)}
                            disabled={busy}
                          >
                            <Avatar profile={profile} />
                            <span>
                              <strong>{name}</strong>
                              {detail && <small>{detail}</small>}
                            </span>
                            <MessageCircle size={17} />
                          </button>
                        );
                      })}
                    </div>
                  )}
                  {searched && !searchResults.length && (
                    <p className="search-empty">No people found.</p>
                  )}
                  <div className="share-prompt">
                    <QrCode size={19} />
                    <span>Share a link or QR code</span>
                    <button className="text-button" onClick={() => setContactTab('share')}>
                      Share link
                    </button>
                  </div>
                </>
              ) : (
                <div className="contact-share">
                  {own && (
                    <div className="share-profile">
                      <Avatar profile={own} large />
                      <h3>{contactNames(own).name}</h3>
                    </div>
                  )}
                  <div className="qr-code" role="img" aria-label="Your contact QR code">
                    <QRCodeCanvas
                      value={contactLink(vault!.fingerprint, window.location.origin)}
                      size={192}
                      level="M"
                      marginSize={3}
                      bgColor="#ffffff"
                      fgColor="#161923"
                    />
                  </div>
                  <p className="field-note">Scan to open your contact.</p>

                  <button
                    className="primary full"
                    aria-label="Copy contact link"
                    disabled={busy}
                    onClick={copyContactLink}
                  >
                    {copied ? <Check size={17} /> : <Copy size={17} />}
                    {copied ? 'Copied' : 'Copy link'}
                  </button>
                </div>
              )}
            </>
          )}
          {modal === 'profile' && (
            <form className="profile-editor" onSubmit={saveProfile}>
              <div className="profile-photo-editor">
                <div className="profile-photo">
                  {avatar ? (
                    <img src={avatar} alt="Profile preview" />
                  ) : (
                    <Identicon fingerprint={vault!.fingerprint} />
                  )}
                  <button
                    type="button"
                    className="photo-edit-button"
                    aria-label="Change photo"
                    onClick={() => photoInput.current?.click()}
                  >
                    <Camera size={16} />
                  </button>
                </div>
                <div className="photo-actions">
                  <button
                    className="text-button"
                    type="button"
                    onClick={() => photoInput.current?.click()}
                  >
                    Change photo
                  </button>
                  {avatar && (
                    <button
                      className="text-button subtle"
                      type="button"
                      onClick={() => setAvatar(null)}
                    >
                      Remove
                    </button>
                  )}
                </div>
                <input
                  hidden
                  ref={photoInput}
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  aria-label="Profile picture"
                  onChange={(event) => {
                    const file = event.target.files?.[0];
                    if (file) void changePhoto(file);
                    event.target.value = '';
                  }}
                />
              </div>
              <label>
                Display name
                <input
                  maxLength={64}
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                  autoComplete="name"
                />
              </label>
              <label>
                Username
                <div className="username-field">
                  <span aria-hidden="true">@</span>
                  <input
                    pattern="[a-z0-9_]{3,24}"
                    maxLength={24}
                    value={username}
                    onChange={(e) => setUsername(e.target.value)}
                    autoComplete="off"
                  />
                </div>
              </label>
              <label>
                Status
                <textarea
                  maxLength={160}
                  rows={2}
                  value={status}
                  onChange={(e) => setStatus(e.target.value)}
                />
              </label>
              <div className="profile-actions">
                <button
                  type="button"
                  className="secondary"
                  disabled={busy}
                  onClick={() => setModal(null)}
                >
                  Cancel
                </button>
                <button className="primary" disabled={busy}>
                  {busy ? 'Saving…' : 'Save changes'}
                </button>
              </div>
            </form>
          )}
          {modal === 'contact-identity' && active && (
            <>
              <div className="candidate-heading contact-profile-heading">
                <Avatar profile={active.profile} />
                <div>
                  <h3>{activeNames?.name}</h3>
                  {activeNames?.detail && <span className="muted">{activeNames.detail}</span>}
                </div>
              </div>
              {dataOf(active.profile).status && (
                <p className="contact-status">{dataOf(active.profile).status}</p>
              )}
              <ContactPublicKey key={active.profile.fingerprint} profile={active.profile} />
              <ContactVerification
                key={conversationId(vault!.fingerprint, active.profile.fingerprint)}
                identityPair={conversationId(vault!.fingerprint, active.profile.fingerprint)}
                verified={active.verified}
                busy={busy}
                onChange={() =>
                  run(async () => {
                    await remember(active.profile, !active.verified);
                  })
                }
              />
            </>
          )}
          {modal === 'gridlink' && active && (
            <div className="gridlink-panel">
              <p className="field-note">
                Each session key combines ML-KEM-768, a pre-shared AES-256 key and a simulated QKD
                key. It stays secret while any one of them holds.
              </p>
              {link ? (
                <div className={`gridlink-status status-${link.status}`}>
                  <strong>{describeLink(link)}</strong>
                  <ul>
                    {grid.families.map((family) => {
                      const used = link.families.includes(family);
                      const note = link.notes.find((n) => n.family === family);
                      return (
                        <li key={family} className={used ? 'ok' : 'off'}>
                          {used ? '✓' : '✗'} {grid.familyLabel[family]}
                          {note && !used && <span> ({note.detail})</span>}
                        </li>
                      );
                    })}
                  </ul>
                  {link.keyFingerprint && (
                    <p className="field-note">
                      Compare key {link.keyFingerprint} with your contact to confirm the session.
                    </p>
                  )}
                </div>
              ) : (
                <p className="field-note">No Grid Link session with this contact yet.</p>
              )}
              <label>
                Pre-shared key (64 hex characters, shared out of band)
                <div className="input-action">
                  <input
                    value={gridPolicyDraft.psk ?? ''}
                    spellCheck={false}
                    autoComplete="off"
                    placeholder="No pre-shared key"
                    onChange={(e) =>
                      setGridPolicyDraft({ ...gridPolicyDraft, psk: e.target.value || null })
                    }
                  />
                  <button
                    type="button"
                    className="secondary"
                    onClick={() => setGridPolicyDraft({ ...gridPolicyDraft, psk: grid.newPsk() })}
                  >
                    Generate
                  </button>
                </div>
              </label>
              <label className="check-row">
                <input
                  type="checkbox"
                  checked={gridPolicyDraft.qkd}
                  onChange={(e) =>
                    setGridPolicyDraft({ ...gridPolicyDraft, qkd: e.target.checked })
                  }
                />
                This link has a QKD fiber
              </label>
              <fieldset className="gridlink-revoke">
                <legend>Revoke a family (policy switch, no code change)</legend>
                {grid.families.map((family) => (
                  <label className="check-row" key={family}>
                    <input
                      type="checkbox"
                      checked={gridPolicyDraft.revoked.includes(family)}
                      onChange={(e) =>
                        setGridPolicyDraft({
                          ...gridPolicyDraft,
                          revoked: e.target.checked
                            ? [...gridPolicyDraft.revoked, family]
                            : gridPolicyDraft.revoked.filter((f) => f !== family),
                        })
                      }
                    />
                    {grid.familyLabel[family]}
                  </label>
                ))}
              </fieldset>
              <label>
                Families required for SECURE
                <select
                  value={gridPolicyDraft.minFamilies}
                  onChange={(e) =>
                    setGridPolicyDraft({ ...gridPolicyDraft, minFamilies: Number(e.target.value) })
                  }
                >
                  <option value={1}>1</option>
                  <option value={2}>2</option>
                  <option value={3}>3</option>
                </select>
              </label>
              <label className="check-row">
                <input
                  type="checkbox"
                  checked={gridPolicyDraft.failClosed}
                  onChange={(e) =>
                    setGridPolicyDraft({ ...gridPolicyDraft, failClosed: e.target.checked })
                  }
                />
                Fail closed (refuse to send below that number)
              </label>
              {fiber && (
                <label>
                  Demo: eavesdropper on the fiber ({Math.round(fiber.spy * 100)}% of photons)
                  <input
                    type="range"
                    min={0}
                    max={100}
                    step={10}
                    value={Math.round(fiber.spy * 100)}
                    onChange={(e) => void tapFiber(Number(e.target.value) / 100)}
                  />
                </label>
              )}
              <div className="gridlink-actions">
                <button
                  type="button"
                  className="secondary"
                  disabled={busy}
                  onClick={saveGridPolicy}
                >
                  Save policy
                </button>
                {requestPeers.includes(active.profile.fingerprint) && (
                  <button
                    type="button"
                    className="primary"
                    disabled={busy}
                    onClick={acceptGridRequest}
                  >
                    Accept request
                  </button>
                )}
                <button type="button" className="primary" disabled={busy} onClick={startGrid}>
                  {busy ? 'Working…' : 'Establish new session'}
                </button>
              </div>
            </div>
          )}
          {modal === 'export' && (
            <form onSubmit={exportIdentity}>
              <label>
                Export format
                <select
                  value={exportFormat}
                  onChange={(e) => setExportFormat(e.target.value as 'backup' | 'key' | 'public')}
                >
                  <option value="backup">Account backup</option>
                  <option value="public">Public key</option>
                  <option value="key">Private key</option>
                </select>
              </label>
              {exportFormat !== 'public' && (
                <>
                  <label>
                    Export password (optional)
                    <input
                      type="password"
                      value={exportPass}
                      onChange={(e) => setExportPass(e.target.value)}
                      autoComplete="new-password"
                      autoFocus
                      placeholder="No password"
                    />
                  </label>
                  <p className="field-note">Leave blank to export without a password.</p>
                </>
              )}
              <button className="primary full" disabled={busy}>
                {busy ? 'Exporting…' : 'Export'}
                <ArrowDownToLine size={16} />
              </button>
            </form>
          )}
          {modal === 'rejected' && (
            <>
              <p className="field-note">
                These messages could not be opened. Ask the sender to resend them.
              </p>
              {rejected.map((item, index) => (
                <div className="rejected-record" key={item.row.cursor}>
                  <span>Message {index + 1}</span>
                </div>
              ))}
            </>
          )}
        </Modal>
      )}
    </div>
  );
}
