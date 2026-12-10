# Frontend Context

## Overview

The `src/context/` directory contains React Context providers that manage
application state shared across multiple pages and components. These providers
centralize authentication and saved media list operations, allowing consumers
to access state without passing it through intermediate components.

The context layer coordinates requests through `src/api/client.js`. The backend
remains responsible for authentication, authorization, and persistent storage.

## Directory structure

```text
context/
├── AuthContext.jsx
├── MediaListsContext.jsx
└── README.md
```

| File | Purpose |
| --- | --- |
| `AuthContext.jsx` | Manages the current authenticated user, session verification, login, logout, username changes, and account deletion. |
| `MediaListsContext.jsx` | Manages favorites and watchlist entries, membership lookups, list retrieval, and membership modifications for the current account. |

## Provider hierarchy

`MediaListsProvider` depends on `useAuth()`, so it must be mounted inside
`AuthProvider`. Components that use either context must be descendants of the
corresponding provider.

```jsx
import {AuthProvider} from "./context/AuthContext";
import {MediaListsProvider} from "./context/MediaListsContext";

<AuthProvider>
    <MediaListsProvider>
        {/* Application pages and components */}
    </MediaListsProvider>
</AuthProvider>
```

This example illustrates the required provider nesting; it omits the
application's router and other layout components.

## AuthContext.jsx

Provides centralized authentication and authenticated user state using React
Context. It exports the `AuthProvider` component and the `useAuth` hook.

### Public exports

#### `AuthProvider({children})`

Provides authentication state and account operations to descendant components.

| Parameter | Type | Description |
| --- | --- | --- |
| `children` | `React.ReactNode` | Components that receive the authentication context. |

**Returns:** A React authentication context provider element.

On mount, the provider calls `authApi.session()` to verify the existing
session. It stores the returned `data.user`, or `null` if a user is not
returned. Any rejected session request also sets the user to `null`.
The initial loading flag is cleared when the request settles, regardless of
success or failure.

The context value is memoized using `loading` and `user` as dependencies.
Its `authenticated` flag is derived from `Boolean(user)` rather than
maintained as a separate state variable.

#### `useAuth()`

Returns the current authentication context.

**Parameters:** None.

**Returns:** An object containing authentication state and account operations
as described below.

**Throws:** `Error` if used outside `AuthProvider`.

### Exposed state

| Property | Type | Description |
| --- | --- | --- |
| `user` | `Object \| null` | Current user information returned by the backend. Initially `null`. |
| `authenticated` | `boolean` | Whether `user` is truthy. |
| `loading` | `boolean` | Whether initial session verification is still pending. Initially `true`. |

The `loading` property represents initial session verification only; it is
not a general-purpose indicator for login, logout, or account operations.
Consumers should maintain their own submission or progress state when needed.

### Exposed operations

#### `login(credentials)`

Authenticates a user and retrieves the resulting session information.

| Parameter | Type | Description |
| --- | --- | --- |
| `credentials` | `Object` | Login credentials accepted by `authApi.login()`. |

**Returns:** `Promise<void>`.

**Throws:** Propagates errors from login or session retrieval.

The operation first awaits `authApi.login(credentials)`, then calls
`authApi.session()` and updates the local user state with `data.user || null`.
A successful login request alone does not update the context; the subsequent
session request must also succeed.

#### `changeUsername(username)`

Changes the current user's username through the account API.

| Parameter | Type | Description |
| --- | --- | --- |
| `username` | `string` | Requested new username. |

**Returns:** `Promise<Object>` — the updated `data.user` object.

**Throws:** Propagates errors from the account API.

On success, the returned user object replaces the current context user.
The operation does not modify the local user on failure.

#### `deleteAccount(password)`

Deletes the authenticated user's account through the account API.

| Parameter | Type | Description |
| --- | --- | --- |
| `password` | `string` | Current password used for verification. |

**Returns:** `Promise<void>`.

