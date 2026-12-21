export {};

const { AsyncLocalStorage } = require('node:async_hooks');

interface AutomationLockStore {
    exclusive: true;
    active: boolean;
}

const storage: any = new AsyncLocalStorage();
let tail: Promise<void> = Promise.resolve();
let running = false;
let pendingCount = 0;
let lastTaskEndedAt = 0;

/**
 * 两个自动化任务之间至少留出的空隙，让网关把上一波请求与回包消化掉。
 */
const MIN_TASK_GAP_MS = 1500;

function sleep(ms: number): Promise<void> {
    return new Promise(resolve => setTimeout(resolve, ms));
}

function runExclusiveAutomationTask<T>(
    taskName: string,
    taskFn: () => T | PromiseLike<T>,
    options: { detached?: boolean; skipGap?: boolean } = {},
): Promise<T> {
    const store: AutomationLockStore | undefined = storage.getStore();
    if (!options.detached && store && store.exclusive && store.active) return Promise.resolve(taskFn());

    pendingCount += 1;
    const run = tail.then(async () => {
        try {
            if (!options.skipGap) {
                const gapMs = lastTaskEndedAt + MIN_TASK_GAP_MS - Date.now();
                if (gapMs > 0) await sleep(gapMs);
            }
            running = true;
            const taskStore: AutomationLockStore = { exclusive: true, active: true };
            try {
                return await storage.run(taskStore, taskFn);
            } finally {
                taskStore.active = false;
                running = false;
                lastTaskEndedAt = Date.now();
            }
        } finally {
            pendingCount = Math.max(0, pendingCount - 1);
        }
    });
    tail = run.then(() => undefined, () => undefined);
    return run;
}

function isAutomationTaskRunning(): boolean {
    return running;
}

function isAutomationTaskBusy(): boolean {
    return running || pendingCount > 0;
}

module.exports = {
    MIN_TASK_GAP_MS,
    runExclusiveAutomationTask,
    isAutomationTaskRunning,
    isAutomationTaskBusy,
};
