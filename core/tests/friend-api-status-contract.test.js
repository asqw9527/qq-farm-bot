const assert = require('node:assert/strict');
const test = require('node:test');

const { WorkerApiDispatcher } = require('../dist/core/worker-api');

const friends = [{ gid: 1001, name: 'A' }, { gid: 1002, name: 'B' }];

async function dispatch(method, args) {
    let payload = null;
    const dispatcher = new WorkerApiDispatcher({
        isReady: () => true,
        applyRuntimeConfig: () => 0,
        getAutomation: () => ({}),
        runExclusiveAutomationTask: async (_name, task) => await task(),
        sendToMaster: (p) => { payload = p; },
        getDailyGiftOverview: async () => ({}),
        getSchedulerRegistrySnapshot: () => ({}),
        services: {
            getFriendsList: async () => friends,
            getFriendsListCacheOnly: () => friends,
        },
    });
    await dispatcher.handle({ id: 1, method, args });
    return payload;
}

test('getFriends wraps array with data/partial when withStatus is true', async () => {
    const withStatus = await dispatch('getFriends', [false, true, true]);
    assert.equal(withStatus.error, null);
    assert.deepEqual(withStatus.result, { data: friends, partial: false });

    const plain = await dispatch('getFriends', [false, true, false]);
    assert.equal(plain.error, null);
    assert.deepEqual(plain.result, friends);
});

test('getFriendsCache wraps array with data/partial when withStatus is true', async () => {
    const withStatus = await dispatch('getFriendsCache', [true]);
    assert.equal(withStatus.error, null);
    assert.deepEqual(withStatus.result, { data: friends, partial: false });

    const plain = await dispatch('getFriendsCache', [false]);
    assert.equal(plain.error, null);
    assert.deepEqual(plain.result, friends);
});
