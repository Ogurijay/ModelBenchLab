import { def as hotpot } from './hotpot.js';
import { def as sushi } from './sushi.js';
import { def as factory } from './factory.js';
import { def as train } from './train.js';
import { def as space } from './space.js';

export const MAPS = [hotpot, sushi, factory, train, space];
export const mapById = (id) => MAPS.find((m) => m.id === id);
export const randomMap = (exclude) => { const pool = MAPS.filter((m) => m.id !== exclude); return pool[Math.floor(Math.random() * pool.length)]; };