**Throws:** Propagates errors from the account API.

Local user state is cleared only after the deletion request succeeds.

#### `logout()`

Requests termination of the current backend session.

**Parameters:** None.

**Returns:** `Promise<void>`.

**Throws:** Propagates errors from `authApi.logout()`.

The local user is cleared in a `finally` block, even if the backend request
fails. As a result, the frontend will consider the user unauthenticated
after a failed logout request, although successful termination of the
backend session is not guaranteed in that case.

### Usage example

```jsx
import {useAuth} from "../context/AuthContext";

function SessionStatus() {
    const {user, authenticated, loading} = useAuth();

    if (loading) return <p>Checking session...</p>;
    if (!authenticated) return <p>Not signed in.</p>;

    return <p>Signed in as {user.username}</p>;
}
```

### Dependencies

- React: `createContext`, `useContext`, `useEffect`, `useMemo`, and `useState`.
- `authApi` from `../api/client`: `session`, `login`, and `logout`.
- `accountApi` from `../api/client`: `changeUsername` and `deleteAccount`.

Refer to [`../api/README.md`](../api/README.md) for the corresponding
frontend API contracts.

## MediaListsContext.jsx

Provides centralized management of the authenticated user's favorites and
watchlist. It loads both lists from the backend, creates membership lookup
sets, and synchronizes successful list modifications with local state.

It exports `MediaListsProvider`, `useSavedLists`, and `mediaKey`.

### Supported values

| Category | Supported values |
| --- | --- |
| List type | `favorite`, `watchlist` |
| Media type for membership modifications | `movie`, `tv` |
| Media ID for membership modifications | Positive safe integer from `1` to `4294967295`, inclusive, after conversion with `Number()`. |

Media identifiers are TMDB IDs. Media type is included in membership keys
because movies and television shows can share the same numeric ID.

### Public exports

#### `MediaListsProvider({children})`

Provides account-specific saved media state and operations to descendant
components.

| Parameter | Type | Description |
| --- | --- | --- |
| `children` | `React.ReactNode` | Components that receive the saved media context. |

**Returns:** A React element containing the account-specific provider.

**Requires:** An ancestor `AuthProvider`.

The provider reads the current `user` from `useAuth()` and renders the
internal `AccountMediaLists` component with a React key of
`user?.id ?? 'guest'`. Changing the account ID remounts this component,
discarding the previous account's local lists, errors, pending state, and
request locks. Its descendants are also remounted.

#### `useSavedLists()`

Returns the current saved media context.

**Parameters:** None.

**Returns:** An object containing lists, membership sets, status flags,
and operations described below.

**Throws:** `Error` if used outside `MediaListsProvider`.

#### `mediaKey(type, id)`

Generates a consistent identifier for a media entry.

| Parameter | Type | Description |
| --- | --- | --- |
| `type` | `string` | Media type, normally `movie` or `tv`. |
| `id` | `number \| string` | TMDB media ID. |

**Returns:** `string` — a key in the format `type:id`, with the ID
converted using `Number(id)`.

```js
mediaKey("movie", 123);   // "movie:123"
mediaKey("tv", "123");    // "tv:123"
mediaKey("movie", "123"); // "movie:123"
```

This helper does not validate the type or ID. Use valid input when
constructing lookup keys; membership modification validation occurs in
`toggle()`.

### Exposed state

| Property | Type | Description |
| --- | --- | --- |
| `lists` | `Object` | Contains the `favorite` and `watchlist` arrays. Both are initially empty. |
| `membership` | `Object` | Contains a `Set<string>` for each list, derived from the corresponding array. |
| `ready` | `boolean` | Whether both saved lists have been successfully retrieved during the current load attempt. Initially `false`. |
| `error` | `string` | Most recent non-aborted list retrieval error, or an empty string. |
| `pending` | `Set<string>` | Keys identifying list entries with membership modifications in progress. |
| `authenticated` | `boolean` | Whether the account's `userId` is truthy. |

