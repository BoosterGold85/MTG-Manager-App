import { test, expect, type Page } from '@playwright/test';
import { seed, writeState, readState } from './workspaceHelpers';
import { routeCardImages } from './imageFixtures';
import { reignOfDragonsFixture } from '../recommendationFixtures';
import type { CollectionState } from '../../src/models/collection';

/** Owned card whose saved record lost its Oracle ID. The repair asks Scryfall for the exact printing (mocked here). */
function fixtureWithMissingOracle() {
  const f = reignOfDragonsFixture();
  const card = Object.values(f.state.metadata).find((m) => m.name !== 'Lathliss, Dragon Queen')!;
  // Two owned copies: one assigned to the deck, one not. The repair must keep both counts exactly.
  const item = {
    id: `owned:${card.name}`, scryfallId: card.scryfallId, setCode: 'tst', collectorNumber: '1', finish: 'nonfoil', language: 'en', condition: 'NM',
    binderName: '', binderType: '', quantityOwned: 2, quantityAssigned: 1, quantityUnassigned: 1, sourceRows: [],
  } as unknown as CollectionState['items'][number];
  f.state.items.push(item);
  const meta = f.state.metadata[item.scryfallId];
  f.state.items[f.state.items.length - 1].quantityAssigned = 1;
  f.state.items[f.state.items.length - 1].quantityUnassigned = 1;
  f.state.decks = [{ ...f.deck, assignments: [{ itemId: item.id, quantity: 1 }] }] as typeof f.state.decks;
  const original = { ...meta };
  f.state.metadata[item.scryfallId] = { ...meta, oracleId: '' };
  return { ...f, item: item as typeof item, original };
}

async function routeScryfallPrinting(page: Page, original: ReturnType<typeof fixtureWithMissingOracle>['original'], item: { scryfallId: string; setCode: string; collectorNumber: string }) {
  await page.route(`https://api.scryfall.com/cards/${item.scryfallId}`, (route) =>
    route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        id: item.scryfallId,
        oracle_id: original.oracleId,
        name: original.name,
        set: item.setCode.toLowerCase(),
        collector_number: item.collectorNumber,
        type_line: original.typeLine,
        oracle_text: original.oracleText,
        color_identity: original.colorIdentity,
        mana_cost: original.manaCost ?? '',
        cmc: original.manaValue ?? 0,
        legalities: { commander: 'legal' },
        layout: 'normal',
      }),
    }),
  );
}

async function openPanel(page: Page, state: CollectionState, deckName: string) {
  await seed(page, state, deckName, 'Upgrades');
  const lab = page.getByRole('region', { name: 'Experimental Brew Lab', exact: true });
  await lab.getByRole('button', { name: 'Open Brew Lab', exact: true }).click();
  return page.getByRole('region', { name: 'Metadata repair', exact: true });
}

test.beforeEach(async ({ page }) => { await routeCardImages(page); });

test('preview shows the change and quantities; cancel saves nothing', async ({ page }) => {
  const f = fixtureWithMissingOracle();
  await routeScryfallPrinting(page, f.original, f.item);
  const repair = await openPanel(page, f.state, f.deck.name);
  const before = await readState(page);
  await repair.getByRole('button', { name: `Preview repair for ${f.original.name}`, exact: true }).click();
  const dialog = page.getByRole('dialog', { name: `Repair preview for ${f.original.name}`, exact: true });
  await expect(dialog).toContainText('Before: Oracle ID missing');
  await expect(dialog).toContainText(`Oracle ID ${f.original.oracleId}`);
  await expect(dialog).toContainText('owned 2, in decks 1, not in decks 1');
  await expect(dialog).toContainText('Quantities: owned');
  await dialog.getByRole('button', { name: 'Cancel', exact: true }).click();
  await expect(page.getByRole('dialog', { name: `Repair preview for ${f.original.name}`, exact: true })).toHaveCount(0);
  expect(await readState(page)).toEqual(before);
});

test('confirm saves the Oracle ID, bumps the revision once and leaves quantities and allocations unchanged', async ({ page }) => {
  const f = fixtureWithMissingOracle();
  await routeScryfallPrinting(page, f.original, f.item);
  const repair = await openPanel(page, f.state, f.deck.name);
  const before = await readState(page);
  await repair.getByRole('button', { name: `Preview repair for ${f.original.name}`, exact: true }).click();
  await page.getByRole('dialog', { name: `Repair preview for ${f.original.name}`, exact: true }).getByRole('button', { name: 'Confirm and save repair', exact: true }).click();
  await expect(repair.getByRole('status')).toContainText(`Saved as revision ${before.revision + 1}`);
  const after = await readState(page);
  expect(after.revision).toBe(before.revision + 1);
  expect(after.metadata[f.item.scryfallId].oracleId).toBe(f.original.oracleId);
  expect(after.items).toEqual(before.items);
  expect(after.decks).toEqual(before.decks);
  expect(after.intelligence).toEqual(before.intelligence);
});

test('a collection changed in another tab refuses the repair and changes nothing', async ({ page }) => {
  const f = fixtureWithMissingOracle();
  await routeScryfallPrinting(page, f.original, f.item);
  const repair = await openPanel(page, f.state, f.deck.name);
  await repair.getByRole('button', { name: `Preview repair for ${f.original.name}`, exact: true }).click();
  // Another tab saves a newer revision after the preview was prepared.
  const newer = { ...(await readState(page)), revision: (await readState(page)).revision + 1 };
  await writeState(page, newer);
  await page.getByRole('dialog', { name: `Repair preview for ${f.original.name}`, exact: true }).getByRole('button', { name: 'Confirm and save repair', exact: true }).click();
  await expect(repair.getByRole('status')).toContainText('The collection changed in another tab');
  const after = await readState(page);
  expect(after.revision).toBe(newer.revision);
  expect(after.metadata[f.item.scryfallId].oracleId).toBe('');
});

test('after a repair the card leaves the "not checked" list and the panel says copies are unchanged', async ({ page }) => {
  const f = fixtureWithMissingOracle();
  await routeScryfallPrinting(page, f.original, f.item);
  const repair = await openPanel(page, f.state, f.deck.name);
  const discovery = page.getByRole('region', { name: 'Collection discovery', exact: true });
  await expect(discovery.getByTestId('excluded')).toContainText(f.original.name);
  await repair.getByRole('button', { name: `Preview repair for ${f.original.name}`, exact: true }).click();
  await page.getByRole('dialog', { name: `Repair preview for ${f.original.name}`, exact: true }).getByRole('button', { name: 'Confirm and save repair', exact: true }).click();
  await expect(repair.getByRole('status')).toContainText('Saved as revision');
  // The saved state changed; the panel is stale until the owner reloads, and says so.
  await expect(repair.getByRole('status')).toContainText('Reload the page to see the refreshed discovery panel');
  await page.reload();
  await page.getByRole('navigation').filter({ visible: true }).getByRole('button', { name: 'Decks', exact: true }).click();
  await page.locator('.deck-card').filter({ hasText: f.deck.name }).click();
  await page.getByRole('button', { name: 'Upgrades', exact: true }).click();
  await page.getByRole('region', { name: 'Experimental Brew Lab', exact: true }).getByRole('button', { name: 'Open Brew Lab', exact: true }).click();
  // With no record left unchecked, the "Not checked" line is not rendered at all.
  await expect(page.getByTestId('excluded')).toHaveCount(0);
});
