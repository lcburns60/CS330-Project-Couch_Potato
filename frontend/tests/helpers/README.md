# Frontend test helpers

The `frontend/tests/helpers/` directory contains shared utilities for controlling asynchronous requests in tests. Both promise constructors allow a test to decide exactly when a simulated request succeeds or fails, instead of relying on arbitrary delays or a live server. They are test-only modules, not runtime application APIs.

## Directory structure

| File | Responsibility |
| --- | --- |
| `deferred.js` | Framework-independent controllable promise. |
| `componentRequests.js` | Controllable promise and React-aware settlement helpers. |

## Shared request contract

Both constructors return an object with the following structure:

```js
{
    promise, // Promise controlled by the test.
    resolve, // Function that fulfills the promise with a value.
    reject   // Function that rejects the promise with a reason.
}
```

The constructor starts a pending promise immediately. No network request or timer is created. Attach the promise to a mocked asynchronous dependency using `mockReturnValueOnce(request.promise)` or another mock implementation. Settle it later, after the component or hook has entered the state being tested.

The `resolve` and `reject` functions are standard promise settlement functions: the first settlement takes effect, and subsequent calls cannot change the outcome. Rejections should use an `Error` object when simulating an ordinary service failure. The helper does not provide its own error handling or cancellation mechanism. If the application passes an `AbortSignal` to the mock, the test can inspect it separately and deliberately settle the promise late to check stale-response protection.

## `deferred.js`

### Public interface

| Export | Parameters | Return value |
| --- | --- | --- |
| `deferred()` | None. | Object containing `promise` (`Promise`), `resolve(value)` and `reject(reason)` (functions). |

**Dependencies:** Native JavaScript `Promise`; no React or Vitest imports.

The helper captures the promise's resolver and rejecter from its executor and returns them with the promise. It is useful in hook, provider, and non-React tests where the caller controls the asynchronous boundary explicitly.

### Usage example

The following pattern is used for a pending authentication-session request:

```jsx
import {act, renderHook} from '@testing-library/react';
import {expect, test} from 'vitest';
import {deferred} from './helpers/deferred.js';
import {AuthProvider, useAuth} from '../src/context/AuthContext.jsx';
import {authApi} from '../src/api/client.js';

// Assumes authApi.session is mocked and the suite provides cleanup.
test('session stays loading until the request finishes', async () => {
    const session = deferred();
    authApi.session.mockReturnValueOnce(session.promise);

    const {result} = renderHook(() => useAuth(), {
        wrapper: AuthProvider
    });
    expect(result.current.loading).toBe(true);

    await act(async () => {
        session.resolve({user: {id: 7, username: 'test'}});
    });
    expect(result.current.authenticated).toBe(true);
});
```

For failure cases, call `session.reject(new Error('offline'))` inside the relevant `act` callback and assert the public error or recovery state. Outside React, a caller can settle the promise directly and await it or assert its rejection.

### Consumers

| Test file | Purpose |
| --- | --- |
| `authContext.test.jsx` | Control session verification and authentication transitions. |
| `discoveryHooks.test.jsx` | Simulate obsolete landing-section requests. |
| `mediaListsContext.test.jsx` | Test concurrent writes and account-specific request cancellation. |
| `recentlyViewed.test.jsx` | Test batch scheduling, logout, and account-switch races. |

## `componentRequests.js`

### Public interface

| Export | Parameters | Return value and behavior |
| --- | --- | --- |
| `controlledRequest()` | None. | Object containing `promise`, `resolve`, and `reject`, equivalent in structure to `deferred()`. |
| `respond(request, data)` | Controllable request object; value to fulfill its promise with. | `Promise<void>`; resolves the request inside an awaited asynchronous React Testing Library `act()` callback. |
| `fail(request, error)` | Controllable request object; rejection reason, normally an `Error`. | `Promise<void>`; rejects the request inside an awaited asynchronous `act()` callback. |

**Dependencies:** Native JavaScript `Promise` and `act` from `@testing-library/react`.

`respond()` and `fail()` let React process state updates associated with a simulated response before the test continues. They do not return the service response or catch all application errors. An unhandled rejection in the code under test remains a test problem, and additional asynchronous work may still require `findBy*` or `waitFor`.

Because these settlement helpers invoke React's `act`, use them in React tests with an appropriate environment, normally jsdom. Always await the returned promise.

### Usage example

This example follows the pricing component suite's pending-response pattern:

```jsx
import {render, screen} from '@testing-library/react';
import {expect, test} from 'vitest';
import {controlledRequest, respond} from './helpers/componentRequests.js';
import TitlePrices from '../src/components/TitlePrices.jsx';
import {getTitlePrices} from '../src/api/titlePrices.js';

// Assumes getTitlePrices is mocked and the suite provides cleanup.
test('pricing loading ends after the API responds', async () => {
    const request = controlledRequest();
    getTitlePrices.mockReturnValueOnce(request.promise);

    render(<TitlePrices tmdbId={7} mediaType="movie" />);
    expect(screen.getByRole('status').textContent).toContain('Loading prices');

    await respond(request, {providers: []});
    expect(screen.getByText('No priced offers found for this title.')).toBeTruthy();
});
```

For a failure case, use `await fail(request, new Error('Prices unavailable'))` and assert that the rendered alert reports the error rather than displaying a misleading empty result.

### Consumers

| Test file | Purpose |
| --- | --- |
| `authForms.behavior.test.jsx` | Hold login or registration pending, prevent duplicate submission, and verify retry after failure. |
| `discoveryResults.behavior.test.jsx` | Control pagination, result loading, obsolete search responses, and streaming-directory requests. |
| `filterMenu.behavior.test.jsx` | Control metadata and keyword requests, retries, reset, and cancellation. |
| `titlePrices.behavior.test.jsx` | Control loading, media identity changes, obsolete pricing responses, and unmount behavior. |

## Testing request races

A typical race-condition test follows this sequence:

1. Create one controllable promise for the old request and configure the mocked API to return it.
2. Render the component or hook and verify that the old request is pending.
3. Change the relevant input (for example, user account, search query, or media ID), allowing a new request to start.
4. Inspect the old request's `AbortSignal`, when supplied, and settle the new request as appropriate.
5. Resolve or reject the old promise after the input change. Verify that its data or error cannot replace the current state.

Use a fresh promise for every independent operation. If a test deliberately leaves a request pending, unmount the React consumer and ensure no work can leak into later tests. These utilities do not reset mocks, clean up rendered trees, restore environment variables, or clear storage; those responsibilities belong to the consuming test suite.

## Maintenance guidelines

The two promise constructors are currently functionally equivalent; their difference is in how the surrounding tests settle the requests. `deferred.js` has no framework dependency, while `componentRequests.js` provides React-aware wrappers. If future maintenance warrants removing duplication, preserve the existing named exports and have `controlledRequest()` delegate to or re-export `deferred()`. The framework-independent primitive should remain separate from React-specific imports.

Avoid adding real network calls, fixed sleep intervals, production configuration, or application-specific assertions to this directory. Keep fixture builders local to their test suite unless multiple suites genuinely need the same data contract.

The examples above are illustrative snippets using the existing suites' mocked dependencies; they are not intended to be copied as standalone files without mock setup. 
