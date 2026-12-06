export function sharedFlight<T>(work: () => Promise<T>) {
    let inFlight: Promise<T> | undefined;
    return () => {
        inFlight ??= work().finally(() => {
            inFlight = undefined;
        });
        return inFlight;
    };
}
