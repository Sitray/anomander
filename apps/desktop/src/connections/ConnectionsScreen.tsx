// DK-11: the connections screen: the servers of `mcp.json`, added, edited and removed one at a
// time. Presentational: the shell's view in, one `ConnectionInput` or a name out.
//
// AC12 (T8): the ready-made connections come first, one "Conectar" each; the form for any other
// server waits behind "Avanzado". A ready-made one goes through the same `onSave` as the form,
// and a remote one then through the same `onConnectOAuth` as its row.
//
// A value (of a variable or a header) is typed into an uncontrolled field and kept in a ref, so
// it never enters React state or a DOM attribute, and it is dropped once saved. The shell never
// sends one back: of what is stored the screen only has the names.
//
// DK-24 AC3: with the daemon's channel, each server lists the tools allowed with "Permitir
// siempre", each with "Quitar". The daemon keeps them, not the file.
import { type ChatConnectionGrant, OAUTH_CONNECTIONS } from '@anomander/protocol';
import { type FormEvent, useEffect, useId, useRef, useState } from 'react';
import { Field } from '../setup/SetupScreen.tsx';
import type {
  ConnectionInput,
  ConnectionServer,
  ConnectionsView,
  LocalChannel,
  OAuthConnect,
} from '../shell.ts';
import { ErrorBlock } from '../status/StatusBar.tsx';
import { strings } from '../strings.ts';
import { messageOf } from '../ui/message-of.ts';
import { useConnectionGrants } from './use-connection-grants.ts';
import { boxed, isServerName, isServerUrl, unboxed } from './validation.ts';
import { hasWebSearch, webSearchInput } from './web-search.ts';

export interface ConnectionsScreenProps {
  /** Reads the servers; rejects with the shell's own message. */
  load: () => Promise<ConnectionsView>;
  /** Saves one server and resolves with the servers now in the file; rejects as the shell does. */
  onSave: (server: ConnectionInput) => Promise<ConnectionsView>;
  /** Removes one server; otherwise as `onSave`. */
  onRemove: (name: string) => Promise<ConnectionsView>;
  /** Connects an HTTP server with OAuth; rejects with the shell's own message. Without it, none. */
  onConnectOAuth?: (name: string) => Promise<OAuthConnect>;
  /** Forgets the OAuth tokens of a server; otherwise as `onRemove`. */
  onForgetOAuth?: (name: string) => Promise<ConnectionsView>;
  /**
   * DK-24 AC3: the daemon's channel, for the tools allowed always; `null` while it is not
   * running. Without it, none is listed.
   */
  channel?: LocalChannel | null;
  onClose: () => void;
}

/** What the screen last said about OAuth, under the list. */
type OAuthNote =
  | { kind: 'authorizing' }
  | { kind: 'forgetting' }
  | { kind: 'outcome'; outcome: OAuthConnect['outcome'] }
  | { kind: 'forgotten' }
  | { kind: 'failed'; what: 'connect' | 'forget'; message: string };

const { connections: text } = strings;

/** One card of the ready-made connections. */
interface Connector {
  title: string;
  about: string;
  /** Its server is in the file, and authorized when it asks for OAuth. */
  connected: boolean;
  connect: () => Promise<void>;
}

type FieldName = 'name' | 'command' | 'url' | 'valueName' | 'value';
type Errors = Partial<Record<FieldName, string>>;
/** What saving will do to a value. */
type ValueChange = 'store' | 'remove';

interface FormProps {
  /** The server to edit; `null` adds one. */
  server: ConnectionServer | null;
  /** The names of the other servers. */
  taken: string[];
  onSave: ConnectionsScreenProps['onSave'];
  onSaved: (view: ConnectionsView) => void;
  onCancel: () => void;
}

