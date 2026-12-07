export function lanes(count: number) {
    let free = count;
    const waiting: (() => void)[] = [];
    return async <T>(work: () => Promise<T>) => {
        if (free > 0) {
            free--;
        } else {
            await new Promise<void>(resolve => waiting.push(resolve));
        }
        try {
            return await work();
        } finally {
            const next = waiting.shift();
            if (next) {
                next();
            } else {
                free++;
            }
        }
    };
}
