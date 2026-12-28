const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');

const store = require('../dist/models/store');
const visitStrategy = require('../dist/services/friend/visit-strategy');
const petSync = require('../dist/services/friend/pet-sync');

test('store exports steal blacklist and mature delay accessors used by friend modules', () => {
    assert.equal(typeof store.getStealBlacklist, 'function');
    assert.equal(typeof store.setStealBlacklist, 'function');
    assert.equal(typeof store.getStealMatureDelayMinutes, 'function');
    assert.equal(typeof store.getPrioritize2x2Crops, 'function');
    assert.equal(typeof store.getPrioritizeGrowthTasks, 'function');
    assert.ok(Array.isArray(store.getStealBlacklist('')));
    assert.equal(typeof store.getStealMatureDelayMinutes(''), 'number');
    assert.equal(typeof store.getPrioritize2x2Crops(''), 'boolean');
    assert.equal(typeof store.getPrioritizeGrowthTasks(''), 'boolean');
});

test('pet-sync calls APIs exported by current visit-strategy', () => {
    assert.equal(typeof visitStrategy.getFriendsListCacheOnly, 'function');
    assert.equal(typeof visitStrategy.handleFriendEnterError, 'function');
    assert.equal(typeof petSync.runFriendPetSync, 'function');
    const src = fs.readFileSync(path.join(__dirname, '..', 'dist', 'services', 'friend', 'pet-sync.js'), 'utf8');
    assert.ok(!src.includes('getFreshConfirmedFriends'));
    assert.ok(!src.includes('handleFriendAccessError'));
    assert.ok(!src.includes('roster.partial'));
});