function ServerForm({ server, taken, onSave, onSaved, onCancel }: FormProps) {
  const [name, setName] = useState(server?.name ?? '');
  const [kind, setKind] = useState(server?.kind ?? 'process');
  const [command, setCommand] = useState(server?.kind === 'process' ? server.command : '');
  const [args, setArgs] = useState(server?.kind === 'process' ? boxed(server.args) : '');
  const [url, setUrl] = useState(server?.kind === 'http' ? server.url : '');
  const [readOnly, setReadOnly] = useState(boxed(server?.readOnly ?? []));
  const [valueName, setValueName] = useState('');
  const [changes, setChanges] = useState<Record<string, ValueChange>>({});
  const [errors, setErrors] = useState<Errors>({});
  const [saving, setSaving] = useState(false);
  const [rejection, setRejection] = useState<string | null>(null);

  const value = useRef<HTMLInputElement>(null);
  /** The values to store, by name. Never rendered. */
  const typed = useRef(new Map<string, string>());
  const heading = useRef<HTMLHeadingElement>(null);
  const ids = useId();

  // The form replaces the list: start reading it from its title.
  useEffect(() => heading.current?.focus(), []);

  const stored = server?.values ?? [];
  const isStored = (valueName: string) => stored.some((kept) => kept.name === valueName);

  const change = (valueName: string, to: ValueChange | undefined) => {
    setChanges(({ [valueName]: _dropped, ...rest }) =>
      to === undefined ? rest : { ...rest, [valueName]: to },
    );
    if (to !== 'store') typed.current.delete(valueName);
  };

  /**
   * Takes the value typed in the "add" row, when there is one. Returns what is wrong with it, or
   * `null` when it was taken or the row is empty.
   */
  const takeTypedValue = (required: boolean): Errors | null => {
    const typedName = valueName.trim();
    const typedValue = value.current?.value.trim() ?? '';
    if (typedName === '' && typedValue === '' && !required) return null;
    if (typedName === '') return { valueName: text.valueNameMissing };
    if (typedValue === '') return { value: text.valueMissing };
    typed.current.set(typedName, typedValue);
    change(typedName, 'store');
    if (value.current !== null) value.current.value = '';
    setValueName('');
    return null;
  };

  const addValue = () => {
    const wrong = takeTypedValue(true);
    setErrors(({ valueName: _name, value: _value, ...rest }) => ({ ...rest, ...wrong }));
  };

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (saving) return;
    const serverName = name.trim();
    const target =
      kind === 'process'
        ? {
            kind,
            command: command.trim(),
            args: unboxed(args, server?.kind === 'process' ? server.args : undefined),
          }
        : { kind, url: url.trim() };
    const wrong: Errors = {
      ...(!isServerName(serverName)
        ? { name: text.nameInvalid }
        : taken.includes(serverName)
          ? { name: text.nameTaken }
          : {}),
      ...(target.kind === 'process' && target.command === ''
        ? { command: text.commandMissing }
        : {}),
      ...(target.kind === 'http' && !isServerUrl(target.url) ? { url: text.urlInvalid } : {}),
      // A value typed but not added is still meant to be saved.
      ...takeTypedValue(false),
    };
    setErrors(wrong);
    setRejection(null);
    if (Object.keys(wrong).length > 0) return;

    // Read from the ref as well: the `change` of `takeTypedValue` has not reached `changes` yet.
    const kept = stored
      .map((keptValue) => keptValue.name)
      .filter((keptName) => changes[keptName] !== 'remove' || typed.current.has(keptName));
    const added = [...typed.current.keys()].filter((typedName) => !isStored(typedName));
    const input: ConnectionInput = {
      ...(server === null ? {} : { original: server.name }),
      name: serverName,
      ...target,
      values: [...kept, ...added].map((valueName) => {
        const typedValue = typed.current.get(valueName);
        // Without a value the shell keeps the one it has.
        return typedValue === undefined
          ? { name: valueName }
          : { name: valueName, value: typedValue };
      }),
      readOnly: unboxed(readOnly, server?.readOnly),
    };

    setSaving(true);
    try {
      const saved = await onSave(input);
      typed.current.clear();
      onSaved(saved);
    } catch (error) {
      setRejection(messageOf(error));
      setSaving(false);
    }
  };

  const valueNames = [
    ...stored.map((kept) => kept.name),
    ...Object.keys(changes).filter((changed) => !isStored(changed)),
  ];
  const valueError = errors.valueName ?? errors.value;
  const hasErrors = Object.keys(errors).length > 0;
  const valuesLabel = kind === 'process' ? text.env : text.headers;
  const valuesHelp = kind === 'process' ? text.envHelp : text.headersHelp;

  return (
    <form
      className="setup"
      noValidate
      onSubmit={submit}
      onKeyDown={(event) => {
        if (event.key === 'Escape' && !saving) onCancel();
      }}
    >
      <div className="setup-body">
        <div className="setup-intro">
          <h2 ref={heading} tabIndex={-1}>
            {server === null ? text.newTitle : text.editTitle(server.name)}
          </h2>
        </div>

        <div className="setup-group">
          <Field label={text.name} help={text.nameHelp} error={errors.name}>
            {({ id, describedBy, invalid }) => (
              <input
                id={id}
                autoComplete="off"
                autoCapitalize="off"
                spellCheck={false}
                maxLength={40}
                value={name}
                aria-describedby={describedBy}
                aria-invalid={invalid}
                onChange={(event) => setName(event.target.value)}
              />
            )}
          </Field>
          <div className="field">
            <label htmlFor={`${ids}-kind`}>{text.kind}</label>
            <select
              id={`${ids}-kind`}
              className="plain"
              value={kind}
              onChange={(event) => setKind(event.target.value === 'http' ? 'http' : 'process')}
            >
              <option value="process">{text.kindProcess}</option>
              <option value="http">{text.kindHttp}</option>
            </select>
          </div>
          {kind === 'process' ? (
            <>
              <Field label={text.command} help={text.commandHelp} error={errors.command}>
                {({ id, describedBy, invalid }) => (
                  <input
                    id={id}
                    className="code"
                    autoComplete="off"
                    autoCapitalize="off"
                    spellCheck={false}
                    value={command}
                    aria-describedby={describedBy}
                    aria-invalid={invalid}
                    onChange={(event) => setCommand(event.target.value)}
                  />
                )}
              </Field>
              <Field label={text.args} help={text.argsHelp}>
                {({ id, describedBy }) => (
                  <textarea
                    id={id}
                    className="code"
                    rows={3}
                    autoCapitalize="off"
                    spellCheck={false}
                    value={args}
                    aria-describedby={describedBy}
                    onChange={(event) => setArgs(event.target.value)}
                  />
                )}
              </Field>
            </>
          ) : (
            <Field label={text.url} help={text.urlHelp} error={errors.url}>
              {({ id, describedBy, invalid }) => (
                <input
                  id={id}
                  className="code"
                  inputMode="url"
                  placeholder="https://example.com/mcp"
                  autoComplete="off"
                  autoCapitalize="off"
                  spellCheck={false}
                  value={url}
                  aria-describedby={describedBy}
                  aria-invalid={invalid}
                  onChange={(event) => setUrl(event.target.value)}
                />
              )}
            </Field>
          )}
        </div>

        <fieldset>
          <legend>{valuesLabel}</legend>
          <p className="fieldset-note">{valuesHelp}</p>
          {valueNames.length === 0 ? (
            <p className="keys-none">{text.envNone}</p>
          ) : (
            <ul className="keys" aria-label={valuesLabel}>
              {valueNames.map((valueName) => {
                const kept = stored.find((candidate) => candidate.name === valueName);
                const to = changes[valueName];
                const state =
                  to === 'remove'
                    ? text.valueRemoved
                    : to === 'store'
                      ? kept === undefined
                        ? text.valueNew
                        : text.valueReplaced
                      : kept?.stored
                        ? text.valueStored
                        : text.valueEmpty;
                // A kept value is marked for removal; any pending change is taken back.
                const undo = to !== undefined && kept !== undefined;
                const label =
                  to === 'remove'
                    ? text.undoValue(valueName)
                    : undo
                      ? text.undoValueChange(valueName)
                      : text.removeValue(valueName);
                return (
                  <li key={valueName} data-change={to}>
                    <span className="key-name">{valueName}</span>
                    <span className="key-state">{state}</span>
                    <button
                      type="button"
                      className="link"
                      aria-label={label}
                      onClick={() => change(valueName, to === undefined ? 'remove' : undefined)}
                    >
                      {undo ? strings.setup.undo : text.remove}
                    </button>
                  </li>
                );
              })}
            </ul>
          )}

          <div className="key-add">
            <div className="field" data-invalid={errors.valueName === undefined ? undefined : ''}>
              <label htmlFor={`${ids}-value-name`}>
                {kind === 'process' ? text.envName : text.headerName}
              </label>
              <input
                id={`${ids}-value-name`}
                className="code"
                autoComplete="off"
                autoCapitalize="off"
                spellCheck={false}
                value={valueName}
                aria-invalid={errors.valueName !== undefined}
                aria-describedby={`${ids}-value-note`}
                onChange={(event) => setValueName(event.target.value)}
              />
            </div>
            <div className="field" data-invalid={errors.value === undefined ? undefined : ''}>
              <label htmlFor={`${ids}-value`}>{text.value}</label>
              <div className="key-add-row">
                <input
                  ref={value}
                  id={`${ids}-value`}
                  type="password"
                  autoComplete="off"
                  spellCheck={false}
                  aria-invalid={errors.value !== undefined}
                  aria-describedby={`${ids}-value-note`}
                  onKeyDown={(event) => {
                    // Enter in this row adds the value; it must not save the whole form.
                    if (event.key !== 'Enter') return;
                    event.preventDefault();
                    addValue();
                  }}
                />
                <button type="button" className="button" onClick={addValue}>
                  {text.addValue}
                </button>
              </div>
            </div>
            {valueError !== undefined && (
              <p className="field-note key-add-note" id={`${ids}-value-note`}>
                {valueError}
              </p>
            )}
          </div>
        </fieldset>

        <div className="setup-group">
          <Field label={text.readOnly} help={text.readOnlyHelp}>
            {({ id, describedBy }) => (
              <textarea
                id={id}
                className="code"
                rows={3}
                autoCapitalize="off"
                spellCheck={false}
                value={readOnly}
                aria-describedby={describedBy}
                onChange={(event) => setReadOnly(event.target.value)}
              />
            )}
          </Field>
        </div>
      </div>

      <footer className="setup-footer">
        {rejection !== null && (
          <div className="setup-alert" role="alert">
            <p>{strings.setup.rejected}</p>
            <ErrorBlock label={strings.status.errorDetail}>{rejection}</ErrorBlock>
          </div>
        )}
        <p className="setup-message" role="status" data-kind={hasErrors ? 'error' : 'note'}>
          {hasErrors ? strings.setup.fixFields : text.restartNote}
        </p>
        <div className="setup-actions">
          <button type="button" className="button" disabled={saving} onClick={onCancel}>
            {text.cancel}
          </button>
          <button type="submit" className="button primary" disabled={saving}>
            {saving ? text.saving : text.save}
          </button>
        </div>
      </footer>
    </form>
  );
}

