import {act} from '@testing-library/react';

// Do not use arbitrary delays to simulate a slow server. The test owns the
// promise and decides exactly when it succeeds or fails.
export function controlledRequest() {
    let resolve, reject;
    const promise = new Promise((yes, no) => { resolve = yes; reject = no; });
    return {promise, resolve, reject};
}

// act lets React finish processing the state changes caused by a response
// before we inspect the UI. Awaiting the promise alone is not sufficient.
export async function respond(request, data) {
    await act(async () => { request.resolve(data); });
}

export async function fail(request, error) {
    await act(async () => { request.reject(error); });
}
