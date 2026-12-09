// A promise the test can settle at a chosen moment. Useful for testing
// pending states, cancellation and races without arbitrary sleep timers.
export function deferred() {
    let resolve, reject;
    const promise = new Promise((res, rej) => { resolve = res; reject = rej; });
    return { promise, resolve, reject };
}