export function ConnectionsScreen({
  load,
  onSave,
  onRemove,
  onConnectOAuth,
  onForgetOAuth,
  channel,
  onClose,
}: ConnectionsScreenProps) {
  const granted = useConnectionGrants(channel);
  const [view, setView] = useState<ConnectionsView | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  /** The server in the form: `null` adds one, `undefined` shows the list. */
  const [editing, setEditing] = useState<ConnectionServer | null | undefined>(undefined);
  /** The server whose removal waits for a yes. */
  const [asked, setAsked] = useState<string | null>(null);
  const [removing, setRemoving] = useState(false);
  const [rejection, setRejection] = useState<string | null>(null);
  const [oauth, setOAuth] = useState<OAuthNote | null>(null);
  /** AC12: a ready-made server being saved, the card whose "Conectar" runs, and a refusal. */
  const [adding, setAdding] = useState(false);
  const [connecting, setConnecting] = useState<string | null>(null);
  const [connectorRejection, setConnectorRejection] = useState<{
    title: string;
    message: string;
  } | null>(null);
  /** Whether "Avanzado" shows the way to the form. */
  const [advanced, setAdvanced] = useState(false);
  const heading = useRef<HTMLHeadingElement>(null);
  const question = useId();

  // biome-ignore lint/correctness/useExhaustiveDependencies: `attempt` asks for another read.
  useEffect(() => {
    let gone = false;
    load().then(
      (read) => {
        if (!gone) setView(read);
      },
      (error: unknown) => {
        if (!gone) setLoadError(messageOf(error));
      },
    );
    return () => {
      gone = true;
    };
  }, [load, attempt]);

  // The screen replaces the chat, and the list replaces the form: start reading from the title.
  const listed = editing === undefined;
  useEffect(() => {
    if (listed) heading.current?.focus();
  }, [listed]);

  if (editing !== undefined && view !== null) {
    return (
      <ServerForm
        server={editing}
        taken={view.servers.map((server) => server.name).filter((name) => name !== editing?.name)}
        onSave={onSave}
        onSaved={(saved) => {
          setView(saved);
          setEditing(undefined);
        }}
        onCancel={() => setEditing(undefined)}
      />
    );
  }

  const settle = () => {
    setAsked(null);
    // The buttons that had the focus are gone.
    heading.current?.focus();
  };

  const remove = async (name: string) => {
    setRemoving(true);
    setRejection(null);
    try {
      setView(await onRemove(name));
    } catch (error) {
      setRejection(messageOf(error));
    }
    setRemoving(false);
    settle();
  };

  const changeable = view !== null && view.invalid === null;
  /** One OAuth connection or forgetting at a time, and nothing else meanwhile. */
  const busy = removing || adding || oauth?.kind === 'authorizing' || oauth?.kind === 'forgetting';
  /**
   * The screen can be left while the browser waits: the shell keeps what it brings. Not while
   * a change of the file or the Keychain is halfway.
   */
  const held = removing || adding || oauth?.kind === 'forgetting';

  const connect = async (name: string) => {
    if (onConnectOAuth === undefined || busy) return;
    setRejection(null);
    setOAuth({ kind: 'authorizing' });
    let outcome: OAuthConnect['outcome'];
    try {
      ({ outcome } = await onConnectOAuth(name));
    } catch (error) {
      setOAuth({ kind: 'failed', what: 'connect', message: messageOf(error) });
      return;
    }
    setOAuth({ kind: 'outcome', outcome });
    // The shell kept the tokens: the list says so once read again, or at the next opening.
    if (outcome === 'connected') {
      try {
        setView(await load());
      } catch {
        // The connection stands; the list shows it once it can be read.
      }
    }
  };

  const forget = async (name: string) => {
    if (onForgetOAuth === undefined || busy) return;
    setRejection(null);
    setOAuth({ kind: 'forgetting' });
    try {
      setView(await onForgetOAuth(name));
      setOAuth({ kind: 'forgotten' });
    } catch (error) {
      setOAuth({ kind: 'failed', what: 'forget', message: messageOf(error) });
    }
    heading.current?.focus();
  };

  /** Saves a ready-made server as the form would; `false` when the shell refused. */
  const addConnector = async (title: string, server: ConnectionInput): Promise<boolean> => {
    setRejection(null);
    setConnectorRejection(null);
    setAdding(true);
    try {
      setView(await onSave(server));
      return true;
    } catch (error) {
      setConnectorRejection({ title, message: messageOf(error) });
      return false;
    } finally {
      setAdding(false);
    }
  };

  /** Runs one card's "Conectar", and nothing else meanwhile. */
  const run = (title: string, work: () => Promise<unknown>) => async () => {
    if (busy) return;
    setConnecting(title);
    await work();
    setConnecting(null);
  };

  const connectors: Connector[] = !changeable
    ? []
    : [
        // A remote one needs the OAuth connection of the shell.
        ...(onConnectOAuth === undefined ? [] : OAUTH_CONNECTIONS).map((preset) => {
          // Found by its address: the principal may have named it otherwise.
          const server = view.servers.find(
            (candidate) => candidate.kind === 'http' && candidate.url === preset.url,
          );
          return {
            title: preset.name,
            about: text.connectorAbout[preset.name],
            connected: server?.oauth === true,
            connect: run(preset.name, async () => {
              // Saved before and not authorized, as when the browser was left: authorize only.
              const saved =
                server !== undefined ||
                (await addConnector(preset.name, {
                  name: preset.name,
                  kind: 'http',
                  url: preset.url,
                  values: [],
                  readOnly: [],
                }));
              if (saved) await connect(server?.name ?? preset.name);
            }),
          };
        }),
        {
          title: text.webSearch,
          about: text.webSearchAbout,
          // T17: once a server has its name, it is edited or removed like any other.
          connected: hasWebSearch(view),
          connect: run(text.webSearch, () => addConnector(text.webSearch, webSearchInput())),
        },
      ];
  const offersWebSearch = connectors.some(
    (connector) => connector.title === text.webSearch && !connector.connected,
  );

  const said =
    oauth === null || oauth.kind === 'failed'
      ? ''
      : oauth.kind === 'authorizing'
        ? text.authorizing
        : oauth.kind === 'forgetting'
          ? text.forgetting
          : oauth.kind === 'forgotten'
            ? text.oauthForgotten
            : text.oauthOutcome[oauth.outcome];

  return (
    <section
      className="setup"
      aria-labelledby={`${question}-title`}
      onKeyDown={(event) => {
        if (event.key === 'Escape' && !held) onClose();
      }}
    >
      <div className="setup-body">
        <div className="setup-intro">
          <h2 ref={heading} id={`${question}-title`} tabIndex={-1}>
            {text.title}
          </h2>
          <p>{text.intro}</p>
        </div>

        {connectors.length > 0 && (
          <section className="connectors" aria-labelledby={`${question}-connectors`}>
            <h3 id={`${question}-connectors`}>{text.connectors}</h3>
            <p className="fieldset-note">{text.connectorsIntro}</p>
            <ul className="connector-list" aria-label={text.connectors}>
              {connectors.map((connector) => (
                <li key={connector.title} className="connector">
                  <span className="connector-name">{connector.title}</span>
                  <span className="connector-about">{connector.about}</span>
                  {connector.connected ? (
                    <span className="connector-state">{text.connectorConnected}</span>
                  ) : (
                    <button
                      type="button"
                      className="button"
                      aria-label={
                        connecting === connector.title
                          ? text.connecting
                          : text.connectFor(connector.title)
                      }
                      aria-describedby={
                        connector.title === text.webSearch ? `${question}-web` : undefined
                      }
                      disabled={busy}
                      onClick={connector.connect}
                    >
                      {connecting === connector.title ? text.connecting : text.connect}
                    </button>
                  )}
                </li>
              ))}
            </ul>
            {offersWebSearch && (
              <p className="field-note" id={`${question}-web`}>
                {text.webSearchNote}
              </p>
            )}
          </section>
        )}

        <div className="servers">
          {changeable && <h3>{text.servers}</h3>}
          {loadError !== null ? (
            <div className="setup-alert" role="alert">
              <p>{text.loadFailed}</p>
              <ErrorBlock label={strings.status.errorDetail}>{loadError}</ErrorBlock>
              <button
                type="button"
                className="link"
                onClick={() => {
                  setLoadError(null);
                  setAttempt(attempt + 1);
                }}
              >
                {strings.status.retry}
              </button>
            </div>
          ) : view === null ? (
            <p className="keys-none" role="status">
              {text.loading}
            </p>
          ) : view.invalid !== null ? (
            <div className="setup-alert" role="alert">
              <p>{text.invalid}</p>
              <ErrorBlock label={strings.status.errorDetail}>{view.invalid}</ErrorBlock>
            </div>
          ) : view.servers.length === 0 ? (
            <p className="keys-none">{text.none}</p>
          ) : (
            <ul className="keys" aria-label={text.servers}>
              {view.servers.map((server) => (
                <li key={server.name}>
                  <span className="key-name">{server.name}</span>
                  <span className="key-state server-target">
                    {server.kind === 'process'
                      ? [server.command, ...server.args].join(' ')
                      : server.url}
                  </span>
                  {asked === server.name ? (
                    <span className="server-confirm">
                      <span id={question}>{text.confirmRemove(server.name)}</span>
                      <button
                        type="button"
                        className="link"
                        aria-describedby={question}
                        disabled={removing}
                        onClick={() => remove(server.name)}
                      >
                        {removing ? text.removing : text.confirmRemoveYes}
                      </button>
                      <button
                        type="button"
                        className="link"
                        aria-describedby={question}
                        // biome-ignore lint/a11y/noAutofocus: the button it replaces had the focus.
                        autoFocus
                        disabled={removing}
                        onClick={settle}
                      >
                        {text.keepServer}
                      </button>
                    </span>
                  ) : (
                    <>
                      <button
                        type="button"
                        className="link"
                        aria-label={text.editServer(server.name)}
                        disabled={busy}
                        onClick={() => setEditing(server)}
                      >
                        {text.edit}
                      </button>
                      <button
                        type="button"
                        className="link"
                        aria-label={text.removeServer(server.name)}
                        disabled={busy}
                        onClick={() => {
                          setRejection(null);
                          setAsked(server.name);
                        }}
                      >
                        {text.remove}
                      </button>
                    </>
                  )}
                  <AlwaysAllowed
                    server={server.name}
                    grants={
                      granted.grants.state === 'ready'
                        ? granted.grants.items.filter((grant) => grant.server === server.name)
                        : []
                    }
                    disabled={granted.revoking}
                    onRevoke={granted.revoke}
                  />
                  {server.kind === 'http' && onConnectOAuth !== undefined && (
                    <span className="server-oauth">
                      {server.oauth && (
                        <span className="server-oauth-state">{text.oauthConnected}</span>
                      )}
                      <button
                        type="button"
                        className="link"
                        aria-label={
                          server.oauth
                            ? text.reconnectOAuthFor(server.name)
                            : text.connectOAuthFor(server.name)
                        }
                        disabled={busy}
                        onClick={() => connect(server.name)}
                      >
                        {server.oauth ? text.reconnectOAuth : text.connectOAuth}
                      </button>
                      {server.oauth && onForgetOAuth !== undefined && (
                        <button
                          type="button"
                          className="link"
                          aria-label={text.forgetOAuthFor(server.name)}
                          disabled={busy}
                          onClick={() => forget(server.name)}
                        >
                          {text.forgetOAuth}
                        </button>
                      )}
                    </span>
                  )}
                </li>
              ))}
            </ul>
          )}
          {granted.grants.state === 'failed' && <p className="field-note">{text.grantsFailed}</p>}
        </div>

        {changeable && (
          <div className="advanced">
            <button
              type="button"
              className="link disclosure"
              aria-expanded={advanced}
              aria-controls={`${question}-advanced`}
              onClick={() => setAdvanced(!advanced)}
            >
              {text.advanced}
            </button>
            {advanced && (
              <div className="advanced-body" id={`${question}-advanced`}>
                <p className="field-note">{text.advancedNote}</p>
                <button
                  type="button"
                  className="button"
                  disabled={busy}
                  onClick={() => setEditing(null)}
                >
                  {text.add}
                </button>
              </div>
            )}
          </div>
        )}
      </div>

      <footer className="setup-footer">
        {oauth?.kind === 'failed' && (
          <div className="setup-alert" role="alert">
            <p>{oauth.what === 'connect' ? text.oauthFailed : text.forgetFailed}</p>
            <ErrorBlock label={strings.status.errorDetail}>{oauth.message}</ErrorBlock>
          </div>
        )}
        {onConnectOAuth !== undefined && (
          <p
            className="setup-message"
            role="status"
            data-kind={
              oauth?.kind === 'outcome' && oauth.outcome !== 'connected' ? 'error' : 'note'
            }
          >
            {said}
          </p>
        )}
        {rejection !== null && (
          <div className="setup-alert" role="alert">
            <p>{text.removeRejected}</p>
            <ErrorBlock label={strings.status.errorDetail}>{rejection}</ErrorBlock>
          </div>
        )}
        {granted.problem !== null && (
          <div className="setup-alert" role="alert">
            <p>
              {granted.problem === 'unknown' ? text.revokeGrantUnknown : text.revokeGrantFailed}
            </p>
          </div>
        )}
        {connectorRejection !== null && (
          <div className="setup-alert" role="alert">
            <p>{text.connectorRejected(connectorRejection.title)}</p>
            <ErrorBlock label={strings.status.errorDetail}>{connectorRejection.message}</ErrorBlock>
          </div>
        )}
        <div className="setup-actions">
          <button type="button" className="button" disabled={held} onClick={onClose}>
            {text.close}
          </button>
        </div>
      </footer>
    </section>
  );
}

