/** Control completion of an async test step on Node 20, before Promise.withResolvers. */
export function createDeferred() {
    let resolve;
    let reject;
    const promise = new Promise((onResolve, onReject) => {
        resolve = onResolve;
        reject = onReject;
    });
    return { promise, resolve, reject };
}