The arrays contain media entries with at least the following properties:

```js
{
    mediaType: "movie", // or "tv"
    mediaId: 123
}
```

The provider stores arrays received from `userMediaApi.getList()` directly.
When a title is added through `toggle()`, the inserted object contains
only `mediaType` and `mediaId`. Consumers should not rely on additional
properties being present on every entry.

Membership and pending lookups use different key formats:

| Lookup | Key format | Example |
| --- | --- | --- |
| `membership[listType]` | `mediaType:mediaId` | `movie:123` |
| `pending` | `listType:mediaType:mediaId` | `favorite:movie:123` |

Consumers should treat all exposed arrays, sets, and objects as read-only
and use the context operations to request changes.

### Exposed operations

#### `toggle(listType, mediaType, mediaId)`

Adds or removes a title from the specified saved list depending on its
current membership.

| Parameter | Type | Description |
| --- | --- | --- |
| `listType` | `string` | Target list: `favorite` or `watchlist`. |
| `mediaType` | `string` | Title type: `movie` or `tv`. |
| `mediaId` | `number \| string` | TMDB ID within the supported integer range. |

**Returns:** `Promise<boolean | null>`.

| Resolved value | Meaning |
| --- | --- |
| `true` | Backend reports that the title is saved. |
| `false` | Backend reports that the title is no longer saved. |
| `null` | Operation skipped without issuing a membership modification request. |

**Throws:** Propagates rejected backend modification requests.

The operation follows these steps:

1. Check that the lists are ready and that the requested list and media
   types are supported.
2. Convert the media ID to a number and validate its integer range.
3. Construct a lock key containing the list type, media type, and media ID.
4. Skip the request if the same list entry is already locked; otherwise,
   acquire the lock and mark the entry as pending.
5. Use the current membership set to select `userMediaApi.addToList()` or
   `userMediaApi.removeFromList()`.
6. Update the local list using the returned `result.saved` value. Remove
   any existing occurrence of the entry and, if saved, insert it at the
   beginning of the array.
7. Return `result.saved` and release the lock and pending state in a
   `finally` block, including when the request fails.

The backend is the source of truth for the resulting membership status.
Local membership is not optimistically changed before the request
completes. Modifications to the same title in different lists are
permitted concurrently because the list type is part of the lock key.

Modification failures do not set the context's retrieval `error` field.
Consumers should catch rejected `toggle()` calls and display any
appropriate feedback.

#### `retry()`

Requests another retrieval of both saved lists.

**Parameters:** None.

**Returns:** No value.

Increments an internal retry counter, which causes the list retrieval
effect to run again for an authenticated account. The operation does not
return a promise representing the eventual retrieval outcome. Consumers
should observe `ready` and `error` to determine its result.

A guest has no user ID, so the retrieval effect does not issue requests.

### Internal implementation

#### `AccountMediaLists({userId, children})`

Internal component that owns saved media state for a single account.
It is not exported.

| Parameter | Type | Description |
| --- | --- | --- |
| `userId` | `number \| string \| undefined` | ID of the authenticated user, if present. |
| `children` | `React.ReactNode` | Descendant components receiving the context. |

The list retrieval effect runs when `userId` or the retry counter changes.
For an authenticated user, it clears the retrieval error, sets `ready`
to `false`, and requests both lists concurrently using `Promise.all()`.
Both requests receive the same `AbortController.signal`.

Only after both requests succeed does the effect replace the stored lists
and set `ready` to `true`. If a non-aborted request fails, it stores the
error message (or a fallback message). A failed attempt does not clear
previously loaded arrays. On cleanup, the controller aborts outstanding
list retrieval requests; aborted results are ignored.

Membership sets are rebuilt with `useMemo()` whenever `lists` changes.
These sets allow consumers to check whether a title is saved without
scanning an entire list.

