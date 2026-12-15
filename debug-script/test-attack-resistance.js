#!/usr/bin/env node
// Run with node debug-script/test-attack-resistance.js. No DB or server needed.
'use strict';

const assert = require('assert').strict;
require('coffee-script/register');
global.Config = require('../config.default/app.coffee');
global.M = { games: { insertOne() {} } };
const ss = { publish: { channel() {}, user() {} } };

// Capture the internal Game class as in test-quantum-werewolf.js.
let Game;
require('../server/libs/savelogs.coffee').LogSaver = function (game) {
  Game = game.constructor;
  this.saveLog = () => {};
};
require('../server/rpc/game/game.coffee').newGame({ id: 1 }, ss);

function room(...roles) {
  const players = roles.map((role, i) => {
    const id = String(i);
    const profile = { id, realid: id, name: id, dead: false };
    return Object.assign(profile, typeof role === 'string' ? { type: role } : role);
  });
  // Restore without starting a phase timer.
  const doc = { day: 2, finished: true, rule: {}, gamelogs: [], players };
  const game = Game.unserialize(doc, ss);
  game.finished = false;
  game.splashjobinfo = () => {};
  return game;
}

function protectedHuman(type) {
  return {
    type: 'Complex',
    Complex_type: type,
    Complex_main: { type: 'Human', id: '0', dead: false },
  };
}

const wolves = ['werewolf', 'trickedWerewolf'];
const others = ['vampire', 'nineTailedFox', 'landmineAssassinate'];
const attacks = [...wolves, ...others, 'dog'];
const indirect = ['werewolf2', 'vampire2', 'trap', 'poison', 'punish', 'gmpunish'];

function checkInteractions() {
  for (const found of [...attacks, ...indirect]) {
    const game = room('Fox', protectedHuman('TrapGuarded'), 'Human', 'Werewolf');
    const [fox, guarded, attacker, wolf] = game.players;
    fox.die(game, found, attacker.id);
    assert.equal(fox.dead, ![...wolves, 'landmineAssassinate'].includes(found), found);
    guarded.die(game, found, attacker.id);
    assert.equal(guarded.dead, !['werewolf', ...others].includes(found), found);
    assert.equal(wolf.found === 'trap', found === 'werewolf', found);
    assert.equal(attacker.found === 'trap', others.includes(found), found);
  }

  for (const role of ['Poisoner', 'Cat']) {
    for (const found of [...wolves, ...others]) {
      for (const rule of ['selector', 'random']) {
        // A redirected attack can have a different source from the eligible wolf.
        const game = room(role, 'Human', 'Werewolf');
        const [victim, source, wolf] = game.players;
        game.rule.poisonwolf = rule;
        victim.die(game, found, source.id);
        const hitWolf = wolves.includes(found) && rule !== 'selector';
        assert.equal(wolf.dead, hitWolf, found);
        assert.equal(source.dead, !hitWolf, found);
      }
    }
    for (const found of ['dog', 'gmpunish', 'punish']) {
      const game = room(role, 'Human');
      game.players[0].die(game, found);
      assert.equal(game.players[1].found, 'poison', found);
    }
  }
}

require('../server/libs/i18n.coffee').addResourceLoadCallback(() => {
  checkInteractions();
  console.log('Attack interaction checks passed.');
  process.exit(0); // The game module starts a periodic cleanup job.
});