interface AlwaysAllowedProps {
  server: string;
  /** Its tools allowed with "Permitir siempre". */
  grants: readonly ChatConnectionGrant[];
  disabled: boolean;
  onRevoke: (grantId: number) => void;
}

/** DK-24 AC3: a server's tools allowed always, each with "Quitar"; nothing when it has none. */
function AlwaysAllowed({ server, grants, disabled, onRevoke }: AlwaysAllowedProps) {
  const covers = useId();
  if (grants.length === 0) return null;
  return (
    <span className="server-grants">
      <span className="server-grants-label">{text.alwaysAllowed}</span>
      <ul aria-label={text.alwaysAllowedIn(server)} aria-describedby={covers}>
        {grants.map((grant) => (
          <li key={grant.id}>
            <span className="server-grant-tool">{grant.tool}</span>
            <button
              type="button"
              className="link"
              aria-label={text.revokeGrantFor(grant.tool, server)}
              disabled={disabled}
              onClick={() => onRevoke(grant.id)}
            >
              {text.revokeGrant}
            </button>
          </li>
        ))}
      </ul>
      {/* DK-24 AC3: what "Permitir siempre" covers. */}
      <span id={covers} className="server-grants-note">
        {text.alwaysAllowedCovers}
      </span>
    </span>
  );
}