The component uses both a `useRef()` set and a `useState()` set to track
modifications. The ref provides an immediately available request lock,
while the state set (`pending`) triggers UI updates. This avoids relying
solely on React's asynchronous state updates to prevent overlapping
requests for the same entry.

#### `emptyLists()`

Internal helper that creates a new object containing empty `favorite`
and `watchlist` arrays. It is used to initialize account-specific state.

### Usage example

```jsx
import {useState} from "react";
import {mediaKey, useSavedLists} from "../context/MediaListsContext";

function FavoriteButton({mediaType, mediaId}) {
    const {authenticated, ready, membership, pending, toggle} =
        useSavedLists();
    const [message, setMessage] = useState("");

    const key = mediaKey(mediaType, mediaId);
    const saved = membership.favorite.has(key);
    const busy = pending.has(`favorite:${key}`);

    async function handleClick() {
        setMessage("");
        try {
            await toggle("favorite", mediaType, mediaId);
        } catch (err) {
            setMessage(err.message || "Unable to update favorites.");
        }
    }

    return (
        <>
            <button
                type="button"
                disabled={!authenticated || !ready || busy}
                onClick={handleClick}
            >
                {busy ? "Saving..." : saved ? "Remove favorite" : "Favorite"}
            </button>
            {message && <p role="alert">{message}</p>}
        </>
    );
}
```

### Dependencies

- React: `createContext`, `useContext`, `useEffect`, `useMemo`, `useRef`,
  and `useState`.
- `useAuth` from `./AuthContext`.
- `userMediaApi` from `../api/client.js`: `getList`, `addToList`,
  and `removeFromList`.
- Standard JavaScript `Set`, `Promise.all`, and `Object.fromEntries`.
- Browser `AbortController` for list retrieval cancellation.

Refer to [`../api/README.md`](../api/README.md) for the API layer.

## Error handling and state management

| Scenario | Context behavior |
| --- | --- |
| Initial session verification fails | Clears the user and ends initial loading. |
| Login or username change fails | Rejects the operation; no successful user update is applied. |
| Account deletion fails | Rejects the operation and retains local user state. |
| Logout fails | Rejects the operation but clears local user state. |
| Saved list retrieval fails | Sets retrieval `error`, keeps `ready` false, and retains existing arrays. |
| List modification is invalid or already pending | Resolves to `null` without issuing a modification request. |
| Saved list modification fails | Rejects the operation and releases the entry lock; no successful list update is applied. |
| Account changes | Remounts the saved media store and aborts outstanding list retrieval on cleanup. |

## Maintenance guidelines

- Keep authentication state centralized in `AuthContext` and saved media
  state in `MediaListsContext`.
- Keep HTTP request construction in the API layer rather than duplicating
  endpoint logic in providers or UI components.
- Preserve the provider hierarchy and account-specific React key to avoid
  retaining another user's saved list state.
- Distinguish initial session loading, saved list readiness, and per-entry
  pending state when building UI controls.
- Preserve the distinction between skipped (`null`) and successful removal
  (`false`) results from `toggle()`.
- Do not use frontend authentication or membership state as a substitute
  for backend authorization.
- If adding a saved list type, update the supported types, initial list
  structure, membership construction, and retrieval response handling
  together. The current retrieval code explicitly destructures two results.
- Keep request cancellation and lock cleanup intact when modifying
  asynchronous operations.

### Potential future improvements

The following are observations about the existing implementation, not
changes required to use these providers:

- Initial session verification treats network failures the same as an
  unauthenticated session. A separate session error state could improve
  recovery and user feedback.
- A failed backend logout still clears local state. The application could
  offer a retry or communicate that backend session termination was not
  confirmed.
- List retrieval requests are cancellable, but membership modification
  requests are not explicitly cancelled by this provider. A manual
  retrieval retry overlapping an in-flight modification may also allow
  a retrieval response to overwrite a newer local list update.
- The upper media ID limit (`4294967295`) could be extracted to a named
  constant to make the validation rule more self-documenting.
