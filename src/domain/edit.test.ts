import { describe, expect, it } from 'vitest';
import { draftFrom, parseDraft, rescaleSeats, slugify } from './edit';
import { findSavings } from './savings';
import { seedSubscriptions } from './seed';

const subs = seedSubscriptions();
const scribe = subs.find((s) => s.id === 'scribeleaf')!;
const taken = new Set(subs.map((s) => s.id));

describe('editing a subscription', () => {
  it('round-trips an existing record unchanged', () => {
    const r = parseDraft(draftFrom(scribe), scribe, taken);
    expect(r.ok && r.sub).toEqual(scribe);
  });

  it('refuses seat counts that do not add up', () => {
    const r = parseDraft({ ...draftFrom(scribe), assigned: '31', active: '40' }, scribe, taken);
    expect(r.ok).toBe(false);
    if (!r.ok) {
      expect(r.errors.assigned).toBe('Can not assign more than the 30 seats paid for.');
      expect(r.errors.active).toBe('Can not be more than the 31 assigned.');
    }
  });

  it('refuses a floor above the seats paid for, and bad numbers', () => {
    const r = parseDraft(
      { ...draftFrom(scribe), minSeats: '31', price: '-1', notice: 'soon' },
      scribe,
      taken,
    );
    expect(r.ok ? {} : r.errors).toMatchObject({
      minSeats: 'The floor can not be above the seats paid for.',
      price: 'Enter a price of 0 or more.',
      notice: 'Days of notice, 0 to 365.',
    });
  });

  it('feeds straight back into the savings finder', () => {
    const r = parseDraft(
      { ...draftFrom(scribe), purchased: '22', assigned: '22', active: '20' },
      scribe,
      taken,
    );
    if (!r.ok) throw new Error('should parse');
    const next = subs.map((s) => (s.id === r.sub.id ? r.sub : s));
    const f = findSavings(next).filter((x) => x.subId === 'scribeleaf');
    // No unused seats left; 20 of 22 active is now steady enough to commit to a year.
    expect(f.map((x) => x.kind)).toEqual(['idle', 'annual']);
  });

  it('keeps department shares when the assigned count changes', () => {
    expect(rescaleSeats({ clinical: 6, it: 2 }, 4, 'hr')).toEqual({ clinical: 3, it: 1 });
    expect(rescaleSeats({}, 3, 'hr')).toEqual({ hr: 3 });
  });
});

describe('adding a subscription', () => {
  const blank = {
    ...draftFrom(),
    name: 'Shiftwise Rota',
    vendor: 'Shiftwise',
    owner: 'Lauren Mbeki',
    price: '4.50',
    purchased: '20',
    assigned: '18',
    active: '15',
    renewal: '2027-05-01',
  };

  it('makes a slug id and its own standard, so it is not flagged as a duplicate', () => {
    const r = parseDraft(blank, undefined, taken);
    expect(r.ok && r.sub).toMatchObject({
      id: 'shiftwise-rota',
      unitMonthly: 450,
      standardFor: ['shiftwise-rota'],
    });
  });

  it('will not add the same tool twice', () => {
    const r = parseDraft({ ...blank, name: 'ScribeLeaf' }, undefined, taken);
    expect(r.ok ? '' : r.errors.name).toBe('A tool with that name is already on the ledger.');
  });

  it('asks for the basics', () => {
    const r = parseDraft(draftFrom(), undefined, taken);
    expect(r.ok ? [] : Object.keys(r.errors).sort()).toEqual(
      ['active', 'assigned', 'name', 'owner', 'price', 'purchased', 'renewal', 'vendor'].sort(),
    );
  });

  it('slugs names safely', () => {
    expect(slugify('  Glyph & Co. Pro++ ')).toBe('glyph-co-pro');
    expect(slugify('!!!')).toBe('tool');
  });
});
