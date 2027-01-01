import { describe, expect, it } from 'vitest';
import { locateBackupProblem } from '../../src/storage/collectionRestore';

// Synthetic fixture: no collection data.
describe('backup problem locator (synthetic)', () => {
  const base = () => ({
    metadata: { 'sc-1': { name: 'Card One' } },
    decks: [{ name: 'Deck A', commanders: [], entries: [{ id: 'e1', board: 'main', quantity: 1, name: 'Card One', cardIdentity: 'name:card one', scryfallId: 'sc-1' }] },
      { name: 'Deck B', commanders: [], entries: [{ id: 'e2', board: 'main', quantity: 1, name: 'Unknown Card', cardIdentity: 'name:unknown card' }] }],
  });
  it('names the deck and line of an unresolved entry', () => {
    const msg = locateBackupProblem(base() as never);
    expect(msg).toContain('Deck 2 ("Deck B")');
    expect(msg).toContain('decklist line 1');
    expect(msg).toContain('no linked printing');
  });
  it('names a printing that has no card details in the backup', () => {
    const c = base();
    (c.decks[1].entries[0] as { scryfallId?: string }).scryfallId = "sc-missing";
    expect(locateBackupProblem(c)).toContain('sc-missing');
  });
  it('returns null when every decklist line can be checked and passes', () => {
    const c = base();
    c.decks[1].entries = [];
    expect(locateBackupProblem(c)).toBeNull();
  });
});
